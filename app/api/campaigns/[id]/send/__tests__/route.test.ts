import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  enqueue: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  subscriberFindMany: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/app/db', () => ({
  prisma: {
    emailCampaign: {
      findUnique: mocks.findUnique,
      update: mocks.update,
    },
    subscriber: {
      findMany: mocks.subscriberFindMany,
    },
  },
}));
vi.mock('@/lib/queue', () => ({
  enqueue: mocks.enqueue,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { POST } from '../route';

function makeRequest(id: string) {
  return new NextRequest(`http://localhost:3000/api/campaigns/${id}/send`, {
    method: 'POST',
  });
}

const routeCtx = (id: string) => ({ params: Promise.resolve({ id }) });

function campaignRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    subject: 'New drop',
    body: 'Listen now',
    status: 'draft',
    recipientIds: null,
    recipientFilter: null,
    ...overrides,
  };
}

describe('POST /api/campaigns/[id]/send (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue(campaignRow());
    mocks.update.mockResolvedValue({});
    mocks.enqueue.mockResolvedValue({ id: 'job-1' });
    mocks.subscriberFindMany.mockResolvedValue([]);
  });

  it('rejects unauthenticated callers without enqueueing anything', async () => {
    mocks.requireAdmin.mockResolvedValue({
      session: null,
      error: { status: 401, message: 'Unauthorized' },
    });

    const res = await POST(makeRequest('c1'), routeCtx('c1'));

    expect(res.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown campaign', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await POST(makeRequest('missing'), routeCtx('missing'));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });

  it('refuses to re-send a campaign that already completed (409)', async () => {
    mocks.findUnique.mockResolvedValue(campaignRow({ status: 'sent' }));

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error?.code).toBe('CAMPAIGN_ALREADY_SENT');
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });

  it('marks the campaign sending and enqueues one batch for explicit recipients', async () => {
    mocks.findUnique.mockResolvedValue(
      campaignRow({ recipientIds: JSON.stringify(['sub-1', 'sub-2']) }),
    );

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.recipientCount).toBe(2);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: expect.objectContaining({ status: 'sending' }),
    });
    expect(mocks.enqueue).toHaveBeenCalledTimes(1);
    expect(mocks.enqueue).toHaveBeenCalledWith('campaign.send_email', {
      campaignId: 'c1',
      recipientIds: ['sub-1', 'sub-2'],
      subject: 'New drop',
      body: 'Listen now',
    });
  });

  it('splits large recipient lists into 100-id batches', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `sub-${i}`);
    mocks.findUnique.mockResolvedValue(campaignRow({ recipientIds: JSON.stringify(ids) }));

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.recipientCount).toBe(250);
    expect(mocks.enqueue).toHaveBeenCalledTimes(3);
    expect(mocks.enqueue.mock.calls[0]![1]).toMatchObject({ recipientIds: ids.slice(0, 100) });
    expect(mocks.enqueue.mock.calls[1]![1]).toMatchObject({ recipientIds: ids.slice(100, 200) });
    expect(mocks.enqueue.mock.calls[2]![1]).toMatchObject({ recipientIds: ids.slice(200) });
  });

  it('resolves recipients from the consent filter (active + verified only)', async () => {
    mocks.findUnique.mockResolvedValue(
      campaignRow({ recipientFilter: JSON.stringify({ competitionId: 'comp1', source: 'portal' }) }),
    );
    mocks.subscriberFindMany.mockResolvedValue([{ id: 'sub-a' }, { id: 'sub-b' }]);

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.recipientCount).toBe(2);
    // Consent guard: a filter must never widen the audience past verified opt-ins.
    expect(mocks.subscriberFindMany).toHaveBeenCalledWith({
      where: {
        subscriptionStatus: 'active',
        consentStatus: 'verified',
        competitionId: 'comp1',
        source: 'portal',
      },
      select: { id: true },
    });
    expect(mocks.enqueue).toHaveBeenCalledWith(
      'campaign.send_email',
      expect.objectContaining({ recipientIds: ['sub-a', 'sub-b'] }),
    );
  });

  it('falls back to the consent filter when recipientIds are corrupt but the filter is valid', async () => {
    mocks.findUnique.mockResolvedValue(
      campaignRow({ recipientIds: '{not-json', recipientFilter: JSON.stringify({ competitionId: 'comp1' }) }),
    );
    mocks.subscriberFindMany.mockResolvedValue([{ id: 'sub-a' }]);

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.recipientCount).toBe(1);
    expect(mocks.subscriberFindMany).toHaveBeenCalledWith({
      where: { subscriptionStatus: 'active', consentStatus: 'verified', competitionId: 'comp1' },
      select: { id: true },
    });
    expect(mocks.enqueue).toHaveBeenCalledWith(
      'campaign.send_email',
      expect.objectContaining({ recipientIds: ['sub-a'] }),
    );
  });

  it('fails closed on an unparseable stored filter instead of blasting all verified subscribers', async () => {
    // Previously a corrupt filter was silently ignored, widening the audience
    // to every active+verified subscriber. It must now refuse.
    mocks.findUnique.mockResolvedValue(
      campaignRow({ recipientIds: '{not-json', recipientFilter: '{also-bad' }),
    );

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('INVALID_RECIPIENT_FILTER');
    expect(mocks.subscriberFindMany).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });

  it('maps enqueue failures to a 500 without leaking internals', async () => {
    mocks.findUnique.mockResolvedValue(
      campaignRow({ recipientIds: JSON.stringify(['sub-1']) }),
    );
    mocks.enqueue.mockRejectedValue(new Error('queue down'));

    const res = await POST(makeRequest('c1'), routeCtx('c1'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('CAMPAIGN_SEND_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
