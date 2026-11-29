# Task Brief — P0 Release Gates (Queue Scheduler + Health Probe)

## Outcome

The durable job queue can be drained on serverless without manual action, and
uptime monitors have a health endpoint to watch. Specifically:

1. `GET /api/queue/drain` accepts Vercel Cron invocations authenticated with a
   shared `CRON_SECRET` (admin sessions still work on both methods).
2. `vercel.json` schedules the drain every 5 minutes.
3. `GET /api/health` (and `GET /api/health?deep=1` with a database check) is
   available for external uptime monitoring.

## User/business value

Email campaigns and moderation notifications queued in the `Job` table drain
automatically even after serverless scale-to-zero, so competition emails and
moderation alerts arrive without an operator manually hitting the endpoint.
External uptime monitoring becomes possible (previously there was no health
route to point a monitor at), closing part of R-03/R-12 in the risk register.

## Scope

### In scope

- `lib/schedulerAuth.ts` — reusable constant-time bearer-secret helpers (+ unit tests)
- `app/api/queue/drain/route.ts` — GET handler + secret auth path (+ route tests)
- `app/api/health/route.ts` — liveness/deep health probe (+ route tests)
- `vercel.json` — cron entry
- `lib/env.ts` — optional `CRON_SECRET` in the validated environment schema
- `.env.example`, `DEPLOYMENT.md` — operator documentation
- Threat model for the new entry points (`docs/security/`)

### Out of scope

- Applying migrations to production / verifying production database state (owner action)
- Backup/restore drill (owner action)
- Managed worker / QStash migration (P0 alternative, owner decision)
- Any deployment or production configuration change

## Acceptance criteria

1. Vercel Cron (GET + `Authorization: Bearer $CRON_SECRET`) drains the queue; invalid or missing secrets are rejected with 401 and never touch the queue.
2. With `CRON_SECRET` unset the secret path fails closed; admin-session drains keep working.
3. `GET /api/health` returns 200 `{ status: "ok" }` without database access; `?deep=1` returns 503 `{ status: "degraded", checks: { database: "error" } }` when the database is unreachable.
4. `npm run typecheck`, `npm run lint` (0 errors), and `npm test` pass, including the new tests.
5. No secrets are logged; drain responses contain no queue payload data.

## Constraints and dependencies

- Vercel Cron sends GET only; the 5-minute frequency requires a Vercel Pro plan
  (Hobby caps crons at once/day) — flagged to the owner, not blocking the code
  change.
- The drain endpoint intentionally has no rate limit: it is authenticated,
  cheap, idempotent, and must keep working when Upstash (the rate limiter) is
  down.
- Deployment activation (setting `CRON_SECRET` in Vercel, plan check) is an
  owner action after review.

## Risk tier (T0–T4)

T3 — touches a privileged endpoint's authorization path and adds a public
endpoint. No database, migration, or deployment actions are included; all
effects are local code + tests until merged and deployed.

## Verification plan

- `npm run typecheck`
- `npm run lint` (expect 0 errors; warning count unchanged)
- `npm test` (full suite + new schedulerAuth/drain/health tests)
- `npm run build` (validates route export contracts for the new route files)
- Manual (post-deploy, owner): set CRON_SECRET in Vercel, observe cron
  invocation logs, point an uptime monitor at `/api/health?deep=1`.
