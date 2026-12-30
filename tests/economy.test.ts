import { expect, test } from "vitest";
import type { Country, Province } from "../src/sim/admin";
import { foundSettlement, tickAdmin } from "../src/sim/admin";
import { Terrain } from "../src/sim/grid";
import { agriculturalCapacity, FOOD_RESERVE_BUFFER_SECONDS, national, produce, settleFood, settleResources } from "../src/sim/economy";
import { createWorld } from "../src/sim/world";

const prov = () => ({ cells: 10, lowland: 4, forest: 3, mountain: 3, coast: 0, development: 4, population: 60 }) as Province;
const state = () => ({ eco: national() }) as Country;

test("workers are conserved and factories need inputs", () => {
  const e = produce(prov(), state(), 7, 0);
  const employed = Object.values(e.jobs).reduce((a, b) => a + b, 0);
  expect(employed + e.unemployed).toBeCloseTo(e.workforce);
  expect(e.output.goods).toBe(0); // no iron or coal stored yet
});

test("agricultural capacity follows productive land area, not settlement count", () => {
  const small = prov();
  const large = { ...small, cells: 20, lowland: 8, forest: 6, mountain: 6 } as Province;
  expect(agriculturalCapacity(small, "balanced")).toBeCloseTo(20.9);
  expect(agriculturalCapacity(large, "balanced")).toBeCloseTo(41.8);
  expect(agriculturalCapacity(small, "farms")).toBeCloseTo(20.9 * 1.35);
});

test("Food priority increases farming allocation without bypassing workforce limits", () => {
  const balancedState = state();
  const foodState = state();
  foodState.eco.focus = "farms";
  const balanced = produce(prov(), balancedState, 7, 0, true);
  const priority = produce(prov(), foodState, 7, 0, true);
  expect(priority.jobs.farms).toBeGreaterThan(balanced.jobs.farms);
  expect(priority.jobs.farms).toBeLessThanOrEqual(priority.workforce * 0.44 + 1e-9);
  expect(priority.jobs.farms).toBeLessThanOrEqual(agriculturalCapacity(prov(), "farms") + 1e-9);
  expect(Object.values(priority.jobs).reduce((a, b) => a + b, 0) + priority.unemployed).toBeCloseTo(priority.workforce);
});

test("deferred provincial production does not mutate food before national settlement", () => {
  const s = state();
  s.eco.stock.food = 17;
  const a = produce({ ...prov(), population: 30 } as Province, s, 7, 0, true);
  const b = produce({ ...prov(), population: 45, cells: 20, lowland: 8, forest: 6 } as Province, s, 13, 0.5, true);
  expect(s.eco.stock.food).toBe(17);
  const produced = a.output.food + b.output.food;
  const consumed = a.used.food + b.used.food;
  const result = settleFood(s.eco, produced, consumed);
  expect(s.eco.foodProduced).toBeCloseTo(produced);
  expect(s.eco.foodConsumed).toBeCloseTo(consumed);
  expect(s.eco.flow.food).toBeCloseTo(produced - consumed);
  expect(s.eco.stock.food).toBeCloseTo(Math.max(0, Math.min(500, 17 + produced - consumed)));
  expect(result.fed).toBe(s.eco.fed);
});

test("national food accounting is order-independent and uses reserve cover", () => {
  const run = (reverse: boolean) => {
    const s = state();
    s.eco.stock.food = 120;
    const inputs = reverse ? [[3, 2], [5, 3], [1, 1]] : [[1, 1], [5, 3], [3, 2]];
    const production = inputs.reduce((n, row) => n + row[0], 0);
    const consumption = inputs.reduce((n, row) => n + row[1], 0);
    const balance = settleFood(s.eco, production, consumption);
    return { stock: s.eco.stock.food, flow: s.eco.flow.food, fed: s.eco.fed, balance };
  };
  const forward = run(false), backward = run(true);
  expect(forward.stock).toBeCloseTo(backward.stock);
  expect(forward.flow).toBeCloseTo(backward.flow);
  expect(forward.fed).toBeCloseTo(backward.fed);
  expect(forward.fed).toBe(1);
  expect(FOOD_RESERVE_BUFFER_SECONDS).toBe(120);
});

test("national food stock cannot become negative or exceed storage capacity", () => {
  const s = state();
  s.eco.stock.food = 2;
  settleFood(s.eco, 0, 50);
  expect(s.eco.stock.food).toBe(0);
  expect(s.eco.fed).toBeCloseTo(2 / FOOD_RESERVE_BUFFER_SECONDS / 50);
  s.eco.stock.food = 495;
  settleFood(s.eco, 50, 0);
  expect(s.eco.stock.food).toBe(500);
});

test("tickAdmin aggregates food from all provinces before updating national stock", () => {
  const w = createWorld({ seed: 7, playerName: "You", opponents: 1, width: 400, height: 200 });
  w.grid.terrain.fill(Terrain.Land);
  w.grid.owner.fill(-1);
  for (let y = 10; y < 190; y++) for (let x = 10; x < 390; x++) w.grid.owner.set(y * 400 + x, 0);
  w.admin.settlements = [];
  w.admin.provinces = [];
  w.admin.map.fill(0);
  for (const c of w.admin.countries) c.capital = null;
  const country = w.admin.countries[0];
  country.treasury = 100_000;
  country.eco.stock.food = 40;
  const at = (x: number) => 100 * 400 + x;
  expect(foundSettlement(w, 0, at(40))).toBeNull();
  expect(foundSettlement(w, 0, at(180))).toBeNull();
  expect(foundSettlement(w, 0, at(320))).toBeNull();
  const opening = country.eco.stock.food;

  tickAdmin(w);

  const provinces = w.admin.provinces.filter((p) => p.country === 0 && p.eco);
  const produced = provinces.reduce((n, p) => n + p.eco!.output.food, 0);
  const consumed = provinces.reduce((n, p) => n + p.eco!.used.food, 0);
  expect(provinces.length).toBeGreaterThan(1);
  expect(country.eco.foodProduced).toBeCloseTo(produced);
  expect(country.eco.foodConsumed).toBeCloseTo(consumed);
  expect(country.eco.flow.food).toBeCloseTo(produced - consumed);
  expect(country.eco.stock.food).toBeCloseTo(Math.max(0, Math.min(500, opening + produced - consumed)));
});

test("national non-food resources and factory inputs settle independently of province order", () => {
  const run = (reverse: boolean) => {
    const s = state();
    s.eco.stock.timber = 10;
    s.eco.stock.iron = 8;
    s.eco.stock.coal = 12;
    s.eco.stock.goods = 0;
    const smallFactory = {
      workforce: 100, jobs: { farms: 0, forestry: 0, mines: 0, industry: 100, services: 0 }, unemployed: 0,
      output: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 },
      used: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 }, value: 0, reserve: 0,
    };
    const largeFactory = {
      workforce: 1000, jobs: { farms: 0, forestry: 0, mines: 0, industry: 1000, services: 0 }, unemployed: 0,
      output: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 },
      used: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 }, value: 0, reserve: 0,
    };
    const entries = [
      { economy: smallFactory, tradeBonus: 0.1 },
      { economy: largeFactory, tradeBonus: 0.3 },
    ];
    if (reverse) entries.reverse();
    settleResources(s.eco, entries);
    return {
      stock: { ...s.eco.stock },
      flow: { ...s.eco.flow },
      smallGoods: smallFactory.output.goods,
      largeGoods: largeFactory.output.goods,
      totalGoods: smallFactory.output.goods + largeFactory.output.goods,
      totalInput: smallFactory.used.timber + largeFactory.used.timber,
    };
  };

  const forward = run(false), backward = run(true);
  expect(forward.stock.timber).toBeCloseTo(2);
  expect(forward.stock.iron).toBeCloseTo(0);
  expect(forward.stock.coal).toBeCloseTo(4);
  expect(forward.stock.goods).toBeCloseTo(8);
  expect(forward.flow.timber).toBeCloseTo(-8);
  expect(forward.flow.iron).toBeCloseTo(-8);
  expect(forward.flow.coal).toBeCloseTo(-8);
  expect(forward.flow.goods).toBeCloseTo(8);
  expect(forward.totalGoods).toBeCloseTo(8);
  expect(forward.totalInput).toBeCloseTo(8);
  expect(forward.smallGoods / forward.largeGoods).toBeCloseTo(0.1);
  for (const key of ["food", "timber", "iron", "coal", "goods"] as const) {
    expect(backward.stock[key]).toBeCloseTo(forward.stock[key]);
    expect(backward.flow[key]).toBeCloseTo(forward.flow[key]);
  }
  expect(backward.smallGoods).toBeCloseTo(forward.smallGoods);
  expect(backward.largeGoods).toBeCloseTo(forward.largeGoods);
});

test("raw materials produced this tick cannot be spent by factories in the same settlement", () => {
  const s = state();
  s.eco.stock.timber = 0;
  s.eco.stock.iron = 10;
  s.eco.stock.coal = 10;
  const forestry = {
    workforce: 0, jobs: { farms: 0, forestry: 0, mines: 0, industry: 0, services: 0 }, unemployed: 0,
    output: { food: 0, timber: 5, iron: 0, coal: 0, goods: 0 },
    used: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 }, value: 0, reserve: 0,
  };
  const factory = {
    workforce: 100, jobs: { farms: 0, forestry: 0, mines: 0, industry: 100, services: 0 }, unemployed: 0,
    output: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 },
    used: { food: 0, timber: 0, iron: 0, coal: 0, goods: 0 }, value: 0, reserve: 0,
  };
  settleResources(s.eco, [{ economy: factory }, { economy: forestry }]);
  expect(factory.output.goods).toBe(0);
  expect(factory.used.timber).toBe(0);
  expect(s.eco.stock.timber).toBe(5);
  expect(s.eco.stock.goods).toBe(0);
});

test("deposits run out", () => {
  const p = prov(), s = state();
  for (let i = 0; i < 2000; i++) produce(p, s, 7, 0);
  expect(p.eco!.reserve).toBeCloseTo(0);
  expect(p.eco!.jobs.mines).toBe(0);
});
