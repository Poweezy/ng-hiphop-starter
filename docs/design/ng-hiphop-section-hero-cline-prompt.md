# Cline Implementation Prompt — Nerd Gauge Section Hero Redesign

## Goal
Upgrade the section-entry visuals for **Library**, **Community**, **Gallery**, and **Competitions** in `Poweezy/ng-hiphop-starter` to an art-directed, premium Eswatini hip-hop editorial experience. This is a visual/UX implementation, not a site rebuild.

## Existing brand to preserve
- Dark warm-black canvas (`#0A0A0B` / `#121214`), warm off-white text (`#F2EFE7`), volt-lime accent (`#C9F73A`), subtle coral/purple/cyan as section-specific accents.
- Existing sharp poster geometry, grain/halftone texture, condensed display type, and `Bebas Neue`/Inter/Barlow fonts.
- Avoid generic startup SaaS cards, stock-photo aesthetics, heavy neon everywhere, or excessive glassmorphism.

## Section art direction
Create distinct section hero/banner compositions that use a cinematic photographic background, strong image overlay for readable text, oversized condensed headline, concise subhead, CTA(s), and a small section label. Images must be decorative backgrounds with empty/quiet space on the copy side (desktop), and be art-directed consistently as one set. Images should not contain embedded words, logos, UI, or typography. Prefer a wide crop (16:9 or 2.2:1), high resolution, subject placement away from the text area, responsive object-position, and dark enough to keep foreground contrast. Use assets under `public/images/section-heroes/`, WebP where feasible, and avoid adding large unoptimized files. If an image-generation MCP/tool is available in the workspace, use it to create original imagery from the prompts below. If not, don't block: implement with tasteful CSS gradients/textures and clearly document which assets remain to be supplied. Do not pull arbitrary copyrighted photos or hotlink remote images.

### 1) Library — “The Vault”
- Mood: intimate studio / vinyl archive / music discovery, premium underground.
- Visual: macro close-up vinyl record and turntable, headphones and studio equipment in deep shadow; warm amber highlights with subtle volt-lime reflections; film grain.
- Accent: volt-lime.
- Copy direction: `THE VAULT` / `Stream. Discover. Vibe.` CTA `Browse the Library` (use the actual existing route).
- Prompt for image asset: `Wide cinematic photo of a dark underground hip-hop DJ studio, macro vinyl record on a turntable and headphones, mixer knobs and record sleeves, warm amber rim lighting with subtle acid-lime reflections, deep blacks, analog film grain, editorial music photography, no people needed, no text or logos, 16:9, composition with clean negative space on left for title and CTA, detailed but not busy.`

### 2) Community — “Voices From the Crowd”
- Mood: human, welcoming, authentic; not a staged corporate group.
- Visual: candid southern African hip-hop audience / friends sharing a moment at a small live show or outdoor cypher, natural expressions, documentary flash, black-and-white or restrained color with lime accent overlay.
- Accent: off-white plus subtle cyan or volt.
- Copy direction: `VOICES FROM THE CROWD` / `Real fans. Real voices.` CTA `Read the Quotes` (anchor to the existing community quote section; preserve quote submission flow).
- Prompt: `Wide documentary editorial photograph of a small southern African hip-hop crowd at an intimate live cypher, candid expressive faces and raised hands, authentic streetwear, photographed with gritty direct flash and film grain, predominantly monochrome with a restrained acid-lime light accent, no stage logos, no words, no text, no watermarks, 16:9, keep the left third dark and uncluttered for headline and CTA.`

### 3) Gallery — “The Wall”
- Mood: raw, artistic, community-made.
- Visual: layered spray-painted wall, stencil and abstract paint marks, textures, aerosol haze; no readable graffiti words, no brand logos. Add color in small controlled bursts (magenta, cyan, volt) against charcoal.
- Accent: cyan/magenta used sparingly with volt as an edge marker.
- Copy direction: `THE WALL` / `Art. Culture. Expression.` CTA `Explore the Gallery` and secondary `Submit Your Art` (preserve existing gallery and upload behavior).
- Prompt: `Wide editorial photograph of a rough concrete wall layered with vibrant abstract graffiti paint, spray-paint texture, aerosol haze, stencil shapes, splashes of cyan and magenta with small acid-lime accents, southern African urban street-art energy, no readable text, no letters, no logos, no people, no watermark, 16:9, leave the left side dark with uncluttered negative space for overlay copy.`

### 4) Competitions — “The Cypher”
- Mood: stakes, craft, recognition, energy.
- Visual: single microphone in a spotlight, dark small-stage/cypher atmosphere, subtle smoke and audience silhouettes, hints of warm gold and volt-lime; no trophy cliché dominating.
- Accent: warm gold + volt.
- Copy direction: `THE CYPHER` / `Write. Compete. Win.` CTA `Enter Best Lyrics` and secondary `See Winners` if winners are available (do not invent or hardcode winner data; use existing data).
- Prompt: `Wide cinematic editorial photo of a single studio microphone on a small underground hip-hop cypher stage, spotlight and slight atmospheric haze, blurred audience silhouettes in background, deep charcoal shadows, warm gold light with restrained acid-lime accent, dramatic but realistic, no words, no logos, no watermark, 16:9, microphone on right half and dark clean negative space on left for headline and buttons.`

## Implementation scope
1. Inspect the existing section components, routes, CSS and shared layout before changing anything. Keep existing business logic, forms, database/API behavior, audio playback, submission moderation, competition eligibility, and routing intact.
2. Implement reusable presentation primitives where useful (e.g. a `SectionHero` component with image, overlay, eyebrow, heading, body, CTAs, and optional decorative label). Avoid unnecessary abstractions if each section's structure differs.
3. Integrate the section hero art and copy with:
   - `/library` (`MusicLibrary`)
   - Community quotes on home (`CommunityQuote` section)
   - Graffiti gallery on home (`GraffitiShowcase` section)
   - `/game/best-lyrics` (`BestLyricsPortalClient`) and/or the existing homepage competition banner. Choose the correct entry point after inspecting current UX; don't create redundant duplicate hero blocks.
4. Use real route/anchor targets verified in source. CTA links must work. Preserve forms and their submission states.
5. On small screens, stack copy over image with a strong gradient overlay; use responsive image crops and object positioning. Ensure CTAs wrap and never overflow.
6. Add subtle motion only: image drift or small entrance animations, no constant movement; honor `prefers-reduced-motion`. Ensure no animation causes layout shifts.
7. Keep accessibility: semantic headings, descriptive alt text for non-decorative imagery, `aria-hidden` for decorative background layers, keyboard-accessible CTAs, visible focus, and WCAG AA text contrast. Do not place text inside the image itself.
8. Optimize image assets (reasonable dimensions, WebP/AVIF if supported by project conventions), use `next/image` with correct `sizes` and priority only for the first visible hero, and avoid unnecessary client-component expansion.
9. Follow existing code patterns and lint/type conventions. Do not change global tokens unless the change is demonstrably needed. Do not add dependencies unless justified.
10. If an image asset is missing, implement the CSS fallback so the section still looks intentional. Add a short `docs/design/section-hero-art-direction.md` listing asset names, prompt descriptions, and any asset-generation work still pending.

## Acceptance criteria
- Each of the four sections has a clearly distinct, recognizable hero/banner visual.
- The four images share a consistent photography/texture treatment but each has a unique subject and accent.
- Headline and CTA are readable at desktop and mobile with no overlap.
- All CTA links point to real routes/anchors.
- Existing content, forms, audio, submissions, competition logic, and moderation remain functional.
- No new runtime errors, broken image references, or hydration warnings.
- Run and report: typecheck (if available), lint, unit tests, production build. If environment/database secrets prevent a check, report the exact blocker rather than claiming it passed.
- Add screenshots or a brief QA checklist if browser automation is available; otherwise report manual QA steps.
- Keep the PR/change focused on this visual redesign. Do not fix unrelated bugs in this pass.

## Files to inspect first
- `app/page.tsx`
- `app/library/page.tsx`
- `app/game/best-lyrics/page.tsx`
- `components/Hero.tsx`
- `components/MusicLibrary.tsx`
- `components/CommunityQuote.tsx`
- `components/GraffitiShowcase.tsx`
- `components/CompetitionBanner.tsx`
- `components/BestLyricsPortalClient.tsx`
- `app/globals.css`

## Cline execution instructions
Use the installed team roles selectively: **UI/UX designer → frontend specialist → accessibility reviewer → QA reviewer**. Have the UI/UX role first produce a short implementation plan, then the frontend role implement. The accessibility and QA roles review the changed files and test results. Avoid launching every specialist for a small visual change. Make changes in a dedicated branch; don't push or merge without explicit approval. Summarize changed files, visual decisions, asset status, tests, and any blockers at the end.
