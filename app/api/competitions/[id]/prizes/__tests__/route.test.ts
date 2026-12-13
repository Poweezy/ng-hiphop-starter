import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    competitionPrize: { findMany: mocks.findMany, create: mocks.create },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/comp1/prizes';
const routeCtx = { params: Promise.resolve({ id: 'comp1' }) };

// competitionPrizeSchema requires a cuid competitionId in the body even
// though the route assigns competitionId from the URL param.
const validPrize = {
  competitionId: 'c123456789',
  position: 1,
  name: 'First place',
  cashAmount: 250.5,
  description: 'Cash prize',
};

describe('/api/competitions/[id]/prizes (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.create.mockResolvedValue({ id: 'p1', position: 1, name: 'First place', cashAmount: '250.50' });
  });

  describe('GET', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await GET(new NextRequest(ENDPOINT), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.findMany).not.toHaveBeenCalled();
    });

    it('lists prizes ordered by position with cashAmount serialized to a number', async () => {
      mocks.findMany.mockResolvedValue([
        { id: 'p1', position: 1, name: 'First', cashAmount: '250.50' },
        { id: 'p2', position: 2, name: 'Second', cashAmount: null },
      ]);

      const res = await GET(new NextRequest(ENDPOINT), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(200);
      // Documented current behavior: Number(null ?? null) === 0, so an absent
      // cash amount serializes as 0 rather than null. Hardening idea: map
      // null to null so non-cash prizes (trophies) do not display as "$0".
      expect(body.data).toEqual([
        { id: 'p1', position: 1, name: 'First', cashAmount: 250.5 },
        { id: 'p2', position: 2, name: 'Second', cashAmount: 0 },
      ]);
      expect(mocks.findMany).toHaveBeenCalledWith({
        where: { competitionId: 'comp1' },
        orderBy: { position: 'asc' },
      });
    });
  });

  describe('POST', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(validPrize) }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — position must be a positive integer', async () => {
      const res = await POST(
        new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify({ ...validPrize, position: 0 }) }),
        routeCtx,
      );
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('VALIDATION_ERROR');
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('creates the prize bound to the URL competition with serialized cash amount', async () => {
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(validPrize) }), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.data.cashAmount).toBe(250.5);
      expect(mocks.create).toHaveBeenCalledWith({
        data: {
          competitionId: 'comp1',
          position: 1,
          name: 'First place',
          cashAmount: 250.5,
          description: 'Cash prize',
        },
      });
    });

    it('omits cashAmount entirely when null (Prisma undefined passthrough)', async () => {
      await POST(
        new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify({ ...validPrize, cashAmount: null }) }),
        routeCtx,
      );

      expect(mocks.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ cashAmount: undefined }),
      });
    });
  });
});
