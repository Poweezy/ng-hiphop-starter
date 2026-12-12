import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  processQueue: vi.fn(),
  recoverStaleJobs: vi.fn(),
  getQueueStats: vi.fn(),
  recordRequest: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/lib/queue', () => ({
  processQueue: mocks.processQueue,
  recoverStaleJobs: mocks.recoverStaleJobs,
  getQueueStats: mocks.getQueueStats,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { GET, POST } from '../route';

function makeRequest(method: 'GET' | 'POST', headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost:3000/api/queue/drain', { method, headers });
}

const SECRET = 'test-cron-secret';

describe('/api/queue/drain authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CRON_SECRET', SECRET);
    mocks.requireAdmin.mockResolvedValue({ session: null });
    mocks.processQueue.mockResolvedValue(undefined);
    mocks.recoverStaleJobs.mockResolvedValue(0);
    mocks.getQueueStats.mockResolvedValue({
      pending: 0,
      processing: 0,
      deadLetter: 0,
      completed: 0,
      oldestPendingAgeSeconds: 0,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('authorizes GET with the scheduler bearer secret (Vercel cron path)', async () => {
    const res = await GET(makeRequest('GET', { authorization: `Bearer ${SECRET}` }));

    expect(res.status).toBe(200);
    expect((await res.json()).data.message).toBe('Queue drained');
    expect(mocks.recoverStaleJobs).toHaveBeenCalledTimes(1);
    expect(mocks.processQueue).toHaveBeenCalledTimes(1);
  });

  it('rejects GET with a wrong bearer secret without touching the queue', async () => {
    const res = await GET(makeRequest('GET', { authorization: 'Bearer wrong-secret' }));

    expect(res.status).toBe(401);
    expect(mocks.processQueue).not.toHaveBeenCalled();
    expect(mocks.recoverStaleJobs).not.toHaveBeenCalled();
  });

  it('fails closed on the secret path when CRON_SECRET is unset', async () => {
    vi.stubEnv('CRON_SECRET', '');

    const res = await GET(makeRequest('GET', { authorization: `Bearer ${SECRET}` }));

    expect(res.status).toBe(401);
    expect(mocks.processQueue).not.toHaveBeenCalled();
  });

  it('authorizes POST with an admin session (interactive drain)', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: { user: { role: 'ADMIN', id: 'u1' } } });

    const res = await POST(makeRequest('POST'));

    expect(res.status).toBe(200);
    expect(mocks.processQueue).toHaveBeenCalledTimes(1);
  });

  it('also accepts the scheduler bearer secret on POST (curl without cookies)', async () => {
    const res = await POST(makeRequest('POST', { authorization: `Bearer ${SECRET}` }));

    expect(res.status).toBe(200);
    expect(mocks.processQueue).toHaveBeenCalledTimes(1);
  });

  it('rejects anonymous requests without any credential', async () => {
    const res = await POST(makeRequest('POST'));

    expect(res.status).toBe(401);
    expect(mocks.processQueue).not.toHaveBeenCalled();
  });

  it('returns a 500 JSON error when the drain fails', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: { user: { role: 'ADMIN' } } });
    mocks.processQueue.mockRejectedValue(new Error('db down'));

    const res = await POST(makeRequest('POST'));

    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe('DRAIN_ERROR');
  });

  it('reports durable queue stats after a successful drain', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: { user: { role: 'ADMIN' } } });
    mocks.getQueueStats.mockResolvedValue({
      pending: 2,
      processing: 1,
      deadLetter: 3,
      completed: 40,
      oldestPendingAgeSeconds: 95,
    });

    const res = await GET(makeRequest('GET', { authorization: `Bearer ${SECRET}` }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.stats).toEqual({
      pending: 2,
      processing: 1,
      deadLetter: 3,
      completed: 40,
      oldestPendingAgeSeconds: 95,
    });
    expect(mocks.getQueueStats).toHaveBeenCalledTimes(1);
  });
});
