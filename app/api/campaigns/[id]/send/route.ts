import { NextRequest } from 'next/server';
import { prisma } from '@/app/db';
import { requireAdmin } from '@/app/api/_lib/admin';
import { enqueue } from '@/lib/queue';
import { getRequestId, errorResponse, successResponse } from '@/lib/api';
import { recordRequest } from '@/lib/observability';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(req);
  const start = performance.now();
  const { id } = await params;
  try {
    const { session, error } = await requireAdmin();
    if (!session) {
      recordRequest('POST', `/api/campaigns/${id}/send`, error!.status, performance.now() - start, requestId);
      return errorResponse(error!.message, error!.status, 'UNAUTHORIZED');
    }

    const campaign = await prisma.emailCampaign.findUnique({
      where: { id },
    });

    if (!campaign) {
      recordRequest('POST', `/api/campaigns/${id}/send`, 404, performance.now() - start, requestId);
      return errorResponse('Campaign not found', 404, 'NOT_FOUND');
    }

    // Double-send guard: a campaign that already completed must not be queued
    // again (the queue handler also refuses 'sent' campaigns, but failing
    // fast here gives the admin a clear error instead of a silent no-op).
    if (campaign.status === 'sent') {
      recordRequest('POST', `/api/campaigns/${id}/send`, 409, performance.now() - start, requestId);
      return errorResponse('Campaign has already been sent', 409, 'CAMPAIGN_ALREADY_SENT');
    }

    let recipientIds: string[] = [];
    if (campaign.recipientIds) {
      try {
        recipientIds = JSON.parse(campaign.recipientIds);
      } catch {
        recipientIds = [];
      }
    }

    // Consent guard: only active subscribers with verified opt-in are eligible.
    // A missing or empty filter must never widen the audience. The send service
    // re-checks consent immediately before delivery.
    if (recipientIds.length === 0 && campaign.recipientFilter) {
      let filter: { competitionId?: string; source?: string };
      try {
        filter = JSON.parse(campaign.recipientFilter);
      } catch {
        // Fail closed: an unparseable filter previously widened the
        // audience to ALL verified subscribers. Refuse instead.
        recordRequest('POST', `/api/campaigns/${id}/send`, 500, performance.now() - start, requestId);
        return errorResponse(
          'Stored recipient filter is not valid JSON — fix the campaign audience before sending',
          500,
          'INVALID_RECIPIENT_FILTER',
        );
      }

      const where: Record<string, unknown> = {
        subscriptionStatus: 'active',
        consentStatus: 'verified',
      };
      if (filter.competitionId) where.competitionId = filter.competitionId;
      if (filter.source) where.source = filter.source;

      const subscribers = await prisma.subscriber.findMany({
        where,
        select: { id: true },
      });
      recipientIds = subscribers.map((s) => s.id);
    }

    await prisma.emailCampaign.update({
      where: { id },
      data: {
        status: 'sending',
        sentAt: new Date(),
      },
    });

    const BATCH_SIZE = 100;
    for (let i = 0; i < recipientIds.length; i += BATCH_SIZE) {
      const batch = recipientIds.slice(i, i + BATCH_SIZE);
      await enqueue('campaign.send_email', {
        campaignId: id,
        recipientIds: batch,
        subject: campaign.subject,
        body: campaign.body,
      });
    }

    recordRequest('POST', `/api/campaigns/${id}/send`, 200, performance.now() - start, requestId);
    return successResponse({
      message: 'Campaign queued for sending',
      recipientCount: recipientIds.length,
    });
  } catch (error) {
    console.error('Campaign send error:', error);
    recordRequest('POST', `/api/campaigns/${id}/send`, 500, performance.now() - start, requestId);
    return errorResponse('Server error', 500, 'CAMPAIGN_SEND_ERROR');
  }
}
