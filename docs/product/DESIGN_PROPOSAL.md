# Design proposal — "Purple Stage"

**Date:** 2026-11-26 · **Status:** Proposal — awaiting owner approval · **Perspectives:** UI/UX Designer + Frontend Engineer
**Evidence basis:** Source review of `app/globals.css` (token system, lines 8–89), `components/Hero.tsx`, `components/Navigation.tsx`, `components/MiniPlayer.tsx`, `app/page.tsx`, and `docs/project/UX_AUDIT.md` (2026-11-02). No rendered-browser QA exists yet; rendered behavior must be verified during implementation (D5).

## 1. Goal

Owner directive (2026-11-26): bring the site's look and feel to parity with mainstream music platforms while keeping the Nerd Gauge identity. "Parity" is defined by the concrete patterns in §2, not by copying any single service.

## 2. Benchmark: what "at par" means

| Pattern (Spotify / Apple Music / SoundCloud / Bandcamp / Audius) | Status in this codebase |
|---|---|
| Persistent player bar: seek, prev/next, queue, volume | **Missing** — `MiniPlayer.tsx` has play/close only; 36×36px controls; no seek (UX_AUDIT Low) |
| Real queue behavior for "Play All" / "Shuffle" | **Missing** — both start a single track (`MusicLibrary.tsx`, UX_AUDIT Medium) |
| Artwork-led cards, uniform aspect ratios, hover-play | Partial — glass cards exist; hover-play overlay absent |
| Distinct loading / empty / error / no-results states | Partial — `Skeleton.tsx` and `EmptyState.tsx` exist; DB failures render as "empty catalog" (UX_AUDIT High) |
| Immersive artwork hero with gradient scrim | **Present and strong** (`Hero.tsx` — full-bleed art, staggered slogan, glow CTAs) |
| Seek bar with buffered indicator + timecodes | Missing |
| Artist identity page | Missing (hero only; single-artist site) |
| Competition as a showpiece journey | Form-first; needs countdown, prize showcase, entries gallery |

## 3. Current design DNA — keep

- Dark-first base (`--color-black:#030305`, `--color-dark:#0a0a0f`), brand set purple `#8B5CF6` / green `#10B981` / yellow `#FBBF24` / pink `#EC4899`, glow shadows, mesh-gradient background (`globals.css:8-89`).
- Glass system (`--glass-bg/border/blur`), radius scale 6–28px + pill, semantic text opacities, green `:focus-visible` rings, skip link, `sr-only` utility.
- Typography: Bebas Neue (display) / Barlow Condensed (UI) / Inter (body) / Dancing Script (accents), self-hosted via `next/font` (`globals.css:1-3`).
- Motion: framer-motion reveals, word-stagger hero, spring mini-player, nav scroll-progress; `prefers-reduced-motion` support (`globals.css`, UX_AUDIT).
- Mobile `BottomNavigation` + full desktop nav with `aria-current` and Escape handling.

**Verdict:** the foundation is modern and distinctive. The gap is *systematization and the playback experience* — not a rebrand.

## 4. Design direction: "Purple Stage"

Keep the identity; formalize it into a scalable system.

### 4.1 Token upgrades (`app/globals.css`, additive)

- **Surface scale:** `--surface-0` (page) → `--surface-3` (raised cards/popovers) to replace ad-hoc rgba mixes.
- **Elevation:** 4 levels + `--glow-playing` (now-playing pulse built on existing `--shadow-glow-purple`).
- **Spacing:** 4/8px scale (`--space-1..12`) alongside the existing `clamp()` section padding.
- **Type scale:** fluid `clamp()` display sizes; `font-variant-numeric: tabular-nums` for all timecodes.
- **Motion tokens:** 150/250/400ms + one standard ease; interactive feedback capped at ~200ms.
- **Contrast rule:** `--color-yellow` restricted to large text/badges; body-size accents use `--color-purple-light` / `--color-green-light`.

### 4.2 Component redesign (the parity items)

**P1 — Player system (highest impact)**
- `PlayerBar` (desktop, fixed bottom ~80px, surface-3 glass): 56px cover, title/artist, seek bar with buffered range + hover scrub, tabular timecodes, prev/play/next, shuffle/repeat, volume, queue toggle. Replaces `MiniPlayer` at desktop widths.
- `NowPlayingSheet` (mobile full-screen, swipe-down dismiss): large artwork, large seek, ≥44px transport controls, queue access. `MiniPlayer` remains as the collapsed mobile bar — with seek added.
- `QueueDrawer`: current queue, click-to-jump, clear.
- `lib/audioContext.tsx` gains `queue[]`, `playAt(i)`, `next()`, `prev()`, shuffle/repeat flags; the existing Media Session integration (ARCHITECTURE_ASSESSMENT §Audio) gains prev/next handlers.
- A11y: `aria-live="polite"` now-playing region; all controls ≥44px; visible focus.

**P2 — Library & release journey**
- `MusicLibrary`: grid/list toggle, sort (newest/title) + filter chips, artwork cards with hover-play, explicit **no-results** state (with clear-filters action), distinct **error** state with retry (fixes UX_AUDIT High), skeletons during fetch.
- New release-detail page (route proposed in §7): tracklist rows, distribution links, share actions.
- "Play All" / "Shuffle" build the real queue (depends on P1); relabel to match behavior.

**P3 — Hero & identity**
- Keep Hero; add subtle ken-burns on artwork (disabled under reduced-motion) and a "Listen / Watch / Compete" quick-link row. CTA copy stays neutral until the entrant-journey decision (ROADMAP Phase 0) lands.

**P4 — Competition portal showcase**
- Deadline countdown pill, prize highlights row, approved-entries gallery, sticky submit CTA; rules rendered in full (aligns TECHNICAL_DEBT #18).

**P5 — States system**
- Standardize `Skeleton`, existing `EmptyState`, new `ErrorState` (retry + request-id); `app/loading.tsx` gains `role="status"` text (UX_AUDIT Medium). Applied across homepage sections, library, portal, admin panels.

**P6 — Admin alignment (minimal)**
- Reuse tokens only; keep information density; resolve `no-explicit-any` warnings in touched panels.

### 4.3 Motion language

Reveal-on-scroll retained; ≤200ms interactive feedback; one standard easing curve; every animation gated on `prefers-reduced-motion`.

### 4.4 Accessibility commitments

WCAG 2.1 AA target: focus-visible everywhere, ≥44px touch targets, labels, aria-live player region, ≥4.5:1 body-text contrast, fully keyboard-operable player/queue. Verified with axe + manual keyboard/screen-reader pass at D5 (UX_AUDIT acceptance list).

### 4.5 Performance guardrails

No new runtime dependencies (framer-motion + existing stack suffice). Artwork through `next/image` with proper `sizes`; hero stays priority-loaded for LCP; player bar is a fixed overlay extending the existing `has-mini-player` body pattern — no layout shift.

## 5. Implementation phases

| Phase | Content | Files | Effort | Exit criteria |
|---|---|---|---|---|
| D1 | Token upgrade + states system | `globals.css`, `Skeleton.tsx`, `EmptyState.tsx`, new `ErrorState.tsx`, `app/loading.tsx` | S–M | Distinct states on homepage + library; tsc/lint/tests green |
| D2 | Player system | `audioContext.tsx`, new `PlayerBar`, `NowPlayingSheet`, `QueueDrawer`, `MiniPlayer.tsx` | M–L | Seek/prev/next/queue/volume work; Media Session updated; keyboard + SR pass |
| D3 | Library + release journey | `MusicLibrary.tsx`, library page, new release route | M | Grid/list/sort/filter; queued Play All/Shuffle; no-results + error states |
| D4 | Hero, portal, admin polish | `Hero.tsx`, `BestLyricsPortalClient.tsx`, admin panels | M | Countdown, entries gallery, token-aligned admin |
| D5 | QA pass | — | S | axe clean; 320–1440px visual check; reduced-motion verified; Lighthouse ≥90 |

Dependencies: D2 before D3 (queue). Entrant-journey copy in P3/P4 depends on the pending Phase 0 owner decision (ROADMAP) — neutral copy until then.

## 6. Non-goals (explicit)

No light theme; no admin redesign; no HLS/adaptive streaming; no component library or CSS-framework migration; no copy rebranding.

## 7. Open items for owner

1. Confirm dark-only direction (recommended).
2. Weight of reference styles: Spotify-style utility vs Apple-style art-led (proposal blends both: art-led hero + utility player).
3. Approve adding a release-detail route (`/releases/[id]` or equivalent) — a small page over existing `Song` data, no schema change.

