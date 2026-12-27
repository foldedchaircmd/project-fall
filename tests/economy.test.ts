import { expect, test } from "vitest";
import type { Country, Province } from "../src/sim/admin";
import { national, produce } from "../src/sim/economy";

const prov = () => ({ cells: 10, lowland: 4, forest: 3, mountain: 3, coast: 0, development: 4, population: 60 }) as Province;
const state = () => ({ eco: national() }) as Country;

test("workers are conserved and factories need inputs", () => {
  const e = produce(prov(), state(), 7, 0);
  const employed = Object.values(e.jobs).reduce((a, b) => a + b, 0);
  expect(employed + e.unemployed).toBeCloseTo(e.workforce);
  expect(e.output.goods).toBe(0); // no iron or coal stored yet
});
test("deposits run out", () => {
  const p = prov(), s = state();
  for (let i = 0; i < 2000; i++) produce(p, s, 7, 0);
  expect(p.eco!.reserve).toBeCloseTo(0);
  expect(p.eco!.jobs.mines).toBe(0);
});
