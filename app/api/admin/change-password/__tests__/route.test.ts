import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  compare: vi.fn(),
  hash: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare, hash: mocks.hash } }));
vi.mock('@/app/db', () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, update: mocks.update },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/admin/change-password';
const ADMIN_EMAIL = 'admin@ng.com';

function makeRequest(body: unknown) {
  return new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(body) });
}

const strongPassword = 'Fresh-Secret-9x';

describe('POST /api/admin/change-password (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { email: ADMIN_EMAIL } } });
    mocks.findUnique.mockResolvedValue({ id: 'u1', email: ADMIN_EMAIL, password_hash: 'hash' });
    mocks.compare.mockResolvedValue(true);
    mocks.hash.mockResolvedValue('new-hash');
    mocks.update.mockResolvedValue({});
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null });

    const res = await POST(makeRequest({ currentPassword: 'x', newPassword: strongPassword }));

    expect(res.status).toBe(401);
    expect(mocks.compare).not.toHaveBeenCalled();
  });

  it('rejects weak passwords per the policy (400)', async () => {
    for (const newPassword of ['short1!A', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoDigits!!', 'NoSpecial11Aa']) {
      const res = await POST(makeRequest({ currentPassword: 'current', newPassword }));
      expect(res.status).toBe(400);
    }
    const body = await (await POST(makeRequest({ currentPassword: 'current', newPassword: 'short1!A' }))).json();
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('returns 404 when the session user no longer exists', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await POST(makeRequest({ currentPassword: 'current', newPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('USER_NOT_FOUND');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects an incorrect current password without updating anything (400)', async () => {
    mocks.compare.mockResolvedValue(false);

    const res = await POST(makeRequest({ currentPassword: 'wrong', newPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('INVALID_PASSWORD');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('hashes the new password at cost 12 and bumps tokenVersion to kill old sessions', async () => {
    const res = await POST(makeRequest({ currentPassword: 'current', newPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.message).toMatch(/Password updated/);
    expect(mocks.compare).toHaveBeenCalledWith('current', 'hash');
    expect(mocks.hash).toHaveBeenCalledWith(strongPassword, 12);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { email: ADMIN_EMAIL },
      data: { password_hash: 'new-hash', tokenVersion: { increment: 1 } },
    });
  });

  it('maps failures to a 500 without leaking internals', async () => {
    mocks.update.mockRejectedValue(new Error('database unreachable'));

    const res = await POST(makeRequest({ currentPassword: 'current', newPassword: strongPassword }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('PASSWORD_CHANGE_ERROR');
    expect(body.error?.message).toBe('Internal server error');
  });
});
