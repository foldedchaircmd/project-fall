# Next Claude Session — Rival Attack and End Screen in the Browser Test

Model: Claude Sonnet 5.5. Budget: 12–15 min target, 17 max, 8,000 generated tokens hard ceiling. No new gameplay features.

Read first: HANDOFF.md, PROJECT_MEMORY.md, SESSION_PROTOCOL.md.
Repository: https://github.com/foldedchaircmd/project-fall — branch `frontline/initial-playable-engine-20261227` — draft PR #1 (keep open as draft).

## Objective
Extend `scripts/browser-test.mjs` (`npm run test:browser`, fixed seed 20261227) to cover attacking a bordering rival nation: expand until land borders a rival, attack it, verify the rival's land % drops and yours rises, and check the rejection message for a non-bordering rival. Reuse the `?e2e` `window.__frontline` handle. Run the test twice with the same seed.
