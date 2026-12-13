import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    user: { update: mocks.update },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { PATCH } from '../route';

const ENDPOINT = 'http://localhost:3000/api/admin/users';

function makeRequest(body: unknown) {
  return new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify(body) });
}

describe('PATCH /api/admin/users (admin-gated role change)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // ids must satisfy z.string().cuid()
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.update.mockResolvedValue({
      id: 'c123456789',
      email: 'pleb@ng.com',
      role: 'ADMIN',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await PATCH(makeRequest({ id: 'c123456789', role: 'ADMIN' }));

    expect(res.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects invalid payloads (400) — unknown role or malformed id', async () => {
    for (const body of [{ id: 'c123456789', role: 'SUPERADMIN' }, { id: 'not-a-cuid', role: 'USER' }]) {
      const res = await PATCH(makeRequest(body));
      const data = await res.json();
      expect(res.status).toBe(400);
      expect(data.error?.code).toBe('VALIDATION_ERROR');
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('refuses to change the caller’s own role (400)', async () => {
    const res = await PATCH(makeRequest({ id: 'c999999999', role: 'USER' }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('INVALID_OPERATION');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('changes another user’s role and returns a projection without password data', async () => {
    const res = await PATCH(makeRequest({ id: 'c123456789', role: 'ADMIN' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe('ADMIN');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'c123456789' },
      data: { role: 'ADMIN' },
      select: { id: true, email: true, role: true, createdAt: true, updatedAt: true },
    });
    // Projection must never include the password hash.
    expect(JSON.stringify(body)).not.toContain('password');
  });

  it('maps update failures to a 500 without leaking internals', async () => {
    mocks.update.mockRejectedValue(new Error('record not found'));

    const res = await PATCH(makeRequest({ id: 'c123456789', role: 'USER' }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('INTERNAL_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
