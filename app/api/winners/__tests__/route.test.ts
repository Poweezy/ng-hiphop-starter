import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  prisma: {
    lyricCompetition: { findUnique: vi.fn() },
    lyricSubmission: { findUnique: vi.fn(), update: vi.fn() },
    competitionPrize: { findUnique: vi.fn() },
    winner: { findUnique: vi.fn(), create: vi.fn() },
    competitionAnalytics: { upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const COMPETITION_ID = 'caaaaaaaaaaaaaaaaaaaaaaaa';
const SUBMISSION_ID = 'cbbbbbbbbbbbbbbbbbbbbbbb';
const PRIZE_ID = 'cccccccccccccccccccccccc';
const VALID_BODY = {
  competitionId: COMPETITION_ID,
  submissionId: SUBMISSION_ID,
  position: 1,
};

const createdWinner = {
  id: 'w1',
  competitionId: COMPETITION_ID,
  submissionId: SUBMISSION_ID,
  position: 1,
  cashAmount: '50.00',
  competition: { id: COMPETITION_ID, title: 'Test competition' },
  prize: null,
  submission: { id: SUBMISSION_ID, artistAlias: 'Test MC', songTitle: 'Test Song' },
};

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost:3000/api/winners', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/winners', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({
      session: { user: { id: 'admin-1', role: 'ADMIN' } },
      error: null,
    });
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({
      id: COMPETITION_ID,
      title: 'Test competition',
    });
    mocks.prisma.lyricSubmission.findUnique.mockResolvedValue({
      id: SUBMISSION_ID,
      competitionId: COMPETITION_ID,
      status: 'approved',
    });
    mocks.prisma.winner.findUnique.mockResolvedValue(null);
    mocks.prisma.competitionPrize.findUnique.mockResolvedValue(null);
    mocks.prisma.winner.create.mockResolvedValue(createdWinner);
    mocks.prisma.lyricSubmission.update.mockResolvedValue({});
    mocks.prisma.competitionAnalytics.upsert.mockResolvedValue({});
    mocks.prisma.$transaction.mockImplementation(
      (operations: Promise<unknown>[]) => Promise.all(operations),
    );
  });

  it('creates the winner, marks the submission, and updates analytics in one transaction', async () => {
    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.id).toBe('w1');
    // Decimal-typed cashAmount is serialized to a number for the client.
    expect(body.data.cashAmount).toBe(50);

    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
    const operations = mocks.prisma.$transaction.mock.calls[0][0] as unknown[];
    expect(operations).toHaveLength(3);
    expect(mocks.prisma.winner.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          competitionId: COMPETITION_ID,
          submissionId: SUBMISSION_ID,
          position: 1,
          selectedBy: 'admin-1',
        }),
      }),
    );
    expect(mocks.prisma.lyricSubmission.update).toHaveBeenCalledWith({
      where: { id: SUBMISSION_ID },
      data: { status: 'winner' },
    });
  });

  it('rejects unauthenticated winner selection', async () => {
    mocks.requireAdmin.mockResolvedValue({
      session: null,
      error: { status: 401, message: 'Unauthorized' },
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe('UNAUTHORIZED');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects payloads that fail schema validation', async () => {
    const response = await POST(makeRequest({ competitionId: COMPETITION_ID }));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when the competition does not exist', async () => {
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue(null);

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe('NOT_FOUND');
  });

  it('rejects submissions that belong to a different competition', async () => {
    mocks.prisma.lyricSubmission.findUnique.mockResolvedValue({
      id: SUBMISSION_ID,
      competitionId: 'cothercompetitionother00000',
      status: 'approved',
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('INVALID_SUBMISSION');
  });

  it('only allows approved submissions to become winners', async () => {
    mocks.prisma.lyricSubmission.findUnique.mockResolvedValue({
      id: SUBMISSION_ID,
      competitionId: COMPETITION_ID,
      status: 'pending',
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('SUBMISSION_NOT_APPROVED');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a position that already has a winner', async () => {
    mocks.prisma.winner.findUnique.mockResolvedValue({
      id: 'existing',
      competitionId: COMPETITION_ID,
      position: 1,
    });

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('POSITION_TAKEN');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects prizes that belong to a different competition', async () => {
    mocks.prisma.competitionPrize.findUnique.mockResolvedValue({
      id: PRIZE_ID,
      competitionId: 'cothercompetitionother00000',
      name: 'Cash prize',
      cashAmount: '50.00',
    });

    const response = await POST(makeRequest({ ...VALID_BODY, prizeId: PRIZE_ID }));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('INVALID_PRIZE');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('maps transaction failures to a 500 without leaking internals', async () => {
    mocks.prisma.$transaction.mockRejectedValue(new Error('db connection lost'));

    const response = await POST(makeRequest(VALID_BODY));

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe('WINNER_SELECTION_ERROR');
  });
});
