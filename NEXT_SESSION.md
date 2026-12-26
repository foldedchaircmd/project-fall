# Next Claude Session — WWII Operational Main Menu and Map Selector

Model: Claude Sonnet 5.5

## Hard session budget
- Target: 12–15 minutes.
- Absolute maximum: 17 minutes.
- Token target: 6,000–7,000 generated tokens.
- Hard ceiling: 8,000 generated tokens.
- One coherent objective only. No broad audit, no architecture essay, no unrelated feature work.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, `SESSION_PROTOCOL.md`, and `MAP_AND_UI_DESIGN.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Current branch tip at handoff: `aeccbf772a45e81ba0ec8594802b9c8b444b0946`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

## Verified map foundation
The real-world map foundation is now committed and CI-verified:
- Natural Earth 1:50m land polygons, pinned to source repository commit `f1890d9f152c896d250a77557a5751a93d494776`.
- Compact asset `src/geo/land.json` and source/licence/checksum metadata `src/geo/PROVENANCE.json`.
- Regions: Entire World, Asia, Southeast Asia, Europe, British Isles, Russia, Middle East.
- Independent sizes: Small 320×180, Medium 480×270, Big 640×360, Large 960×540.
- Actual selected region and resolution are passed into the match generator.
- Procedural fictional geography remains as a selectable fallback.
- GitHub Actions run 51990259477 passed: clean install, typecheck, Vitest 23/23, build, existing browser test, and four actual map launches (World Medium, Europe Medium, World Large, British Isles Big) at about 10 ticks/s.
- Broad-front expansion is unchanged and player-approved.

Read PROJECT_MEMORY.md and MAP_AND_UI_DESIGN.md for source provenance, projection and known connectivity limitations.

## Single objective
Replace the temporary setup card with a genuinely designed **WWII-era operational command-room main menu and map selector**, wired to the actual Natural Earth map generator.

This session is UI-focused. Do not build new geography or gameplay systems.

### Functional requirements
1. Main screen shows a large actual map preview generated from current selected region and size. Do not use a placeholder, static stock image or generic generated map.
2. Theatre selector supports:
   - Entire World
   - Asia
   - Southeast Asia
   - Europe
   - British Isles
   - Russia
   - Middle East
   - Procedural (fictional fallback)
3. Map-size selector supports Small, Medium, Big, Large, independently of theatre.
4. Changing either selection rebuilds the preview using `buildMap` with the matching resolution. Preview and match must use exactly the same region, size and seed.
5. Keep nation name, opponent count and seed controls in a compact deployment/mission panel, visually secondary to the map.
6. Show accurate map metadata (theatre, grid size, land percentage, approximate geographic bounds) from actual data, not invented population or fictional intel.
7. Clear actions: select theatre, configure size/settings, choose starting location, deploy. Existing start-location selection and match launch must still work.
8. Selected/hover/keyboard-focus/disabled states and back navigation should be polished and consistent.
9. Add a focused browser test that changes region and size, confirms the preview changes, then deploys into the selected theatre and confirms the game uses the selected grid dimensions.
10. Keep current map generation, spawn rules and broad-front expansion logic unchanged.

### Visual direction
Make it feel like an authentic, well-designed WWII operational planning interface:
- restrained charcoal/navy/olive field surfaces;
- warm parchment/ivory primary text and cartographic annotations;
- muted brass for selected theatre, scale and focus states;
- restrained signal red only for command/alert/deploy accents;
- disciplined typography hierarchy: distinctive but readable title, clear body face, compact technical labels;
- consistent grid, alignment, spacing, margins, dividers, controls and panel widths;
- map dominates the screen; controls are grouped into a narrow and purposeful operations rail;
- cartographic detail should do the visual work. No fake classified stamps, fake unit codes or decorative nonsense.

Avoid generic SaaS dashboards, glassmorphism, arbitrary gradients, neon/glow, oversized rounded floating cards, random accent strokes, emoji, placeholder thumbnails, fake statistics and panels obscuring most of the map.

### Constraints
- Do not change the accepted broad-front expansion or AI.
- Do not add a new map source, more regions, new biome layers or naval mechanics.
- Do not redesign the in-game HUD in this session; that is the following task.
- Preserve the procedural fallback and existing URL/E2E hooks.
- Do not remove data or the provenance manifest.

### Verification
Run:
- `npm ci`
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run test:browser`
- `npm run test:maps`

Use Chromium at desktop and narrower viewport sizes. Exercise every region and size selection, confirm previews update correctly, then launch at least Europe/Medium and World/Small. Verify the selected region and exact resolution in the actual match. Take screenshots for comparison, but do not treat screenshots alone as functionality verification.

### Finish
Commit and push to this feature branch. Update `PROJECT_MEMORY.md` and `NEXT_SESSION.md` with the exact UI behaviour, actual browser checks, commit SHA, limitations and the following one-task objective. Keep PR #1 draft; do not merge.

End with changed files, exact checks, actual UI/browser actions, blockers, commit SHA, PR link and one next task.
