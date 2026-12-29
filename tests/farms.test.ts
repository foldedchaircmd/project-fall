import { expect, test } from "vitest";
import { farmUnits, growFields, MATURE, type Built } from "../src/sim/towns";

test("a field matures before new ground is broken", () => {
  const fields: Built[] = [];
  const fresh = (): Built => ({ x: 0, y: 0, kind: "barn", at: 0, stage: 0 });
  for (let tick = 0; tick < 4; tick++) growFields(fields, 4, tick, fresh);
  expect(fields.map((f) => f.stage)).toEqual([MATURE, 0]);
  expect(farmUnits(fields)).toBe(4);
  growFields(fields, 4, 5, fresh);
  expect(farmUnits(fields)).toBe(4);
});
