# Project Frontline — Handoff

## What we are making
An original browser-based territorial strategy game. Territorial.io is the reference for the immediate loop: choose a starting position, claim adjacent land, grow troops, choose attack strength, capture bordering territory, defend, and compete against AI. The code, engine, map, renderer, simulation, and assets are Project Frontline's own. Do not use OpenFront as a codebase or dependency.

The map is the game. Long term, the world should become visibly alive: settlements grow, buildings appear, forests and agriculture shape land, roads and transport connect places, and trade/logistics/economies develop. Do not build those systems until the current territorial game is reliable and enjoyable.

## Current playable foundation
- Vite + TypeScript browser project, imported at repository root.
- Procedural fictional 480×270 map with a dominant main continent, smaller islands, ocean, forests, lowlands, and mountains.
- Player-selected valid mainland starting position.
- Six-player skirmish with five AI opponents.
- Troop growth/caps, attack allocation, expansion, capture, defence, eliminations, and end-state logic.
- Clicking neutral land selects a direction/sector; a broad offensive pushes multiple tiles across the player's existing land frontier toward that sector. Enemy attacks require a shared land border.
- AI expands into reachable neutral land and can attack adjacent opponents.
- Terrain and ownership render on separate canvas layers.
- WASD/arrows, drag-to-pan, and wheel zoom.
- HUD with troop balance, committed troops, growth, land percentage, attack ratio, leaderboard, messages, and end screen.

## Verified baseline status
For the imported baseline commit `49d551765a56b2f89213459143e35989bffea506`, Claude reported:
- Linux, Node v22.24.0, npm 10.9.9.
- Clean `npm ci`: passed, 0 vulnerabilities.
- `npm run typecheck`: passed.
- `npm test`: official Vitest, 19/19 passed.
- `npm run build`: passed.
- Chromium + Playwright interaction: menu, start picker, match launch, adjacent expansion, own-territory rejection, AI expansion, keyboard movement, mouse-drag pan, and wheel zoom were exercised.
- This browser run used headless/software rendering, not a hardware-GPU validation.

## Current known limitations
- Procedural fictional geography only; no real-world map yet.
- No naval access to isolated islands.
- No multiplayer networking.
- No settlements, population, economy, trade, logistics, diplomacy, or deeper military systems yet.
- Long matches, strategic AI quality, balance, and victory/defeat end-screen behaviour still need browser verification.
- A committed, repeatable browser smoke test is the immediate next task.
- Pause and simulation-speed controls do not exist yet.
- The favicon link was added after the browser smoke test reported a 404; browser re-check of the fix remains outstanding.

## Non-negotiable production rules
- Do the actual coding. Do not stop at proposals, audits, or TODO lists.
- Work in this repository and a feature branch.
- Keep each session to one meaningful objective.
- Do not add unrelated systems or placeholder features.
- Run automated tests, typecheck and production build; report exactly what passed and failed. Browser verification and visual approval are player-owned: do not spend Claude sessions on browser automation or claim browser gameplay was verified.
- Never claim a build, test, browser session, or gameplay check passed unless it actually did.
- Commit and push real changes. Never force-push, reset, rewrite history, or overwrite user work.
- Update `PROJECT_MEMORY.md` after every meaningful session; it is the source of truth for later Claude sessions.
- Do not ask the user to run terminal commands. Use available tools yourself; report access limitations clearly.

## Future feature direction
1. Make core territory gameplay, map, controls, troop system, AI, and match pacing excellent.
2. Add visible settlements on the actual map: villages, homes, farms, workshops, towns, cities, construction, tiny pixel-art residents/vehicles.
3. Connect population, housing, employment, food, resources, production, and prosperity.
4. Add roads, transport, trade, logistics, forests, agriculture, and industry.
5. Add countries, diplomacy, policies, society, and deeper warfare.
6. Add multiplayer when deterministic simulation and synchronization are ready.

## Visual inspiration
The user's reference images are mood/quality guidance only: detailed geographical maps, readable terrain/forest variation, small buildings and sprites, markets/trade, and visible transport/logistics. Do not copy other games' assets or UI. Keep map readability first; do not turn the game into a generic dashboard.


## Updated player priorities
- Broad, contiguous, multi-tile frontier expansion directed by the selected neutral land sector. Avoid one-tile route trails and stacked parallel orders.
- Real-world map theatres: Entire World, Asia, Southeast Asia, Europe, British Isles, Russia, Middle East; independent Small/Medium/Big/Large board resolutions.
- A deliberate WWII-era operational map-room interface. Map is primary; avoid generic dashboard, glassmorphism, random gradients and noisy decorative UI.
- Refined pixel-art rendering with coherent terrain clusters and clean ownership borders, not per-tile gritty noise.
- See MAP_AND_UI_DESIGN.md for detailed design and Natural Earth data guidance.


## Confirmed next development phase — map and interface
The player has tested the broad-front expansion correction and confirmed it works well. Treat core frontier expansion as stable; do not rework it without new evidence.

The next focus is the geographical map system and a cohesive UI redesign:
1. Real-world physical map data and a region/size model.
2. WWII operational map-room main menu with real region previews and deployment controls.
3. Matching in-game HUD and other secondary UI.
4. More polished pixel-art map rendering with coherent terrain clusters and restrained ownership edges.

Region presets: Entire World, Asia, Southeast Asia, Europe, British Isles, Russia, Middle East.
Map sizes: Small (320×180), Medium (480×270), Big (640×360), Large (960×540). Region and size are independent.
See MAP_AND_UI_DESIGN.md for the exact requirements and design principles.


## Real-world geography — verified foundation
- Natural Earth 1:50m land polygons are pinned to immutable source repository commit `f1890d9f152c896d250a77557a5751a93d494776`; see `src/geo/PROVENANCE.json` for source and processed hashes.
- Seven theatres are implemented: Entire World, Asia, Southeast Asia, Europe, British Isles, Russia, Middle East.
- Four independent grid sizes are implemented: 320×180, 480×270, 640×360, 960×540.
- Procedural fictional geography remains available.
- CI successfully tested World Medium, Europe Medium, World Large and British Isles Big. The data is physical land/water only, not historical borders or biome detail.
- Known connectivity limits: World starts on the largest connected landmass; the Americas require naval travel; the British Isles match is anchored on Great Britain and Ireland is not land-connected.

## Next phase — UI design and production
The player has confirmed broad-front expansion works well and wants the next development focused on:
1. A full WWII operational command-room main menu/map selector based on real live map previews.
2. A matching in-game HUD and secondary UI redesign.
3. Terrain rendering polish to reduce gritty per-tile noise and overly dark ownership edges.

The map selector must use real map previews from the chosen theatre/size, not placeholders. Region and size remain independent. See MAP_AND_UI_DESIGN.md and NEXT_SESSION.md.

## Living Towns (2026-12-27)
- `src/sim/towns.ts`: visible growth and roads. `src/render/{townArt,borders}.ts`: pixel towns, carts, smooth outlines.
- The administration panel is replaced by the bottom dock and town card. Minimum town spacing is now 4 cells.
- Unchecked: conquest cutting a road, mines, large maps, balance.
