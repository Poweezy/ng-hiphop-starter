import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    competitionPrize: { update: mocks.update, delete: mocks.remove },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE, PATCH } from '../route';

const ENDPOINT = 'http://localhost:3000/api/competitions/prizes/p1';
const routeCtx = { params: Promise.resolve({ prizeId: 'p1' }) };

describe('/api/competitions/prizes/[prizeId] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.update.mockResolvedValue({ id: 'p1', position: 2, name: 'Second place', cashAmount: '100.00' });
  });

  describe('PATCH', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ name: 'x' }) }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('rejects invalid payloads (400) — this PATCH is schema-validated like every other route', async () => {
      for (const body of [{ position: -3 }, { position: 'two' }, { name: '' }]) {
        const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify(body) }), routeCtx);
        const data = await res.json();
        expect(res.status).toBe(400);
        expect(data.error?.code).toBe('VALIDATION_ERROR');
      }
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('applies only provided fields and serializes cashAmount to a number', async () => {
      const res = await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ name: 'Second place', position: 2 }) }),
        routeCtx,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.cashAmount).toBe(100);
      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { name: 'Second place', position: 2 },
      });
    });

    it('drops an explicit null cashAmount (Prisma undefined passthrough)', async () => {
      await PATCH(
        new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ cashAmount: null }) }),
        routeCtx,
      );

      expect(mocks.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { cashAmount: undefined },
      });
    });

    it('maps update failures to a 500 without leaking internals', async () => {
      mocks.update.mockRejectedValue(new Error('record not found'));

      const res = await PATCH(new NextRequest(ENDPOINT, { method: 'PATCH', body: JSON.stringify({ name: 'x' }) }), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('PRIZE_UPDATE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });

  describe('DELETE', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

      expect(res.status).toBe(401);
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('deletes and returns a true 204 with an empty body', async () => {
      mocks.remove.mockResolvedValue({ id: 'p1' });

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

      expect(res.status).toBe(204);
      expect(await res.text()).toBe('');
      expect(mocks.remove).toHaveBeenCalledWith({ where: { id: 'p1' } });
    });

    it('maps deletion failures to a 500 without leaking internals', async () => {
      mocks.remove.mockRejectedValue(new Error('restrict violation'));

      const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('PRIZE_DELETE_ERROR');
      expect(body.error?.message).toBe('Server error');
    });
  });
});
