import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  requestSubscriberConsent: vi.fn(),
  analyticsUpsert: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock('@/app/db', () => ({
  prisma: {
    lyricCompetition: { findUnique: mocks.findUnique },
    competitionAnalytics: { upsert: mocks.analyticsUpsert },
  },
}));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/subscriber-consent', () => ({ requestSubscriberConsent: mocks.requestSubscriberConsent }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/subscribe';

const validSubscription = {
  competitionId: 'c123456789',
  email: 'fan@example.com',
  name: 'Fan One',
  source: 'Best Lyrics Portal',
  consentGiven: true,
};

function makeRequest(body: unknown) {
  return new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(body) });
}

describe('POST /api/competitions/subscribe (public, rate-limited)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIp.mockReturnValue('198.51.100.8');
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.findUnique.mockResolvedValue({ id: 'comp1', title: 'December Cypher' });
    mocks.requestSubscriberConsent.mockResolvedValue({ created: true });
    mocks.analyticsUpsert.mockResolvedValue({});
  });

  it('rate limits per IP (429, 3/min)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });

    const res = await POST(makeRequest(validSubscription));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.error?.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mocks.requestSubscriberConsent).not.toHaveBeenCalled();
    expect(mocks.checkRateLimit).toHaveBeenCalledWith({
      key: 'subscribe:198.51.100.8',
      max: 3,
      periodSeconds: 60,
    });
  });

  it('rejects payloads without explicit consent (400)', async () => {
    const res = await POST(makeRequest({ ...validSubscription, consentGiven: false }));
    expect(res.status).toBe(400);

    const res2 = await POST(makeRequest({ ...validSubscription, consentGiven: undefined }));
    expect(res2.status).toBe(400);
    expect(mocks.requestSubscriberConsent).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown competition without touching consent', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await POST(makeRequest(validSubscription));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(mocks.requestSubscriberConsent).not.toHaveBeenCalled();
  });

  it('starts the double-opt-in flow and answers with a non-enumerable 202', async () => {
    const res = await POST(makeRequest(validSubscription));
    const body = await res.json();

    expect(res.status).toBe(202);
    expect(body.data.message).toMatch(/email with next steps/);
    // The response must not reveal whether the address was newly subscribed.
    expect(JSON.stringify(body)).not.toContain('created');
    expect(mocks.requestSubscriberConsent).toHaveBeenCalledWith({
      competitionId: 'c123456789',
      email: 'fan@example.com',
      name: 'Fan One',
      source: 'Best Lyrics Portal',
    });
  });

  it('increments subscriber analytics only when a new subscriber was created', async () => {
    await POST(makeRequest(validSubscription));
    expect(mocks.analyticsUpsert).toHaveBeenCalledTimes(1);
    expect(mocks.analyticsUpsert).toHaveBeenCalledWith({
      where: { competitionId: 'c123456789' },
      update: { subscribersGenerated: { increment: 1 } },
      create: { competitionId: 'c123456789', subscribersGenerated: 1 },
    });

    mocks.requestSubscriberConsent.mockResolvedValue({ created: false });
    await POST(makeRequest(validSubscription));
    // No second increment for an existing (re-consenting) subscriber.
    expect(mocks.analyticsUpsert).toHaveBeenCalledTimes(1);
  });

  it('maps consent-flow failures to a 500 without leaking internals', async () => {
    mocks.requestSubscriberConsent.mockRejectedValue(new Error('sendgrid down'));

    const res = await POST(makeRequest(validSubscription));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('SUBSCRIBE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
