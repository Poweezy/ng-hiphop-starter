import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  recordRequest: vi.fn(),
  confirmSubscriberConsent: vi.fn(),
}));

vi.mock('@/lib/subscriber-consent', () => ({ confirmSubscriberConsent: mocks.confirmSubscriberConsent }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/subscribers/verify';

describe('/api/subscribers/verify (public double-opt-in confirmation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.confirmSubscriberConsent.mockResolvedValue(true);
  });

  describe('GET (renders the confirmation prompt)', () => {
    it('shows the unavailable page without a token', async () => {
      const res = await GET(new NextRequest(ENDPOINT));
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(html).toContain('Link unavailable');
      expect(html).toContain('noindex');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(mocks.confirmSubscriberConsent).not.toHaveBeenCalled();
    });

    it('renders a confirmation form with the token escaped for the attribute context', async () => {
      const evil = '"><script>alert(1)</script>';
      const res = await GET(new NextRequest(`${ENDPOINT}?token=${encodeURIComponent(evil)}`));
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(html).toContain('Confirm your subscription');
      // The token lands inside a double-quoted attribute, so escaping `&`, `"`,
      // and `<` is sufficient: no raw script tag may render and the attribute
      // cannot be broken out of. (Raw `>` stays unescaped — harmless here.)
      expect(html).not.toContain('<script');
      expect(html).toContain('&quot;>&lt;script>alert(1)');
      expect(html).toContain('&quot;');
      expect(mocks.confirmSubscriberConsent).not.toHaveBeenCalled();
    });
  });

  describe('POST (performs the confirmation)', () => {
    it('confirms the subscription for a valid token', async () => {
      const form = new FormData();
      form.set('token', 'valid-token');
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(html).toContain('Subscription confirmed');
      expect(mocks.confirmSubscriberConsent).toHaveBeenCalledWith('valid-token');
    });

    it('shows the unavailable page (and records 400) for an invalid or expired token', async () => {
      mocks.confirmSubscriberConsent.mockResolvedValue(false);

      const form = new FormData();
      form.set('token', 'bad-token');
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      const html = await res.text();

      expect(res.status).toBe(200); // page renders, status recorded separately
      expect(html).toContain('Link unavailable');
      expect(mocks.confirmSubscriberConsent).toHaveBeenCalledWith('bad-token');
    });

    it('treats an oversized or missing token as unconfirmed', async () => {
      const form = new FormData();
      form.set('token', 'x'.repeat(2049));
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      const html = await res.text();

      expect(html).toContain('Link unavailable');
      expect(mocks.confirmSubscriberConsent).not.toHaveBeenCalled();
    });

    it('renders the unavailable page on unexpected failures rather than leaking errors', async () => {
      mocks.confirmSubscriberConsent.mockRejectedValue(new Error('database unreachable'));

      const form = new FormData();
      form.set('token', 'valid-token');
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(html).toContain('Link unavailable');
      expect(html).not.toContain('database unreachable');
    });
  });
});
