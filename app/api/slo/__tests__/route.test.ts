import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  getMetrics: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/slo', () => ({
  sloCollector: { getMetrics: mocks.getMetrics },
  SLO: {
    availability: { target: 99.9 },
    latency: { p95Ms: 500, p99Ms: 1000 },
    errorRate: { maxRate: 1 },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET } from '../route';

const ENDPOINT = 'http://localhost:3000/api/slo';

describe('GET /api/slo (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.getMetrics.mockReturnValue({
      availability: 99.95,
      p95Ms: 120,
      p99Ms: 300,
      errorRate: 0.2,
    });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await GET(new (await import('next/server')).NextRequest(ENDPOINT));

    expect(res.status).toBe(401);
    expect(mocks.getMetrics).not.toHaveBeenCalled();
  });

  it('reports metrics with healthy flags true when within targets', async () => {
    const { NextRequest } = await import('next/server');
    const res = await GET(new NextRequest(ENDPOINT));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.metrics).toMatchObject({ availability: 99.95, p95Ms: 120, p99Ms: 300, errorRate: 0.2 });
    expect(body.data.healthy).toEqual({ availability: true, latency: true, errorRate: true });
  });

  it('flags unhealthy dimensions when targets are breached', async () => {
    const { NextRequest } = await import('next/server');
    mocks.getMetrics.mockReturnValue({ availability: 99.0, p95Ms: 900, p99Ms: 1500, errorRate: 3 });

    const res = await GET(new NextRequest(ENDPOINT));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.healthy).toEqual({ availability: false, latency: false, errorRate: false });
  });

  it('maps failures to a 500 without leaking internals', async () => {
    const { NextRequest } = await import('next/server');
    mocks.getMetrics.mockImplementation(() => {
      throw new Error('collector exploded');
    });

    const res = await GET(new NextRequest(ENDPOINT));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('SLO_FETCH_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
