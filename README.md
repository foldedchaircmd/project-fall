# Project Frontline

An original browser-based territorial strategy game. Territorial.io is a gameplay reference only; the engine, map, simulation, renderer, and game systems belong to Project Frontline. No OpenFront codebase or dependency is used.

## Repository status

This repository has been created for the fresh project. The current branch contains the production handoff and authoritative project memory. The runnable Vite/TypeScript source baseline must be imported from the supplied `project-frontline-updated.zip` archive into the repository root before normal development begins. Do not import `node_modules`.

## First setup

1. Extract the supplied source archive into the repository root (not into a nested project directory).
2. Keep `src/`, `public/`, `tests/`, `package.json`, `package-lock.json`, `tsconfig.json`, and the project documentation.
3. Install dependencies cleanly in the current environment.
4. Run `npm run typecheck`, `npm test`, and `npm run build` and fix environment or project failures.

See [HANDOFF.md](./HANDOFF.md) and [PROJECT_MEMORY.md](./PROJECT_MEMORY.md) before development.
