import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    subscriber: { update: mocks.update },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE, PATCH } from '../route';

const ENDPOINT = 'http://localhost:3000/api/subscribers/s1';
const routeCtx = { params: Promise.resolve({ id: 's1' }) };

describe('/api/subscribers/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.update.mockResolvedValue({ id: 's1', subscriptionStatus: 'active' });
  });

  describe('PATCH', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ name: 'x' }) }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — unknown status or consent value', async () => {
      for (const payload of [{ subscriptionStatus: 'paused' }, { consentStatus: 'granted' }]) {
        const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify(payload) }), routeCtx);
        expect(res.status).toBe(400);
      }
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('updates status without touching consent timestamps', async () => {
      await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ subscriptionStatus: 'bounced' }) }), routeCtx);

      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { subscriptionStatus: 'bounced' },
      });
    });

    it('stamps consentTimestamp whenever consent status changes', async () => {
      await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ consentStatus: 'withdrawn' }) }), routeCtx);

      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { consentStatus: 'withdrawn', consentTimestamp: expect.any(Date) },
      });
    });
  });

  describe('DELETE', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('anonymizes instead of hard-deleting, preserving analytics history (204)', async () => {
      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

      expect(res.status).toBe(204);
      expect(await res.text()).toBe('');
      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: expect.objectContaining({
          subscriptionStatus: 'unsubscribed',
          email: 'deleted-s1@anonymized.local',
          name: null,
        }),
      });
    });

    it('maps update failures to a 500 without leaking internals', async () => {
      mocks.update.mockRejectedValue(new Error('record not found'));

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('SUBSCRIBER_DELETE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
