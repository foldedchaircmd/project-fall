import { describe, expect, it } from "vitest";
import { SIZES, REGIONS, buildMap, projection, rasterize } from "../src/geo/regions";
import type { RegionId, SizeId } from "../src/geo/regions";
import { Terrain, createGrid } from "../src/sim/grid";
import { createWorld } from "../src/sim/world";

function isLand(id: RegionId, size: SizeId, lon: number, lat: number) {
  const [width, height] = [320, 180];
  const [x, y] = projection(id, width, height)(lon, lat);
  return rasterize(id, width, height)[Math.floor(y) * width + Math.floor(x)] === Terrain.Land;
}

describe("real-world maps", () => {
  it("builds every region at every size with land, water and a playable mass", () => {
    for (const id of Object.keys(REGIONS) as RegionId[]) {
      for (const [width, height] of [[320, 320], [1000, 1000]]) {
        const grid = createGrid(width, height);
        const playable = buildMap(grid, id, 1);
        const landShare = grid.terrain.toArray().filter((type) => type !== Terrain.Ocean).length / (width * height);
        expect(landShare, id + " " + width).toBeGreaterThan(0.08);
        expect(landShare, id + " " + width).toBeLessThan(0.92);
        expect(playable.filter(Boolean).length, id + " " + width).toBeGreaterThan(500);
      }
    }
  });

  it("places known land and water correctly and deterministically", () => {
    expect(isLand("europe", "medium", 2.35, 48.85)).toBe(true); // Paris
    expect(isLand("europe", "medium", 18, 35.5)).toBe(false); // Mediterranean
    expect(isLand("europe", "large", -1, 52)).toBe(true); // England
    expect(isLand("world", "medium", -100, 40)).toBe(true); // North America
    expect(isLand("world", "medium", -140, 0)).toBe(false); // Pacific
    expect(isLand("asia", "medium", 51, 42)).toBe(false); // Caspian Sea
    expect(isLand("russia", "medium", 185, 66)).toBe(true); // Chukotka, east of 180°
    expect(rasterize("europe", 320, 180)).toEqual(rasterize("europe", 320, 180));
  });

  it("starts a British Isles match on Great Britain, not mainland Europe", () => {
    const [width, height] = [480, 270];
    const playable = buildMap(createGrid(width, height), "british-isles", 1);
    const at = (lon: number, lat: number) => {
      const [x, y] = projection("british-isles", width, height)(lon, lat);
      return playable[Math.floor(y) * width + Math.floor(x)];
    };
    expect(at(-1.5, 52.6)).toBe(1);
    expect(at(2.5, 50)).toBe(0);
    const world = createWorld({ seed: 7, playerName: "test", opponents: 5, region: "british-isles" });
    expect(world.players.length).toBe(6);
  });
});
