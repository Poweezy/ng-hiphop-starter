import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/app/db';
import { requireAdmin } from '@/app/api/_lib/admin';
import { winnerAnnouncementUpdateSchema } from '@/lib/validations';
import { getRequestId, errorResponse, successResponse } from '@/lib/api';
import { recordRequest } from '@/lib/observability';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(req);
  const start = performance.now();
  const { id } = await params;
  try {
    const { session, error } = await requireAdmin();
    if (!session) {
      recordRequest('PATCH', `/api/winners/${id}`, error!.status, performance.now() - start, requestId);
      return errorResponse(error!.message, error!.status, 'UNAUTHORIZED');
    }

    const body = await req.json();
    const validation = winnerAnnouncementUpdateSchema.safeParse(body);
    if (!validation.success) {
      recordRequest('PATCH', `/api/winners/${id}`, 400, performance.now() - start, requestId);
      return errorResponse('Invalid input', 400, 'VALIDATION_ERROR', validation.error.issues);
    }

    const existing = await prisma.winner.findUnique({ where: { id } });
    if (!existing) {
      recordRequest('PATCH', `/api/winners/${id}`, 404, performance.now() - start, requestId);
      return errorResponse('Winner not found', 404, 'NOT_FOUND');
    }

    const winner = await prisma.winner.update({
      where: { id },
      data: { announcementStatus: validation.data.announcementStatus },
      include: {
        competition: { select: { id: true, title: true } },
        prize: true,
        submission: {
          select: { id: true, artistAlias: true, songTitle: true, lyrics: true },
        },
      },
    });

    recordRequest('PATCH', `/api/winners/${id}`, 200, performance.now() - start, requestId);
    return successResponse({
      ...winner,
      cashAmount: Number(winner.cashAmount ?? null),
    });
  } catch (error) {
    console.error('Winner update error:', error);
    recordRequest('PATCH', `/api/winners/${id}`, 500, performance.now() - start, requestId);
    return errorResponse('Server error', 500, 'WINNER_UPDATE_ERROR');
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(req);
  const start = performance.now();
  const { id } = await params;
  try {
    const { session, error } = await requireAdmin();
    if (!session) {
      recordRequest('DELETE', `/api/winners/${id}`, error!.status, performance.now() - start, requestId);
      return errorResponse(error!.message, error!.status, 'UNAUTHORIZED');
    }

    const existing = await prisma.winner.findUnique({ where: { id } });
    if (!existing) {
      recordRequest('DELETE', `/api/winners/${id}`, 404, performance.now() - start, requestId);
      return errorResponse('Winner not found', 404, 'NOT_FOUND');
    }

    await prisma.$transaction(async (tx) => {
      await tx.winner.delete({ where: { id } });

      // Restore the submission to approved when it is no longer a winner.
      const remaining = await tx.winner.count({
        where: { submissionId: existing.submissionId },
      });
      if (remaining === 0) {
        await tx.lyricSubmission.update({
          where: { id: existing.submissionId },
          data: { status: 'approved' },
        });
      }

      const analytics = await tx.competitionAnalytics.findUnique({
        where: { competitionId: existing.competitionId },
      });
      if (analytics && analytics.winners > 0) {
        await tx.competitionAnalytics.update({
          where: { competitionId: existing.competitionId },
          data: { winners: { decrement: 1 } },
        });
      }
    });

    recordRequest('DELETE', `/api/winners/${id}`, 204, performance.now() - start, requestId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Winner delete error:', error);
    recordRequest('DELETE', `/api/winners/${id}`, 500, performance.now() - start, requestId);
    return errorResponse('Server error', 500, 'WINNER_DELETE_ERROR');
  }
}
