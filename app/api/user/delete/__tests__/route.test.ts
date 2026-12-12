import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  recordRequest: vi.fn(),
  checkUserRateLimit: vi.fn(),
  userFindUnique: vi.fn(),
  transaction: vi.fn(),
  quoteDeleteMany: vi.fn(),
  graffitiDeleteMany: vi.fn(),
  subscriberDeleteMany: vi.fn(),
  lyricUpdateMany: vi.fn(),
  userDelete: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  auth: mocks.auth,
}));
vi.mock('@/app/db', () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique, delete: mocks.userDelete },
    $transaction: mocks.transaction,
    quoteSubmission: { deleteMany: mocks.quoteDeleteMany },
    graffitiSubmission: { deleteMany: mocks.graffitiDeleteMany },
    subscriber: { deleteMany: mocks.subscriberDeleteMany },
    lyricSubmission: { updateMany: mocks.lyricUpdateMany },
  },
}));
vi.mock('@/lib/ratelimit', () => ({
  checkUserRateLimit: mocks.checkUserRateLimit,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { DELETE } from '../route';

const EMAIL = 'fan@example.com';

function makeRequest() {
  return new NextRequest('http://localhost:3000/api/user/delete', { method: 'DELETE' });
}

describe('DELETE /api/user/delete (GDPR erasure, session-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { email: EMAIL } });
    mocks.checkUserRateLimit.mockResolvedValue({ allowed: true });
    mocks.userFindUnique.mockResolvedValue({ id: 'user-1', email: EMAIL });
    mocks.transaction.mockResolvedValue([]);
    mocks.quoteDeleteMany.mockResolvedValue({ count: 0 });
    mocks.graffitiDeleteMany.mockResolvedValue({ count: 0 });
    mocks.subscriberDeleteMany.mockResolvedValue({ count: 0 });
    mocks.lyricUpdateMany.mockResolvedValue({ count: 0 });
    mocks.userDelete.mockResolvedValue({});
  });

  it('rejects unauthenticated callers', async () => {
    mocks.auth.mockResolvedValue(null);

    const res = await DELETE(makeRequest());

    expect(res.status).toBe(401);
    expect(mocks.checkUserRateLimit).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('rate limits repeated deletion attempts (429)', async () => {
    mocks.checkUserRateLimit.mockResolvedValue({ allowed: false });

    const res = await DELETE(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.error?.code).toBe('RATE_LIMITED');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('returns 404 when the session user no longer exists', async () => {
    mocks.userFindUnique.mockResolvedValue(null);

    const res = await DELETE(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('USER_NOT_FOUND');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('erases owned data and anonymizes lyric submissions in one transaction', async () => {
    const res = await DELETE(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.message).toMatch(/deleted successfully/);

    expect(mocks.quoteDeleteMany).toHaveBeenCalledWith({ where: { submitted_by: EMAIL } });
    expect(mocks.graffitiDeleteMany).toHaveBeenCalledWith({ where: { artist_name: EMAIL } });
    expect(mocks.subscriberDeleteMany).toHaveBeenCalledWith({ where: { email: EMAIL } });

    // Winner→LyricSubmission is a required relation (onDelete: Restrict), so
    // GDPR erasure anonymizes instead of hard-deleting.
    expect(mocks.lyricUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: expect.objectContaining({
        artistAlias: 'Deleted User',
        lyrics: '[Removed at account holder request]',
        songTitle: null,
        audioUrl: null,
        socialLinks: null,
        ipAddress: null,
        userAgent: null,
        userId: null,
        deletedAt: expect.any(Date),
      }),
    });
    expect(mocks.userDelete).toHaveBeenCalledWith({ where: { id: 'user-1' } });

    // All five operations must commit atomically.
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.mock.calls[0]![0]).toHaveLength(5);
  });

  it('maps transaction failures to a 500 without leaking internals', async () => {
    mocks.transaction.mockRejectedValue(new Error('constraint violation'));

    const res = await DELETE(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('DELETION_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
