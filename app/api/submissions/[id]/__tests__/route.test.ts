import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    lyricSubmission: { findUnique: mocks.findUnique, update: mocks.update },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, PATCH } from '../route';

const ENDPOINT = 'http://localhost:3000/api/submissions/s1';
const routeCtx = { params: Promise.resolve({ id: 's1' }) };

describe('/api/submissions/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue({ id: 's1', status: 'pending', lyrics: '…' });
    mocks.update.mockResolvedValue({ id: 's1', status: 'approved' });
  });

  describe('GET', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await GET(new NextRequest(ENDPOINT), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.findUnique).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown submission', async () => {
      mocks.findUnique.mockResolvedValue(null);

      const res = await GET(new NextRequest(ENDPOINT), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(404);
      expect(body.error?.code).toBe('NOT_FOUND');
    });

    it('returns the submission with competition, moderation history, and winners', async () => {
      const res = await GET(new NextRequest(ENDPOINT), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.id).toBe('s1');
      const args = mocks.findUnique.mock.calls[0]![0];
      expect(args.where).toEqual({ id: 's1' });
      expect(args.include).toMatchObject({
        competition: { select: { id: true, title: true } },
        moderationHistory: true,
        winners: true,
      });
    });
  });

  describe('PATCH', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — bad status or negative score', async () => {
      for (const payload of [{ status: 'archived' }, { score: -1 }]) {
        const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify(payload) }), routeCtx);
        expect(res.status).toBe(400);
      }
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('applies only the provided moderation fields', async () => {
      const res = await PATCH(
        new NextRequest(ENDPOINT, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'approved', score: 88, moderationNotes: 'Solid bars' }),
        }),
        routeCtx,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.status).toBe('approved');
      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { status: 'approved', score: 88, moderationNotes: 'Solid bars' },
      });
    });

    it('maps update failures to a 500 without leaking internals', async () => {
      mocks.update.mockRejectedValue(new Error('record not found'));

      const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ score: 1 }) }), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('SUBMISSION_UPDATE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
