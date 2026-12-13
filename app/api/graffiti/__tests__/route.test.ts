import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  notifyAdminModeration: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  uploadFile: vi.fn(),
  optimizeImage: vi.fn(),
  scanBuffer: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    graffitiSubmission: {
      findMany: mocks.findMany,
      count: mocks.count,
      create: mocks.create,
      update: mocks.update,
    },
  },
}));
vi.mock('@/lib/storage', () => ({ storage: { uploadFile: mocks.uploadFile } }));
vi.mock('@/lib/imageOptimizer', () => ({ optimizeImage: mocks.optimizeImage }));
vi.mock('@/lib/uploadScanner', () => ({ scanBuffer: mocks.scanBuffer }));
vi.mock('@/lib/moderation', () => ({ notifyAdminModeration: mocks.notifyAdminModeration }));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET, PATCH, POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/graffiti';

describe('/api/graffiti', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(null);
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.getClientIp.mockReturnValue('203.0.113.7');
    // Fire-and-forget moderation notify is chained with .catch — must return a promise.
    mocks.notifyAdminModeration.mockResolvedValue(undefined);
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(0);
    mocks.create.mockResolvedValue({ id: 'g1' });
    mocks.update.mockResolvedValue({ id: 'g1', approved: true });
  });

  describe('GET', () => {
    it('returns a paginated list for admins', async () => {
      mocks.auth.mockResolvedValue({ user: { role: 'ADMIN' } });
      mocks.findMany.mockResolvedValue([{ id: 'g1' }, { id: 'g2' }]);
      mocks.count.mockResolvedValue(2);

      const res = await GET(new NextRequest(`${ENDPOINT}?page=3&limit=2`));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.items).toHaveLength(2);
      expect(body.data.pagination).toEqual({ page: 3, limit: 2, total: 2, pages: 1 });
      expect(mocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 4, take: 2 }),
      );
    });

    it('serves only currently-approved graffiti to the public', async () => {
      const res = await GET(new NextRequest(ENDPOINT));
      const body = await res.json();

      expect(res.status).toBe(200);
      const where = mocks.findMany.mock.calls[0]![0].where;
      expect(where).toMatchObject({ approved: true });
      expect(where.OR).toEqual([
        { display_until: null },
        { display_until: { gte: expect.any(Date) } },
      ]);
      expect(mocks.findMany.mock.calls[0]![0].take).toBe(10);
      expect(body.data).toEqual([]);
    });
  });

  describe('POST', () => {
    it('rate limits uploads per IP (429)', async () => {
      mocks.checkRateLimit.mockResolvedValue({ allowed: false });

      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: 'x' }));

      expect(res.status).toBe(429);
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.checkRateLimit).toHaveBeenCalledWith({
        key: 'graffiti:203.0.113.7',
        max: 3,
        periodSeconds: 60,
      });
    });

    it('accepts admin JSON submissions without re-uploading the file', async () => {
      mocks.auth.mockResolvedValue({ user: { role: 'ADMIN' } });

      const req = new NextRequest(ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ imageUrl: 'https://media/g.png', imageKey: 'graffiti/g', artistName: 'Vandal' }),
        headers: { 'content-type': 'application/json' },
      });
      const res = await POST(req);
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.data.id).toBe('g1');
      expect(mocks.create).toHaveBeenCalledWith({
        data: { image_url: 'https://media/g.png', image_key: 'graffiti/g', artist_name: 'Vandal' },
      });
      expect(mocks.scanBuffer).not.toHaveBeenCalled();
      expect(mocks.notifyAdminModeration).toHaveBeenCalledWith({
        submissionType: 'graffiti',
        submissionId: 'g1',
        submittedBy: 'Vandal',
      });
    });

    it('rejects non-admin JSON submissions (401)', async () => {
      const res = await POST(
        new NextRequest(ENDPOINT, {
          method: 'POST',
          body: JSON.stringify({ imageUrl: 'https://x', artistName: 'a' }),
          headers: { 'content-type': 'application/json' },
        }),
      );

      expect(res.status).toBe(401);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('scans, optimizes, stores, and records scan results for public form uploads', async () => {
      mocks.scanBuffer.mockResolvedValue({ clean: true });
      mocks.optimizeImage.mockResolvedValue({ buffer: new Uint8Array([1]), format: 'webp', width: 10, height: 10 });
      mocks.uploadFile.mockResolvedValue({ url: 'https://media/g.webp', key: 'graffiti/g.webp' });

      const form = new FormData();
      form.set('image', new File([new Uint8Array(10)], 'art.png', { type: 'image/png' }));
      form.set('artistName', '  Sprayer  ');

      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.data.id).toBe('g1');
      expect(mocks.create).toHaveBeenCalledWith({
        data: {
          image_url: 'https://media/g.webp',
          image_key: 'graffiti/g.webp',
          artist_name: 'Sprayer',
          scan_clean: true,
          scan_result: null,
        },
      });
      expect(mocks.uploadFile).toHaveBeenCalledWith(expect.any(Uint8Array), 'graffiti', 'webp');
    });

    it('rejects files that fail the malware scan before any upload (400)', async () => {
      mocks.scanBuffer.mockResolvedValue({ clean: false, reason: 'signature match' });

      const form = new FormData();
      form.set('image', new File([new Uint8Array(10)], 'art.png', { type: 'image/png' }));
      form.set('artistName', 'Sprayer');

      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('IMAGE_REJECTED');
      expect(mocks.optimizeImage).not.toHaveBeenCalled();
      expect(mocks.uploadFile).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('enforces the format allowlist and 5MB cap (400)', async () => {
      const form = new FormData();
      form.set('image', new File([new Uint8Array(10)], 'art.gif', { type: 'image/gif' }));
      form.set('artistName', 'Sprayer');
      const res = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: form }));
      expect(res.status).toBe(400);
      expect((await res.json()).error?.code).toBe('INVALID_IMAGE_FORMAT');

      const big = new FormData();
      big.set('image', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
      big.set('artistName', 'Sprayer');
      const res2 = await POST(new NextRequest(ENDPOINT, { method: 'POST', body: big }));
      expect(res2.status).toBe(400);
      expect((await res2.json()).error?.code).toBe('IMAGE_TOO_LARGE');
      expect(mocks.create).not.toHaveBeenCalled();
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

    it('applies approval and clears display_until with null', async () => {
      await PATCH(
        new NextRequest(ENDPOINT, {
          method: 'PATCH',
          body: JSON.stringify({ id: 'c123456789', approved: true, display_until: null }),
        }),
      );

      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 'c123456789' },
        data: { approved: true, display_until: null },
      });
    });

    it('rejects invalid payloads (400)', async () => {
      const res = await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ id: 'not-a-cuid', approved: true }) }),
      );
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('VALIDATION_ERROR');
      expect(mocks.update).not.toHaveBeenCalled();
    });
  });
});
