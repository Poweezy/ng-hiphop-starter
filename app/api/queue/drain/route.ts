import { NextRequest } from "next/server";
import { requireAdmin } from "@/app/api/_lib/admin";
import { getRequestId, errorResponse, successResponse } from "@/lib/api";
import { recordRequest } from "@/lib/observability";
import { processQueue, recoverStaleJobs } from "@/lib/queue";

/**
 * POST /api/queue/drain
 *
 * Admin-gated queue drain for environments without a persistent process
 * (serverless scale-to-zero, scheduled cron). Safe to call concurrently:
 * `claimNextJob()` claims each job atomically, so overlapping invocations
 * cannot double-execute a job.
 *
 * Intended to be wired to a platform scheduler (e.g. a Vercel cron hitting
 * this endpoint with an admin session/secret) until the queue moves to a
 * dedicated worker.
 */
export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  const start = performance.now();
  try {
    const { session, error } = await requireAdmin();
    if (!session) {
      recordRequest(
        "POST",
        "/api/queue/drain",
        error!.status,
        performance.now() - start,
        requestId,
      );
      return errorResponse(error!.message, error!.status, "UNAUTHORIZED");
    }

    // Recover jobs stranded in "processing" (e.g. a worker that died
    // mid-job), then let the normal processing loop take the queue.
    const recovered = await recoverStaleJobs();
    await processQueue();

    recordRequest(
      "POST",
      "/api/queue/drain",
      200,
      performance.now() - start,
      requestId,
    );
    return successResponse({
      message: "Queue drained",
      recovered,
    });
  } catch (error) {
    console.error("Queue drain error:", error);
    recordRequest(
      "POST",
      "/api/queue/drain",
      500,
      performance.now() - start,
      requestId,
    );
    return errorResponse("Server error", 500, "DRAIN_ERROR");
  }
}
