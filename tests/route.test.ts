import { describe, expect, it } from "vitest";
import { Terrain, createGrid } from "../src/sim/grid";
import { DEFAULT_CONFIG, createPlayer } from "../src/sim/player";
import { tickAttack } from "../src/sim/expansion";
import { findRoute, neighbors } from "../src/sim/route";
import { playerExpandTo } from "../src/sim/world";
import type { World } from "../src/sim/world";

/** 12x8 all-land map; the human holds (0,0). */
function setup() {
  const grid = createGrid(12, 8);
  grid.terrain.fill(Terrain.Land);
  grid.owner[0] = 0;
  const players = [0, 1].map((i) => createPlayer(i, `p${i}`, "#000000", i > 0, DEFAULT_CONFIG));
  const world = { grid, players, attacks: [], phase: "running" } as unknown as World;
  return { grid, players, world };
}
const at = (x: number, y: number) => y * 12 + x;
/** Wall down column 5, leaving `gaps` rows open. */
function wall(set: (tile: number) => void, gaps: number[] = []) {
  for (let y = 0; y < 8; y++) if (!gaps.includes(y)) set(at(5, y));
}

describe("click-to-destination", () => {
  it("claims an adjacent target and finishes", () => {
    const { grid, players, world } = setup();
    const result = playerExpandTo(world, 0.5, at(1, 0));
    if (!result.ok) throw new Error(result.reason);
    tickAttack(grid, players, result.attack);
    expect(grid.owner[at(1, 0)]).toBe(0);
    expect(result.attack.stopReason).toBe("arrived");
  });

  it("advances one connected tile per tick to a far target, charging each", () => {
    const { grid, players, world } = setup();
    const result = playerExpandTo(world, 0.5, at(9, 5));
    if (!result.ok) throw new Error(result.reason);
    const route = result.attack.route!;
    expect(route).toHaveLength(14);
    const start = result.attack.troops;
    for (let step = 0; step < route.length; step++) {
      expect(grid.owner[at(9, 5)]).toBe(-1); // no teleporting
      tickAttack(grid, players, result.attack);
      expect(grid.owner.filter((o) => o === 0)).toHaveLength(step + 2);
      expect(neighbors(grid, route[step]).some((n) => grid.owner[n] === 0)).toBe(true);
    }
    expect(grid.owner[at(9, 5)]).toBe(0);
    expect(start - result.attack.troops).toBe(14 * 8);
  });

  it("goes around ocean and enemy land, never through", () => {
    for (const kind of ["ocean", "enemy"]) {
      const { grid } = setup();
      wall((t) => (kind === "ocean" ? (grid.terrain[t] = Terrain.Ocean) : (grid.owner[t] = 1)), [7]);
      const route = findRoute(grid, 0, at(9, 0))!;
      expect(route).toContain(at(5, 7));
      expect(route.every((t) => grid.owner[t] === -1 && grid.terrain[t] !== Terrain.Ocean)).toBe(true);
    }
  });

  it("explains blocked, unreachable, ocean and owned targets", () => {
    const enemy = setup();
    wall((t) => (enemy.grid.owner[t] = 1));
    expect(playerExpandTo(enemy.world, 0.5, at(9, 0))).toEqual({ ok: false, reason: "enemy-blocked" });
    const sea = setup();
    wall((t) => (sea.grid.terrain[t] = Terrain.Ocean));
    expect(playerExpandTo(sea.world, 0.5, at(9, 0))).toEqual({ ok: false, reason: "no-land-route" });
    expect(playerExpandTo(sea.world, 0.5, at(5, 0))).toEqual({ ok: false, reason: "ocean" });
    expect(playerExpandTo(sea.world, 0.5, 0)).toEqual({ ok: false, reason: "owned" });
  });

  it("stops short when troops run out, counting double for mountains", () => {
    const { grid, players, world } = setup();
    grid.terrain.fill(Terrain.Mountain);
    players[0].troops = 80;
    const result = playerExpandTo(world, 0.5, at(9, 0)); // commits 40 = 2 mountain tiles
    if (!result.ok) throw new Error(result.reason);
    for (let i = 0; i < 10; i++) tickAttack(grid, players, result.attack);
    expect(result.attack.stopReason).toBe("unaffordable");
    expect(result.attack.troops).toBe(8);
    expect(grid.owner[at(2, 0)]).toBe(0);
    expect(grid.owner[at(3, 0)]).toBe(-1);
  });

  it("stops without overwriting a nation that takes a route tile", () => {
    const { grid, players, world } = setup();
    const result = playerExpandTo(world, 0.5, at(9, 0));
    if (!result.ok) throw new Error(result.reason);
    grid.owner[at(2, 0)] = 1;
    for (let i = 0; i < 3; i++) tickAttack(grid, players, result.attack);
    expect(result.attack.stopReason).toBe("blocked");
    expect(grid.owner[at(2, 0)]).toBe(1);
    expect(grid.owner[at(3, 0)]).toBe(-1);
  });

  it("refunds the old order when a new destination replaces it", () => {
    const { players, world } = setup();
    playerExpandTo(world, 0.5, at(9, 0));
    playerExpandTo(world, 0.5, at(0, 6));
    expect(world.attacks).toHaveLength(1);
    expect(players[0].troops + players[0].committed).toBe(DEFAULT_CONFIG.startingTroops);
  });
});
