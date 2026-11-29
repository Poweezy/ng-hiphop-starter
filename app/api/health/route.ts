import { NextRequest, NextResponse } from 'next/server';

/**
 * GET /api/health — liveness probe for external uptime monitors.
 * Returns 200 when the server can serve requests. No authentication, no
 * sensitive data, and no database access on the fast path so a database
 * outage cannot take the probe down with it.
 *
 * GET /api/health?deep=1 — additionally verifies the PostgreSQL dependency
 * with a `SELECT 1` and returns 503 when it fails. Point monitors that
 * should page on dependency failures at this URL.
 *
 * Deliberately not rate-limited and not recorded via recordRequest(): the
 * path is already excluded from SLO aggregates (lib/slo.ts INTERNAL_PATHS)
 * and probe traffic would otherwise flood the JSON request log.
 */

const DEEP_CHECK_TIMEOUT_MS = 3000;

async function checkDatabase(): Promise<'ok' | 'error'> {
  try {
    // Dynamic import keeps the shallow probe independent of environment
    // validation, which runs at Prisma client initialization (lib/prisma.ts).
    const { prisma } = await import('@/app/db');

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('database check timed out')),
        DEEP_CHECK_TIMEOUT_MS,
      );
    });

    try {
      await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    return 'ok';
  } catch (error) {
    console.error('[health] database check failed:', error);
    return 'error';
  }
}

export async function GET(req: NextRequest) {
  const deep = req.nextUrl.searchParams.get('deep') === '1';
  const payload: Record<string, unknown> = {
    status: 'ok',
    timestamp: new Date().toISOString(),
  };

  if (deep) {
    const database = await checkDatabase();
    payload.checks = { database };
    if (database !== 'ok') {
      payload.status = 'degraded';
      return NextResponse.json(payload, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
  }

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
