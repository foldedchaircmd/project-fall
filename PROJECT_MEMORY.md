# Project Frontline — Project Memory

## Identity
- Original, independent browser-based territorial strategy game.
- Territorial.io is a gameplay reference for readable real-time land expansion, troop commitment, attack, capture, defence, and AI competition.
- Do not use OpenFront as a codebase, engine, or dependency.
- Do not copy proprietary game code or assets.
- Long-term direction: a living world with settlements, population, buildings, forests, roads, trade, logistics, agriculture, and industry.

## Repository and working state
- Repository: https://github.com/foldedchaircmd/project-fall
- Current branch: `frontline/initial-playable-engine-20261227`
- Current source baseline commit: `49d551765a56b2f89213459143e35989bffea506`
- Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1
- The Vite + TypeScript project is imported at the repository root.
- Do not push to any older Project Frontline repository.
- Never force-push, reset, rewrite history, or overwrite unrelated work.

## Implemented baseline
- Deterministic procedural 480×270 fictional map with a dominant connected continent, smaller islands, ocean, lowlands, forests, and mountains.
- Pre-match map picker lets the player choose a valid mainland start.
- Six-player default skirmish: one human and five AI opponents.
- Territory ownership, connected land adjacency, troop generation/caps, committed forces, expansion, attacks, capture, defence, elimination and win/loss state.
- Neutral expansion requires a directly adjacent tile; enemy attacks require a shared land border.
- AI expands into reachable neutral land and can attack adjacent opponents.
- Terrain and ownership render on separate canvas layers.
- Camera: WASD/arrows, mouse drag pan, wheel zoom around cursor.
- HUD: ready troops/cap, committed troops, troop growth, land percentage, attack ratio, leaderboard, messages, and end-screen UI.

## Clean-install and official check results
Reported by Claude Sonnet 5.5 for commit `49d551765a56b2f89213459143e35989bffea506`:
- Environment: Linux, Node v22.24.0, npm 10.9.9.
- `npm ci`: passed; 0 vulnerabilities.
- `npm run typecheck`: passed.
- `npm test`: official Vitest 5.1.2, 1 test file, 19/19 passed.
- `npm run build`: passed; Vite 8.4.6, 14 modules, JS 26.87 kB, CSS 5.07 kB.
- A favicon link to `/favicon.svg` was added to `index.html` after the smoke test reported a favicon 404. Build passed afterward, but the browser was not reloaded to verify that exact fix.

## Browser verification completed
Claude reported using headless Google Chrome + Playwright against the production build and directly interacting with the game:
- Main menu appeared.
- Map picker opened; clicking valid mainland land enabled Deploy nation.
- Match launched with HUD and six-nation leaderboard.
- Clicking adjacent neutral land launched expansion; displayed land went from 0.1% to 0.7%, and committed troops rose then returned.
- Clicking owned land showed "already yours".
- AI nations expanded from about 0.1% to about 1.2% over ~15 seconds.
- WASD, arrow keys, mouse drag, wheel zoom in and out changed the rendered canvas.
- No page errors were reported; the favicon 404 was the only console error before the icon link was added.
- Start seed is intentionally random by default. Browser regression tests must set a fixed seed through `#in-seed`; do not remove the player's ability to choose a seed or force the production default to a constant just for tests.

## Not yet verified
- Full browser match from start through actual victory/defeat end screen.
- Long-match AI behaviour and strategic quality over several minutes.
- Balance and match pacing.
- Real GPU rendering (the recorded browser run used headless/software rendering).
- Touch input.
- Browser re-check of the favicon fix.
- Pause and simulation-speed controls do not exist yet.
- Multiplayer networking does not exist yet.
- No naval travel; isolated islands are not reachable by land expansion.
- No settlements, population, economy, trade, logistics, diplomacy, or deeper military systems yet.
- Browser smoke test currently exists only as an external temporary script at `/home/claude/smoke2.py`; it has not yet been committed to the repository.

## Source layout
- `src/sim/grid.ts`, `player.ts`, `expansion.ts`, `ai.ts`, `world.ts`
- `src/render/renderer.ts`
- `src/input/input.ts`
- `src/ui/start.ts`, `hud.ts`
- `src/main.ts`, `src/styles.css`
- `tests/sim.test.ts`
- Package scripts: `dev`, `build`, `typecheck`, `test`, `preview`.

## Session history
- First import attempt was blocked because the ZIP was not attached to that Claude session. No source changes were made in that attempt.
- Second attempt imported the baseline into the repo root and verified the clean install, official checks, and browser interactions as recorded above.
- Source import commit: `49d551765a56b2f89213459143e35989bffea506`.

## Immediate next task
Commit a reproducible browser smoke test to the repository. It must set a fixed seed, drive the real menu/map-picker/match flow, perform a real adjacent expansion, verify the land percentage changes, and exercise keyboard camera movement, drag-pan, and wheel zoom. Keep it deterministic and maintainable. Do not add gameplay features in that session. See `NEXT_SESSION.md`.
