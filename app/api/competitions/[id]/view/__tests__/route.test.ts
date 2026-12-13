import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  update: vi.fn(),
  analyticsUpsert: vi.fn(),
}));

vi.mock('@/app/db', () => ({
  prisma: {
    lyricCompetition: { update: mocks.update },
    competitionAnalytics: { upsert: mocks.analyticsUpsert },
  },
}));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/comp1/view';
const routeCtx = { params: Promise.resolve({ id: 'comp1' }) };

function makeRequest() {
  return new NextRequest(ENDPOINT, { method: 'POST' });
}

describe('POST /api/competitions/[id]/view (public, rate-limited)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIp.mockReturnValue('198.51.100.4');
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.update.mockResolvedValue({ id: 'comp1', viewCount: 42 });
    mocks.analyticsUpsert.mockResolvedValue({});
  });

  it('rate limits per competition+IP (429, 30/min)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });

    const res = await POST(makeRequest(), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.error?.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.checkRateLimit).toHaveBeenCalledWith({
      key: 'view:comp1:198.51.100.4',
      max: 30,
      periodSeconds: 60,
    });
  });

  it('increments the competition view counter and reports the new count', async () => {
    const res = await POST(makeRequest(), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.viewCount).toBe(42);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'comp1' },
      data: { viewCount: { increment: 1 } },
    });
  });

  it('mirrors the view into competition analytics (update path)', async () => {
    await POST(makeRequest(), routeCtx);

    expect(mocks.analyticsUpsert).toHaveBeenCalledWith({
      where: { competitionId: 'comp1' },
      update: { views: { increment: 1 } },
      create: { competitionId: 'comp1', views: 1 },
    });
  });

  it('maps counter failures to a 500 without leaking internals', async () => {
    mocks.update.mockRejectedValue(new Error('record not found'));

    const res = await POST(makeRequest(), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('VIEW_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
