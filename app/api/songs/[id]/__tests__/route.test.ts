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
    song: { findUnique: mocks.findUnique },
    $transaction: mocks.transaction,
  },
}));
vi.mock('@/lib/storage', () => ({
  storage: { deleteByKey: mocks.deleteByKey, deleteFile: mocks.deleteFile },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { DELETE } from '../route';

const ENDPOINT = 'http://localhost:3000/api/songs/song1';
const routeCtx = { params: Promise.resolve({ id: 'song1' }) };

describe('DELETE /api/songs/[id] (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.deleteByKey.mockResolvedValue(undefined);
    mocks.deleteFile.mockResolvedValue(undefined);
    mocks.txDelete.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ song: { delete: mocks.txDelete } }),
    );
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

    expect(res.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown song', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('deletes both audio and cover objects by key, then the row (204)', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'song1',
      file_key: 'audio/track.mp3',
      file_url: 'https://media/track.mp3',
      cover_key: 'covers/track.webp',
      cover_url: 'https://media/cover.png',
    });

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(mocks.deleteByKey).toHaveBeenCalledTimes(2);
    expect(mocks.deleteByKey).toHaveBeenCalledWith('audio/track.mp3');
    expect(mocks.deleteByKey).toHaveBeenCalledWith('covers/track.webp');
    expect(mocks.deleteFile).not.toHaveBeenCalled();
    expect(mocks.txDelete).toHaveBeenCalledWith({ where: { id: 'song1' } });
  });

  it('falls back to URL deletion when object keys are missing', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'song1',
      file_key: null,
      file_url: 'https://media/track.mp3',
      cover_key: null,
      cover_url: 'https://media/cover.png',
    });

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);

    expect(res.status).toBe(204);
    expect(mocks.deleteByKey).not.toHaveBeenCalled();
    expect(mocks.deleteFile).toHaveBeenCalledWith('https://media/track.mp3');
    expect(mocks.deleteFile).toHaveBeenCalledWith('https://media/cover.png');
  });

  it('maps P2025 (row vanished mid-delete) to 404', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'song1', file_key: 'k', file_url: 'u', cover_key: 'ck', cover_url: 'cu',
    });
    mocks.txDelete.mockRejectedValue(Object.assign(new Error('gone'), { code: 'P2025' }));

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
  });

  it('maps other failures to a 500 without leaking internals', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'song1', file_key: 'k', file_url: 'u', cover_key: 'ck', cover_url: 'cu',
    });
    mocks.deleteByKey.mockRejectedValue(new Error('s3 unavailable'));

    const res = await DELETE(new NextRequest(ENDPOINT, { method: 'DELETE' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('SONG_DELETE_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
