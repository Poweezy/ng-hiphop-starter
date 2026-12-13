import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    subscriber: { findMany: mocks.findMany, count: mocks.count },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/comp1/subscribers';
const routeCtx = { params: Promise.resolve({ id: 'comp1' }) };

describe('GET /api/competitions/[id]/subscribers (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.findMany.mockResolvedValue([
      { id: 's1', email: 'fan@example.com', name: 'Fan', createdAt: new Date(), subscriptionStatus: 'active' },
    ]);
    mocks.count.mockResolvedValue(1);
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await GET(new NextRequest(ENDPOINT), routeCtx);

    expect(res.status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('returns a paginated list scoped to the competition with a privacy-conscious select', async () => {
    const res = await GET(new NextRequest(`${ENDPOINT}?page=2&limit=10`), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.subscribers).toHaveLength(1);
    expect(body.data.pagination).toEqual({ page: 2, limit: 10, total: 1, pages: 1 });

    const args = mocks.findMany.mock.calls[0]![0];
    expect(args.where).toEqual({ competitionId: 'comp1' });
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    // Consent tokens / source metadata are not part of the listing payload.
    expect(args.select).toEqual({
      id: true,
      email: true,
      name: true,
      createdAt: true,
      subscriptionStatus: true,
    });
  });

  it('defaults to a 50-per-page listing', async () => {
    await GET(new NextRequest(ENDPOINT), routeCtx);

    const args = mocks.findMany.mock.calls[0]![0];
    expect(args.skip).toBe(0);
    expect(args.take).toBe(50);
  });

  it('maps query failures to a 500 without leaking internals', async () => {
    mocks.findMany.mockRejectedValue(new Error('database unreachable'));

    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('SUBSCRIBER_FETCH_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
