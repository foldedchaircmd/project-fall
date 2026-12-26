# Next Claude Session — Import the Baseline and Make It Reproducible

Model: Claude Sonnet 5.5

## Hard session budget
- Work for 12–15 minutes; absolute maximum 17 minutes.
- Target 6,000–7,000 generated tokens; absolute maximum 8,000 generated tokens.
- Start the timer before doing work. Stop when either limit is reached.
- Do not use the session for a long audit, architecture proposal, or unrelated feature work.
- Finish with a coherent commit, even if the outcome is that a blocker is clearly documented.

## Context
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, and `SESSION_PROTOCOL.md` first.

The target repository is:
https://github.com/foldedchaircmd/project-fall

Current working branch:
`frontline/initial-playable-engine-20261227`

The repository currently contains the handoff, memory, and session protocol. It does NOT yet contain the runnable game source.

The user must provide the updated source archive:
`project-frontline-updated.zip`

It contains the latest corrected Vite/TypeScript baseline. Use that archive, not an older prototype. Do not import `node_modules`.

## Single objective
Import the supplied game source archive into the root of this repository and establish a clean, reproducible development environment.

### Do this
1. Locate the attached `project-frontline-updated.zip` in the working environment. If it is not present, stop and ask for that exact archive; do not silently substitute an older project.
2. Extract it into the repository root. Do not leave the project nested under another `project-fall/` folder.
3. Preserve all application source, public assets, tests, package manifests, lockfile, TypeScript configuration, README, and project memory. Keep the existing repository handoff files.
4. Do not copy `node_modules`, `dist`, caches, or operating-system-specific generated files.
5. Inspect the package scripts and lockfile only as needed. Run a clean dependency installation using the repository's current Node/npm environment.
6. Run the official commands: `npm run typecheck`, `npm test`, and `npm run build`.
7. Fix only issues required to make this imported baseline install, typecheck, test, and build cleanly. Do not add gameplay features in this session.
8. Start the game and verify the menu, map picker, match launch, a player expansion action, and camera controls in a real browser. Record any browser/GPU limitations accurately.
9. Commit and push the source import and any necessary setup fixes to the current feature branch. Keep the existing draft PR updated.
10. Update `PROJECT_MEMORY.md` with the actual source import, exact commands and results, browser actions performed, commit SHA, blockers, and one next task.

## Acceptance criteria
- The actual game files are present at repository root.
- A clean dependency install succeeds, or the precise external blocker is recorded.
- Official typecheck, tests, and build have real recorded outcomes; do not substitute a custom test harness without explicitly labelling it.
- The browser test is based on direct interaction, not merely a screenshot or page load.
- A real commit is pushed to the intended branch.
- Project memory is updated.

## Out of scope
No new map redesign, new AI architecture, settlements, population, economy, trade, logistics, diplomacy, multiplayer, new sprites, UI redesign, or refactor. Those are later sessions.

Do the import and verification. Do not declare the whole game complete.
