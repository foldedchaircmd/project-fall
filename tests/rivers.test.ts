import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createGrid, Terrain } from "../src/sim/grid";
import { RiverMask } from "../src/render/riverMask";
import { TerrainArt } from "../src/render/terrainArt";

// A straight river running along v = 100, crossing the chunk boundary at u = 256.
const river: [number, number][] = [[150, 100], [360, 100]];
const tree = [4, 8, 7, 3] as const; // left, right, up, down in art pixels

describe("river exclusion mask", () => {
  const mask = new RiverMask(512, 512);
  mask.add(river);
  it("rejects a tree on the river or overlapping its bank, on both sides of a chunk boundary", () => {
    for (const u of [200, 255.75, 256.25, 300]) {
      expect(mask.covers(u, 100, ...tree)).toBe(true);
      expect(mask.covers(u, 101.5, ...tree)).toBe(true);
      expect(mask.covers(u, 98.5, ...tree)).toBe(true);
      // Trunk dry, but the canopy still reaches the water from in front of it.
      expect(mask.at(u + 1, 102.5)).toBe(false);
      expect(mask.covers(u + 1, 102.5, ...tree)).toBe(true);
    }
  });
  it("keeps a tree that stands well clear", () => {
    expect(mask.covers(256, 108, ...tree)).toBe(false);
    expect(mask.covers(256, 92, ...tree)).toBe(false);
  });
});

/** Runs the real scatter with a recording stand-in for the canvas. */
describe("vegetation placement", () => {
  let drawn: number[][] = [];
  beforeAll(() => {
    const context = new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) => target[name]
        ?? (name === "createImageData" ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
          : name === "drawImage" ? (art: { width: number }, x: number, y: number, w: number) => drawn.push([art.width, x, y, w]) : () => {}),
      set: (target, name: string, value) => ((target[name] = value), true),
    });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  });
  afterAll(() => vi.unstubAllGlobals());

  /** World positions of the trees painted around the river at one detail level. */
  function trees(p: number, withRiver: boolean): Set<string> {
    const grid = createGrid(512, 512);
    for (let i = 0; i < 512 * 512; i++) grid.terrain.set(i, Terrain.Forest);
    const art = new TerrainArt(grid, "procedural", 7);
    if (withRiver) art.addRivers([river]);
    const out = new Set<string>(), span = 256 / p;
    for (let cy = Math.floor(80 / span); cy * span < 120; cy++) {
      for (let cx = Math.floor(230 / span); cx * span < 290; cx++) {
        drawn = [];
        (art as unknown as { chunk(p: number, cx: number, cy: number): unknown }).chunk(p, cx, cy);
        const X0 = cx * span - cy * span - span - 2, Y0 = (cx * span + cy * span) / 2 - 6;
        for (const [, x, y, w] of drawn) {
          const k = w / 12, px = (x + 4 * k) / p + X0, py = (y + 7 * k) / p + Y0; // ground anchor
          const u = Math.round((py + px / 2) * 4) / 4, v = Math.round((py - px / 2) * 4) / 4;
          if (u > 240 && u < 272 && v > 90 && v < 110) out.add(`${u},${v}`);
        }
      }
    }
    return out;
  }

  it("removes exactly the overlapping trees, identically at every detail level", () => {
    const mask = new RiverMask(512, 512);
    mask.add(river);
    const bare = trees(1, false), kept = trees(1, true);
    expect(kept.size).toBeGreaterThan(20);
    expect(kept.size).toBeLessThan(bare.size);
    for (const key of bare) {
      const [u, v] = key.split(",").map(Number);
      // Anchors are rebuilt from whole-pixel sprite positions, so judge only the unambiguous cases.
      if (mask.at(u, v)) expect(kept.has(key), key).toBe(false);
      if (!mask.covers(u, v, 10, 14, 12, 8)) expect(kept.has(key), key).toBe(true);
    }
    // Same trees at every level; positions are rebuilt from whole-pixel draws, so allow a fraction of a tile.
    const at = (set: Set<string>) => [...set].map((key) => key.split(",").map(Number));
    for (const p of [2, 4]) {
      const other = at(trees(p, true));
      const near = (list: number[][], u: number, v: number) => list.some(([a, b]) => Math.abs(a - u) <= 0.3 && Math.abs(b - v) <= 0.3);
      const inside = (list: number[][]) => list.filter(([u, v]) => u > 243 && u < 269 && v > 92 && v < 108);
      for (const [u, v] of inside(at(kept))) expect(near(other, u, v), `${u},${v} at p=${p}`).toBe(true);
      for (const [u, v] of inside(other)) expect(near(at(kept), u, v), `${u},${v} only at p=${p}`).toBe(true);
    }
  });
});
