# Next Claude Session — Commit a Reproducible Browser Smoke Test

Model: Claude Sonnet 5.5

## Hard session budget
- Target 12–15 minutes.
- Absolute maximum: 17 minutes.
- Target 6,000–7,000 generated tokens; hard ceiling 8,000.
- Start the timer immediately. Stop when the time or token ceiling is reached.
- No broad audits, long plans, unrelated refactors, or new gameplay features.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, and `SESSION_PROTOCOL.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Current baseline commit: `49d551765a56b2f89213459143e35989bffea506`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

The game source is already imported at the repository root. Do not ask for the ZIP again and do not re-import it.

## Single objective
Turn the successful manual Playwright browser smoke test into a committed, repeatable regression test.

Claude's previous session used headless Google Chrome + Playwright against the production build. The temporary script was `/home/claude/smoke2.py`, outside the repository. Check whether it is still available; reuse its useful, proven interaction logic, but do not make the repository depend on that external file.

## Required browser test flow
Create one maintainable test script and a documented command to run it. Prefer the smallest setup compatible with the existing environment; do not introduce a large test framework if a simple Playwright script is sufficient.

The automated browser test must:
1. Build and serve the actual production bundle (or use a documented preview server).
2. Set a fixed test seed through `#in-seed` before opening the start-location picker. The game may keep its random default seed for normal players.
3. Open the menu and click `#btn-location`.
4. Wait for `#start-map`, choose a valid mainland tile, confirm that `#btn-confirm` becomes enabled, and deploy.
5. Confirm that the match HUD and six-nation leaderboard appear.
6. Perform a real click on adjacent neutral land using the same reliable method that worked in the previous browser session. Assert that the attack message/committed troop state changes and that the player's land percentage increases.
7. Click already-owned land and verify the rejection message.
8. Exercise WASD or arrow-key panning, mouse-drag panning, and wheel zoom. Verify each action changes camera/rendered output rather than merely dispatching input events.
9. Capture browser console/page errors and fail on unexpected errors. Check the favicon route after the earlier `index.html` fix.
10. Always stop the preview server/browser in a cleanup/finally block.

Use a deterministic seed and robust map-coordinate selection. Do not rely on arbitrary fixed screen coordinates that only happen to work on one viewport. Avoid brittle long sleeps; wait for observable UI/state changes.

## Constraints
- Keep the production start seed random by default. Only the test should override it.
- Do not alter territory, troop, combat, AI, map-generation or camera mechanics unless a real issue prevents the test from working. If a gameplay bug is found, record it and keep any correction tightly scoped.
- Do not add settlements, population, economy, trade, logistics, diplomacy, or multiplayer.
- Do not add generated screenshots, browser binaries, `node_modules`, `dist`, or temporary output to Git.
- If Playwright must be added as a dev dependency, use the smallest practical package and update the lockfile. Explain the exact browser installation prerequisite. Do not add a framework/config layer without need.
- Prefer a single command such as `npm run test:browser`.

## Verification
- Run `npm run typecheck`, `npm test`, `npm run build`, and the new browser test.
- Run the test at least twice with the same seed to confirm it is stable.
- Report exact command outputs/results, browser/version, and whether the test used real GPU or software rendering.
- Do not call the browser test passed if it only loaded the page or took screenshots.

## Finish
- Commit and push the test and any small setup changes to this feature branch.
- Update `PROJECT_MEMORY.md` with the command, what the browser test asserts, results, any blockers, commit SHA, and the one next objective.
- Update `NEXT_SESSION.md` for the following session: a separate full-match/AI/end-screen gameplay verification session.
- Keep PR #1 as a draft; do not merge it.

End with: changed files, checks passed/failed, browser actions actually verified, remaining unknowns, commit SHA, PR link, and one exact next task.
