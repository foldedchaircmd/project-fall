import { describe, expect, it } from "vitest";
import { createWorld, tickWorld, type World } from "../src/sim/world";
import { cityCost, foundSettlement } from "../src/sim/admin";
import { resolveCapture } from "../src/sim/conquest";
import { launchAttack } from "../src/sim/expansion";
import { regionOfTile, townsIn } from "../src/sim/regions";
import { declare } from "../src/sim/war";
import { Terrain } from "../src/sim/grid";
import type { Army } from "../src/sim/military";

/** A nation with one town, plus a block of far-off land that stays its own when the town falls. */
function setup(victim = 0) {
  const w = createWorld({ seed: 7, playerName: "Rome", opponents: 5, width: 480, height: 270 });
  const W = w.grid.width, at = (t: number, x: number, y: number) => t + y * W + x;
  if (victim === 0) {
    const home = [...w.grid.owner.borders[0]].find((t) => foundSettlement(w, 0, t) === null);
    expect(home).toBeDefined();
  }
  const town = w.admin.settlements.find((s) => s.country === victim)!;
  const far = Array.from({ length: w.grid.owner.length }, (_, t) => t).find((t) => t % W > 15 && t % W < W - 15
    && w.grid.terrain.get(t) !== Terrain.Ocean && w.grid.owner.get(t) === -1 && townsIn(w, regionOfTile(w, t)).length === 0
    && w.admin.settlements.every((s) => Math.hypot((s.tile % W) - (t % W), Math.floor(s.tile / W) - Math.floor(t / W)) > 50))!;
  for (let y = -10; y <= 10; y++) for (let x = -10; x <= 10; x++) {
    w.grid.terrain.set(at(far, x, y), Terrain.Land);
    w.grid.owner.set(at(far, x, y), victim);
    w.admin.wet!.delete(at(far, x, y));
  }
  const victor = victim === 0 ? 1 : 0;
  const capture = (id: number, outcome: "occupy" | "loot" = "occupy") => resolveCapture(w, { id: 999, country: victor, regiments: [] } as unknown as Army, id, outcome);
  const run = (ticks: number) => { for (let i = 0; i < ticks; i++) tickWorld(w); };
  return { w, town, far, victor, capture, run };
}
const land = (w: World, id: number) => w.grid.owner.counts[id] ?? 0;

describe("grace after losing the last town", () => {
  it("starts when the player's last town is taken, at the full city price", () => {
    const { w, town, capture } = setup();
    capture(town.id, "loot");
    expect(w.players[0].graceUntil).toBeUndefined();
    capture(town.id);
    expect(w.players[0].graceUntil).toBe(w.tick + 300);
    expect(cityCost(w, 0)).toBe(750);
    expect(w.admin.notices.some((n) => n.startsWith("Your last city has fallen"))).toBe(true);
  });

  it("opens the land and eliminates the nation after 30 seconds", () => {
    const { w, town, far, capture, run } = setup();
    capture(town.id);
    run(299);
    expect(w.grid.owner.get(far)).toBe(0);
    expect(w.players[0].alive).toBe(true);
    run(1);
    expect(land(w, 0)).toBe(0);
    expect(w.players[0].alive).toBe(false);
    expect(w.admin.notices).toContain("Your territory is now open to settlers.");
  });

  it("is cleared by founding a town, which costs 750 gold", () => {
    const { w, town, far, capture, run } = setup();
    capture(town.id);
    w.admin.countries[0].treasury = 749;
    expect(foundSettlement(w, 0, far)).toMatch(/750/);
    w.admin.countries[0].treasury = 750;
    expect(foundSettlement(w, 0, far)).toBeNull();
    expect(w.admin.countries[0].treasury).toBe(0);
    expect(w.players[0].graceUntil).toBeUndefined();
    run(301);
    expect(w.grid.owner.get(far)).toBe(0);
    expect(w.players[0].alive).toBe(true);
  });

  it("does not start while another town stands", () => {
    const { w, town, far, capture } = setup();
    w.admin.countries[0].treasury = 750;
    expect(foundSettlement(w, 0, far)).toBeNull();
    capture(town.id);
    expect(w.players[0].graceUntil).toBeUndefined();
  });

  it("applies to AI nations", () => {
    const { w, town, capture, run } = setup(1);
    w.admin.countries[1].treasury = 0;
    capture(town.id);
    expect(w.players[1].graceUntil).toBe(w.tick + 300);
    run(300);
    expect(land(w, 1)).toBe(0);
    expect(w.players[1].alive).toBe(false);
  });

  it("keeps settlers out until the time is up", () => {
    const { w, town, far, capture, run } = setup(1);
    capture(town.id);
    declare(w, 0, 1, "test");
    const attack = () => { w.players[0].troops = 1000; w.attacks = [launchAttack(w.players[0], 0.5, 1, far)!]; run(1); return w.attacks.some((a) => a.targetId === 1); };
    expect(attack()).toBe(false);
    w.players[1].graceUntil = undefined;
    expect(attack()).toBe(true);
  });
});
