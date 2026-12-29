# Next session: validate national resource settlement, then resume art polish
First run `npm test` on the current branch. The national non-food resource settlement correction added regression coverage in `tests/economy.test.ts`; execute the full suite and report every failure without starting an unrelated balance or feature pass. The production build/typecheck passed on code commit `84571ef1b9f1804a66e7e309ef47963ae8f36dca`.

Browser verification belongs to the player. Do not spend this session on browser automation or claim browser gameplay was verified. The player will inspect the deployed preview and provide screenshots/feedback.

After the test suite passes, resume terrain art polish from player feedback; do not add settlements in `src/render/terrainArt.ts`. No unrelated mechanics changes. 8k tokens, 17 min. PR #1 stays draft.

## Stages and cultures (2026-12-29)
Five stages (camp to metropolis); classical, eastern and timber families (`src/sim/culture.ts`); quarters in `district()`; walls from tier 3; one monument per city.
Next: theatre, baths, water works; building effects on the economy; more own-art peoples (Han, India, steppe); rear doors.
Screenshots: `node scripts/stages-shot.mjs`.
