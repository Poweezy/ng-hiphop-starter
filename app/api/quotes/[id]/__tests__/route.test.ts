import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    quoteSubmission: { delete: mocks.delete },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE } from '../route';

function makeRequest(id: string) {
  return new NextRequest(`http://localhost:3000/api/quotes/${id}`, { method: 'DELETE' });
}

const routeCtx = (id: string) => ({ params: Promise.resolve({ id }) });

describe('DELETE /api/quotes/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.delete.mockResolvedValue({ id: 'q1' });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await DELETE(makeRequest('q1'), routeCtx('q1'));

    expect(res.status).toBe(401);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it('deletes the quote and returns 204', async () => {
    const res = await DELETE(makeRequest('q1'), routeCtx('q1'));

    expect(res.status).toBe(204);
    expect(mocks.delete).toHaveBeenCalledWith({ where: { id: 'q1' } });
  });

  it('maps P2025 (already deleted) to 404', async () => {
    mocks.delete.mockRejectedValue(Object.assign(new Error('Record to delete does not exist'), { code: 'P2025' }));

    const res = await DELETE(makeRequest('gone'), routeCtx('gone'));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
  });

  it('maps other failures to a 500 without leaking internals', async () => {
    mocks.delete.mockRejectedValue(new Error('database unreachable'));

    const res = await DELETE(makeRequest('q1'), routeCtx('q1'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('QUOTE_DELETE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
