import { expect, it } from "vitest";
import { roadLevel } from "../src/sim/towns";

it("wears roads in stages and paves only developed ones", () => {
  expect([0, 500, 2500, 8000].map((w) => roadLevel(w, 2))).toEqual([0, 1, 2, 3]);
  expect(roadLevel(99999, 1)).toBe(2);
});
