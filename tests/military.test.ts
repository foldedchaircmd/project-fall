import { describe, expect, it } from "vitest";
import { createWorld, tickWorld } from "../src/sim/world";
import type { World } from "../src/sim/world";
import { foundSettlement } from "../src/sim/admin";
import * as mil from "../src/sim/military";
import { declare } from "../src/sim/war";
import { Terrain } from "../src/sim/grid";

function setup(goldRush = false): { w: World; town: number } {
  const w = createWorld({ seed: 7, playerName: "Rome", opponents: 5, goldRush, width: 480, height: 270 });
  const tile = [...w.grid.owner.borders[0]].find((t) => w.grid.terrain.get(t) !== Terrain.Mountain)!;
  w.admin.countries[0].treasury = 1000;
  expect(foundSettlement(w, 0, tile)).toBeNull();
  return { w, town: w.admin.countries[0].capital! };
}
const civilians = (w: World, town: number) => w.admin.provinces[w.admin.settlements[town].province].population;
const run = (w: World, ticks: number) => { for (let i = 0; i < ticks; i++) { w.tick++; mil.tickMilitary(w); } };

describe("recruitment", () => {
  it("takes men from the town's commoners and returns them on cancel", () => {
    const { w, town } = setup();
    const before = mil.classPool(w, town).commoner;
    expect(mil.recruit(w, town, "levy")).toBe(true);
    expect(mil.classPool(w, town).commoner).toBe(before - 400);
    expect(mil.serving(w, w.admin.settlements[town].province)).toBe(400);
    mil.cancelRecruit(w, w.military.queue[0].id);
    expect(mil.classPool(w, town).commoner).toBeCloseTo(before);
    expect(w.military.queue).toHaveLength(0);
  });

  it("takes time, then makes a regiment, and ready troops run out", () => {
    const { w, town } = setup();
    w.players[0].troops = 500;
    mil.recruit(w, town, "levy");
    expect(w.military.garrisons[town]).toBeUndefined();
    run(w, 120);
    expect(w.military.garrisons[town]).toHaveLength(1);
    expect(mil.recruitBlock(w, town, "levy")).not.toBeNull();
  });

  it("drafts new troops out of the civilians and caps them by population", () => {
    const { w, town } = setup();
    const p = w.players[0], before = civilians(w, town);
    p.drafted = 1000;
    mil.muster(w);
    expect(civilians(w, town)).toBeCloseTo(before - 0.1);
    expect(p.manpower).toBeGreaterThan(0);
    expect(p.manpower!).toBeLessThan(civilians(w, town) * 10_000);
  });
});

function armyAt(w: World, town: number): mil.Army {
  mil.recruit(w, town, "levy");
  run(w, 120);
  return mil.raiseArmy(w, town)!;
}
const openTile = (w: World, a: mil.Army) => [...w.grid.owner.borders[0]].find((t) =>
  (mil.findPath(w, 0, Math.floor(a.y) * w.grid.width + Math.floor(a.x), t)?.length ?? 0) > 1)!;

describe("campaign", () => {
  it("marches, and force march is faster but tiring", () => {
    const a = setup(), b = setup();
    const x = armyAt(a.w, a.town), y = armyAt(b.w, b.town);
    const start = { x: x.x, y: x.y };
    expect(mil.orderMove(a.w, x, openTile(a.w, x))).toBe(true);
    mil.orderMove(b.w, y, openTile(b.w, y));
    mil.setStance(b.w, y, "forced");
    run(a.w, 10); run(b.w, 10);
    expect(Math.hypot(x.x - start.x, x.y - start.y)).toBeGreaterThan(0);
    expect(Math.hypot(y.x - start.x, y.y - start.y)).toBeGreaterThan(Math.hypot(x.x - start.x, x.y - start.y));
    expect(y.fatigue).toBeGreaterThan(x.fatigue);
  });

  it("builds a camp over time and pays for it", () => {
    const { w, town } = setup();
    const army = armyAt(w, town);
    w.admin.countries[0].eco.stock.timber = 20;
    expect(mil.setStance(w, army, "camp")).toBeNull();
    expect(mil.fortified(army)).toBe(false);
    run(w, 200);
    expect(mil.fortified(army)).toBe(true);
    expect(w.admin.countries[0].eco.stock.timber).toBeLessThan(20);
  });

  it("only engages armies at war, and a force march cannot attack", () => {
    const { w, town } = setup();
    const mine = armyAt(w, town);
    const enemy: mil.Army = { ...structuredClone(mine), id: 999, country: 1, stance: "march" };
    w.military.armies.push(enemy);
    run(w, 1);
    expect(mine.engaged).toBeNull();
    declare(w, 0, 1, "test");
    mine.stance = enemy.stance = "forced";
    run(w, 1);
    expect(mine.engaged).toBeNull();
    mine.stance = "march";
    run(w, 1);
    expect(mine.engaged).toBe(999);
  });

  it("fights an engagement to a finish and the loser falls back", () => {
    const { w, town } = setup();
    const mine = armyAt(w, town);
    const enemy: mil.Army = { ...structuredClone(mine), id: 999, country: 1 };
    for (const r of enemy.regiments) { r.country = 1; r.men = 100; }
    w.military.armies.push(enemy);
    w.players[1].isAI = false; // hold its ground instead of withdrawing
    declare(w, 0, 1, "test");
    w.wars[0].from = w.tick;
    run(w, 10);
    expect(mine.engaged).toBe(999);
    run(w, 1000);
    expect(mine.engaged).toBeNull();
    expect(mil.menOf(enemy.regiments)).toBeLessThan(100);
    expect(w.admin.notices.some((n) => n.startsWith("Victory"))).toBe(true);
  });

  it("holds an aggressor back until the war warning ends", () => {
    const { w, town } = setup();
    const mine = armyAt(w, town);
    w.military.armies.push({ ...structuredClone(mine), id: 999, country: 1 });
    w.wars.push({ by: 1, on: 0, reason: "test", since: w.tick, from: w.tick + 50, wave: 0 });
    run(w, 1);
    expect(mine.engaged).toBeNull();
    run(w, 60);
    expect(mine.engaged).toBe(999);
  });

  it("lets the AI field armies through the same recruitment", () => {
    const { w } = setup(true);
    for (let i = 0; i < 3000; i++) tickWorld(w);
    expect(w.military.armies.some((a) => a.country !== 0)).toBe(true);
  });
});
