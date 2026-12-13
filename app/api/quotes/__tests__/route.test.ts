import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  notifyAdminModeration: vi.fn(),
  extractIdempotencyKey: vi.fn(),
  getCachedIdempotentResponse: vi.fn(),
  withIdempotency: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    quoteSubmission: {
      findFirst: mocks.findFirst,
      findMany: mocks.findMany,
      count: mocks.count,
      create: mocks.create,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
    $transaction: mocks.transaction,
  },
}));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/moderation', () => ({ notifyAdminModeration: mocks.notifyAdminModeration }));
vi.mock('@/lib/idempotency', () => ({
  extractIdempotencyKey: mocks.extractIdempotencyKey,
  getCachedIdempotentResponse: mocks.getCachedIdempotentResponse,
  withIdempotency: mocks.withIdempotency,
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, PATCH, POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/quotes';

function postRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(ENDPOINT, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('/api/quotes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(null);
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.getClientIp.mockReturnValue('203.0.113.9');
    mocks.notifyAdminModeration.mockResolvedValue(undefined);
    mocks.extractIdempotencyKey.mockReturnValue(null);
    mocks.getCachedIdempotentResponse.mockReturnValue(null);
    mocks.withIdempotency.mockImplementation(
      async (_key: string, create: () => Promise<{ response: unknown; status: number }>) => create(),
    );
    mocks.create.mockResolvedValue({ id: 'q1', quote_text: 'Bar', submitted_by: 'Emcee' });
    mocks.findFirst.mockResolvedValue(null);
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(0);
    mocks.update.mockResolvedValue({ id: 'q1' });
    mocks.updateMany.mockResolvedValue({ count: 0 });
    mocks.transaction.mockResolvedValue([]);
  });

  describe('GET', () => {
    it('returns a paginated list for admins', async () => {
      mocks.auth.mockResolvedValue({ user: { role: 'ADMIN' } });
      mocks.findMany.mockResolvedValue([{ id: 'q1' }]);
      mocks.count.mockResolvedValue(1);

      const res = await GET(new NextRequest(`${ENDPOINT}?page=2&limit=5`));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.quotes).toHaveLength(1);
      expect(body.data.pagination).toEqual({ page: 2, limit: 5, total: 1, pages: 1 });
      expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
    });

    it('serves only the currently-featured approved quote to the public', async () => {
      mocks.findFirst.mockResolvedValue({ id: 'q1', quote_text: 'Bar' });

      const res = await GET(new NextRequest(ENDPOINT));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.id).toBe('q1');
      const where = mocks.findFirst.mock.calls[0]![0].where;
      expect(where).toMatchObject({ approved: true, is_featured: true });
      expect(where.OR).toEqual([
        { display_until: null },
        { display_until: { gte: expect.any(Date) } },
      ]);
    });
  });

  describe('POST (public, rate-limited)', () => {
    it('rate limits submissions per IP (429)', async () => {
      mocks.checkRateLimit.mockResolvedValue({ allowed: false });

      const res = await POST(postRequest({ name: 'Emcee', quote: 'A fresh bar' }));

      expect(res.status).toBe(429);
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.checkRateLimit).toHaveBeenCalledWith({
        key: 'quotes:203.0.113.9',
        max: 3,
        periodSeconds: 60,
      });
    });

    it('replays a cached response for a repeated idempotency key with the standard envelope', async () => {
      mocks.extractIdempotencyKey.mockReturnValue('idem-1');
      mocks.getCachedIdempotentResponse.mockReturnValue({ response: { id: 'q0' }, status: 201 });

      const res = await POST(postRequest({ name: 'Emcee', quote: 'A fresh bar' }, { 'x-idempotency-key': 'idem-1' }));
      const body = await res.json();

      expect(res.status).toBe(201);
      // Replay must match the fresh-create envelope ({data: …}), not a bare row.
      expect(body.data.id).toBe('q0');
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('rejects invalid submissions (400) without logging the personal data (audit L2)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const submittedBy = 'Sneaky Log Prospector';
        const quote = 'hi'; // too short — forces the validation-failure log path
        const res = await POST(postRequest({ name: submittedBy, quote }));
        const body = await res.json();

        expect(res.status).toBe(400);
        expect(body.error?.code).toBe('VALIDATION_ERROR');
        expect(mocks.create).not.toHaveBeenCalled();

        const logged = consoleSpy.mock.calls.map((c) => c.join(' ')).join('\n');
        expect(logged).not.toContain(submittedBy);
        expect(logged).not.toContain(quote);
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('creates the quote and fires the moderation notification', async () => {
      const res = await POST(postRequest({ alias: 'Emcee', quote_text: 'My best bar yet here' }));
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.data.id).toBe('q1');
      // Accepts legacy field aliases (submitted_by/quote_text/message).
      expect(mocks.create).toHaveBeenCalledWith({
        data: { quote_text: 'My best bar yet here', submitted_by: 'Emcee' },
      });
      expect(mocks.notifyAdminModeration).toHaveBeenCalledWith({
        submissionType: 'quote',
        submissionId: 'q1',
        submittedBy: 'Emcee',
      });
    });

    it('routes creates through the idempotency wrapper when a key is present', async () => {
      mocks.extractIdempotencyKey.mockReturnValue('idem-2');

      const res = await POST(postRequest({ name: 'Emcee', quote: 'Another fresh bar' }));

      expect(res.status).toBe(201);
      expect(mocks.withIdempotency).toHaveBeenCalledTimes(1);
      expect(mocks.withIdempotency.mock.calls[0]![0]).toBe('idem-2');
    });

    it('still returns 201 when the moderation notification is enqueued without a created row id', async () => {
      mocks.create.mockResolvedValue({ unexpected: true });

      const res = await POST(postRequest({ name: 'Emcee', quote: 'A fresh bar' }));

      // Response shape without `id` must not crash the notification path.
      expect(res.status).toBe(201);
      expect(mocks.notifyAdminModeration).not.toHaveBeenCalled();
    });
  });

  describe('PATCH (admin moderation)', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ id: 'c123456789', approved: true }) }),
      );

      expect(res.status).toBe(401);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400)', async () => {
      const res = await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ id: 'nope', approved: true }) }),
      );
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('VALIDATION_ERROR');
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('featuring a quote unfeatures all others atomically', async () => {
      await PATCH(
        new NextRequest(ENDPOINT, {
          method: 'PATCH',
          body: JSON.stringify({ id: 'c123456789', is_featured: true }),
        }),
      );

      expect(mocks.transaction).toHaveBeenCalledTimes(1);
      expect(mocks.updateMany).toHaveBeenCalledWith({ data: { is_featured: false } });
      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 'c123456789' },
        data: { is_featured: true },
      });
    });

    it('applies approval without touching the featured transaction when not featuring', async () => {
      await PATCH(
        new NextRequest(ENDPOINT, {
          method: 'PATCH',
          body: JSON.stringify({ id: 'c123456789', approved: true, display_until: null }),
        }),
      );

      expect(mocks.transaction).not.toHaveBeenCalled();
      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 'c123456789' },
        data: { approved: true, display_until: null },
      });
    });
  });
});
