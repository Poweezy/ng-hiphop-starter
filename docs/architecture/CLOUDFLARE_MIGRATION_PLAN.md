# Cloudflare migration plan (Vercel + Supabase → Cloudflare)

**Date:** 2026-11-26 · **Status:** Plan complete — DB provider decided (Neon, see §9); CF-0 unblocked; implementation start pending owner go-ahead · **Perspectives:** Solution Architect, DevOps/SRE, Integration Engineer
**Supersedes:** the hosting decisions recorded in `docs/project/ROADMAP.md` (2026-11-03: Vercel, Supabase Postgres, Supabase Storage). Constraints carried forward unchanged: no staging/production migrations or deployments without owner approval; production state remains unverified.

## 1. Verified platform facts (Cloudflare docs, fetched 2026-11-26)

- **Compute:** Cloudflare's current official recommendation for Next.js is **Workers + `vinext`** — a Vite-based adapter added non-destructively (`vinext init`; `next dev` keeps working). Documented support: App Router, RSC, Server Actions, SSR, SSG, **ISR**, **middleware and `proxy.ts` routes**, Cloudflare bindings; image optimization "partially supported — available at request time". `vinext` is **beta**: Cloudflare requires running `npx vinext check` and reviewing its compatibility dashboard before adopting for an existing production app. **OpenNext (`@opennextjs/cloudflare`)** remains a supported alternative path. Classic Cloudflare Pages is not the recommended target for full-stack Next.js.
- **Database:** **Hyperdrive** accelerates access to **any PostgreSQL/MySQL** database from Workers, is available on **Free and Paid plans**, and has an official **Prisma ORM** integration page (Neon, Supabase, RDS, etc. listed as supported providers). Requires the `nodejs_compat` flag and a `hyperdrive` binding.
- **Storage:** **R2** supports **presigned URLs** via the S3-compatible API (docs include `aws4fetch` and `aws-sdk-js-v3` examples), **public buckets over custom domains** (with caching/WAF), and r2.dev development URLs.
- **Images:** **Cloudflare Image Transformations** serve optimized variants via `https://<zone>/cdn-cgi/image/<options>/<source>` from a zone or Worker, with edge caching and configurable allowed origins (can source from R2). Plan/cost to confirm for the account tier.

## 2. Current Vercel/Supabase touchpoints (evidence)

| Concern | Today | Files |
|---|---|---|
| Hosting/deploy | Vercel | `vercel.json`, `DEPLOYMENT.md` |
| Database | Supabase Postgres via Prisma 5.22; `connection_limit=5` defaults; pooler guidance | `lib/prisma.ts:10-36`, `.env.example:5-14` |
| Object storage | Supabase Storage (priority) → S3 → local; private quarantine pattern | `lib/storage.ts`, `lib/storageProvider.ts` |
| Image optimization | sharp server-side re-encode | `/api/uploads/optimize`, `lib/imageOptimizer.ts` |
| Background jobs | In-process polling loop (module timers, HMR/build guards) | `lib/queue.ts:295-323`, `app/db.ts` |
| Analytics | Vercel Analytics behind consent gate | `components/ConsentAwareAnalytics.tsx` |
| CSP hosts | `*.supabase.co`, `va.vercel-scripts.com` | `proxy.ts:12-28` |
| Env schema | `SUPABASE_*`, `S3_*` variables | `lib/env.ts`, `.env.example` |
| Local DB tooling | Supabase CLI config | `supabase/` |

## 3. Target architecture

| Concern | Target | Notes |
|---|---|---|
| App hosting | **Cloudflare Workers + static assets** via adapter — `vinext` recommended, OpenNext fallback | Same dashboard/deploy UX the owner expects from "Cloudflare Pages"; classic Pages (`next-on-pages`) is edge-only and not recommended for this Node-dependent app |
| Database | **Neon Postgres** (owner decision 2026-11-26) — schema + 4 migrations unchanged — via **Hyperdrive** + Prisma driver adapter | Free tier; officially documented Prisma + Hyperdrive path; Neon branches can give per-environment databases |
| Object storage | **R2**: `<bucket>` (public media) + `<bucket>-quarantine` (private) | Preserves the existing scan→promote security flow; S3-compatible presign |
| Media URLs | **R2 public custom domain** (durable, cached) | Replaces persisted 24h signed URLs → resolves finding M-2; CSP gains one media host |
| Image optimization | **Image Transformations** at the edge; `images.unoptimized = true` | Retires `/api/uploads/optimize`; `sharp` removed (native libvips — cannot run on Workers) |
| Background jobs | Extract `processQueue()` behind admin-gated `POST /api/queue/drain` + **Cron Trigger** | `Job` table unchanged; resolves H-6 (scale-to-zero); Queues/Workflows optional Phase 2 |
| Rate limiting | **Unchanged** — Upstash REST (fetch-based, Workers-compatible) | Optional later: Cloudflare Rate Limiting binding |
| Email | **Unchanged** — SendGrid via HTTPS | Verify `@sendgrid/mail` under workerd; fallback = direct REST calls |
| Auth | **Unchanged design** — next-auth v5 Credentials/JWT, bcryptjs (pure JS) | Spike-verify session round-trip under `nodejs_compat` |
| Analytics | **Cloudflare Web Analytics** behind the existing consent gate | Removes `@vercel/analytics`; CSP host swap |
| Errors | Sentry client SDK unchanged; server path per spike (`@sentry/*` Workers support), fallback = Workers observability logs | |
| CSRF/CSP | **Unchanged mechanics** — `proxy.ts` (vinext documents proxy-route support) | Host lists updated only |

## 4. Code changes (file-level)

1. `lib/prisma.ts` — instantiate via Prisma driver adapter bound to Hyperdrive (`@prisma/adapter-pg` / Neon adapter; Prisma ≥6 upgrade recommended in the same window — adapters stable there). Keep the URL-default logic for non-Workers environments.
2. `lib/storage.ts` — add `R2StorageProvider implements StorageProvider` (aws4fetch; presigned PUT binding `ContentType`, ~600s TTL; quarantine routing preserved). Retire the Supabase provider; keep the local dev provider.
3. `lib/queue.ts` — gate the module-level auto-start loop off on Workers; add the drain route + cron; keep the stale-job recovery sweep inside the drain.
4. `next.config.js` — `images.unoptimized = true`; drop S3/Supabase `remotePatterns`; add the R2 media domain.
5. `proxy.ts` — CSP host lists: remove `*.supabase.co` and `va.vercel-scripts.com`; add the media domain + Cloudflare beacon.
6. `components/ConsentAwareAnalytics.tsx` — Cloudflare Web Analytics beacon behind the same consent gate.
7. `instrumentation.ts` / `instrumentation-client.ts` — per spike outcome.
8. `lib/env.ts` + `.env.example` — replace `SUPABASE_*`/`S3_*` with R2 credentials + Hyperdrive guidance.
9. Remove `supabase/`, `vercel.json`; rewrite the stack sections of `DEPLOYMENT.md`, `README.md`, `QUICKSTART.md` (also clears the stale SQLite/LyricGame references, finding M-4).
10. `package.json` — remove `@vercel/analytics`, `sharp`, `@aws-sdk/*` (→ `aws4fetch`); add `wrangler` + adapter devDeps and deploy scripts; CI gains a gated deploy job.

## 5. What does NOT change

Prisma schema + all 4 migrations; all 43 route handlers' logic; zod validation; auth design; admin UI; Upstash rate limiting; fail-closed email policy; security headers/CSP mechanics; most unit tests (storage tests re-target the R2 provider).

## 6. Incidentally resolved findings

- **H-6** (queue vs serverless scale-to-zero) — via Cron Trigger + drain.
- **M-2** (persisted 24h signed URLs) — via R2 custom-domain public URLs.
- CSP media-host coupling simplified to one R2 domain.
- `sharp` removal unblocks the Workers runtime entirely.

## 7. Risks & mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| `vinext` beta gaps on Next 16 patterns used here (styled-jsx, `next/font`, dynamic `[id]` routes) | Medium | `npx vinext check` is the CF-0 gate; fallback = OpenNext adapter |
| Prisma adapter/Hyperdrive differences (pooling, build-time prerender DB access) | Medium | Keep the current build-time DB pattern; Hyperdrive `localConnectionString` for dev; integration checks in CF-0 |
| next-auth quirks on Workers (cookies, `__Secure-`, trustHost) | Medium | CF-0 spike includes a real admin-login round-trip; document required config |
| Image Transformations cost/plan availability | Low–Medium | Confirm in dashboard before CF-1; fallback: pre-optimized uploads + `unoptimized` |
| Cron/drain semantics under the chosen adapter | Medium | Verify scheduled-handler support at CF-0; drain endpoint is safe by design (atomic job claim) |
| Vendor lock-in | By design | Postgres + S3-compatible R2 keep exit paths open |

## 8. Phases

| Phase | Content | Exit criteria |
|---|---|---|
| CF-0 Spike (2–4d) | `vinext check`; minimal Workers deploy of the current app against a dev Postgres via Hyperdrive; verify build+ISR, proxy CSP/CSRF, admin login, rate limit, one presign upload | Compatibility report clean (or fallback chosen); no DNS change |
| CF-1 Storage & media (3–5d) | R2 buckets + custom domain; `R2StorageProvider`; Transformations; retire sharp endpoint; update tests | Upload→scan→promote works against R2; playback URLs durable |
| CF-2 Queue (2–3d) | Drain route + cron; job observability | Jobs drain on schedule; stale recovery verified |
| CF-3 Analytics/observability/docs (1–2d) | CF Web Analytics; Sentry decision; env + docs cleanup | Docs match target stack; CI green |
| CF-4 Cutover (1d) — **owner approval required** | DNS switch to Workers; soak period; rollback = DNS revert | All DEPLOYMENT.md post-deploy checks pass |

Dependencies: CF-0 → CF-1/2/3 (parallelizable) → CF-4. Database provider decided 2026-11-26: **Neon Postgres** (§9). The design phases (D1–D5 in `docs/product/DESIGN_PROPOSAL.md`) are independent and can run before or after migration; only CSP host lists and `next/image` guidance touch both tracks.

## 9. Open decisions

1. **Database provider — DECIDED 2026-11-26:** **Neon Postgres via Hyperdrive** (serverless Postgres, documented Hyperdrive+Prisma path, free tier; zero schema/migration changes). Cloudflare D1 was declined: it would have required a SQLite rewrite of the schema, column types, and migrations. CF-0 setup now unblocked: create the Neon project + dev branch, configure the Hyperdrive binding, wire the Prisma driver adapter.
2. Adapter: vinext vs OpenNext (decided by CF-0 results).
3. Image Transformations enablement + budget.
4. Whether the site's DNS zone moves to Cloudflare (required for the R2 custom domain and zone-scoped Transformations).

## 10. Config sketch

`wrangler.jsonc`: `compatibility_date` ≥ 2025-09; flag `nodejs_compat`; bindings: `HYPERDRIVE`, R2 buckets `MEDIA` + `QUARANTINE`; vars/secrets `UPSTASH_REDIS_REST_URL/TOKEN`, `SENDGRID_API_KEY`, `NEXTAUTH_SECRET`; cron `"* * * * *"`. Exact keys finalized per the chosen adapter's docs at CF-0.

> **Note (2026-12-13):** since this plan was drafted, the Vercel deployment gained an inline queue drain — every `enqueue()` processes the batch via Next.js `after()` (see `lib/queue.ts` and `DEPLOYMENT.md` §4), with a once-daily cron as safety net. Under that design H-6 is already mitigated on Vercel, and a Cloudflare Cron Trigger only needs to be a *safety net* (a less frequent schedule such as `"5 2 * * *"` is sufficient; the every-minute sketch above predates the inline-drain change). Re-validate at CF-0 against the then-current implementation.
