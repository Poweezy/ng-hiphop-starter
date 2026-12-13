import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  recordRequest: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  historyCreate: vi.fn(),
}));

vi.mock('@/app/api/_lib/admin', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/app/db', () => ({
  prisma: {
    lyricSubmission: { findUnique: mocks.findUnique, update: mocks.update },
    submissionModeration: { create: mocks.historyCreate },
  },
}));
vi.mock('@/lib/observability', () => ({ recordRequest: mocks.recordRequest }));

import { POST } from '../route';

const ENDPOINT = 'http://localhost:3000/api/submissions/s1/moderate';
const routeCtx = { params: Promise.resolve({ id: 's1' }) };

function makeRequest(body: unknown) {
  return new NextRequest(ENDPOINT, { method: 'POST', body: JSON.stringify(body) });
}

describe('POST /api/submissions/[id]/moderate (admin-gated)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'c999999999', role: 'ADMIN' } } });
    mocks.findUnique.mockResolvedValue({ id: 's1', moderationStatus: 'pending' });
    mocks.update.mockResolvedValue({ id: 's1', moderationStatus: 'approved', status: 'approved' });
    mocks.historyCreate.mockResolvedValue({});
  });

  it('rejects unauthenticated callers', async () => {
    mocks.requireAdmin.mockResolvedValue({ session: null, error: { status: 401, message: 'Unauthorized' } });

    const res = await POST(makeRequest({ submissionId: 'c123456789', action: 'approve' }), routeCtx);

    expect(res.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects invalid actions (400)', async () => {
    const res = await POST(makeRequest({ submissionId: 'c123456789', action: 'feature' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown submission', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await POST(makeRequest({ submissionId: 'c123456789', action: 'approve' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('approve maps to both moderationStatus and submission status', async () => {
    await POST(makeRequest({ submissionId: 'c123456789', action: 'approve', notes: 'Clean' }), routeCtx);

    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({ moderationStatus: 'approved', status: 'approved', moderationNotes: 'Clean' }),
    });
  });

  it('reject, disqualify, and request_changes map correctly', async () => {
    await POST(makeRequest({ submissionId: 'c123456789', action: 'reject', reason: 'offensive' }), routeCtx);
    expect(mocks.update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({ moderationStatus: 'rejected', status: 'rejected', moderationReason: 'offensive' }),
    });

    await POST(makeRequest({ submissionId: 'c123456789', action: 'disqualify' }), routeCtx);
    expect(mocks.update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({ moderationStatus: 'rejected', status: 'disqualified' }),
    });

    await POST(makeRequest({ submissionId: 'c123456789', action: 'request_changes' }), routeCtx);
    const last = mocks.update.mock.calls[2]![0].data as Record<string, unknown>;
    expect(last.moderationStatus).toBe('changes_requested');
    // request_changes must NOT change the submission's overall status.
    expect('status' in last).toBe(false);
  });

  it('records a moderation history entry attributed to the acting admin', async () => {
    await POST(makeRequest({ submissionId: 'c123456789', action: 'approve', reason: 'original', notes: 'Great' }), routeCtx);

    expect(mocks.historyCreate).toHaveBeenCalledWith({
      data: {
        submissionId: 's1',
        action: 'approve',
        reason: 'original',
        notes: 'Great',
        moderatedBy: 'c999999999',
      },
    });
  });

  it('maps failures to a 500 without leaking internals', async () => {
    mocks.historyCreate.mockRejectedValue(new Error('database unreachable'));

    const res = await POST(makeRequest({ submissionId: 'c123456789', action: 'approve' }), routeCtx);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error?.code).toBe('MODERATION_ERROR');
    expect(body.error?.message).toBe('Server error');
  });
});
