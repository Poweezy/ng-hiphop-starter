import crypto from 'node:crypto';

/**
 * Shared-secret bearer authentication for platform-scheduler endpoints
 * (e.g. Vercel Cron). Vercel Cron automatically sends
 * `Authorization: Bearer <CRON_SECRET>` to scheduled endpoints when the
 * CRON_SECRET environment variable is set on the project.
 *
 * The decision logic is pure and exported so it is unit-testable without
 * the Next.js runtime (same pattern as buildCsp in proxy.ts).
 */

export function extractBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Constant-time comparison against the configured scheduler secret.
 * Fails closed: when the secret is unset (or either value is empty), the
 * request is rejected. A length mismatch is rejected before the timing-safe
 * comparison (length itself is not treated as sensitive — same trade-off as
 * the admin reset secret in app/api/admin/reset-password/route.ts).
 */
export function isBearerSecretValid(
  provided: string | null,
  expected: string | undefined,
): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
