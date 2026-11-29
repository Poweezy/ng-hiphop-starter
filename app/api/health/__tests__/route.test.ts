import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
}));

vi.mock('@/app/db', () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
  },
}));

import { GET } from '../route';

function makeRequest(query = '') {
  return new NextRequest(`http://localhost:3000/api/health${query}`);
}

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns ok without touching the database on the fast path', async () => {
    const res = await GET(makeRequest());

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.checks).toBeUndefined();
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it('reports the database check on a deep probe', async () => {
    mocks.queryRaw.mockResolvedValue([{ ok: 1 }]);

    const res = await GET(makeRequest('?deep=1'));

    expect(res.status).toBe(200);
    expect((await res.json()).checks.database).toBe('ok');
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
  });

  it('returns 503 degraded when the database check fails', async () => {
    mocks.queryRaw.mockRejectedValue(new Error('connection refused'));

    const res = await GET(makeRequest('?deep=1'));

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.checks.database).toBe('error');
  });
});
