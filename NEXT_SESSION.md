# Next Claude Session — Click-to-Destination Expansion

Model: Claude Sonnet 5.5

## Hard session budget
- Target 12–15 minutes.
- Absolute maximum 17 minutes.
- Target 6,000–7,000 generated tokens; hard ceiling 8,000.
- Start the timer immediately. One objective only. No broad audits or unrelated feature work.

## Read first
Read `HANDOFF.md`, `PROJECT_MEMORY.md`, `SESSION_PROTOCOL.md`, and `MAP_AND_UI_DESIGN.md`.

Repository: https://github.com/foldedchaircmd/project-fall
Branch: `frontline/initial-playable-engine-20261227`
Current source branch tip at task planning: `5978f6c1b192786b9a414051b6f2e0e260ad84c4`
Draft PR: https://github.com/foldedchaircmd/project-fall/pull/1

## Player feedback driving this task
The player tested the live build and likes the overall direction. However, currently a click only works on neutral land that directly borders the player's territory. This forces the player to find and click one adjacent pixel/tile at a time. They want to click a destination anywhere on reachable land and have the expansion push toward that location.

## Single objective
Implement deterministic **click-to-destination expansion** for neutral land.

### Required behaviour
1. Clicking any valid neutral land tile on the same traversable landmass should set that tile as the intended destination, even when it is far from the current border.
2. Compute a deterministic land-only route from the nearest reachable friendly border to the selected destination.
3. The route must not pass through ocean or another player's territory. Existing owned friendly tiles may be used as the route's starting area, but the actual claim path consists of neutral land.
4. Mountains remain traversable but must retain their higher expansion cost. Do not make water traversable or allow teleportation.
5. The attack visibly progresses along the selected route, claiming tiles in order toward the destination. It must not continue randomly expanding across unrelated edges while the player has selected a destination.
6. Troops are still committed from the player's actual available balance and spent according to existing per-tile costs. If the player cannot afford the full route, the offensive should advance as far as its troop pool allows and stop cleanly; never claim the destination for free.
7. Show a clear target marker and a restrained route/progress indication so the player understands where the offensive is going.
8. Preserve existing AI behaviour and existing automatic frontier attacks for AI unless a minimal adaptation is required.
9. Clicking owned land should continue to show the existing rejection. Clicking ocean or land blocked by enemy territory must produce a clear explanation, not silently do nothing.
10. Avoid stale routes: if another actor claims or blocks a route tile before the offensive reaches it, stop safely or deterministically recalculate. Never overwrite another nation.

### Implementation direction
- Add a deterministic BFS/Dijkstra route helper in the simulation layer; keep it independent of rendering.
- Use stable neighbour ordering and deterministic tie-breaking.
- Avoid running a full-grid path search every simulation tick. Compute on launch and store route plus progress index on the active Attack.
- Reuse existing attack troop accounting. Make sure committed troops are returned correctly when the route finishes, becomes blocked, or cannot afford the next tile.
- Add focused tests for: adjacent target (existing behaviour), far neutral target through connected land, route never crosses ocean, route never crosses enemy-owned land, blocked/unreachable target rejection, insufficient troops stopping before destination, and no ownership teleporting.
- Render a restrained route line or ordered tile highlight from the current friendly frontier to the destination, integrated into the existing map rather than a new panel.

### Browser verification
Use the committed `npm run test:browser` test as the starting point. Extend it or add a focused scenario to:
- start a deterministic match;
- click a neutral destination clearly several tiles away from the starting border;
- verify an offensive launches;
- verify newly claimed land advances along the route rather than appearing directly at the destination;
- verify the destination is reached when the troop budget is sufficient;
- verify an unreachable/ocean destination is rejected;
- verify owned-land rejection still works.

Run:
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run test:browser` (twice if time allows; do not fake a second run).

### Out of scope
Do not redesign the main menu, add geographic region maps, import Natural Earth data, redesign terrain textures, add settlements, trade, logistics, or multiplayer in this session. Those are explicitly queued next.

### Finish
Commit and push to this branch. Update `PROJECT_MEMORY.md` with exact mechanics, checks, browser proof, commit SHA, limitations and one next task. Keep PR #1 open and draft. Do not merge.

End with changed files, commands and outcomes, browser actions actually tested, blockers, commit SHA, PR link, and one next task.
