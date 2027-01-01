## Session 7 — Town-built bridges with tiers (2027-01-01)
Merge into PROJECT_MEMORY.md.
- Road-bridge crossing mechanism: `bridges()` in military.ts builds bank-to-bank maps (`banks`, `deck`) on each findPath call. No Set or tile flag. Town bridges add one `join(bankA, bankB)` there.
- Detection (`streetCrossing`, towns.ts): a town street goes dry / river / dry on own ground, span <= 5 tiles, deck < 12 tiles from centre; nearest wins. Rechecked every 50 ticks while the town is tier >= 1 and has none. Uses streets only, not buildings.
- State: `town.bridge = { tier, tile, banks, finishes? }`; tier 0 = not built yet, finishes set = under construction.
- Tiers: Log 100g/5t/60s (town tier 1), Wood 200g/15t/90s (tier 2), Stone 400g/30t/120s (tier 3). Crossable during upgrades. Same rule for AI and player.
- Razing a town removes its bridge (conquest.ts already deletes the town record). Capture keeps it.
- Street re-routing: not needed, the bridge sits on a street line.
- New tests: tests/bridge.test.ts (4)
- Player verification pending: three sprites; streets meeting the deck; marching across at each tier; AI bridges.
- Next: Session 8 — grace period after last city captured
