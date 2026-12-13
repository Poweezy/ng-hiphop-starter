import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  ruleCreate: vi.fn(),
  analyticsCreate: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    lyricCompetition: {
      findMany: mocks.findMany,
      count: mocks.count,
      create: mocks.create,
    },
    competitionRule: { create: mocks.ruleCreate },
    competitionAnalytics: { create: mocks.analyticsCreate },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions';

const validCompetition = {
  title: 'December Cypher',
  type: 'monthly',
  status: 'draft',
  startDate: '2026-12-01T00:00:00.000Z',
  endDate: '2026-12-31T23:59:59.000Z',
  submissionDeadline: '2026-12-20T23:59:59.000Z',
};

describe('/api/competitions (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.create.mockResolvedValue({ id: 'comp1', ...validCompetition });
    mocks.ruleCreate.mockResolvedValue({});
    mocks.analyticsCreate.mockResolvedValue({});
  });

  describe('GET', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await GET(new NextRequest(ENDPOINT));

      expect(res.status).toBe(401);
      expect(mocks.findMany).not.toHaveBeenCalled();
    });

    it('returns paginated competitions with related data and counts', async () => {
      mocks.findMany.mockResolvedValue([{ id: 'comp1' }]);
      mocks.count.mockResolvedValue(1);

      const res = await GET(new NextRequest(`${ENDPOINT}?page=2&limit=3&status=published&type=monthly`));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.competitions).toHaveLength(1);
      expect(body.data.pagination).toEqual({ page: 2, limit: 3, total: 1, pages: 1 });
      const args = mocks.findMany.mock.calls[0]![0];
      expect(args.where).toEqual({ status: 'published', type: 'monthly' });
      expect(args.skip).toBe(3);
      expect(args.take).toBe(3);
      expect(args.include).toMatchObject({
        rules: true,
        prizes: true,
        analytics: true,
        _count: { select: { submissions: true, subscribers: true, winners: true } },
      });
    });
  });

  describe('POST', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(validCompetition) }));

      expect(res.status).toBe(401);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — e.g. unknown status or missing dates', async () => {
      const res = await POST(
        new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify({ ...validCompetition, status: 'live' }) }),
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error?.code).toBe('VALIDATION_ERROR');

      const res2 = await POST(
        new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify({ title: 'No dates' }) }),
      );
      expect(res2.status).toBe(400);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('creates the competition with default rule and analytics rows', async () => {
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(validCompetition) }));
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.data.id).toBe('comp1');
      expect(mocks.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          title: 'December Cypher',
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-31T23:59:59.000Z'),
          submissionDeadline: new Date('2026-12-20T23:59:59.000Z'),
          is_active: false,
        }),
      });
      expect(mocks.ruleCreate).toHaveBeenCalledWith({
        data: {
          competitionId: 'comp1',
          originalityRequired: true,
          maxSubmissionsPerUser: 1,
          moderationRequired: true,
        },
      });
      expect(mocks.analyticsCreate).toHaveBeenCalledWith({ data: { competitionId: 'comp1' } });
    });

    it('maps creation failures to a 500 without leaking internals', async () => {
      mocks.create.mockRejectedValue(new Error('unique constraint'));

      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(validCompetition) }));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('COMPETITION_CREATE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
