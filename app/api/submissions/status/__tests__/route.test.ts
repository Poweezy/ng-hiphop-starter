import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  recordRequest: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock('@/app/db', () => ({
  prisma: {
    lyricSubmission: { findFirst: mocks.findFirst },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { GET } from '../route';

const ENDPOINT = 'http://localhost:3000/api/submissions/status';

describe('GET /api/submissions/status (public)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({
      id: 's1',
      artistAlias: 'Emcee',
      status: 'approved',
      moderationStatus: 'approved',
      moderationReason: null,
      moderationNotes: null,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      updatedAt: new Date('2026-12-02T00:00:00.000Z'),
      competition: { id: 'comp1', title: 'December Cypher', endDate: new Date('2026-12-31T00:00:00.000Z') },
    });
  });

  it('requires at least one lookup parameter (400)', async () => {
    const res = await GET(new NextRequest(ENDPOINT));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('MISSING_QUERY');
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown submission', async () => {
    mocks.findFirst.mockResolvedValue(null);

    const res = await GET(new NextRequest(`${ENDPOINT}?id=s1`));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
  });

  it('looks up by id and excludes deleted submissions', async () => {
    const res = await GET(new NextRequest(`${ENDPOINT}?id=s1`));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      id: 's1',
      artistAlias: 'Emcee',
      status: 'approved',
      submittedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 's1', deletedAt: null } }),
    );
  });

  it('looks up by alias', async () => {
    await GET(new NextRequest(`${ENDPOINT}?alias=Emcee`));

    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { artistAlias: 'Emcee', deletedAt: null } }),
    );
  });

  it('maps query failures to a 500 without leaking internals', async () => {
    mocks.findFirst.mockRejectedValue(new Error('database unreachable'));

    const res = await GET(new NextRequest(`${ENDPOINT}?id=s1`));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('SUBMISSION_STATUS_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
