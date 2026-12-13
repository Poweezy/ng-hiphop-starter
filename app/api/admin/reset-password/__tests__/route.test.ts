import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  compare: vi.fn(),
  hash: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare, hash: mocks.hash } }));
vi.mock('@/app/db', () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, update: mocks.update },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/admin/reset-password';
const SECRET = 'master-reset-secret';
const strongPassword = 'Fresh-Secret-9x';

function makeRequest(body: unknown) {
  return new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(body) });
}

describe('POST /api/admin/reset-password (master-secret flow, rate-limited)', () => {
  beforeAll(() => {
    vi.stubEnv('ADMIN_RESET_SECRET', SECRET);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIp.mockReturnValue('198.51.100.10');
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.hash.mockResolvedValue('new-hash');
    mocks.update.mockResolvedValue({});
    mocks.findUnique.mockResolvedValue({ id: 'u1', email: 'admin@ng.com', role: 'ADMIN' });
  });

  it('rate limits attempts per IP (429, 3 per 5 minutes)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });

    const res = await POST(makeRequest({ email: 'admin@ng.com', resetSecret: SECRET, newPassword: strongPassword, confirmPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.error?.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.checkRateLimit).toHaveBeenCalledWith({
      key: 'reset-password:198.51.100.10',
      max: 3,
      periodSeconds: 300,
    });
  });

  it('rejects invalid payloads (400) — weak password or mismatched confirmation', async () => {
    const weak = await POST(makeRequest({ email: 'admin@ng.com', resetSecret: SECRET, newPassword: 'short', confirmPassword: 'short' }));
    expect(weak.status).toBe(400);

    const mismatch = await POST(makeRequest({ email: 'admin@ng.com', resetSecret: SECRET, newPassword: strongPassword, confirmPassword: 'Other-Secret-9x' }));
    expect(mismatch.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects a wrong master secret with a 403', async () => {
    const res = await POST(makeRequest({ email: 'admin@ng.com', resetSecret: 'wrong-secret', newPassword: strongPassword, confirmPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error?.code).toBe('INVALID_RESET_SECRET');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('does not reveal whether the email exists — same 403 for unknown or non-admin users', async () => {
    mocks.findUnique.mockResolvedValue(null);
    const missing = await POST(makeRequest({ email: 'ghost@ng.com', resetSecret: SECRET, newPassword: strongPassword, confirmPassword: strongPassword }));

    mocks.findUnique.mockResolvedValue({ id: 'u2', email: 'pleb@ng.com', role: 'USER' });
    const nonAdmin = await POST(makeRequest({ email: 'pleb@ng.com', resetSecret: SECRET, newPassword: strongPassword, confirmPassword: strongPassword }));

    const missingBody = await missing.json();
    const nonAdminBody = await nonAdmin.json();

    expect(missing.status).toBe(403);
    expect(nonAdmin.status).toBe(403);
    // Identical error code + message as the wrong-secret case (anti-enumeration).
    expect(missingBody.error?.code).toBe('INVALID_RESET_SECRET');
    expect(nonAdminBody.error?.code).toBe(missingBody.error?.code);
    expect(nonAdminBody.error?.message).toBe(missingBody.error?.message);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('resets the admin password at cost 12 and bumps tokenVersion', async () => {
    // Note: the schema's email() validation rejects leading/trailing spaces
    // before the route's trim() applies — only case normalization survives.
    const res = await POST(makeRequest({ email: 'Admin@NG.com', resetSecret: SECRET, newPassword: strongPassword, confirmPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.message).toMatch(/Password reset successful/);
    // Email is lowercased before lookup.
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { email: 'admin@ng.com' } });
    expect(mocks.hash).toHaveBeenCalledWith(strongPassword, 12);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { password_hash: 'new-hash', tokenVersion: { increment: 1 } },
    });
  });

  it('fails closed (500) when ADMIN_RESET_SECRET is not configured', async () => {
    vi.stubEnv('ADMIN_RESET_SECRET', '');

    const res = await POST(makeRequest({ email: 'admin@ng.com', resetSecret: 'anything', newPassword: strongPassword, confirmPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('PASSWORD_RESET_ERROR');
    expect(mocks.update).not.toHaveBeenCalled();

    vi.stubEnv('ADMIN_RESET_SECRET', SECRET);
  });
});
