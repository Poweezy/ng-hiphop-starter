import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    subscriber: { findMany: mocks.findMany },
  },
}));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET } from '../route';

const ENDPOINT = 'http://localhost:3000/api/subscribers/export';

function makeRequest(query = '') {
  return new NextRequest(`${ENDPOINT}${query}`);
}

describe('GET /api/subscribers/export (admin-gated CSV)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.getClientIp.mockReturnValue('198.51.100.11');
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await GET(makeRequest());

    expect(res.status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('rate limits exports per admin+IP (429, 10/min)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.error?.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mocks.checkRateLimit).toHaveBeenCalledWith({
      key: 'subscribers-export:c999999999:198.51.100.11',
      max: 10,
      periodSeconds: 60,
    });
  });

  it('produces a CSV attachment with escaped cells and neutralized formula injection', async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: 's1',
        email: 'fan@example.com',
        name: '=HYPERLINK("http://evil")',
        source: 'portal',
        consentStatus: 'verified',
        subscriptionStatus: 'active',
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        competition: { id: 'comp1', title: 'December Cypher' },
      },
    ]);

    const res = await GET(makeRequest('?competitionId=comp1'));

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="subscribers-comp1.csv"');

    const csv = await res.text();
    const lines = csv.split('\n');
    // Header row.
    expect(lines[0]).toContain('"Email"');
    // Formula injection (leading =) must be neutralized (M5 fix, lib/csv.ts):
    // the dangerous cell gets a leading apostrophe inside its quoted cell.
    expect(lines[1]).toContain("\"'=HYPERLINK");
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { competitionId: 'comp1' } }),
    );
  });

  it('exports all competitions when no filter is given', async () => {
    mocks.findMany.mockResolvedValue([]);

    const res = await GET(makeRequest());

    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="subscribers.csv"');
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('maps query failures to a 500 without leaking internals', async () => {
    mocks.findMany.mockRejectedValue(new Error('database unreachable'));

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('SUBSCRIBERS_EXPORT_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
