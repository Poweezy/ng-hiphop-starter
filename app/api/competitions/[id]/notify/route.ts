import { NextRequest } from 'next/server';
import { prisma } from '@/app/db';
import { requireAdmin } from '@/app/api/_lib/admin';
import { sendWinnerAnnouncement } from '@/lib/email';
import { getRequestId, errorResponse, successResponse } from '@/lib/api';
import { recordRequest } from '@/lib/observability';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(req);
  const start = performance.now();
  const { id } = await params;
  try {
    const { session, error } = await requireAdmin();
    if (!session) {
      recordRequest('POST', `/api/competitions/${id}/notify`, error!.status, performance.now() - start, requestId);
      return errorResponse(error!.message, error!.status, 'UNAUTHORIZED');
    }

    const competition = await prisma.lyricCompetition.findUnique({
      where: { id },
      select: { id: true, title: true },
    });

    if (!competition) {
      recordRequest('POST', `/api/competitions/${id}/notify`, 404, performance.now() - start, requestId);
      return errorResponse('Competition not found', 404, 'NOT_FOUND');
    }

    const publicWinnerCount = await prisma.winner.count({
      where: {
        competitionId: id,
        announcementStatus: { in: ['published', 'announced'] },
      },
    });

    if (publicWinnerCount === 0) {
      recordRequest('POST', `/api/competitions/${id}/notify`, 400, performance.now() - start, requestId);
      return errorResponse(
        'Publish at least one winner before notifying subscribers',
        400,
        'NO_PUBLISHED_WINNERS',
      );
    }

    const result = await sendWinnerAnnouncement(id);

    if (!result.success && result.sentCount === 0 && result.error) {
      const status = result.error === 'Competition not found' ? 404 : 400;
      recordRequest('POST', `/api/competitions/${id}/notify`, status, performance.now() - start, requestId);
      return errorResponse(result.error, status, 'NOTIFY_FAILED');
    }

    // 'announced' means a notify attempt completed for published winners.
    // Keep pending winners unpublished. Leave status unchanged when delivery failed entirely.
    if (result.success || result.sentCount > 0) {
      await prisma.winner.updateMany({
        where: { competitionId: id, announcementStatus: 'published' },
        data: { announcementStatus: 'announced' },
      });
    }

    recordRequest('POST', `/api/competitions/${id}/notify`, 200, performance.now() - start, requestId);
    return successResponse({
      message:
        result.sentCount === 0
          ? 'No verified active subscribers to notify'
          : result.error
            ? 'Notification completed with partial delivery failures'
            : 'Winner announcement emails sent',
      notified: result.sentCount,
      winnerAnnounced: result.success || result.sentCount > 0,
      deliveryError: result.error ?? null,
    });
  } catch (error) {
    console.error('Notify error:', error);
    recordRequest('POST', `/api/competitions/${id}/notify`, 500, performance.now() - start, requestId);
    return errorResponse('Server error', 500, 'NOTIFY_ERROR');
  }
}
