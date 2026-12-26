# Project Frontline — Project Memory

## Identity
- Original, independent browser-based territorial strategy game.
- Territorial.io is a gameplay reference for readable real-time land expansion, troop commitment, attack, capture, defence, and AI competition.
- Do not use OpenFront as a codebase, engine, or dependency.
- Do not copy proprietary game code or assets.
- Long-term direction: living settlements, population, buildings, forests, roads, trade, logistics, agriculture, and industry.

## Current baseline
- The supplied source package is `Project Frontline engine.zip` / the updated package `project-frontline-updated.zip`.
- Its Vite + TypeScript workspace is at the ZIP root (not a nested `project-fall/` folder).
- Main source modules: `src/sim/grid.ts`, `world.ts`, `player.ts`, `expansion.ts`, `ai.ts`, `src/render/renderer.ts`, `src/input/input.ts`, `src/ui/start.ts`, `src/ui/hud.ts`, and `src/main.ts`.
- The source package includes `package.json`, `package-lock.json`, `tsconfig.json`, `tests/sim.test.ts`, `README.md`, and this memory file.
- The uploaded workspace itself had no Git history or remote. This repository is the intended new home.

## Implemented gameplay in the supplied baseline
- Deterministic procedural 480×270 fictional map with a dominant connected continent, smaller islands, ocean, lowlands, forests, and mountains.
- Pre-match map picker where the player selects a valid mainland starting position.
- Six-player default skirmish: one human and five AI opponents.
- Troop generation, troop caps, committed forces, expansion, attack resolution, capture, and defence.
- Neutral expansion must border the player's territory; enemy attacks require a shared land border.
- AI expands into reachable neutral land and may attack adjacent opponents.
- Terrain and ownership render on separate canvas layers.
- WASD, arrow-key and mouse-drag camera panning; mouse-wheel zoom around cursor.

## Known scope limits
- Map geography is procedural and fictional, not a real-world map.
- No naval transport; isolated islands are not reachable by land expansion.
- No multiplayer server/network play yet.
- No settlement, population, economic, trade, logistics, diplomacy, or deeper military systems yet.
- Balance, AI difficulty, and victory timing still need longer playtesting.

## Verification status from the previous implementation session
- TypeScript check passed in the supplied environment.
- 19 simulation test cases passed in a temporary compatibility runner; this was not the official Vitest runner.
- Additional simulation smoke checks passed for starts, connected land, adjacent expansion, remote-target rejection, AI expansion, and AI attacks.
- A Chromium smoke test exercised menu, location picker, match launch, adjacent expansion, and camera controls without browser errors.
- Official Vite build and official Vitest execution were blocked by Windows-specific/missing Linux native dependencies in the supplied `node_modules`. A clean dependency install is still required.
- This is a reported prior-session verification record, not a substitute for rerunning checks after import.

## Repository
- Intended repository: https://github.com/foldedchaircmd/project-fall
- Current working branch: `frontline/initial-playable-engine-20261227`
- Do not push to any older Project Frontline repositories.
- Keep changes on a feature branch and use PRs. Never force-push, reset, or overwrite unrelated work.

## Immediate next steps
1. Import the supplied Vite source package into this repository root, preserving the complete source, tests, assets, and lockfile. Do not commit `node_modules`.
2. Install dependencies cleanly in the current environment; run official `npm run typecheck`, `npm test`, and `npm run build`.
3. Fix only import/build/test issues discovered. Do not begin new feature scope until the project is runnable from a clean install.
4. Once clean verification is achieved, play several matches and identify one concrete gameplay improvement from observed evidence.
5. Update this file at the end of every meaningful session with exact commits, checks, outcomes, blockers, and the single next task.

## Session 2026-12-27 — import attempt (BLOCKED, no source imported)
- Blocker: `project-frontline-updated.zip` was not present in the session workspace (searched the working directory, /mnt/attach, /mnt/user-data/uploads and the filesystem for any matching zip). No archive was extracted and no older project was substituted, per NEXT_SESSION.md.
- Not done: import, dependency install, `npm run typecheck`, `npm test`, `npm run build`, browser test. None of these ran; nothing about the baseline was re-verified.
- Environment noted: Node v22.24.0, npm 10.9.9 (Linux). The `gh` CLI token was invalid; repo access worked via the GitHub tool.
- Only this file changed. Gameplay and source are untouched.
- Next task: attach `project-frontline-updated.zip`, then run NEXT_SESSION.md unchanged (extract at repo root without node_modules, clean install, typecheck/test/build, browser test, commit, push).
