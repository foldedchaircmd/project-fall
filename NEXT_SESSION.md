# Next Claude Session — Real-World Geography Foundation

Model: Claude Sonnet 5.5

## Hard session budget
- Target 12–15 minutes.
- Absolute maximum 17 minutes.
- Target 6,000–7,000 generated tokens; hard ceiling 8,000.
- One objective only. Avoid broad audits, long architecture essays, and unrelated UI work.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, `SESSION_PROTOCOL.md`, and `MAP_AND_UI_DESIGN.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Latest source commit before this session: `3594fd1a9985258c91c07967199ead3d9df49283`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

## Status to preserve
The one-tile click-to-destination route experiment was removed after the player rejected the thin branching trails it produced.

The current tested mechanic is broad directional frontier expansion:
- Clicking a distant neutral land sector prioritizes the direction of the broad push.
- The offensive claims multiple unique tiles along the existing owned border per tick.
- A second neutral-sector click redirects/refunds the previous order rather than stacking independent trail-like attacks.
- New claims remain connected; no destination teleport.
- AI behaviour is unchanged.

The correction passed clean install, typecheck, 20/20 Vitest tests, production build, and two identical-seed Playwright browser runs. Read PROJECT_MEMORY.md for the exact evidence.

## Single objective
Build the first **real-world physical geography foundation** from Natural Earth data and expose a typed region/size model.

### Regions
- Entire World
- Asia
- Southeast Asia
- Europe
- British Isles
- Russia
- Middle East

### Independent map sizes
- Small: 320×180
- Medium: 480×270
- Big: 640×360
- Large: 960×540

Region selects geographical extent; size selects playable grid resolution/detail. Never conflate these settings.

### Implementation
1. Use Natural Earth public-domain land/coastline polygons. Preserve exact dataset name, version, scale, source URL and provenance.
2. Prefer an appropriate compact world dataset (usually 1:50m) with more detailed regional data only if justified. Do not add runtime external API dependencies or commit huge unprocessed GIS source files.
3. Implement deterministic offline preprocessing/rasterization into land masks.
4. Use an appropriate projection per map extent; do not stretch raw longitude/latitude directly into the game grid.
5. Add typed region metadata and independent size presets.
6. Prove at least Entire World and Europe render as sensible physical geography with coastlines, water, connected land and valid start positions.
7. Keep the current procedural map as a fallback until real geography has been inspected in the browser.

### Verification
Run `npm ci`, typecheck, Vitest, build, and `npm run test:browser`. Inspect at whole-map and close zoom. Do not call the maps finished based solely on a successful build.

## Out of scope
No menu redesign, no settlement/economy/trade/logistics systems, no diplomacy, no multiplayer, and no one-tile route expansion. The WWII command-room menu and renderer polish remain later sessions.

## Finish
Commit and push to this branch. Update PROJECT_MEMORY.md with the exact data source/version, asset size, region/size model, verification and browser evidence, commit SHA, blockers and one next task. Keep PR #1 as draft; do not merge.

End with concise changed-file, check, browser-evidence, blocker, commit, PR and next-task details.
