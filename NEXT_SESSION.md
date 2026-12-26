# Next Claude Session — Real-World Geography Foundation

Model: Claude Sonnet 5.5

## Hard session budget
- Target 12–15 minutes.
- Absolute maximum 17 minutes.
- Target 6,000–7,000 generated tokens; hard ceiling 8,000.
- One objective only. No broad audit, no architecture essay, no unrelated UI work.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, `SESSION_PROTOCOL.md`, and `MAP_AND_UI_DESIGN.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Current source commit: `1ca24ff02bc0c928f31f2732ae1ba74e0f4f22b2`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

## Player feedback
The player tested the initial game and likes the core direction. They want real-world geography and a serious map selector:
- Entire World
- Asia
- Southeast Asia
- Europe
- British Isles
- Russia
- Middle East

Each region must independently support four map resolutions:
- Small: 320×180
- Medium: 480×270
- Big: 640×360
- Large: 960×540

Region selects geographical extent. Size selects grid resolution/detail. Never conflate the two.

The player also wants polished pixel-art terrain rather than per-tile gritty noise, and a carefully art-directed WWII-era operational map-room interface. Full detail is in `MAP_AND_UI_DESIGN.md`.

## Single objective
Implement the first **real-world geography foundation** using Natural Earth data, and define a clean data model for all requested region and size presets.

### Do this
1. Read the official Natural Earth terms and dataset documentation. Use public-domain coastline/land polygons; preserve the exact source, scale, version, and attribution/provenance in the repo.
2. Prefer the 1:50m land dataset as a compact world-wide starting asset, or 1:10m if a region-specific detail slice is necessary. Do not commit unprocessed huge GIS downloads or introduce runtime network dependencies.
3. Create an offline, deterministic preparation/rasterization path that converts the prepared land geometry into a land mask for a requested region and grid resolution. Choose and document a suitable map projection; do not stretch raw latitude/longitude directly into a rectangle.
4. Add a typed region catalog for Entire World, Asia, Southeast Asia, Europe, British Isles, Russia, and Middle East. Each entry needs explicit geographical bounds and projection/configuration appropriate to its extent.
5. Add the four independent size presets (Small, Medium, Big, Large) with the target resolutions above. Ensure region and size are separate parameters in the map-generation API.
6. Prove the pipeline end-to-end for at least the Entire World and Europe, including sensible coastlines, water/land distinction, stable seeds, and connected land suitable for player starts. Do not silently call these historically accurate political maps; this milestone is physical geography only.
7. Keep the current fictional generator available as a fallback until the real geography is verified. Do not break the existing match or tests.

### Tests and verification
- Tests for every region preset and every size preset being valid and independently selectable.
- Deterministic rasterization (same source + region + size -> same land mask).
- Ocean is impassable; land connectivity and start-site selection work.
- Tests for projection/bounds and grid dimensions.
- Run `npm run typecheck`, `npm test`, `npm run build`, and the committed `npm run test:browser`.
- Open the map in a browser and inspect it at whole-map and close zoom. A successful build is not proof that the geography looks right.

### Out of scope
- Do not redesign the main menu yet.
- Do not redesign the terrain texture palette in this session.
- Do not add settlements, economy, trade, logistics, diplomacy, or multiplayer.
- Do not add modern country borders unless separately sourced, dated, and explicitly represented as a cartographic overlay (never as ownership).

### Finish
Commit and push to this feature branch. Update `PROJECT_MEMORY.md` with the exact data source/version, generated asset sizes, region/size model, checks and browser evidence, commit SHA, limitations and the single next task. Keep PR #1 draft; do not merge.

End with changed files, exact test outcomes, what geography was actually inspected in browser, blockers, commit SHA, PR link, and one next task.
