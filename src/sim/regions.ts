/** Fixed geographic regions and who holds them. A region changes hands only when every town in it does. */
import { Terrain } from "./grid";
import type { Settlement } from "./admin";
import type { World } from "./world";

/** Region spacing in administrative cells. */
const SPACING = 24;

const hash = (x: number, y: number, s: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, y: number, size: number, s: number) => {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const top = hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a, low = hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a;
  return top * (1 - b) + low * b;
};

/** Region id (never 0) of every administrative cell: jittered seeds, borders bent by noise. */
export function regionMap(w: World): Int32Array {
  const a = w.admin;
  if (a.regionCells) return a.regionCells;
  const ids = (a.regionCells = new Int32Array(a.map.length));
  for (let c = 0; c < ids.length; c++) {
    const x = c % a.cols, y = Math.floor(c / a.cols);
    const u = (x + (noise(x, y, 9, 1) - 0.5) * 14 + (noise(x, y, 4, 2) - 0.5) * 3) / SPACING;
    const v = (y + (noise(x, y, 9, 3) - 0.5) * 14 + (noise(x, y, 4, 4) - 0.5) * 3) / SPACING;
    let best = Infinity;
    for (let gy = Math.floor(v) - 1; gy <= Math.floor(v) + 1; gy++) for (let gx = Math.floor(u) - 1; gx <= Math.floor(u) + 1; gx++) {
      const gap = Math.hypot(gx + hash(gx, gy, 5) - u, gy + hash(gx, gy, 6) - v);
      if (gap < best) { best = gap; ids[c] = (gy + 2) * 4096 + gx + 2; }
    }
  }
  return ids;
}

export const regionOfTile = (w: World, t: number) =>
  regionMap(w)[Math.floor(Math.floor(t / w.grid.width) / w.admin.cell) * w.admin.cols + Math.floor((t % w.grid.width) / w.admin.cell)];
export const townsIn = (w: World, region: number): Settlement[] => w.admin.settlements.filter((s) => !s.razed && regionOfTile(w, s.tile) === region);

export function regionInfo(w: World, region: number) {
  const towns = townsIn(w, region), holder = w.admin.regionOwner?.[region] ?? -1;
  const first = w.admin.settlements.find((s) => regionOfTile(w, s.tile) === region);
  return { name: first ? `${first.name} region` : "Unsettled region", towns, holder, contested: towns.some((t) => t.country !== towns[0].country) };
}

/**
 * Give `country` the land reachable from `start` on foot: tiles whose owner passes `take`,
 * inside `region` or within `near` tiles of the start.
 */
export function claimLand(w: World, start: number, country: number, region: number, take: (owner: number, tile: number) => boolean, near = 0, limit = Infinity): void {
  const g = w.grid, W = g.width, sx = start % W, sy = Math.floor(start / W);
  const seen = new Set([start]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i], o = g.owner.get(t);
    if (o !== country) {
      if (!take(o, t)) continue;
      g.owner.set(t, country); g.density.set(t, 64);
    }
    const x = t % W;
    for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t - W, t + W]) {
      if (n < 0 || n >= W * g.height || seen.has(n)) continue;
      seen.add(n);
      const kind = g.terrain.get(n);
      if (kind === Terrain.Ocean || kind === Terrain.Mountain) continue;
      const gap = Math.hypot((n % W) - sx, Math.floor(n / W) - sy);
      if (gap <= limit && (gap <= near || regionOfTile(w, n) === region)) queue.push(n);
    }
  }
}

/** Once a second. A region held outright by a new nation passes to it whole. */
export function updateRegions(w: World): void {
  const a = w.admin, owners = (a.regionOwner ??= {}), by = new Map<number, Set<number>>();
  for (const s of a.settlements) {
    if (s.razed || s.country < 0) continue;
    const r = regionOfTile(w, s.tile);
    by.set(r, (by.get(r) ?? new Set()).add(s.country));
  }
  for (const key of Object.keys(owners)) if (!by.has(+key)) delete owners[+key];
  for (const [region, set] of by) {
    if (set.size !== 1) continue; // contested: the old holder keeps what it still has
    const [now] = set, before = owners[region];
    if (before === now) continue;
    owners[region] = now;
    if (before === undefined) continue;
    const g = w.grid;
    for (let t = 0; t < g.width * g.height; t++) if (g.owner.get(t) === before && regionOfTile(w, t) === region) g.owner.set(t, now);
    if (now === 0 || before === 0) a.notices.push(`${w.players[now].name} now holds the ${regionInfo(w, region).name}`);
  }
}
