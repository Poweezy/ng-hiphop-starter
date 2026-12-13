import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    lyricCompetition: {
      findUnique: mocks.findUnique,
      update: mocks.update,
      delete: mocks.remove,
    },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE, GET, PATCH } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/comp1';
const routeCtx = { params: Promise.resolve({ id: 'comp1' }) };

// competitionUpdateSchema requires a cuid `id` field in the body even though
// the route updates by the URL param.
const updatePayload = { id: 'c123456789', title: 'Renamed', status: 'published' };

describe('/api/competitions/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue({ id: 'comp1', title: 'December Cypher' });
    mocks.update.mockResolvedValue({ id: 'comp1', title: 'Renamed' });
  });

  describe('GET', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await GET(new NextRequest(ENDPOINT), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.findUnique).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown competition', async () => {
      mocks.findUnique.mockResolvedValue(null);

      const res = await GET(new NextRequest(ENDPOINT), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(404);
      expect(body.error?.code).toBe('NOT_FOUND');
    });

    it('returns the competition with winners, prizes, rules, and counts', async () => {
      const res = await GET(new NextRequest(ENDPOINT), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.id).toBe('comp1');
      const args = mocks.findUnique.mock.calls[0]![0];
      expect(args.where).toEqual({ id: 'comp1' });
      expect(args.include).toMatchObject({ rules: true, prizes: true, analytics: true, winners: {} });
      expect(args.include._count.select).toMatchObject({ submissions: true, subscribers: true, participants: true });
    });
  });

  describe('PATCH', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify(updatePayload) }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — body id is required and fields are constrained', async () => {
      const res = await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ title: 'No id field' }) }),
        routeCtx,
      );
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('VALIDATION_ERROR');
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('applies only provided fields and converts date strings', async () => {
      const res = await PATCH(
        new NextRequest(ENDPOINT, {
          method: 'PATCH',
          body: JSON.stringify({ ...updatePayload, startDate: '2026-12-05T00:00:00.000Z' }),
        }),
        routeCtx,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.id).toBe('comp1');
      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 'comp1' },
        data: {
          title: 'Renamed',
          status: 'published',
          startDate: new Date('2026-12-05T00:00:00.000Z'),
        },
      });
    });

    it('maps update failures to a 500 without leaking internals', async () => {
      mocks.update.mockRejectedValue(new Error('record not found'));

      const res = await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify(updatePayload) }),
        routeCtx,
      );
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('COMPETITION_UPDATE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });

  describe('DELETE', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('deletes and returns a true 204 with an empty body', async () => {
      mocks.remove.mockResolvedValue({ id: 'comp1' });

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

      expect(res.status).toBe(204);
      expect(await res.text()).toBe('');
      expect(mocks.remove).toHaveBeenCalledWith({ where: { id: 'comp1' } });
    });

    it('maps deletion failures to a 500 without leaking internals', async () => {
      mocks.remove.mockRejectedValue(new Error('restrict violation'));

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('COMPETITION_DELETE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
