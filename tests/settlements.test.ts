import { expect, test } from "vitest";
import { populationLabel, type Settlement } from "../src/sim/admin";
import { national, produce } from "../src/sim/economy";
import type { Country, Province } from "../src/sim/admin";

test("each settlement labels its own population", () => {
  expect([3.2, 0.85, 0.54].map((population) => populationLabel({ population } as Settlement))).toEqual(["3,200", "850", "540"]);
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
