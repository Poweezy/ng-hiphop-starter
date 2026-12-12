import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/app/db', () => ({
  prisma: {
    emailCampaign: {
      update: mocks.update,
    },
  },
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { PATCH } from '../route';

function makeRequest(id: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000/api/campaigns/${id}`, {
    method: 'PATCH',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const routeCtx = (id: string) => ({ params: Promise.resolve({ id }) });

describe('PATCH /api/campaigns/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.update.mockResolvedValue({ id: 'c1' });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({
      session: null,
      error: { status: 401, message: 'Unauthorized' },
    });

    const res = await PATCH(makeRequest('c1', { name: 'x' }), routeCtx('c1'));

    expect(res.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects invalid payloads (unknown status value)', async () => {
    const res = await PATCH(makeRequest('c1', { status: 'nope' }), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('applies only the provided fields on a partial update', async () => {
    const res = await PATCH(
      makeRequest('c1', { name: 'Renamed', status: 'failed' }),
      routeCtx('c1'),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe('c1');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { name: 'Renamed', status: 'failed' },
    });
  });

  it('converts scheduledAt strings to dates and accepts explicit null to clear', async () => {
    await PATCH(
      makeRequest('c1', { scheduledAt: '2026-12-25T00:00:00.000Z' }),
      routeCtx('c1'),
    );
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { scheduledAt: new Date('2026-12-25T00:00:00.000Z') },
    });

    await PATCH(makeRequest('c1', { scheduledAt: null }), routeCtx('c1'));
    expect(mocks.update).toHaveBeenLastCalledWith({
      where: { id: 'c1' },
      data: { scheduledAt: null },
    });
  });

  it('maps persistence failures to a 500 without leaking internals', async () => {
    mocks.update.mockRejectedValue(new Error('record not found'));

    const res = await PATCH(makeRequest('c1', { name: 'x' }), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('CAMPAIGN_UPDATE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
