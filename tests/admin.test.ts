import { describe, expect, it } from "vitest";
import { foundSettlement, invest, tickAdmin } from "../src/sim/admin";
import { createWorld } from "../src/sim/world";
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
    expect(invest(world, 0, [p.id], 50)).toBe(true);
    expect(invest(world, 0, [p.id], 1000)).toBe(false);
    tickAdmin(world);
    expect(p.development).toBe(0);
    for (let i = 0; i < 40; i++) tickAdmin(world);
    expect(p.development).toBeGreaterThan(0);
    expect(world.players[0].capBonus).toBe(p.development * 1000);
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
