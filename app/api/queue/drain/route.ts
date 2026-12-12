import { NextRequest } from 'next/server';
import { requireAdmin } from '@/app/api/_lib/admin';
import { getRequestId, errorResponse, successResponse } from '@/lib/api';
import { recordRequest } from '@/lib/observability';
import { getQueueStats, processQueue, recoverStaleJobs } from '@/lib/queue';
import { extractBearerToken, isBearerSecretValid } from '@/lib/schedulerAuth';

/**
 * Queue drain endpoint for environments without a persistent process
 * (serverless scale-to-zero, scheduled cron).
 *
 * Two authorized callers:
 *   1. Admin session (POST from the dashboard, or curl with cookies).
 *   2. Platform scheduler — Vercel Cron sends `GET` with
 *      `Authorization: Bearer <CRON_SECRET>` when CRON_SECRET is set
 *      (see vercel.json). Both methods accept either credential so the
 *      endpoint can be exercised manually and by the cron.
 *
 * Fails closed: with CRON_SECRET unset, only an admin session is authorized.
 *
 * Safe to call concurrently: `claimNextJob()` claims each job atomically, so
 * overlapping invocations cannot double-execute a job.
 */

async function authorizeDrain(req: NextRequest): Promise<string | null> {
  const { session } = await requireAdmin();
  if (session) return null;

  const provided = extractBearerToken(req.headers.get('authorization'));
  if (isBearerSecretValid(provided, process.env.CRON_SECRET)) return null;

  if (!process.env.CRON_SECRET) {
    console.error(
      '[drain] CRON_SECRET is not configured; scheduler invocations are rejected (admin sessions still work)',
    );
  }
  return 'Unauthorized';
}

async function drain(req: NextRequest, method: 'GET' | 'POST'): Promise<Response> {
  const requestId = getRequestId(req);
  const start = performance.now();
  try {
    const unauthorized = await authorizeDrain(req);
    if (unauthorized) {
      recordRequest(method, '/api/queue/drain', 401, performance.now() - start, requestId);
      return errorResponse(unauthorized, 401, 'UNAUTHORIZED');
    }

    // Recover jobs stranded in "processing" (e.g. a worker that died
    // mid-job), then let the normal processing loop take the queue.
    const recovered = await recoverStaleJobs();
    await processQueue();

    // Durable post-drain snapshot so schedulers/monitors can see queue depth,
    // oldest-job age and dead-letter count without an extra endpoint.
    const stats = await getQueueStats();

    recordRequest(method, '/api/queue/drain', 200, performance.now() - start, requestId);
    return successResponse({
      message: 'Queue drained',
      recovered,
      stats,
    });
  } catch (error) {
    console.error('Queue drain error:', error);
    recordRequest(method, '/api/queue/drain', 500, performance.now() - start, requestId);
    return errorResponse('Server error', 500, 'DRAIN_ERROR');
  }
}

export async function GET(req: NextRequest) {
  return drain(req, 'GET');
}

export async function POST(req: NextRequest) {
  return drain(req, 'POST');
}
