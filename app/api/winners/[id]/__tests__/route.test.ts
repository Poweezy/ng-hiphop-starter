import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  prisma: {
    winner: {
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    lyricSubmission: { update: vi.fn() },
    competitionAnalytics: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/app/db', () => ({
  prisma: mocks.prisma,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { DELETE, PATCH } from '../route';

describe('PATCH /api/winners/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.prisma.winner.findUnique.mockResolvedValue({
      id: 'win1',
      announcementStatus: 'pending',
    });
    mocks.prisma.winner.update.mockResolvedValue({
      id: 'win1',
      announcementStatus: 'published',
      cashAmount: null,
      competition: { id: 'comp1', title: 'May' },
      prize: null,
      submission: { id: 'sub1', artistAlias: 'MC', songTitle: null, lyrics: 'lines' },
    });
  });

  it('publishes a pending winner', async () => {
    const req = new NextRequest('http://localhost:3000/api/winners/win1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ announcementStatus: 'published' }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'win1' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mocks.prisma.winner.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'win1' },
        data: { announcementStatus: 'published' },
      }),
    );
    expect(body.data.announcementStatus).toBe('published');
  });

  it('rejects invalid announcement status', async () => {
    const req = new NextRequest('http://localhost:3000/api/winners/win1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ announcementStatus: 'live' }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'win1' }) });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/winners/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.prisma.winner.findUnique.mockResolvedValue({
      id: 'win1',
      competitionId: 'comp1',
      submissionId: 'sub1',
    });
    mocks.prisma.$transaction.mockImplementation(async (fn: (tx: typeof mocks.prisma) => Promise<void>) =>
      fn(mocks.prisma),
    );
    mocks.prisma.winner.count.mockResolvedValue(0);
    mocks.prisma.competitionAnalytics.findUnique.mockResolvedValue({ winners: 1 });
  });

  it('removes the winner and restores the submission when no other winner rows remain', async () => {
    const req = new NextRequest('http://localhost:3000/api/winners/win1', { method: 'DELETE' });
    const res = await DELETE(req, { params: Promise.resolve({ id: 'win1' }) });

    expect(res.status).toBe(204);
    expect(mocks.prisma.winner.delete).toHaveBeenCalledWith({ where: { id: 'win1' } });
    expect(mocks.prisma.lyricSubmission.update).toHaveBeenCalledWith({
      where: { id: 'sub1' },
      data: { status: 'approved' },
    });
  });
});
