import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  uploadFile: vi.fn(),
  optimizeImage: vi.fn(),
  scanBuffer: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/lib/storage', () => ({
  storage: {
    uploadFile: mocks.uploadFile,
  },
}));
vi.mock('@/lib/imageOptimizer', () => ({
  optimizeImage: mocks.optimizeImage,
}));
vi.mock('@/lib/uploadScanner', () => ({
  scanBuffer: mocks.scanBuffer,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/uploads/optimize';

function multipartRequest(file?: File, folder?: string) {
  const form = new FormData();
  if (file) form.set('image', file);
  if (folder) form.set('folder', folder);
  return new NextRequest(ENDPOINT, { method: 'POST', body: form });
}

function imageFile(type = 'image/png', sizeBytes = 1024) {
  return new File([new Uint8Array(sizeBytes)], 'cover.png', { type });
}

describe('POST /api/uploads/optimize (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.scanBuffer.mockResolvedValue({ clean: true });
    mocks.optimizeImage.mockResolvedValue({
      buffer: new Uint8Array([9, 9, 9]),
      format: 'webp',
      width: 1000,
      height: 800,
    });
    mocks.uploadFile.mockResolvedValue('https://media.example.com/uploads/cover.webp');
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null });

    const res = await POST(multipartRequest(imageFile()));

    expect(res.status).toBe(401);
    expect(mocks.optimizeImage).not.toHaveBeenCalled();
  });

  it('rejects non-multipart requests (400)', async () => {
    const res = await POST(
      new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify({}) }),
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('INVALID_CONTENT_TYPE');
  });

  it('requires an image field (400)', async () => {
    const res = await POST(multipartRequest(undefined, 'uploads'));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('MISSING_FILE');
  });

  it('only allows JPG/PNG/WEBP (400 otherwise)', async () => {
    const res = await POST(multipartRequest(imageFile('image/gif')));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('INVALID_IMAGE_FORMAT');
    expect(mocks.scanBuffer).not.toHaveBeenCalled();
  });

  it('rejects images over 5MB before scanning (400)', async () => {
    const res = await POST(multipartRequest(imageFile('image/png', 5 * 1024 * 1024 + 1)));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('IMAGE_TOO_LARGE');
    expect(mocks.scanBuffer).not.toHaveBeenCalled();
  });

  it('rejects files that fail the malware scan (400)', async () => {
    mocks.scanBuffer.mockResolvedValue({ clean: false, reason: 'signature match' });

    const res = await POST(multipartRequest(imageFile()));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('FILE_REJECTED');
    expect(body.error?.message).toContain('signature match');
    // Rejected content must never reach optimization or storage.
    expect(mocks.optimizeImage).not.toHaveBeenCalled();
    expect(mocks.uploadFile).not.toHaveBeenCalled();
  });

  it('scans, optimizes, stores, and returns the public URL with dimensions', async () => {
    const file = imageFile('image/jpeg');
    const res = await POST(multipartRequest(file, 'uploads'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      url: 'https://media.example.com/uploads/cover.webp',
      width: 1000,
      height: 800,
    });

    expect(mocks.scanBuffer).toHaveBeenCalledTimes(1);
    expect(mocks.optimizeImage).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      expect.objectContaining({ maxWidth: 2000, maxHeight: 2000, quality: 80, format: 'webp' }),
    );
    expect(mocks.uploadFile).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'uploads',
      'webp',
    );
  });

  it('maps optimization failures to a 500 without leaking internals', async () => {
    mocks.optimizeImage.mockRejectedValue(new Error('sharp failed'));

    const res = await POST(multipartRequest(imageFile()));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('IMAGE_OPTIMIZATION_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
