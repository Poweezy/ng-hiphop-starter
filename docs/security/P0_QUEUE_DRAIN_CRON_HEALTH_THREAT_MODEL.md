# Threat Model — Queue Drain Cron Access & Health Probe (P0)

Scope: new `GET /api/queue/drain` scheduler access and the new `/api/health`
endpoint. Follows `.cline-team/templates/threat-model.md`.

## System and trust boundaries

- Public internet → Vercel edge → `proxy.ts` (CSP/CSRF/request-id) → route
  handlers → Prisma/PostgreSQL, Upstash, object storage, SendGrid.
- New boundary crossing: Vercel's internal cron scheduler →
  `/api/queue/drain` carrying a project-level shared secret.
- `/api/health` is intentionally public and dependency-isolated (no database
  access on the fast path).

## Assets

- `Job` table rows (email campaign bodies, moderation payloads — may contain
  subscriber email addresses).
- Ability to trigger queue processing (sends email to real recipients).
- Availability of the queue and of the database.

## Actors and entry points

| Actor | Entry point | Credential |
|---|---|---|
| Vercel cron scheduler | `GET /api/queue/drain` | `Authorization: Bearer $CRON_SECRET` |
| Authenticated admin | `POST/GET /api/queue/drain` | NextAuth session (ADMIN) |
| Anonymous attacker | `GET /api/queue/drain`, `/api/health` | none |
| Uptime monitor | `GET /api/health[?deep=1]` | none |

## Threats (STRIDE or equivalent)

| Threat | Vector | Assessment |
|---|---|---|
| Spoofing | Attacker invokes drain without the secret | Mitigated: constant-time compare, fail-closed when unset |
| Tampering | Attacker alters queue payloads via drain | Not possible: drain only triggers existing jobs; no payload input accepted |
| Repudiation | Unclear who triggered a drain | Reduced: `recordRequest` logs method/status/request-id; cron invocations visible in Vercel logs |
| Information disclosure | Response leaks queue/job data | Mitigated: drain response is `{ message, recovered }` only; health returns status only |
| Denial of service | Flood `/api/queue/drain` (401 path) or `/api/health` | Bounded: the 401 path performs one `auth()` check (no DB call without a session token); drain is atomic and idempotent; no rate limit by design so a degraded Upstash cannot block draining — abuse cost is one JSON response |
| Elevation of privilege | Bearer secret treated as admin | No: the secret grants only drain invocation; no session, no data access |

## Existing controls

- Constant-time secret comparison (`crypto.timingSafeEqual`, length-guarded).
- Fail-closed when `CRON_SECRET` is unset.
- Atomic job claiming (`updateMany` status guard) prevents double execution.
- `proxy.ts` adds request IDs; HSTS/nosniff/DENY headers apply to new routes.
- No rate-limit dependency on Upstash for the drain path (deliberate).

## Mitigations and residual risk

- `CRON_SECRET` is a shared, non-rotating project secret stored in Vercel env
  vars. Leakage allows queue draining only (no data read/write). Rotation:
  update the env var; the next cron invocation uses the new value. Acceptable
  residual risk for the current single-admin deployment.
- Health `?deep=1` performs a DB query per probe: keep the probe interval at
  ≥ 1 minute to bound load; the check itself is a single round-trip with a
  3s client-side timeout.
- If Vercel Cron is not configured (or the plan caps frequency), queued jobs
  wait until an admin drains — documented in DEPLOYMENT.md.

## Verification

- Unit tests: bearer extraction/validation (wrong secret, unset secret, malformed header).
- Route tests: GET+secret authorized; wrong/missing secret returns 401 without touching the queue; admin session authorized; 500 path returns JSON error.
- Post-deploy (owner): confirm cron invocations return 200 and unauthorized
  curl returns 401, with no secret material in logs.
