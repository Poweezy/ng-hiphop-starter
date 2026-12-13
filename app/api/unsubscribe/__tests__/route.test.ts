import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  recordRequest: vi.fn(),
  verifyUnsubscribeToken: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/lib/email/unsubscribe', () => ({ verifyUnsubscribeToken: mocks.verifyUnsubscribeToken }));
vi.mock('@/app/db', () => ({
  prisma: {
    subscriber: { findUnique: mocks.findUnique, update: mocks.update },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET } from '../route';

const ENDPOINT = 'http://localhost:3000/api/unsubscribe';

function makeRequest(token?: string) {
  const url = token ? `${ENDPOINT}?token=${encodeURIComponent(token)}` : ENDPOINT;
  return new NextRequest(url);
}

describe('GET /api/unsubscribe (public, token-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUnsubscribeToken.mockReturnValue('s1');
    mocks.findUnique.mockResolvedValue({
      id: 's1',
      subscriptionStatus: 'active',
      consentStatus: 'verified',
    });
    mocks.update.mockResolvedValue({});
  });

  it('asks for the email link when the token is missing', async () => {
    const res = await GET(makeRequest());
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain('Invalid link');
    expect(html).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(mocks.verifyUnsubscribeToken).not.toHaveBeenCalled();
  });

  it('shows the expired page for an invalid or expired token', async () => {
    mocks.verifyUnsubscribeToken.mockReturnValue(null);

    const res = await GET(makeRequest('bad-token'));
    const html = await res.text();

    expect(html).toContain('Link expired');
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('withdraws consent and unsubscribes an active subscriber', async () => {
    const res = await GET(makeRequest('valid-token'));
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain('unsubscribed');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({
        subscriptionStatus: 'unsubscribed',
        consentStatus: 'withdrawn',
        unsubscribedAt: expect.any(Date),
        consentTimestamp: expect.any(Date),
      }),
    });
  });

  it('is idempotent — an already-unsubscribed address is not updated again', async () => {
    mocks.findUnique.mockResolvedValue({ id: 's1', subscriptionStatus: 'unsubscribed' });

    const res = await GET(makeRequest('valid-token'));
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(html).toContain('unsubscribed');
  });

  it('never reveals whether an address exists — unknown ids get a neutral page', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await GET(makeRequest('valid-token'));
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(html).toContain('not on our list');
  });

  it('renders a safe error page on unexpected failures', async () => {
    mocks.update.mockRejectedValue(new Error('database unreachable'));

    const res = await GET(makeRequest('valid-token'));
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain('Something went wrong');
    expect(html).not.toContain('database unreachable');
  });
});
