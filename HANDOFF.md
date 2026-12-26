# Project Frontline — Handoff

## What we are making
An original browser-based territorial strategy game. Territorial.io is the reference for the immediate loop: choose a starting position, claim adjacent land, grow troops, choose attack strength, capture bordering territory, defend, and compete against AI. The code, engine, map, renderer, simulation, and assets are Project Frontline's own.

The map is the game. Long term, the world should become visibly alive: settlements grow, buildings appear, forests and agriculture shape land, roads and transport connect places, and trade/logistics/economies develop. Do not build those systems until the current territorial game is reliable and enjoyable.

## Current playable foundation (supplied workspace)
- Vite + TypeScript browser project.
- Procedural fictional map with land, ocean, forests, lowlands, mountains, and coast.
- Player-selected starting position.
- Six-player skirmish with five AI opponents.
- Troop growth, attack allocation, expansion, capture, defence, and AI expansion/attacks.
- Adjacency restrictions on expansion and enemy attacks.
- Separate terrain/ownership rendering layers.
- WASD/arrows, drag-to-pan, wheel zoom.

## Current known limitations
- This is a baseline, not a finished game.
- Only procedural fictional geography; not yet a real-world map.
- No naval access to isolated islands.
- No multiplayer networking.
- Economy, living settlements, population, trade, logistics, and industry are future features.
- Balance, AI strategy, and full-match pacing need real player testing.
- The source archive's copied Windows node_modules caused Linux native dependency failures. Reinstall cleanly; do not reuse node_modules.

## Non-negotiable production rules
- Do the actual coding. Do not stop at proposals, audits, or TODO lists.
- Work in the intended repository and a feature branch.
- Keep each session limited to one meaningful, playable improvement.
- Do not add unrelated features or placeholder systems.
- Run checks, launch the browser, interact with the affected gameplay, and report exactly what was and was not verified.
- Never claim a build, test, browser session, or gameplay check passed unless it actually did.
- Commit and push real changes. Never force-push, reset, or overwrite unrelated work.
- Update `PROJECT_MEMORY.md` after every meaningful session. It is the source of truth for later Claude sessions.
- Do not ask the user to run terminal commands. Use available tools yourself; report access limitations clearly.

## Future feature direction
1. Make core territory gameplay, map, controls, troop system, AI, and match pacing excellent.
2. Add visible settlements on the actual map: villages, homes, farms, workshops, towns, cities, construction, tiny pixel-art residents/vehicles.
3. Connect population, housing, employment, food, resources, production, and prosperity.
4. Add roads, transport, trade, logistics, forests, agriculture, and industry.
5. Add countries, diplomacy, policies, society, and deeper warfare.
6. Add multiplayer when deterministic simulation and synchronization are ready.

## Visual inspiration
The reference images supplied by the user are mood/quality guidance only: detailed geographical maps, readable terrain/forest variation, small buildings and sprites, markets/trade, and visible transport/logistics. Do not copy other games' assets or UI. Keep map readability first; do not turn the game into a generic dashboard.
