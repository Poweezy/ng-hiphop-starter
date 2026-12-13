import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  competitionFindUnique: vi.fn(),
  analyticsFindUnique: vi.fn(),
  submissionFindMany: vi.fn(),
  subscriberCount: vi.fn(),
  prizeAggregate: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    lyricCompetition: { findUnique: mocks.competitionFindUnique },
    competitionAnalytics: { findUnique: mocks.analyticsFindUnique },
    lyricSubmission: { findMany: mocks.submissionFindMany },
    subscriber: { count: mocks.subscriberCount },
    competitionPrize: { aggregate: mocks.prizeAggregate },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/comp1/analytics';
const routeCtx = { params: Promise.resolve({ id: 'comp1' }) };

describe('GET /api/competitions/[id]/analytics (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.competitionFindUnique.mockResolvedValue({ id: 'comp1' });
    mocks.analyticsFindUnique.mockResolvedValue({ competitionId: 'comp1', views: 100 });
    // approved×2 (one anonymous), rejected×1, winner×1, pending with no user.
    mocks.submissionFindMany.mockResolvedValue([
      { status: 'approved', userId: 'u1' },
      { status: 'approved', userId: 'u2' },
      { status: 'rejected', userId: 'u1' },
      { status: 'winner', userId: null },
      { status: 'pending', userId: null },
    ]);
    mocks.subscriberCount.mockResolvedValue(8);
    mocks.prizeAggregate.mockResolvedValue({ _sum: { cashAmount: '400.50' } });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await GET(new NextRequest(ENDPOINT), routeCtx);

    expect(res.status).toBe(401);
    expect(mocks.submissionFindMany).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown competition', async () => {
    mocks.competitionFindUnique.mockResolvedValue(null);

    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
  });

  it('computes submission metrics, excluding deleted rows and null user ids', async () => {
    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      totalSubmissions: 5,
      uniqueParticipants: 2, // u1, u2 — null userIds excluded
      approvedSubmissions: 2,
      rejectedSubmissions: 1,
      winners: 1,
      subscribersGenerated: 8,
    });
    expect(mocks.submissionFindMany).toHaveBeenCalledWith({
      where: { competitionId: 'comp1', deletedAt: null },
      select: { status: true, userId: true },
    });
  });

  it('derives conversion rate and prize value', async () => {
    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    // 8 subscribers / 5 submissions × 100 = 160
    expect(body.data.conversionRate).toBe(160);
    expect(body.data.prizeValue).toBe(400.5);
    // Persisted analytics row fields are merged into the response.
    expect(body.data.views).toBe(100);
  });

  it('reports zero conversion and zero prize value on an empty competition', async () => {
    mocks.submissionFindMany.mockResolvedValue([]);
    mocks.subscriberCount.mockResolvedValue(0);
    mocks.prizeAggregate.mockResolvedValue({ _sum: { cashAmount: null } });
    mocks.analyticsFindUnique.mockResolvedValue(null);

    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.totalSubmissions).toBe(0);
    expect(body.data.uniqueParticipants).toBe(0);
    expect(body.data.conversionRate).toBe(0);
    expect(body.data.prizeValue).toBe(0);
  });

  it('maps query failures to a 500 without leaking internals', async () => {
    mocks.subscriberCount.mockRejectedValue(new Error('database unreachable'));

    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('ANALYTICS_FETCH_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
