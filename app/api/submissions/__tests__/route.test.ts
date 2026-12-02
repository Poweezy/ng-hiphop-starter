import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  recordRequest: vi.fn(),
  prisma: {
    lyricCompetition: { findUnique: vi.fn() },
    competitionRule: { findUnique: vi.fn() },
    lyricSubmission: { count: vi.fn(), create: vi.fn() },
    competitionParticipant: { upsert: vi.fn() },
    competitionAnalytics: { upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('@/app/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/ratelimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/ip', () => ({ getClientIp: mocks.getClientIp }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const COMPETITION_ID = 'caaaaaaaaaaaaaaaaaaaaaaaa';
const VALID_BODY = {
  competitionId: COMPETITION_ID,
  artistAlias: 'Test MC',
  lyrics: 'This is a valid lyric verse.',
  songTitle: 'Test Song',
  copyrightAccepted: true,
};

const createdSubmission = {
  id: 'sub-1',
  competitionId: COMPETITION_ID,
  artistAlias: 'Test MC',
};

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/submissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function futureIso() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString();
}

function pastIso() {
  return new Date(Date.now() - 60 * 60 * 1000).toISOString();
}

describe('POST /api/submissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIp.mockReturnValue('203.0.113.7');
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 4 });
    mocks.auth.mockResolvedValue(null);
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({
      id: COMPETITION_ID,
      status: 'published',
      submissionDeadline: futureIso(),
    });
    mocks.prisma.competitionRule.findUnique.mockResolvedValue(null);
    mocks.prisma.lyricSubmission.count.mockResolvedValue(0);
    mocks.prisma.lyricSubmission.create.mockResolvedValue(createdSubmission);
    mocks.prisma.competitionParticipant.upsert.mockResolvedValue({});
    mocks.prisma.competitionAnalytics.upsert.mockResolvedValue({});
    mocks.prisma.$transaction.mockImplementation(
      (operations: Promise<unknown>[]) => Promise.all(operations),
    );
  });

  it('creates the submission and updates counters in one transaction for anonymous entrants', async () => {
    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(201);
    expect((await response.json()).data).toEqual(createdSubmission);

    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
    const operations = mocks.prisma.$transaction.mock.calls[0][0] as unknown[];
    expect(operations).toHaveLength(3);

    expect(mocks.prisma.lyricSubmission.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        competitionId: COMPETITION_ID,
        artistAlias: 'Test MC',
        userId: null,
        ipAddress: '203.0.113.7',
      }),
    });
    expect(mocks.prisma.competitionParticipant.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          competitionId_userId: { competitionId: COMPETITION_ID, userId: '__none__' },
        },
      }),
    );
  });

  it('passes the authenticated user id into the transaction batch', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'user-1' } });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(201);
    expect(mocks.prisma.lyricSubmission.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'user-1' }),
    });
    expect(mocks.prisma.competitionParticipant.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          competitionId_userId: { competitionId: COMPETITION_ID, userId: 'user-1' },
        },
      }),
    );
  });

  it('enforces the per-user submission limit before writing', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.prisma.competitionRule.findUnique.mockResolvedValue({ maxSubmissionsPerUser: 1 });
    mocks.prisma.lyricSubmission.count.mockResolvedValue(1);

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('LIMIT_EXCEEDED');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rate limits by IP before any validation or write', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false, remaining: 0 });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects payloads that fail schema validation', async () => {
    const response = await POST(makeRequest({ ...VALID_BODY, lyrics: 'short' }));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('VALIDATION_ERROR');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns 404 when the competition does not exist', async () => {
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue(null);

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe('NOT_FOUND');
  });

  it('rejects submissions to competitions that are not published', async () => {
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({
      id: COMPETITION_ID,
      status: 'draft',
      submissionDeadline: futureIso(),
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('COMPETITION_CLOSED');
  });

  it('rejects submissions after the deadline has passed', async () => {
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({
      id: COMPETITION_ID,
      status: 'published',
      submissionDeadline: pastIso(),
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('DEADLINE_PASSED');
  });

  it('enforces the configured minimum lyrics length for anonymous entrants', async () => {
    mocks.prisma.competitionRule.findUnique.mockResolvedValue({
      minLength: 100,
      maxLength: null,
      maxSubmissionsPerUser: 1,
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('LYRICS_TOO_SHORT');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('enforces the configured maximum lyrics length', async () => {
    mocks.prisma.competitionRule.findUnique.mockResolvedValue({
      minLength: null,
      maxLength: 20,
      maxSubmissionsPerUser: 1,
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('LYRICS_TOO_LONG');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects submissions before the competition opens', async () => {
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({
      id: COMPETITION_ID,
      status: 'published',
      startDate: futureIso(),
      endDate: null,
      submissionDeadline: futureIso(),
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('COMPETITION_NOT_OPEN');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('falls back to endDate when no submission deadline is configured', async () => {
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({
      id: COMPETITION_ID,
      status: 'published',
      startDate: null,
      endDate: pastIso(),
      submissionDeadline: null,
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('DEADLINE_PASSED');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('maps transaction failures to a 500 without leaking internals', async () => {
    mocks.prisma.$transaction.mockRejectedValue(new Error('db connection lost'));

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe('SUBMISSION_ERROR');
  });
});
