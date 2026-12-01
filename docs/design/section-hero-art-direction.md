# Section Hero Art Direction — Nerd Gauge

Design brief: `docs/design/ng-hiphop-section-hero-cline-prompt.md`

## Implemented hero set

All four sections use one shared presentation primitive (`components/SectionHero.tsx`)
plus a scoped variant on the Best Lyrics portal (`components/BestLyricsPortalClient.tsx`,
"THE CYPHER"). Shared treatment: cinematic photographic background, dark asymmetric
scrim (left-heavy on desktop, bottom-heavy on mobile), oversized condensed display
headline (`--font-display`), eyebrow label with skewed accent bar, CTA row. CSS-only
slow image drift, disabled under `prefers-reduced-motion`. All background images are
decorative (`alt=""`, container `aria-hidden`); copy never sits inside the image.

## Asset status

No image-generation MCP tool is available in this workspace, so the hero set currently
**reuses existing project imagery** (all local, no hotlinks). Original assets are still
to be supplied; when they are, place them under `public/images/section-heroes/` with the
names below — no code changes needed.

| Section                             | File in use                                                                                             | Planned final asset                                 | Generation prompt                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library / "The Vault"               | `section-heroes/vault.jpg` (copy of `public/images/a moody cinematic high contrast music studio d.png`) | `vault.webp`                                        | Wide cinematic photo of a dark underground hip-hop DJ studio, macro vinyl record on a turntable and headphones, mixer knobs and record sleeves, warm amber rim lighting with subtle acid-lime reflections, deep blacks, analog film grain, editorial music photography, no people, no text or logos, 16:9, clean negative space on left. |
| Community / "Voices From the Crowd" | `section-heroes/voices.webp` (copy of `public/images/community voice section.webp`)                     | `voices.webp` (re-shoot/replace at hero resolution) | Wide documentary editorial photograph of a small southern African hip-hop crowd at an intimate live cypher, candid expressive faces and raised hands, gritty direct flash and film grain, predominantly monochrome with a restrained acid-lime light accent, 16:9, left third dark and uncluttered.                                      |
| Gallery / "The Wall"                | `section-heroes/wall.webp` (copy of `public/images/gallery section.webp`)                               | `wall.webp` (re-shoot/replace at hero resolution)   | Wide editorial photograph of a rough concrete wall layered with vibrant abstract graffiti paint, spray-paint texture, aerosol haze, stencil shapes, splashes of cyan and magenta with small acid-lime accents, no readable text, letters, logos, people or watermark, 16:9, left side dark with uncluttered negative space.              |
| Competitions / "The Cypher"         | `section-heroes/cypher.jpg` (copy of `public/images/competition-bg.jpg`)                                | `cypher.webp`                                       | Wide cinematic editorial photo of a single studio microphone on a small underground hip-hop cypher stage, spotlight and slight atmospheric haze, blurred audience silhouettes, deep charcoal shadows, warm gold light with restrained acid-lime accent, 16:9, microphone on right half and dark clean negative space on left.            |

### Pending asset work

- Generate/source original 16:9 (or 2.2:1) WebP imagery per prompt above, target
  ≤ ~1920px wide, ≥ 300KB budget per file.
- Confirm subject placement sits on the right (desktop copy occupies the left column;
  `object-position` in `SectionHero` defaults to `70% center` and is per-hero tunable).

## Copy + CTA map (verified routes/anchors)

| Section             | Eyebrow                 | Headline              | Subhead                   | Primary CTA                                                         | Secondary CTA                                                                   |
| ------------------- | ----------------------- | --------------------- | ------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `/library`          | Nerd Gauge Library      | THE VAULT             | Stream. Discover. Vibe.   | `Browse the Library` → `#library-grid` (controls in `MusicLibrary`) | —                                                                               |
| Home Community      | Community               | VOICES FROM THE CROWD | Real fans. Real voices.   | `Read the Quotes` → `#community-quote-card`                         | `Share Your Voice` → `#community-quote-form` (submission form preserved)        |
| Home Gallery        | Gallery                 | THE WALL              | Art. Culture. Expression. | `Explore the Gallery` → `#graffiti-grid`                            | `Submit Your Art` → opens existing "Tag the Wall" modal (upload flow preserved) |
| `/game/best-lyrics` | Best Lyrics Competition | THE CYPHER            | Write. Compete. Win.      | `Enter Best Lyrics` → scrolls to submission form                    | `See Winners` → `#winners`, rendered only when winners exist                    |

## Accents

- Vault: volt-lime (`--color-volt`)
- Voices: volt-lime (off-white headline)
- Wall: volt-lime (cyan/magenta remain in imagery only, used sparingly)
- Cypher: warm gold `#FBBF24` eyebrow + volt edge
