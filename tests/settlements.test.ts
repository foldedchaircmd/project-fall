import { expect, test } from "vitest";
import { populationLabel, type Settlement } from "../src/sim/admin";
import { national, produce } from "../src/sim/economy";
import { settlementDetailAlpha } from "../src/render/townArt";
import type { Country, Province } from "../src/sim/admin";

test("each settlement labels its own population", () => {
  expect([3.2, 0.85, 0.54].map((population) => populationLabel({ population } as Settlement))).toEqual(["32,000", "8,500", "5,400"]);
});
test("more towns work more farmland, and Food priority adds output", () => {
  const food = (towns: number, focus: "balanced" | "farms") => {
    const p = { cells: 10, lowland: 7, forest: 0, mountain: 0, coast: 0, development: 0, population: 45 } as Province;
    const s = { eco: { ...national(), focus } } as Country;
    return produce(p, s, 7, 0, towns).output.food;
  };
  expect(food(3, "balanced")).toBeGreaterThan(45 * 0.02);
  expect(food(1, "farms")).toBeGreaterThan(food(1, "balanced"));
});

test("settlement buildings fade in at normal strategy zoom, independently of terrain detail LOD", () => {
  expect(settlementDetailAlpha(0.9)).toBe(0);
  expect(settlementDetailAlpha(1)).toBe(0);
  expect(settlementDetailAlpha(1.5)).toBeCloseTo(1 / 3);
  expect(settlementDetailAlpha(2)).toBeCloseTo(2 / 3);
  expect(settlementDetailAlpha(2.5)).toBe(1);
  expect(settlementDetailAlpha(3.5)).toBe(1);
});
