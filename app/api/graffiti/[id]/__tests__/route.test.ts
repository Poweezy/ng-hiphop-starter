import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  transaction: vi.fn(),
  txDelete: vi.fn(),
  deleteByKey: vi.fn(),
  deleteFile: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    graffitiSubmission: { findUnique: mocks.findUnique },
    $transaction: mocks.transaction,
  },
}));
vi.mock('@/lib/storage', () => ({
  storage: { deleteByKey: mocks.deleteByKey, deleteFile: mocks.deleteFile },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE } from '../route';

function makeRequest(id: string) {
  return new NextRequest(`http://localhost:3000/api/graffiti/${id}`, { method: 'DELETE' });
}

const routeCtx = (id: string) => ({ params: Promise.resolve({ id }) });

describe('DELETE /api/graffiti/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.deleteByKey.mockResolvedValue(undefined);
    mocks.deleteFile.mockResolvedValue(undefined);
    mocks.txDelete.mockResolvedValue({});
    // Transaction form: callback receives a tx client with the model delegates.
    mocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ graffitiSubmission: { delete: mocks.txDelete } }),
    );
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await DELETE(makeRequest('g1'), routeCtx('g1'));

    expect(res.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('returns 404 when the graffiti does not exist', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeRequest('missing'), routeCtx('missing'));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('deletes the stored object by key and the row in one transaction (204)', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'g1', image_key: 'graffiti/g.webp', image_url: 'https://media/g.webp' });

    const res = await DELETE(makeRequest('g1'), routeCtx('g1'));

    expect(res.status).toBe(204);
    expect(mocks.deleteByKey).toHaveBeenCalledWith('graffiti/g.webp');
    expect(mocks.deleteFile).not.toHaveBeenCalled();
    expect(mocks.txDelete).toHaveBeenCalledWith({ where: { id: 'g1' } });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('falls back to URL-based deletion when no object key exists', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'g1', image_key: null, image_url: 'https://media/legacy.png' });

    const res = await DELETE(makeRequest('g1'), routeCtx('g1'));

    expect(res.status).toBe(204);
    expect(mocks.deleteFile).toHaveBeenCalledWith('https://media/legacy.png');
    expect(mocks.deleteByKey).not.toHaveBeenCalled();
  });

  it('maps P2025 (row vanished mid-delete) to 404', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'g1', image_key: 'k', image_url: 'u' });
    const p2025 = Object.assign(new Error('Record to delete does not exist'), { code: 'P2025' });
    mocks.txDelete.mockRejectedValue(p2025);

    const res = await DELETE(makeRequest('g1'), routeCtx('g1'));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
  });

  it('maps other failures to a 500 without leaking internals', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'g1', image_key: 'k', image_url: 'u' });
    mocks.deleteByKey.mockRejectedValue(new Error('s3 unavailable'));

    const res = await DELETE(makeRequest('g1'), routeCtx('g1'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('GRAFFITI_DELETE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
