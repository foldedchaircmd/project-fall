import { expect, test } from "vitest";
import { appearance, CENTRE, LAYOUTS, PLOT, ROAD, along, plots, streets } from "../src/sim/layout";

test("six distinct, repeatable street plans", () => {
  const all = LAYOUTS.map((k) => JSON.stringify(streets(k, 5)));
  expect(new Set(all).size).toBe(6);
  expect(LAYOUTS.map((k) => JSON.stringify(streets(k, 5)))).toEqual(all);
});

test("plots never overlap each other, a street or the centre, and each door is on a street", () => {
  for (const kind of LAYOUTS) for (const seed of [1, 2, 3, 99]) {
    const lines = streets(kind, seed), list = plots(lines), road = lines.flatMap((l) => along(l, 0.1));
    expect(list.length, kind).toBeGreaterThanOrEqual(20);
    list.forEach((p, i) => {
      for (const q of list.slice(i + 1)) expect(Math.abs(p.x - q.x) >= PLOT.w || Math.abs(p.y - q.y) >= PLOT.h).toBe(true);
      expect(road.some(([x, y]) => Math.abs(x - p.x) < PLOT.w / 2 && Math.abs(y - p.y) < PLOT.h / 2), kind).toBe(false);
      expect(Math.abs(p.x) >= (CENTRE.w + PLOT.w) / 2 || Math.abs(p.y) >= (CENTRE.h + PLOT.h) / 2).toBe(true);
      expect(road.some(([x, y]) => Math.hypot(x - p.door[0], y - p.door[1]) <= ROAD)).toBe(true);
    });
  }
});

test("buildings face their street and differ from neighbours, repeatably", () => {
  const plot = { x: 0, y: 0 };
  expect(appearance(plot, [2, 0], [], 7).turn).toBe(true);
  expect(appearance(plot, [-2, 0], [], 7).turn).toBe(false);
  const row: { x: number; y: number; look: number }[] = [];
  for (let i = 0; i < 12; i++) row.push({ x: i * 2.3, y: 0, look: appearance({ x: i * 2.3, y: 0 }, undefined, row, 99).look });
  row.slice(1).forEach((b, i) => expect(b.look).not.toBe(row[i].look));
  expect(appearance(plot, [2, 0], row, 5)).toEqual(appearance(plot, [2, 0], row, 5));
});
