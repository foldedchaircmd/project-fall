# Project Frontline

An original browser-based territorial strategy game. Territorial.io is a gameplay reference only; the engine, map, simulation, renderer, and game systems belong to Project Frontline. No OpenFront codebase or dependency is used.

## Current playable baseline

- Procedural fictional geography with a main continent, smaller islands, ocean, forests, lowlands, and mountains.
- Player-selected mainland starting position.
- Six-player skirmish with one human and five AI opponents.
- Troop generation, attack commitment, adjacent expansion, enemy attacks, capture, defence, and match end-state logic.
- WASD and arrow-key camera movement, mouse-drag panning, and wheel zoom.
- HUD with troop balance, growth, attack ratio, leaderboard, and match messages.

## Development

Requirements: Node.js 22+ and npm.

```bash
npm ci
npm run dev
```

Checks:

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

## Current verification

The baseline was imported on the `frontline/initial-playable-engine-20261227` branch. The first clean Linux install passed with Node v22.24.0 / npm 10.9.9. Typecheck passed, official Vitest passed (19/19), and the production build passed. A headless Chromium + Playwright session exercised the menu, location picker, match launch, adjacent expansion, own-territory rejection, AI expansion, keyboard camera movement, drag-pan, and wheel zoom.

A committed, repeatable browser smoke test is the next development task. Full-match end-screen behaviour, long-match AI strategy, balance, touch support, and hardware-GPU rendering still need verification.

## Project docs

- [HANDOFF.md](./HANDOFF.md) — game direction and feature roadmap.
- [PROJECT_MEMORY.md](./PROJECT_MEMORY.md) — authoritative implementation and verification record.
- [SESSION_PROTOCOL.md](./SESSION_PROTOCOL.md) — short-session accountability rules.
- [NEXT_SESSION.md](./NEXT_SESSION.md) — the next bounded Claude task.
