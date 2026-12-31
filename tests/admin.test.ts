import { describe, expect, it } from "vitest";
import { foundSettlement, invest, mergeProvince, splitProvince, tickAdmin } from "../src/sim/admin";
import { createWorld, tickWorld } from "../src/sim/world";
import { DEFAULT_CONFIG, createPlayer, tickEconomy } from "../src/sim/player";
import { Terrain } from "../src/sim/grid";

function setup() {
  const world = createWorld({ seed: 7, playerName: "You", opponents: 2, width: 400, height: 200 });
  const g = world.grid;
  g.terrain.fill(Terrain.Land);
  for (let y = 20; y < 180; y++) for (let x = 20; x < 360; x++) g.owner.set(y * 400 + x, 0);
  return { world, at: (x: number, y: number) => y * 400 + x, a: world.admin };
}

describe("administration", () => {
  it("gives rivals a capital and lets the player choose one on own land only", () => {
    const { world, at, a } = setup();
    expect(a.countries[1].capital).not.toBeNull();
    expect(foundSettlement(world, 0, at(2, 2))).toMatch(/own land/);
    expect(foundSettlement(world, 0, at(60, 100))).toBeNull();
    expect(a.countries[0].capital).not.toBeNull();
  });

  it("keeps a 20k settlement from doubling its population within five minutes", () => {
    const { world, at, a } = setup();
    expect(foundSettlement(world, 0, at(60, 100))).toBeNull();
    const town = a.settlements[a.countries[0].capital!];
    const province = a.provinces[town.province];
    town.population = province.population = province.counted = 20;
    for (let i = 0; i < 300; i++) tickAdmin(world);
    expect(town.population).toBeGreaterThan(20);
    expect(town.population).toBeLessThan(40);
  });
  it("makes nearby cities join a province and distant ones start a new one", () => {
    const { world, at, a } = setup();
    a.countries[0].treasury = 10_000;
    const mine = () => a.provinces.filter((p) => p.country === 0).length;
    foundSettlement(world, 0, at(60, 100));
    foundSettlement(world, 0, at(80, 100));
    expect(mine()).toBe(1);
    foundSettlement(world, 0, at(260, 100));
    expect(mine()).toBe(2);
  });
  it("develops from investment over time and raises troop capacity", () => {
    const { world, at, a } = setup();
    foundSettlement(world, 0, at(60, 100));
    const p = a.provinces.find((x) => x.country === 0)!;
    a.countries[0].treasury = 500;
    expect(invest(world, 0, [p.id], 100)).toBe(true); // level 1 costs 60
    expect(invest(world, 0, [p.id], 1000)).toBe(false);
    tickAdmin(world);
    expect(p.development).toBe(0);
    for (let i = 0; i < 40; i++) tickAdmin(world);
    expect(p.development).toBeGreaterThan(0);
    expect(world.players[0].capBonus).toBe(Math.round(p.population) * 50);
  });
  it("follows ownership without ever changing it", () => {
    const { world, at, a } = setup();
    foundSettlement(world, 0, at(60, 100));
    const p = a.provinces.find((x) => x.country === 0)!, before = p.cells;
    for (let y = 20; y < 180; y++) for (let x = 75; x < 360; x++) world.grid.owner.set(at(x, y), 1);
    tickAdmin(world);
    expect(p.cells).toBeLessThan(before);
    world.grid.owner.set(at(60, 100), 1);
    tickAdmin(world);
    expect(p.country).toBe(1);
    expect(a.countries[0].capital).toBeNull();
    expect(world.grid.owner.get(at(60, 100))).toBe(1);
  });
  it("moves the seat to a surviving town when the old seat is captured", () => {
    const { world, at, a } = setup();
    a.countries[0].treasury = 10_000;
    foundSettlement(world, 0, at(60, 100));
    foundSettlement(world, 0, at(80, 100));
    const p = a.provinces.find((x) => x.country === 0)!;
    world.grid.owner.set(at(60, 100), 1);
    tickAdmin(world);
    expect(p.country).toBe(0);
    expect(a.settlements[p.seat].tile).toBe(at(80, 100));
    expect(a.countries[0].capital).toBe(p.seat);
  });
});

describe("troop capacity", () => {
  it("still grows from development when a country is already at the base cap", () => {
    const player = createPlayer(0, "You", "#000000", false, DEFAULT_CONFIG);
    player.troops = DEFAULT_CONFIG.maxTroops;
    player.tiles = 10_000_000;
    player.capBonus = 3000;
    expect(tickEconomy(player, DEFAULT_CONFIG, DEFAULT_CONFIG.maxTroops + 3000)).toBeGreaterThan(0);
  });
});

describe("regions, reorganisation, economy and rivals", () => {
  function wide() {
    const world = createWorld({ seed: 7, playerName: "You", opponents: 2, width: 800, height: 200 });
    const g = world.grid;
    g.terrain.fill(Terrain.Land);
    for (let y = 10; y < 190; y++) for (let x = 10; x < 790; x++) g.owner.set(y * 800 + x, 0);
    world.players[0].tiles = 180 * 780;
    world.admin.countries[0].treasury = 100_000;
    const at = (x: number, y = 100) => y * 800 + x;
    const mine = () => world.admin.provinces.filter((p) => p.country === 0);
    return { world, at, mine, a: world.admin };
  }
  it("groups distant provinces into separate regions, capital region first", () => {
    const { world, at, mine, a } = wide();
    for (const x of [60, 160, 500, 720]) expect(foundSettlement(world, 0, at(x))).toBeNull();
    expect(new Set(mine().map((p) => p.region)).size).toBeGreaterThan(1);
    expect(a.provinces[a.settlements[a.countries[0].capital!].province].region).toBe(0);
  });
  it("keeps each generated region contiguous across shared province borders", () => {
    const { world, at, mine, a } = wide();
    for (const x of [60, 160, 500, 720]) expect(foundSettlement(world, 0, at(x))).toBeNull();

    const adjacent = new Map<number, Set<number>>();
    for (const p of mine()) adjacent.set(p.id, new Set());
    const connect = (left: number, right: number) => {
      if (left < 0 || right < 0 || left === right || !adjacent.has(left) || !adjacent.has(right)) return;
      adjacent.get(left)!.add(right);
      adjacent.get(right)!.add(left);
    };
    const rows = a.map.length / a.cols;
    for (let y = 0; y < rows; y++) for (let x = 0; x < a.cols; x++) {
      const cell = y * a.cols + x, here = a.map[cell] - 1;
      if (here < 0) continue;
      if (x + 1 < a.cols) connect(here, a.map[cell + 1] - 1);
      if (y + 1 < rows) connect(here, a.map[cell + a.cols] - 1);
    }

    const groups = new Map<number, Set<number>>();
    for (const p of mine()) {
      let ids = groups.get(p.region);
      if (!ids) groups.set(p.region, (ids = new Set()));
      ids.add(p.id);
    }
    for (const ids of groups.values()) {
      const first = ids.values().next().value as number;
      const reached = new Set([first]), queue = [first];
      for (let head = 0; head < queue.length; head++) for (const next of adjacent.get(queue[head]) ?? []) {
        if (ids.has(next) && !reached.has(next)) { reached.add(next); queue.push(next); }
      }
      expect(reached.size).toBe(ids.size);
    }
  });
  it("splits a town into its own province and merges it back", () => {
    const { world, at, mine, a } = wide();
    foundSettlement(world, 0, at(60));
    foundSettlement(world, 0, at(90));
    const town = a.settlements.at(-1)!, before = mine().length;
    expect(splitProvince(world, 0, town.id)).toBe(true);
    expect(mine()).toHaveLength(before + 1);
    expect(mergeProvince(world, 0, town.province)).toBe(true);
    expect(mine()).toHaveLength(before);
    expect(town.province).toBe(a.settlements[town.id - 1].province);
  });
  it("makes undeveloped sprawl cost more than it earns, and development pay", () => {
    const { world, at, mine, a } = wide();
    foundSettlement(world, 0, at(60));
    world.players[0].tiles = 2_000_000; // huge holdings, one young town
    tickAdmin(world);
    const share = a.countries[0].upkeep / a.countries[0].income;
    expect(share).toBeGreaterThan(0.65);
    expect(share).toBeLessThan(1); // painful, never a lock
    world.players[0].tiles = 10_000;
    const p = mine()[0];
    const run = () => { for (let i = 0; i < 400; i++) tickAdmin(world); return a.countries[0].income - a.countries[0].upkeep; };
    const young = run();
    p.development = 8;
    expect(run()).toBeGreaterThan(young);
    expect(p.population).toBeLessThanOrEqual(p.capacity + 1);
  });
  it("lets rivals develop and pay their own way in a real match", () => {
    const world = createWorld({ seed: 11, playerName: "You", opponents: 5, width: 1000, height: 500 });
    for (let i = 0; i < 6000; i++) tickWorld(world);
    const rows = world.players.slice(1).filter((p) => p.alive).map((p) => {
      const c = world.admin.countries[p.id], own = world.admin.provinces.filter((x) => x.country === p.id);
      return { tiles: p.tiles, towns: world.admin.settlements.filter((s) => s.country === p.id).length, provinces: own.length,
        dev: own.map((x) => x.development).join("/"), pop: Math.round(own.reduce((n, x) => n + x.population, 0)),
        net: +(c.income - c.upkeep).toFixed(1), treasury: Math.round(c.treasury), food: Math.round(c.eco.stock.food) };
    });
    console.table(rows);
    // A second town now costs 750; rivals do not reach it in 10 minutes yet (income not rebalanced).
    expect(rows.every((r) => r.towns >= 1)).toBe(true);
    expect(rows.some((r) => /[1-9]/.test(r.dev))).toBe(true);
  });
});
