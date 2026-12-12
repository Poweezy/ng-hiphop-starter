# P0 Operations Verification Checklist (A-H2 / A-H3)

**Created:** 2026-12-12 · **Classification:** T3 (production verification — read-only probes plus owner-executed drills) · **Status:** Prepared, not executed

Companion to `TASK_BRIEF_P0_RELEASE_GATES.md` and the 2026-12-12 project assessment (findings A-H2, A-H3). This checklist turns the two P0 findings into concrete, evidence-recording steps. **No step here has been run yet.**

## Outcome

Production data protection (A-H2) and alert routing (A-H3) are verified with recorded evidence, so "unverified" stops being the default answer in `RISK_REGISTER.md` (R-01, R-03, R-12).

## User/business value

A backup that has never been restored is a hypothesis. An alert that routes nowhere is a log line. Both gaps are silent until the day they are needed; this checklist closes them with evidence.

## Scope

### In scope

- Read-only verification of production database migration state.
- Verification that automated backups/PITR are enabled on the managed Postgres provider.
- One supervised restore drill into a disposable database.
- Wiring three named signals to a monitored alert channel (Sentry alerts).

### Out of scope

- Any schema change, data migration, or destructive action against production.
- Cloudflare migration work (gated separately — see `ROADMAP.md`).
- New telemetry backends (Phase 2 scope).

## Acceptance criteria

1. `prisma migrate status` against the production `DATABASE_URL` returns "Database schema is up to date" — or any drift is documented in `RISK_REGISTER.md` R-01.
2. Provider dashboard or support page evidence confirms automated backups + PITR with a stated retention window; RPO/RTO are written down next to it.
3. A restore drill has restored at least one recent backup into a disposable database and a smoke query (row counts on `User`, `Song`, `LyricSubmission`) returned plausible values.
4. The three signals below each have an alert rule that reaches a channel a human actually watches; a test notification for each is recorded.

## Procedure

### 1. Production migration state (A-H2a) — read-only

```bash
# Run with the PRODUCTION DATABASE_URL exported. No writes; `migrate status` only reads.
npx prisma migrate status
```

- Record the output (expected: `4 migrations found … Database schema is up to date`).
- If drift is reported: **stop** — do not run `migrate` or `db push` without an approved plan; log the finding in R-01.
- Note: local setup uses `db push` (see `README.md`), which bypasses migration history. Production must be verified against `prisma/migrations/`, not pushed.

### 2. Backups / PITR (A-H2b) — provider console, read-only

- Supabase: Dashboard → Database → Backups. Confirm daily backup + PITR window (plan-dependent).
- Neon: Console → project → Backups/restore points. Confirm history retention.
- Record: provider, retention window, earliest restorable timestamp → this defines RPO. Document RTO assumption (time to restore + DNS/app cutover ≈ measured in the drill).

### 3. Restore drill (A-H2c) — supervised, disposable target only

1. Create a **disposable** database (e.g., Supabase branch / Neon throwaway branch). Never restore over production.
2. Restore the most recent backup/PITR point into it using the provider's restore UI or `pg_restore`.
3. Smoke-check with a read-only query set: row counts for `User`, `Song`, `LyricSubmission`, `Subscriber`; compare against current production counts (expected: equal or close).
4. Measure elapsed time → record as measured RTO.
5. Tear down the disposable target afterwards.

### 4. Alert routing (A-H3) — Sentry alert rules

Wire these three signals to a channel a human watches (email at minimum; Slack/Discord preferred):

| # | Signal | Source | Suggested condition |
|---|---|---|---|
| 1 | Brute-force indicator | `console.error('[auth] login denied: per-account rate limit exceeded …')` (`lib/credentials.ts`) | Sentry error alert on message substring `per-account rate limit exceeded` |
| 2 | Dead-letter queue jobs | `Job.status = 'deadLetter'` (`lib/queue.ts`) | Issue/error emission from `drainQueue` on dead-letter transitions, or a scheduled check of `/api/slo` |
| 3 | Health/cron failure | `GET /api/health` + Vercel cron `/api/queue/drain` | External uptime monitor on `/api/health`; Sentry alert on cron-invocation failures |

- Send one test event per rule; record where it arrived and the delivery latency.
- If signal 2 currently has no error emission on dead-letter transitions, that is a small code change (separate approval) — record the gap instead of working around it.

## Constraints and dependencies

- Production `DATABASE_URL` access (read-only credentials sufficient for step 1).
- Provider console access (Supabase/Neon) for step 2; branch-creation rights for step 3.
- Sentry org/project access with alert-rule permissions for step 4.
- Human approval: the restore drill creates a disposable resource (cost, provider quota) and alert rules send real notifications — both owner-visible actions.

## Risk tier

T3 — touches production-adjacent systems. All probes are read-only against production; writes happen only in disposable targets and in the alerting system.

## Verification plan (of this checklist itself)

- Steps 1–4 each append one row to the evidence table below with date, actor, command/action, result, and artifact link (screenshot or console output).
- When all four acceptance criteria have evidence rows, update `RISK_REGISTER.md` R-01/R-03/R-12 status and delete this file's "Status: not executed" header.

## Evidence log

| Date | Step | Actor | Action / command | Result | Artifact |
|---|---|---|---|---|---|
| — | 1 | — | — | — | — |
| — | 2 | — | — | — | — |
| — | 3 | — | — | — | — |
| — | 4 | — | — | — | — |

## Related

- 2026-12-12 assessment: A-H2 (backup/migration unverified), A-H3 (no alert routing) — both **High**.
- Dependency note: A-H1 (minimatch HIGH) was resolved 2026-12-12 via targeted lockfile update (`glob 14.0.9`, `minimatch 11.0.12`, `terser 5.51.4`); `npm audit --omit=dev` now exits 0; `@sentry/nextjs` held at 10.78.0. Pending: commit approval.
