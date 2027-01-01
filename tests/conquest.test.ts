import { describe, expect, it } from "vitest";
import { createWorld, tickWorld } from "../src/sim/world";
import { resolveCapture } from "../src/sim/conquest";
import { regionOfTile, townsIn } from "../src/sim/regions";
import type { Army } from "../src/sim/military";

const match = () => createWorld({ seed: 7, playerName: "Rome", opponents: 5, width: 480, height: 270 });
const army = (country: number) => ({ id: 999, country, regiments: [] }) as unknown as Army;

describe("conquest", () => {
  it("hands over the town and, when it is the region's only one, the region", () => {
    const w = match();
    for (let i = 0; i < 20; i++) tickWorld(w);
    const s = w.admin.settlements.find((t) => t.country !== 0)!, region = regionOfTile(w, s.tile);
    expect(townsIn(w, region)).toHaveLength(1);
    resolveCapture(w, army(0), s.id, "occupy");
    expect(s.country).toBe(0);
    expect(w.admin.regionOwner![region]).toBe(0);
  });

  it("razes a town for good", () => {
    const w = match();
    for (let i = 0; i < 20; i++) tickWorld(w);
    const s = w.admin.settlements.find((t) => t.country !== 0)!;
    resolveCapture(w, army(0), s.id, "raze");
    for (let i = 0; i < 30; i++) tickWorld(w);
    expect(s.razed).toBe(true);
    expect(s.country).toBe(-1);
  });
});
