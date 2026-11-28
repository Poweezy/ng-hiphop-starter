import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  sendWinnerAnnouncement: vi.fn(),
  prisma: {
    lyricCompetition: { findUnique: vi.fn() },
    winner: { count: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock('@/app/api/_lib/admin', () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock('@/app/db', () => ({
  prisma: mocks.prisma,
}));
vi.mock('@/lib/email', () => ({
  sendWinnerAnnouncement: mocks.sendWinnerAnnouncement,
}));
vi.mock('@/lib/observability', () => ({
  recordRequest: mocks.recordRequest,
}));

import { POST } from '../route';

function makeRequest(id: string) {
  return new NextRequest(`http://localhost:3000/api/competitions/${id}/notify`, {
    method: 'POST',
  });
}

describe('POST /api/competitions/[id]/notify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-1', role: 'ADMIN' } } });
    mocks.prisma.lyricCompetition.findUnique.mockResolvedValue({ id: 'comp1', title: 'May' });
    mocks.prisma.winner.count.mockResolvedValue(1);
    mocks.prisma.winner.updateMany.mockResolvedValue({ count: 1 });
    mocks.sendWinnerAnnouncement.mockResolvedValue({ success: true, sentCount: 2 });
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await POST(makeRequest('comp1'), { params: Promise.resolve({ id: 'comp1' }) });
    expect(res.status).toBe(401);
    expect(mocks.sendWinnerAnnouncement).not.toHaveBeenCalled();
  });

  it('requires published or announced winners before sending', async () => {
    mocks.prisma.winner.count.mockResolvedValue(0);

    const res = await POST(makeRequest('comp1'), { params: Promise.resolve({ id: 'comp1' }) });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('NO_PUBLISHED_WINNERS');
    expect(mocks.sendWinnerAnnouncement).not.toHaveBeenCalled();
  });

  it('sends via sendWinnerAnnouncement and reports delivery counts', async () => {
    const res = await POST(makeRequest('comp1'), { params: Promise.resolve({ id: 'comp1' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mocks.sendWinnerAnnouncement).toHaveBeenCalledWith('comp1');
    expect(body.data.notified).toBe(2);
    expect(body.data.winnerAnnounced).toBe(true);
    expect(mocks.prisma.winner.updateMany).toHaveBeenCalled();
  });

  it('does not stamp announced when delivery fails entirely', async () => {
    mocks.sendWinnerAnnouncement.mockResolvedValue({
      success: false,
      sentCount: 0,
      error: '2 email(s) failed to send',
    });

    const res = await POST(makeRequest('comp1'), { params: Promise.resolve({ id: 'comp1' }) });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('NOTIFY_FAILED');
    expect(mocks.prisma.winner.updateMany).not.toHaveBeenCalled();
  });
});
