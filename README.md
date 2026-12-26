# Project Frontline

An original browser-based territorial strategy game. Territorial.io is a gameplay reference only; the engine, map, simulation, renderer, and game systems belong to Project Frontline. No OpenFront codebase or dependency is used.

## Current playable baseline

- Seven real-world theatres from Natural Earth physical land data (World, Asia, Southeast Asia, Europe, British Isles, Russia, Middle East), with a procedural fictional fallback.
- Four independent map sizes: 320×180, 480×270, 640×360, 960×540.
- Offline land geometry asset with source/licence/checksum provenance.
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
npm run test:browser   # real Chromium gameplay test, fixed seed 20261227
npm run preview
```

`npm run test:browser` needs a Playwright Chromium install (`npx playwright install chromium`) and starts and stops its own dev server. Set `FRONTLINE_TEST_SEED` to use another seed, or `PW_HEADED=1` to watch it run. The game exposes a read-only `window.__frontline` handle only when the page URL contains `?e2e`.

## Current verification

The baseline was imported on the `frontline/initial-playable-engine-20261227` branch. The first clean Linux install passed with Node v22.24.0 / npm 10.9.9. Typecheck passed, official Vitest passed (19/19), and the production build passed. `npm run test:browser` passed twice with the same seed, covering the menu, location picker, match launch, own-territory rejection, adjacent expansion, AI expansion, keyboard camera movement, drag-pan, wheel zoom, favicon response and a clean console.

Natural Earth map CI passed clean install, typecheck, 23/23 tests, production build, the existing browser regression, and map launches for World Medium, Europe Medium, World Large and British Isles Big. Full-match end-screen behaviour, rival attacks in the browser test, long-match AI strategy, balance, touch support, late-match Large performance and hardware-GPU rendering still need verification. The main menu and in-game HUD remain due for a visual redesign.

## Project docs

- [HANDOFF.md](./HANDOFF.md) — game direction and feature roadmap.
- [PROJECT_MEMORY.md](./PROJECT_MEMORY.md) — authoritative implementation and verification record.
- [SESSION_PROTOCOL.md](./SESSION_PROTOCOL.md) — short-session accountability rules.
- [NEXT_SESSION.md](./NEXT_SESSION.md) — the next bounded Claude task.
