import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  recordRequest: vi.fn(),
  checkRateLimit: vi.fn(),
  userFindUnique: vi.fn(),
  quoteFindMany: vi.fn(),
  graffitiFindMany: vi.fn(),
  lyricFindMany: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  auth: mocks.auth,
}));
vi.mock('@/app/db', () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    quoteSubmission: { findMany: mocks.quoteFindMany },
    graffitiSubmission: { findMany: mocks.graffitiFindMany },
    lyricSubmission: { findMany: mocks.lyricFindMany },
  },
}));
vi.mock('@/lib/ratelimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { GET } from '../route';

const EMAIL = 'fan@example.com';

function makeRequest() {
  return new NextRequest('http://localhost:3000/api/user/export', { method: 'GET' });
}

describe('GET /api/user/export (GDPR Art. 15, session-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { email: EMAIL } });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.userFindUnique.mockResolvedValue({
      id: 'user-1',
      email: EMAIL,
      role: 'USER',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    mocks.quoteFindMany.mockResolvedValue([{ id: 'q1', quote_text: 'Bar' }]);
    mocks.graffitiFindMany.mockResolvedValue([]);
    mocks.lyricFindMany.mockResolvedValue([{ id: 'l1', lyrics: 'Verse' }]);
  });

  it('rejects unauthenticated callers', async () => {
    mocks.auth.mockResolvedValue(null);

    const res = await GET(makeRequest());

    expect(res.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it('rate limits per user to prevent bulk exfiltration (429)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.error?.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it('applies a per-user+IP rate limit key with a 10/60s budget', async () => {
    await GET(makeRequest());

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({ max: 10, periodSeconds: 60 }),
    );
    const call = mocks.checkRateLimit.mock.calls[0]![0] as { key: string };
    expect(call.key).toContain(`export:${EMAIL}`);
  });

  it('returns 404 when the session user no longer exists', async () => {
    mocks.userFindUnique.mockResolvedValue(null);

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('USER_NOT_FOUND');
  });

  it('exports the account plus all owned submissions (quotes, graffiti, lyrics)', async () => {
    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.account).toMatchObject({ id: 'user-1', email: EMAIL });
    expect(body.data.submissions.quotes).toHaveLength(1);
    expect(body.data.submissions.lyricSubmissions).toHaveLength(1);
    expect(body.data.exportedAt).toEqual(expect.any(String));

    // Quotes and graffiti are attributed by the session email…
    expect(mocks.quoteFindMany).toHaveBeenCalledWith({ where: { submitted_by: EMAIL } });
    expect(mocks.graffitiFindMany).toHaveBeenCalledWith({ where: { artist_name: EMAIL } });
    // …lyric submissions by userId, excluding anonymized (deleted) rows.
    expect(mocks.lyricFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', deletedAt: null },
      }),
    );
  });

  it('maps query failures to a 500 without leaking internals', async () => {
    mocks.quoteFindMany.mockRejectedValue(new Error('database unreachable'));

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('EXPORT_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
