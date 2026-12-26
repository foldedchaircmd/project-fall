# Next Claude Session — Verify and Polish Broad-Front Expansion

Model: Claude Sonnet 5.5

## Hard session budget
- Target 12–15 minutes.
- Absolute maximum 17 minutes.
- Target 6,000–7,000 generated tokens; hard ceiling 8,000.
- One objective only. Do not use this session for a broad audit or unrelated feature work.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, `SESSION_PROTOCOL.md`, and `MAP_AND_UI_DESIGN.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Current correction commit: `f6c18e7744f224c77fa1fd45102ebc87dc2dd7c3`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

## Player feedback
The player's screenshot of the click-to-destination experiment showed thin, branching, one-tile trails. The player explicitly rejected that approach.

The route system has now been removed. Neutral clicks select a direction/sector; the normal territorial offensive pushes across a broad, unique, multi-tile frontier. Repeated neutral clicks redirect the current push instead of stacking several independent trail orders.

## Single objective
Playtest and tune the broad-front offensive so one neutral-sector click creates a convincing contiguous territorial expansion rather than a line or sparse tendrils.

### Inspect and implement only what is necessary
1. Verify that a distant neutral click starts a normal frontier attack with that sector used as a directional priority.
2. Confirm all unique neutral tiles adjacent to the owned border are considered; do not collapse the frontier to one selected tile per owned tile.
3. Confirm each tick claims several frontier tiles when the troop budget allows.
4. Confirm new claims remain connected to the player's existing territory.
5. Confirm a second neutral click redirects/refunds the previous order and leaves exactly one active human neutral offensive.
6. Confirm insufficient troops end the offensive cleanly and return leftovers.
7. Preserve AI expansion and enemy attacks. Enemy attacks still require a shared border.
8. Look at the actual browser map at close zoom and normal zoom. The territory should look like a growing area, not a route drawn on top of the map.

Do not make arbitrary troop-cost changes to compensate for a rendering problem. Change the expansion budget only if browser evidence shows the broad frontier is still too narrow despite a sufficient troop pool.

## Verification
Run:
- `npm ci`
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run test:browser` (twice if time allows)

Use the committed browser test. Do not report screenshots alone as proof; interact with a distant neutral sector, inspect actual owned tiles, confirm multiple tiles are claimed in a tick, and verify connectivity.

## Out of scope
No click-to-destination route system, no real-world geography import, no main-menu redesign, no new settlements/economy/trade/logistics, no multiplayer. Those remain separate milestones.

## Finish
Commit and push to this feature branch. Update `PROJECT_MEMORY.md` with exact results, browser evidence, commit SHA, known limits and one next task. Keep PR #1 draft; do not merge.

End with changed files, exact check outcomes, actual gameplay observed, blockers, commit SHA, PR link, and one next task.
