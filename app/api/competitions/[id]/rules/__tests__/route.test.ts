import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    competitionRule: { findUnique: mocks.findUnique, upsert: mocks.upsert },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, PUT } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/comp1/rules';
const routeCtx = { params: Promise.resolve({ id: 'comp1' }) };

// competitionRuleSchema requires a cuid competitionId even though the route
// keys the rule by the URL param.
const validRules = {
  competitionId: 'c123456789',
  minLength: 10,
  maxLength: 1000,
  originalityRequired: true,
  maxSubmissionsPerUser: 2,
};

describe('/api/competitions/[id]/rules (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue({ competitionId: 'comp1', minLength: 10 });
    mocks.upsert.mockResolvedValue({ competitionId: 'comp1', minLength: 10, maxSubmissionsPerUser: 2 });
  });

  it('rejects unauthenticated GET and PUT', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const getRes = await GET(new NextRequest(ENDPOINT), routeCtx);
    const putRes = await PUT(new NextRequest(ENDPOINT, { method: 'PUT', body: JSON.stringify(validRules) }), routeCtx);

    expect(getRes.status).toBe(401);
    expect(putRes.status).toBe(401);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('returns the current rules (200), null when none exist', async () => {
    const res = await GET(new NextRequest(ENDPOINT), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.competitionId).toBe('comp1');
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { competitionId: 'comp1' } });

    mocks.findUnique.mockResolvedValue(null);
    const res2 = await GET(new NextRequest(ENDPOINT), routeCtx);
    expect((await res2.json()).data).toBeNull();
  });

  it('rejects invalid rule payloads (400) — e.g. non-positive length bounds', async () => {
    const res = await PUT(
      new NextRequest(ENDPOINT, { method: 'PUT', body: JSON.stringify({ ...validRules, minLength: 0 }) }),
      routeCtx,
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('upserts rules keyed by the URL competition id', async () => {
    const res = await PUT(new NextRequest(ENDPOINT, { method: 'PUT', body: JSON.stringify(validRules) }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.maxSubmissionsPerUser).toBe(2);
    const arg = mocks.upsert.mock.calls[0]![0];
    expect(arg.where).toEqual({ competitionId: 'comp1' });
    expect(arg.update).toMatchObject({ minLength: 10, maxLength: 1000, maxSubmissionsPerUser: 2 });
    expect(arg.create).toMatchObject({ competitionId: 'comp1', originalityRequired: true, moderationRequired: true });
  });

  it('maps upsert failures to a 500 without leaking internals', async () => {
    mocks.upsert.mockRejectedValue(new Error('database unreachable'));

    const res = await PUT(new NextRequest(ENDPOINT, { method: 'PUT', body: JSON.stringify(validRules) }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('RULES_UPDATE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
