/** Administrative layer: settlements, provinces, regions. Reads ownership, never writes it. */
import { Terrain } from "./grid";
import type { World } from "./world";

export interface Settlement { id: number; name: string; tile: number; country: number; province: number }
export interface Province {
  id: number; name: string; country: number; region: number; seat: number;
  cells: number; lowland: number; forest: number; mountain: number; coast: number;
  development: number; progress: number; funds: number; autonomy: number; income: number;
}
export interface Country { capital: number | null; treasury: number; income: number }
export interface Admin {
  /** Side of one administrative cell in tiles, and cell columns. */
  cell: number; cols: number;
  /** Province id + 1 per cell, 0 = unorganised. */
  map: Int32Array; version: number;
  countries: Country[]; settlements: Settlement[]; provinces: Province[];
}

export const REACH = 40; // cells a province can administer from its seat
const MAX_LEVEL = 10;
const NAMES = ["Alder", "Brackwater", "Corran", "Dunmere", "Eastholm", "Falkreach", "Greyford", "Harrow", "Ivybridge", "Kestrel", "Larkfield", "Marrow", "Northam", "Oakhurst", "Pinewatch", "Redcliff", "Stonegate", "Thornby", "Westmarch", "Yarrow"];

export function createAdmin(width: number, height: number, players: number): Admin {
  const cell = Math.max(2, Math.ceil(width / 500));
  const cols = Math.ceil(width / cell);
  return {
    cell, cols, map: new Int32Array(cols * Math.ceil(height / cell)), version: 0,
    countries: Array.from({ length: players }, () => ({ capital: null, treasury: 60, income: 0 })),
    settlements: [], provinces: [],
  };
}

const cellOf = (w: World, tile: number) =>
  Math.floor(Math.floor(tile / w.grid.width) / w.admin.cell) * w.admin.cols + Math.floor((tile % w.grid.width) / w.admin.cell);

export const cityCost = (w: World, country: number) =>
  w.admin.countries[country].capital === null ? 0 : 60 * w.admin.settlements.filter((s) => s.country === country).length;

/** Found a capital (first) or a city. Returns an error message, or null on success. */
export function foundSettlement(w: World, country: number, tile: number): string | null {
  const a = w.admin, g = w.grid, state = a.countries[country];
  if (g.terrain.get(tile) === Terrain.Ocean || g.owner.get(tile) !== country) return "Found settlements on your own land.";
  if (g.terrain.get(tile) === Terrain.Mountain) return "Mountains are too steep to settle.";
  const width = g.width, near = (t: number) => Math.hypot((t % width) - (tile % width), Math.floor(t / width) - Math.floor(tile / width)) / a.cell;
  if (a.settlements.some((s) => near(s.tile) < 3)) return "Too close to another settlement.";
  const cost = cityCost(w, country);
  if (state.treasury < cost) return `A new city costs ${cost}. Treasury: ${Math.floor(state.treasury)}.`;
  state.treasury -= cost;

  const id = a.settlements.length;
  const name = NAMES[id % NAMES.length] + (id >= NAMES.length ? ` ${Math.floor(id / NAMES.length) + 1}` : "");
  // Join the surrounding province unless it is far enough out to merit its own.
  const host = a.provinces[a.map[cellOf(w, tile)] - 1];
  const joins = host && host.country === country && near(a.settlements[host.seat].tile) < REACH * 0.6;
  const settlement = { id, name, tile, country, province: joins ? host.id : a.provinces.length };
  a.settlements.push(settlement);
  if (!joins) {
    a.provinces.push({ id: settlement.province, name: `${name} Province`, country, region: 0, seat: id, cells: 0, lowland: 0, forest: 0, mountain: 0, coast: 0, development: 0, progress: 0, funds: 0, autonomy: 0.4, income: 0 });
  }
  if (state.capital === null) state.capital = id;
  organise(w);
  return null;
}

/** Assign connected owned cells to the nearest seat (multi-source flood fill), then group regions. */
export function organise(w: World): void {
  const a = w.admin, g = w.grid;
  const rows = a.map.length / a.cols;
  const tileAt = (c: number) => Math.min(g.height - 1, Math.floor(c / a.cols) * a.cell + (a.cell >> 1)) * g.width
    + Math.min(g.width - 1, (c % a.cols) * a.cell + (a.cell >> 1));
  a.map.fill(0);
  let queue: number[] = [];
  for (const s of a.settlements) s.country = g.owner.get(s.tile);
  for (const p of a.provinces) {
    // A lost seat moves to another town the country still holds; otherwise the province changes hands.
    if (a.settlements[p.seat].country !== p.country) {
      const heir = a.settlements.find((s) => s.province === p.id && s.country === p.country);
      if (heir) p.seat = heir.id;
    }
    p.country = a.settlements[p.seat].country;
    p.cells = p.lowland = p.forest = p.mountain = p.coast = 0;
    if (p.country < 0) continue;
    const c = cellOf(w, a.settlements[p.seat].tile);
    a.map[c] = p.id + 1;
    queue.push(c);
  }
  for (let depth = 0; queue.length; depth++) {
    const next: number[] = [];
    for (const c of queue) {
      const p = a.provinces[a.map[c] - 1];
      const terrain = g.terrain.get(tileAt(c));
      p.cells++;
      if (terrain === Terrain.Forest) p.forest++; else if (terrain === Terrain.Mountain) p.mountain++; else p.lowland++;
      const x = c % a.cols, y = Math.floor(c / a.cols);
      let coastal = false;
      for (const n of [x > 0 ? c - 1 : -1, x < a.cols - 1 ? c + 1 : -1, y > 0 ? c - a.cols : -1, y < rows - 1 ? c + a.cols : -1]) {
        if (n < 0) continue;
        const t = tileAt(n);
        if (g.terrain.get(t) === Terrain.Ocean) coastal = true;
        else if (depth < REACH && !a.map[n] && g.owner.get(t) === p.country) { a.map[n] = p.id + 1; next.push(n); }
      }
      if (coastal) p.coast++;
    }
    queue = next;
  }
  for (const s of a.settlements) {
    const reached = a.map[cellOf(w, s.tile)] - 1;
    // A cut-off town stays on its old province's books while the same country holds both.
    if (reached >= 0) s.province = reached;
    else if (a.provinces[s.province]?.country !== s.country) s.province = -1;
  }

  a.countries.forEach((state, country) => {
    const own = a.provinces.filter((p) => p.country === country);
    if (state.capital === null || a.settlements[state.capital].country !== country) state.capital = own[0]?.seat ?? null;
    const home = state.capital === null ? -1 : a.settlements[state.capital].province;
    own.sort((p, q) => Number(q.id === home) - Number(p.id === home) || p.id - q.id);
    const anchors: number[] = [];
    for (const p of own) {
      const t = a.settlements[p.seat].tile;
      let region = anchors.findIndex((o) => Math.hypot((o % g.width) - (t % g.width), Math.floor(o / g.width) - Math.floor(t / g.width)) < REACH * a.cell * 2.5);
      if (region < 0) region = anchors.push(t) - 1;
      p.region = region;
    }
  });
  a.version++;
}

export const provinceTiles = (w: World, p: Province) => p.cells * w.admin.cell ** 2;
export const levelCost = (p: Province) => 50 * (p.development + 1);
export const focusOf = (p: Province) => {
  const n = Math.max(1, p.cells);
  return p.mountain / n > 0.2 ? "Mining hills" : p.forest / n > 0.35 ? "Timber country" : p.coast / n > 0.15 ? "Coastal" : "Farmland";
};

export function invest(w: World, country: number, provinceIds: number[], amount: number): boolean {
  const state = w.admin.countries[country];
  const targets = provinceIds.map((id) => w.admin.provinces[id]).filter((p) => p?.country === country);
  if (!targets.length || state.treasury < amount) return false;
  state.treasury -= amount;
  for (const p of targets) p.funds += amount / targets.length;
  return true;
}

/** Once per second: provinces earn, remit tax, and build themselves up from local funds. */
export function tickAdmin(w: World): void {
  organise(w);
  const a = w.admin;
  for (const c of a.countries) c.income = 0;
  for (const player of w.players) player.capBonus = 0;
  for (const p of a.provinces) {
    if (p.country < 0) continue;
    const n = Math.max(1, p.cells);
    const quality = (p.lowland + p.forest * 0.9 + p.mountain * 0.7 + p.coast * 0.3) / n;
    p.income = (provinceTiles(w, p) / w.grid.unit) * 0.02 * quality * (1 + p.development * 0.15);
    const state = a.countries[p.country], tax = p.income * (1 - p.autonomy);
    state.treasury += tax;
    state.income += tax;
    p.funds += p.income - tax;
    if (p.development < MAX_LEVEL) {
      const spend = Math.min(p.funds, 2 + p.development); // construction takes time
      p.funds -= spend;
      p.progress += spend;
      if (p.progress >= levelCost(p)) { p.progress -= levelCost(p); p.development++; }
    }
    w.players[p.country].capBonus += p.development * 1000;
  }
}
