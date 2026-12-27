/** Real-world theatres: region picks coverage, size picks grid resolution. */
import { Terrain, generateTerrain, largestLandmassMask } from "../sim/grid";
import type { Grid } from "../sim/grid";
import land from "./land.json";

export const SIZES = {
  "very-small": [1000, 1000],
  small: [2000, 2000],
  medium: [3000, 3000],
  large: [4000, 4000],
  "extra-large": [8000, 8000],
} as const;
/** Geography is rasterized at up to this width; larger worlds add detail per chunk. */
export const BASE_MAX = 1000;
export type SizeId = keyof typeof SIZES;

interface Region {
  name: string;
  /** West, south, east, north in degrees. East may exceed 180. */
  bounds: [number, number, number, number];
  /** Optional lon/lat anchor when a region contains multiple disconnected islands. */
  anchor?: [number, number];
}

export const REGIONS = {
  world: { name: "Entire World", bounds: [-180, -58, 180, 84] },
  asia: { name: "Asia", bounds: [25, -12, 150, 75] },
  "southeast-asia": { name: "Southeast Asia", bounds: [92, -11, 141, 29] },
  europe: { name: "Europe", bounds: [-12, 35, 45, 71] },
  "british-isles": { name: "British Isles", bounds: [-11, 49.5, 2.5, 61], anchor: [-1.5, 52.6] },
  russia: { name: "Russia", bounds: [19, 41, 191, 78] },
  "middle-east": { name: "Middle East", bounds: [25, 12, 64, 43] },
} satisfies Record<string, Region>;
export type RegionId = keyof typeof REGIONS;
export type MapId = RegionId | "procedural";

/** World uses Miller cylindrical; regional maps use equirectangular with a mid-latitude standard parallel. */
export function projection(id: RegionId, width: number, height: number) {
  const [west, south, east, north] = REGIONS[id].bounds;
  const rad = Math.PI / 180;
  const k = id === "world" ? 1 : Math.cos(((south + north) / 2) * rad);
  const px = (lon: number) => id === "world" ? lon * rad : lon * k;
  const py = (lat: number) => id === "world" ? 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * rad)) : lat;
  let x0 = px(west), x1 = px(east), y0 = py(south), y1 = py(north);
  const aspect = width / height, sx = x1 - x0, sy = y1 - y0;
  if (sx / sy < aspect) {
    const pad = (sy * aspect - sx) / 2;
    x0 -= pad; x1 += pad;
  } else {
    const pad = (sx / aspect - sy) / 2;
    y0 -= pad; y1 += pad;
  }
  const scale = Math.min(width / (x1 - x0), height / (y1 - y0));
  const midX = (x0 + x1) / 2, midY = (y0 + y1) / 2;
  return (lon: number, lat: number): [number, number] => [
    width / 2 + (px(lon) - midX) * scale,
    height / 2 - (py(lat) - midY) * scale,
  ];
}

/** Scanline fill at tile centres; even-odd across rings leaves holes such as the Caspian Sea as water. */
export function rasterize(id: RegionId, width: number, height: number): Uint8Array {
  const terrain = new Uint8Array(width * height).fill(Terrain.Ocean);
  const project = projection(id, width, height);
  for (const polygon of land as number[][][]) {
    for (const shift of [-360, 0, 360]) {
      const rows = new Map<number, number[]>();
      for (const ring of polygon) {
        let x = 0, y = 0, last: [number, number] | undefined;
        for (let i = 0; i < ring.length; i += 2) {
          x += ring[i]; y += ring[i + 1];
          const next = project(x / 100 + shift, y / 100);
          if (last) {
            const [ax, ay] = last, [bx, by] = next;
            const from = Math.max(0, Math.ceil(Math.min(ay, by) - 0.5));
            const to = Math.min(height - 1, Math.ceil(Math.max(ay, by) - 0.5) - 1);
            if (by !== ay) for (let row = from; row <= to; row++) {
              const cross = ax + ((row + 0.5 - ay) / (by - ay)) * (bx - ax);
              let list = rows.get(row);
              if (!list) rows.set(row, list = []);
              list.push(cross);
            }
          }
          last = next;
        }
      }
      for (const [row, xs] of rows) {
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const from = Math.max(0, Math.ceil(xs[i] - 0.5));
          const to = Math.min(width, Math.ceil(xs[i + 1] - 0.5));
          if (to > from) terrain.fill(Terrain.Land, row * width + from, row * width + to);
        }
      }
    }
  }
  // A square world grid pads latitude; keep Antarctica outside the theatre.
  if (id === "world") terrain.fill(Terrain.Ocean, Math.max(0, Math.floor(project(0, REGIONS.world.bounds[1])[1])) * width);
  return terrain;
}

/** Seeded smooth value noise for deterministic biome placement. */
function valueNoise2D(seed: number): (x: number, y: number) => number {
  const hash = (x: number, y: number): number => {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number): number => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const u = smooth(x - x0), v = smooth(y - y0);
    const a = hash(x0, y0), b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1);
    const top = a + (b - a) * u, bottom = c + (d - c) * u;
    return top + (bottom - top) * v;
  };
}

/** Fill the game grid and return the connected land mask used for starting positions. */
export function buildMap(grid: Grid, id: MapId, seed: number): Uint8Array {
  if (id === "procedural") {
    generateTerrain(grid, { seed });
    return largestLandmassMask(grid);
  }
  const { width, height } = grid;
  const terrain = rasterize(id, width, height);

  // Add deterministic inland biomes to real-world land polygons.
  const mountainField = valueNoise2D((seed ^ 0x4d3c2b1a) >>> 0);
  const mountainDetail = valueNoise2D((seed ^ 0x19a7e35d) >>> 0);
  const forestField = valueNoise2D((seed ^ 0x68bc21eb) >>> 0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (terrain[i] === Terrain.Ocean) continue;
      const u = x / width;
      const v = y / height;
      const ridge = 1 - Math.abs(mountainField(u * 5.2 + 1.7, v * 5.2 + 3.1) - 0.5) * 2;
      const detail = mountainDetail(u * 11.5, v * 11.5);
      if (ridge * 0.78 + detail * 0.22 > 0.79) {
        terrain[i] = Terrain.Mountain;
      } else {
        terrain[i] = forestField(u * 8.5 + 4.2, v * 8.5 + 2.6) > 0.48
          ? Terrain.Forest : Terrain.Land;
      }
    }
  }

  grid.terrain.load(terrain);
  const region: Region = REGIONS[id];
  if (!region.anchor) return largestLandmassMask(grid);
  const [x, y] = projection(id, width, height)(region.anchor[0], region.anchor[1]);
  const mask = new Uint8Array(terrain.length);
  const stack = [Math.floor(y) * width + Math.floor(x)];
  while (stack.length) {
    const tile = stack.pop()!;
    if (tile < 0 || tile >= terrain.length || mask[tile] || terrain[tile] === Terrain.Ocean) continue;
    mask[tile] = 1;
    stack.push(tile - width, tile + width);
    if (tile % width > 0) stack.push(tile - 1);
    if (tile % width < width - 1) stack.push(tile + 1);
  }
  return mask;
}

/** Lazily derive world chunks from the base geography, warping coasts and biome edges deterministically. */
export function refineTerrain(world: Grid, base: Grid, seed: number): void {
  const source = base.terrain.toArray();
  const f = world.width / base.width;
  const noise = valueNoise2D((seed ^ 0x2545f491) >>> 0);
  world.terrain.gen = (data, x0, y0) => {
    for (let ly = 0; ly < 256; ly++) {
      for (let lx = 0; lx < 256; lx++) {
        const x = x0 + lx, y = y0 + ly;
        const bx = Math.floor((x + 0.5) / f + (noise(x / (f * 1.5), y / (f * 1.5)) - 0.5) * 0.9);
        const by = Math.floor((y + 0.5) / f + (noise(y / (f * 1.5) + 31, x / (f * 1.5) + 17) - 0.5) * 0.9);
        data[(ly << 8) | lx] = source[Math.max(0, Math.min(base.height - 1, by)) * base.width + Math.max(0, Math.min(base.width - 1, bx))];
      }
    }
  };
}
