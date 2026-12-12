import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/app/db', () => ({
  prisma: {
    emailCampaign: {
      findMany: mocks.findMany,
      count: mocks.count,
      create: mocks.create,
    },
  },
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { GET, POST } from '../route';

function makeRequest(method: 'GET' | 'POST', body?: unknown, query = '') {
  return new NextRequest(`http://localhost:3000/api/campaigns${query}`, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const validCampaign = {
  name: 'Launch blast',
  subject: 'New drop is live',
  body: 'Listen to the new single now.',
  scheduledAt: '2026-12-20T10:00:00.000Z',
  status: 'scheduled',
};

describe('/api/campaigns (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
  });

  describe('GET', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({
        session: null,
        error: { status: 401, message: 'Unauthorized' },
      });

      const res = await GET(makeRequest('GET'));
      const body = await res.json();

      expect(res.status).toBe(401);
      expect(body.error?.code).toBe('UNAUTHORIZED');
      expect(mocks.findMany).not.toHaveBeenCalled();
    });

    it('returns paginated campaigns with pagination metadata', async () => {
      mocks.findMany.mockResolvedValue([{ id: 'c1', name: 'Launch blast' }]);
      mocks.count.mockResolvedValue(1);

      const res = await GET(makeRequest('GET', undefined, '?page=2&limit=5'));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.campaigns).toHaveLength(1);
      expect(body.data.pagination).toEqual({ page: 2, limit: 5, total: 1, pages: 1 });
      expect(mocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 5, take: 5, orderBy: { createdAt: 'desc' } }),
      );
    });
  });

  describe('POST', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({
        session: null,
        error: { status: 401, message: 'Unauthorized' },
      });

      const res = await POST(makeRequest('POST', validCampaign));

      expect(res.status).toBe(401);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads with a validation error', async () => {
      const res = await POST(makeRequest('POST', { name: '', subject: 'x', body: 'y' }));
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('VALIDATION_ERROR');
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('creates the campaign with the session user as creator', async () => {
      mocks.create.mockResolvedValue({ id: 'c1', ...validCampaign });

      const res = await POST(makeRequest('POST', validCampaign));
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.data.id).toBe('c1');
      expect(mocks.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Launch blast',
          status: 'scheduled',
          createdBy: 'admin-1',
          scheduledAt: new Date('2026-12-20T10:00:00.000Z'),
        }),
      });
    });

    it('maps handler failures to a 500 without leaking internals', async () => {
      mocks.create.mockRejectedValue(new Error('database down'));

      const res = await POST(makeRequest('POST', validCampaign));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('INTERNAL_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
