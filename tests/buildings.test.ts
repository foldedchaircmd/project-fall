import { expect, test } from "vitest";
import { BUILDING_CATALOGUE, BUILDING_FINISH_TICKS, buildingCount, canStartConstruction, foodStorageBonus, startConstruction, tickBuildingConstruction } from "../src/sim/settlementBuildings";
import { cultureProfile, CULTURE_PROFILES } from "../src/sim/culture";
import { district, type Layout } from "../src/sim/layout";
import { national, settleFood } from "../src/sim/economy";
import type { Town } from "../src/sim/towns";
import type { World } from "../src/sim/world";

function mockTown(population = 2): { world: World; town: Town } {
  const town: Town = {
    layout: "grid", streets: [], slots: [{ x: 7, y: 0, door: [7, 0] }], plots: [],
    buildings: [], fields: [], works: [], tier: 0, next: 0, nextField: 0, target: 4,
    revision: 0, walled: false,
  };
  const eco = national();
  eco.stock.timber = 40;
  eco.stock.iron = 20;
  eco.stock.goods = 20;
  const world = {
    tick: 0,
    grid: { width: 40, height: 40, owner: { get: () => 0 }, terrain: { get: () => 1 } },
    admin: {
      seed: 3,
      settlements: [{ id: 0, name: "Test", tile: 820, country: 0, province: 0, population, prosperity: 50 }],
      towns: [town],
      countries: [{ capital: 0, treasury: 10000, ledger: {}, eco }],
      notices: [],
    },
  } as unknown as World;
  return { world, town };
}

test("Crownage-inspired market stalls cost 1,500 gold and have a population unlock", () => {
  const market = BUILDING_CATALOGUE.find((item) => item.id === "market")!;
  expect(market.cost.gold).toBe(1500);
  expect(market.minPopulation).toBe(1.5);
  expect(market.district).toBe("commercial");
});

test("culture profiles select distinct historical landmarks rather than one generic monument", () => {
  expect(cultureProfile("Rome").landmark).toBe("amphitheatre");
  expect(cultureProfile("Athens").landmark).toBe("theatre");
  expect(cultureProfile("Babylon").landmark).toBe("ziggurat");
  expect(cultureProfile("Persis").landmark).toBe("greatHall");
  expect(cultureProfile("Xiongnu").landmark).toBe("none");
  expect(CULTURE_PROFILES.Han.family).toBe("han");
  expect(cultureProfile("Xiongnu").nomadic).toBe(true);
});

test("all six layouts assign stable neighbourhood classifications", () => {
  const sample = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: -8, y: 0 }, { x: 0, y: 8 }, { x: 0, y: -8 }, { x: 7, y: 6 }];
  const allowed = new Set(["civic", "commercial", "industrial", "military", "residential"]);
  const layouts: Layout[] = ["grid", "radial", "linear", "organic", "superblock", "hybrid"];
  for (const layout of layouts) {
    const first = sample.map((p) => district(p, 3, layout));
    expect(first.every((item) => allowed.has(item))).toBe(true);
    expect(sample.map((p) => district(p, 3, layout))).toEqual(first);
    expect(new Set(first).size).toBeGreaterThan(1);
  }
});

test("construction charges resources up front and completes a persistent market", () => {
  const { world, town } = mockTown(2);
  expect(canStartConstruction(world, 0, "market")).toBeNull();
  expect(startConstruction(world, 0, "market")).toBeNull();
  expect(world.admin.countries[0].treasury).toBe(8500);
  expect(world.admin.countries[0].eco.stock.timber).toBe(28);
  expect(town.construction?.finishes).toBe(450);
  world.tick = town.construction!.finishes;
  tickBuildingConstruction(world, 0);
  expect(town.construction).toBeUndefined();
  expect(buildingCount(world, 0, "market")).toBe(1);
  expect(world.admin.countries[0].ledger?.["construction: Market Stalls"]).toBe(-1500);
  expect(BUILDING_FINISH_TICKS).toBe(80);
});

test("a town below a building's population threshold cannot spend its treasury", () => {
  const { world } = mockTown(1);
  expect(canStartConstruction(world, 0, "granary")).toContain("Requires 25,000");
  expect(startConstruction(world, 0, "granary")).toContain("Requires 25,000");
  expect(world.admin.countries[0].treasury).toBe(10000);
});

test("granaries increase storage capacity but do not create food", () => {
  const { world, town } = mockTown(3);
  town.buildings.push({ x: 7, y: 0, kind: "granary", at: 0, stage: 0 });
  world.tick = 100;
  expect(foodStorageBonus(world, 0)).toBe(250);
  const eco = world.admin.countries[0].eco;
  eco.stock.food = 700;
  const balance = settleFood(eco, 0, 0, 500 + foodStorageBonus(world, 0));
  expect(balance.produced).toBe(0);
  expect(balance.closingStock).toBe(700);
  expect(eco.stock.food).toBe(700);
});
