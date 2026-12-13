import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  transaction: vi.fn(),
  quoteDeleteMany: vi.fn(),
  graffitiDeleteMany: vi.fn(),
  userDelete: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, delete: mocks.userDelete },
    $transaction: mocks.transaction,
    quoteSubmission: { deleteMany: mocks.quoteDeleteMany },
    graffitiSubmission: { deleteMany: mocks.graffitiDeleteMany },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE } from '../route';

const ENDPOINT = 'http://localhost:3000/api/admin/users/c123456789';
const routeCtx = { params: Promise.resolve({ id: 'c123456789' }) };

describe('DELETE /api/admin/users/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue({ id: 'c123456789', email: 'pleb@ng.com', role: 'USER' });
    mocks.quoteDeleteMany.mockResolvedValue({ count: 0 });
    mocks.graffitiDeleteMany.mockResolvedValue({ count: 0 });
    mocks.userDelete.mockResolvedValue({});
    mocks.transaction.mockResolvedValue([]);
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

    expect(res.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown user', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('USER_NOT_FOUND');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuses to delete the caller’s own account (400)', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'c999999999', email: 'me@ng.com', role: 'ADMIN' });

    const res = await DELETE(
      new NextRequest('http://localhost:3000/api/admin/users/c999999999', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'c999999999' }) },
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('INVALID_OPERATION');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuses to delete another admin account (400)', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'c123456789', email: 'peer@ng.com', role: 'ADMIN' });

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('INVALID_OPERATION');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('deletes the user’s community content and account atomically (204)', async () => {
    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(mocks.quoteDeleteMany).toHaveBeenCalledWith({ where: { submitted_by: 'pleb@ng.com' } });
    expect(mocks.graffitiDeleteMany).toHaveBeenCalledWith({ where: { artist_name: 'pleb@ng.com' } });
    expect(mocks.userDelete).toHaveBeenCalledWith({ where: { id: 'c123456789' } });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.mock.calls[0]![0]).toHaveLength(3);
  });

  it('maps transaction failures to a 500 without leaking internals', async () => {
    mocks.transaction.mockRejectedValue(new Error('restrict violation'));

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('USER_DELETE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
