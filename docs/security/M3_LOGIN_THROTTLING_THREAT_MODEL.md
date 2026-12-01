# Threat Model — M3 Login Throttling Redesign

- **Scope:** `lib/credentials.ts` — throttling controls for the admin credentials provider.
- **Classification:** T3 (security-sensitive authentication control change).
- **Deployment impact:** none (no schema, env or infrastructure change; uses the existing Upstash-backed `checkRateLimit`, still fail-closed in production when unconfigured).

## Change summary

| | Before | After |
|---|---|---|
| Throttle key | `login:${ip}:${email}` (5 / 15 min) | Tier 1: `login-ip:${ip}` (10 / 15 min) |
| | | Tier 2: `login-acct:${email}` (30 / 15 min) |
| Distributed guessing vs one account | Unbounded — every fresh IP opened a new bucket | Bounded to 30 attempts / 15 min per account |
| Account-level observability | None | Distinct `per-account rate limit exceeded` log line (alert hook) |
| Order of checks | Single check | IP tier first, so IP-blocked attackers never consume account slots |

## STRIDE assessment

| Threat | Mitigation | Residual risk |
|---|---|---|
| Spoofing — password brute force from one source | Tier-1 per-IP cap (10/15 min); bcrypt cost 12; generic non-enumerable failures | Botnet IP rotation — bounded by Tier-2 account cap |
| Distributed brute force (rotating IPs) | Tier-2 caps total guesses per account at 30/15 min | ~2,880 guesses/day theoretical ceiling — infeasible against the 12+ char, 4-class password policy |
| DoS — admin lockout | IP tier checked first; tripping Tier 2 requires ≥3 distinct IPs at the per-IP cap, sustained across the window; lockout self-heals after 15 min | **Accepted residual:** any finite account-level cap can be exhausted by a sustained multi-IP attack. Documented trade-off; watch the alert signal. |
| DoS — shared NAT egress | Login surface is admin-only (role gate); 10/15 min per IP is generous for 1–2 admins | Several admins behind one NAT failing repeatedly can exhaust the IP bucket |
| Information disclosure | `emailHash`/`ipHash` (salted SHA-256 prefixes) only; no plaintext PII in auth logs | — |
| Repudiation / monitoring | Separate log lines for per-IP vs per-account denials | No automated alert wired yet — operator should alert on `per-account rate limit exceeded` |
| Fail-open | Unchanged fail-closed behaviour in production without Upstash | Dev-only fallback allows all requests (pre-existing, non-production) |

## Test coverage (`lib/__tests__/credentials.test.ts`)

- Tier keys and thresholds are applied in order (`login-ip` 10/900 then `login-acct` 30/900).
- Per-IP trip short-circuits: account limiter never consulted, DB never touched.
- Per-account trip denies and emits the alert log line without plaintext PII.
- Fail-closed limiter responses still deny every attempt.

## Operational follow-ups (out of scope here)

1. Wire an alert/log drain on the `per-account rate limit exceeded` signal.
2. If lockout attempts recur, add CAPTCHA or 2FA before raising thresholds further.
