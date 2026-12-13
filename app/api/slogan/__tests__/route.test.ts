import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  upsert: vi.fn(),
  extractIdempotencyKey: vi.fn(),
  getCachedIdempotentResponse: vi.fn(),
  withIdempotency: vi.fn(),
}));

vi.mock('@/app/db', () => ({
  prisma: {
    slogan: { findUnique: mocks.findUnique, upsert: mocks.upsert },
  },
}));
vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/idempotency', () => ({
  extractIdempotencyKey: mocks.extractIdempotencyKey,
  getCachedIdempotentResponse: mocks.getCachedIdempotentResponse,
  withIdempotency: mocks.withIdempotency,
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/slogan';

function postRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(ENDPOINT, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('/api/slogan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue({ id: 1, text: 'Real recognize real' });
    mocks.upsert.mockResolvedValue({ id: 1, text: 'Nerd Gauge to the world' });
    mocks.extractIdempotencyKey.mockReturnValue(null);
    mocks.getCachedIdempotentResponse.mockReturnValue(null);
    mocks.withIdempotency.mockImplementation(
      async (_key: string, update: () => Promise<{ response: unknown; status: number }>) => update(),
    );
  });

  describe('GET (public)', () => {
    it('returns the current slogan', async () => {
      const res = await GET(new NextRequest(ENDPOINT));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.text).toBe('Real recognize real');
    });

    it('falls back to the default slogan when none is stored', async () => {
      mocks.findUnique.mockResolvedValue(null);

      const res = await GET(new NextRequest(ENDPOINT));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.text).toBeTruthy();
    });

    it('maps failures to a 500 without leaking internals', async () => {
      mocks.findUnique.mockRejectedValue(new Error('database unreachable'));

      const res = await GET(new NextRequest(ENDPOINT));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('SLOGAN_FETCH_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });

  describe('POST (admin-gated)', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null });

      const res = await POST(postRequest({ slogan: 'New slogan' }));

      expect(res.status).toBe(401);
      expect(mocks.upsert).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — empty or over-long slogans', async () => {
      for (const slogan of ['', 'x'.repeat(201)]) {
        const res = await POST(postRequest({ slogan }));
        expect(res.status).toBe(400);
      }
      expect(mocks.upsert).not.toHaveBeenCalled();
    });

    it('upserts the single slogan row', async () => {
      const res = await POST(postRequest({ slogan: 'Nerd Gauge to the world' }));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.text).toBe('Nerd Gauge to the world');
      expect(mocks.upsert).toHaveBeenCalledWith({
        where: { id: 1 },
        update: { text: 'Nerd Gauge to the world' },
        create: { id: 1, text: 'Nerd Gauge to the world' },
      });
    });

    it('replays cached idempotent responses with the standard envelope', async () => {
      mocks.extractIdempotencyKey.mockReturnValue('idem-1');
      mocks.getCachedIdempotentResponse.mockReturnValue({
        response: { message: 'Slogan updated', text: 'Old' },
        status: 200,
      });

      const res = await POST(postRequest({ slogan: 'Whatever' }, { 'x-idempotency-key': 'idem-1' }));
      const body = await res.json();

      // Replay must match the fresh-update envelope ({data: …}) — same fix as
      // the quotes route (the replay path previously returned a bare object).
      expect(res.status).toBe(200);
      expect(body.data.text).toBe('Old');
      expect(mocks.upsert).not.toHaveBeenCalled();
    });

    it('maps update failures to a 500 without leaking internals', async () => {
      mocks.upsert.mockRejectedValue(new Error('database unreachable'));

      const res = await POST(postRequest({ slogan: 'New slogan' }));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('SLOGAN_UPDATE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
