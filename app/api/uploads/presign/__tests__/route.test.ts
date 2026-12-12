import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  supportsPresign: vi.fn(),
  getPresignedUploadUrl: vi.fn(),
  deleteByKey: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/lib/storage', () => ({
  storage: {
    supportsPresign: mocks.supportsPresign,
    getPresignedUploadUrl: mocks.getPresignedUploadUrl,
    deleteByKey: mocks.deleteByKey,
  },
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { DELETE, POST } from '../route';

function postRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/uploads/presign', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

function deleteRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/uploads/presign', {
    method: 'DELETE',
    body: JSON.stringify(body),
  });
}

describe('/api/uploads/presign (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.supportsPresign.mockReturnValue(true);
    mocks.getPresignedUploadUrl.mockResolvedValue({ url: 'https://s3/signed', key: 'quarantine/abc' });
    mocks.deleteByKey.mockResolvedValue(undefined);
  });

  describe('POST', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null });

      const res = await POST(postRequest({ folder: 'quarantine', contentType: 'image/png' }));

      expect(res.status).toBe(401);
      expect(mocks.getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('rejects disallowed content types (400)', async () => {
      const res = await POST(postRequest({ folder: 'quarantine', contentType: 'application/pdf' }));
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error?.code).toBe('VALIDATION_ERROR');
      expect(mocks.getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('only permits the quarantine folder (400 otherwise)', async () => {
      const res = await POST(postRequest({ folder: 'uploads', contentType: 'image/png' }));

      expect(res.status).toBe(400);
      expect(mocks.getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('returns 501 when the storage provider cannot presign', async () => {
      mocks.supportsPresign.mockReturnValue(false);

      const res = await POST(postRequest({ folder: 'quarantine', contentType: 'image/png' }));
      const body = await res.json();

      expect(res.status).toBe(501);
      expect(body.error?.code).toBe('NOT_IMPLEMENTED');
      expect(mocks.getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('returns a presigned upload URL for allowed media types', async () => {
      const res = await POST(
        postRequest({ folder: 'quarantine', contentType: 'audio/mpeg', filename: 'track.mp3' }),
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data).toEqual({ url: 'https://s3/signed', key: 'quarantine/abc' });
      expect(mocks.getPresignedUploadUrl).toHaveBeenCalledWith('quarantine', 'audio/mpeg', 'track.mp3');
    });
  });

  describe('DELETE (quarantine cleanup)', () => {
    it('rejects unauthenticated callers', async () => {
      mocks.requireAdmin.mockResolvedValue({ session: null });

      const res = await DELETE(deleteRequest({ keys: ['quarantine/abc'] }));

      expect(res.status).toBe(401);
      expect(mocks.deleteByKey).not.toHaveBeenCalled();
    });

    it('rejects keys outside the quarantine prefix or malformed keys (400)', async () => {
      for (const keys of [['uploads/abc'], ['quarantine/../escape'], []]) {
        const res = await DELETE(deleteRequest({ keys }));
        expect(res.status).toBe(400);
      }
      expect(mocks.deleteByKey).not.toHaveBeenCalled();
    });

    it('deletes each requested key and returns 204', async () => {
      const res = await DELETE(deleteRequest({ keys: ['quarantine/a.png', 'quarantine/b.mp3'] }));

      expect(res.status).toBe(204);
      expect(mocks.deleteByKey).toHaveBeenCalledTimes(2);
      expect(mocks.deleteByKey).toHaveBeenNthCalledWith(1, 'quarantine/a.png');
      expect(mocks.deleteByKey).toHaveBeenNthCalledWith(2, 'quarantine/b.mp3');
    });

    it('maps deletion failures to a 500', async () => {
      mocks.deleteByKey.mockRejectedValue(new Error('s3 unavailable'));

      const res = await DELETE(deleteRequest({ keys: ['quarantine/a.png'] }));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error?.code).toBe('UPLOAD_CLEANUP_ERROR');
    });
  });
});
