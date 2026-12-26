# Next Claude Session — Real-World Map Foundation

Model: Claude Sonnet 5.5

## Hard session budget
- Work target: 12–15 minutes.
- Absolute stop: 17 minutes.
- Token target: 6,000–7,000 generated tokens.
- Hard ceiling: 8,000 generated tokens.
- One objective only. No long audit, broad architecture plan, or unrelated feature work.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, `SESSION_PROTOCOL.md`, and `MAP_AND_UI_DESIGN.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Current branch tip: `ceeec8d34ba1e635e78eb9f97c025a040a24c0e2`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

## Player feedback
The player confirmed the corrected broad-front expansion works well. Stop revisiting that mechanic. The next work is the actual world map and a complete, designed main menu/map selector, followed by the in-game HUD/other UI.

The current map is fictional. The player wants real geographic regions:
- Entire World
- Asia
- Southeast Asia
- Europe
- British Isles
- Russia
- Middle East

Each region must independently support:
- Small: 320×180
- Medium: 480×270
- Big: 640×360
- Large: 960×540

Region selects geographic coverage. Size selects simulation grid resolution/detail. They must be independent.

## Single objective for this session
Implement the first production-quality **real-world physical map data foundation** and typed region/resolution model. The main menu design is the following session, once real map previews are available.

### Data source
Use official Natural Earth physical land/coastline vector data:
- Official downloads: https://www.naturalearthdata.com/downloads/
- 1:10m physical vectors: https://www.naturalearthdata.com/downloads/10m-physical-vectors/
- 1:50m physical vectors: https://www.naturalearthdata.com/downloads/50m-physical-vectors/
- Terms: https://www.naturalearthdata.com/about/terms-of-use/

Catalogue checked 27 Dec 2026: Natural Earth lists 1:10m Land v5.1.1 (3.12 MB) and 1:50m Land v4.0.0 (446.47 KB). Natural Earth states hosted vector and raster data is public domain. Verify actual archive metadata and SHA-256 before recording provenance. Prefer 1:10m as the shared region source; use 1:50m for world scale only if a smaller source demonstrably helps performance.

### Deliverables
1. Add a compact, reproducible, offline map asset sourced from Natural Earth. No runtime external map APIs.
2. Preserve provenance: publisher, exact layer, scale, version, source URL, retrieval date, archive checksum, public-domain status and processing/simplification.
3. Add typed metadata for all seven regions with bounds and suitable projection. Handle antimeridian/world wrapping deliberately.
4. Add independent size presets with exact dimensions above. Region must not change size; size must not change region.
5. Implement deterministic offline projection/rasterization into land masks. Keep outputs compact.
6. Connect geographic land masks to the existing grid while preserving current terrain/ownership separation, AI and broad-front gameplay.
7. Keep the current procedural generator as fallback until real maps are visually verified.
8. Prove at least Entire World and Europe at two different sizes, including coastlines, land/water, connected start positions and AI spawn availability.
9. Add focused tests for region/size definitions, independent selection, projections, bounds, deterministic masks, connectivity and valid starts.

### Required verification
Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:browser`.

Open the game in a browser and inspect the actual geography at overview and close zoom. Test at least two regions and two sizes. Build success alone is not visual verification.

### Out of scope
- Do not redesign the main menu in this session; that is the following session and it must use the real map previews.
- No country ownership/borders masquerading as gameplay ownership.
- No settlements, economy, trade, logistics, diplomacy or multiplayer.
- Do not rework accepted broad-front expansion unless map integration reveals a specific regression.

### Finish
Commit and push to this branch. Update `PROJECT_MEMORY.md` and `NEXT_SESSION.md` with exact source version/hash, assets, regions/sizes, checks, browser evidence, limitations, commit SHA and the next task. Keep PR #1 draft; do not merge.

End with changed files, official checks, regions/sizes actually inspected, blockers, commit, PR link and one next task.
