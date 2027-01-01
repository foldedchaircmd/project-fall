import { describe, expect, it } from "vitest";
import { createWorld, type World } from "../src/sim/world";
import { foundSettlement } from "../src/sim/admin";
import { findPath } from "../src/sim/military";
import { tickBridge, tickTowns, BRIDGE_TIERS } from "../src/sim/towns";
import { clearLine, Terrain } from "../src/sim/grid";

/** A capital on cleared home ground, optionally with an unfordable river three tiles east. */
function setup(river = true) {
  const w = createWorld({ seed: 7, playerName: "Rome", opponents: 5, goldRush: false, width: 480, height: 270 });
  const tile = [...w.grid.owner.borders[0]].find((t) => w.grid.terrain.get(t) !== Terrain.Mountain)!;
  const country = w.admin.countries[0];
  country.treasury = 1000;
  expect(foundSettlement(w, 0, tile)).toBeNull();
  const W = w.grid.width, cx = tile % W, cy = Math.floor(tile / W);
  for (let y = cy - 20; y <= cy + 20; y++) for (let x = cx - 20; x <= cx + 20; x++) {
    w.grid.terrain.set(y * W + x, Terrain.Land);
    w.grid.owner.set(y * W + x, 0);
  }
  w.admin.wet = new Set(river ? Array.from({ length: w.grid.height }, (_, y) => y * W + cx + 3) : []);
  w.admin.fords = new Set();
  tickTowns(w);
  const s = w.admin.settlements[country.capital!], town = w.admin.towns[s.id];
  town.tier = 1;
  country.treasury = 1000;
  country.eco.stock.timber = 100;
  const run = (ticks: number) => { for (let i = 0; i < ticks; i++) { w.tick++; tickBridge(w, s, town); } };
  return { w, s, town, country, run, far: cy * W + cx + 6 };
}
const crosses = (w: World, from: number, path: number[], deck: number) =>
  path.some((to, i) => !clearLine(w.grid.width, i ? path[i - 1] : from, to, (t) => t !== deck));

describe("town bridges", () => {
  it("starts on its own in a town astride a river, and armies can cross once it is built", () => {
    const { w, s, town, country, run, far } = setup();
    expect(findPath(w, 0, s.tile, far)).toBeNull();
    s.population = 5; s.prosperity = 30;
    for (let i = 0; i < 50; i++) { w.tick++; tickTowns(w); }
    expect(town.bridge).toMatchObject({ tier: 0 });
    expect(w.admin.wet!.has(town.bridge!.tile)).toBe(true);
    expect(country.ledger!.bridge).toBe(-100);
    const done = town.bridge!.finishes!;
    expect(done - w.tick).toBeGreaterThan(550);
    run(done - w.tick - 1);
    expect(findPath(w, 0, s.tile, far)).toBeNull();
    run(1);
    expect(town.bridge!.tier).toBe(1);
    expect(w.admin.notices).toContain(`Bridge completed in ${s.name}`);
    const path = findPath(w, 0, s.tile, far)!;
    expect(crosses(w, s.tile, path, town.bridge!.tile)).toBe(true);
  });

  it("does nothing for a town with no river", () => {
    const { town, country, run } = setup(false);
    run(100);
    expect(town.bridge).toBeUndefined();
    expect(country.treasury).toBe(1000);
  });

  it("waits until the country has both the gold and the timber", () => {
    const { town, country, run } = setup();
    country.treasury = 99;
    run(100);
    expect(town.bridge?.finishes).toBeUndefined();
    country.treasury = 100; country.eco.stock.timber = 4;
    run(1);
    expect(town.bridge?.finishes).toBeUndefined();
    country.eco.stock.timber = 5;
    run(1);
    expect(town.bridge?.finishes).toBeDefined();
    expect(country.treasury).toBe(0);
    expect(country.eco.stock.timber).toBe(0);
  });

  it("upgrades with the town, stays open meanwhile, and stops at stone", () => {
    const { w, s, town, country, run, far } = setup();
    run(700);
    expect(town.bridge!.tier).toBe(1);
    expect(town.bridge!.finishes).toBeUndefined();
    town.tier = 4;
    for (const tier of [2, 3]) {
      const { gold, timber, ticks } = BRIDGE_TIERS[tier - 1], money = country.treasury, wood = country.eco.stock.timber;
      run(1);
      expect([money - country.treasury, wood - country.eco.stock.timber]).toEqual([gold, timber]);
      expect(findPath(w, 0, s.tile, far)).not.toBeNull();
      run(ticks);
      expect(town.bridge!.tier).toBe(tier);
    }
    expect(w.admin.notices).toContain(`Bridge improved to Wood in ${s.name}`);
    expect(w.admin.notices).toContain(`Bridge improved to Stone in ${s.name}`);
    const money = country.treasury;
    run(100);
    expect(town.bridge!.finishes).toBeUndefined();
    expect(country.treasury).toBe(money);
  });
});
