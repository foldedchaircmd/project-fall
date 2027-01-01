# Session 9b: population pacing (2027-01-01)

This belongs in PROJECT_MEMORY.md. Append it there from a session that can edit the file in place.

## Change
`TUNING.growthFloor` 4 -> 2 (`src/sim/tuning.ts`). The floor is the least population base a growing town counts as, so lowering it slows towns under 40,000 people.

## Measurement
Method: AI towns only, seed 11, standard, 480x270 procedural, 8 opponents, 18 minors, 20 min simulated. Median time from when each town appears, over towns that reached the size (count in brackets). Do not compare with figures measured another way, such as the 9a figures (10k 83s, city 18 min).

| Reach | Floor 4 | Growth rate halved (floor 4) | Floor 2 |
|---|---|---|---|
| 10k | 45s (31) | 90s (29) | 90s (31) |
| 40k | 287s (29) | 632s (24) | 472s (27) |
| 120k | 667s (26) | none | 886s (20) |
| 250k | 915s (16) | none | 1087s (9) |

Fewer towns reach 250k within the window at floor 2, so the median understates the delay. Match length was not measured.

## Checks (floor 2)
Typecheck OK, build OK, 102 tests passed. Not checked in a browser.

## For Session 7 (bridges)
Road bridges already exist: `bridges()` in `src/sim/military.ts` derives river crossings from built road stretches in `admin.roads`. Town bridges should feed that mechanism instead of removing tiles from `admin.wet`.

## Queue
Session 6 (dirt clip), then 7 (bridges), then 8 (grace period).
