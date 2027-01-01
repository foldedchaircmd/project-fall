import { fromIso } from "../render/iso";
import { gold } from "./ledger";
import { openCrossings } from "./military";
import { TUNING } from "./tuning";
import { cultureProfile, landmarkLook, type Style } from "./culture";
import { caravanCapacity, tickBuildingConstruction } from "./settlementBuildings";
import { GREAT, PLOT, appearance, district, greatSite, plots as plotsBeside, streets, type Layout, type Line, along, ROAD } from "./layout";
/** Visible growth: buildings, fields and roads follow the simulation. Deterministic from seed + town id. */
import { Terrain, cellPoint, clearLine } from "./grid";
import type { Settlement } from "./admin";
import type { World } from "./world";

export type Kind = "hall" | "house" | "market" | "workshop" | "barn" | "hut" | "mine" | "granary" | "barracks" | "academy" | "guildHall" | "monument";
export interface Spot { x: number; y: number }
export interface Built extends Spot { kind: Kind; at: number; stage?: number; look?: number; turn?: boolean; door?: [number, number]; style?: Style; family?: string; /** Fields only: tick of the last growth stage, and flooded beds. */ grew?: number; paddy?: boolean }
/** A town's own river crossing. tier is the finished deck (0 while the first is unbuilt); finishes is set while the next one is going up. */
export interface Bridge { tier: number; tile: number; banks: [number, number]; finishes?: number }
/** Log, wood, stone. Bridge tier n also needs a town of tier n. */
export const BRIDGE_TIERS = [{ gold: 100, timber: 5, ticks: 600 }, { gold: 200, timber: 15, ticks: 900 }, { gold: 400, timber: 30, ticks: 1200 }];
export interface Town { bridge?: Bridge; clip?: string; great?: Spot; /** Next rebuild; kept apart so upgrades never slow new building. */ renew?: number; construction?: import("./settlementBuildings").BuildingConstruction; walled?: boolean; revision?: number; culture?: string; family?: string; districtSeed?: number; layout: Layout; streets: Line[]; slots: (Spot & { door?: [number, number] })[]; plots: Spot[]; buildings: Built[]; fields: Built[]; works: Built[]; tier: number; next: number; nextField: number; target: number }
export interface Road { from: number; to: number; path: number[]; done: number; finished: boolean; open: boolean; wear: number; level: number }

/** 0 faint track, 1 dirt, 2 packed, 3 paved (which also needs development). */
export const roadLevel = (wear: number, dev: number) => wear >= TUNING.road.paved && dev >= 2 ? 3 : wear >= TUNING.road.packed ? 2 : wear >= TUNING.road.dirt ? 1 : 0;

/** One route supports one caravan by default; markets and guild halls add real capacity. */
export const cartCount = (w: World, r: Road) => {
  const population = [r.from, r.to].reduce((sum, id) => sum + (w.admin.provinces[w.admin.settlements[id].province]?.population ?? 0), 0);
  const capacity = Math.min(6, caravanCapacity(w, r.from) + caravanCapacity(w, r.to) - 1);
  return Math.max(1, Math.min(capacity, 1 + Math.floor(population / 30)));
};

export const TIERS = ["camp", "village", "town", "city", "metropolis"];
export const SCAFFOLD = 80;
/** A field grows from tilled beds (stage 0) through young crop to a mature farm (stage 2). */
export const MATURE = 2;
export const farmUnits = (fields: Built[]) => fields.reduce((n, f) => n + 1 + (f.stage ?? 0), 0);

/** One step toward the farm labour available: develop a young field before breaking new ground. */
export function growFields(fields: Built[], target: number, tick: number, breakGround: () => Built | undefined): void {
  const young = fields.find((f) => (f.stage ?? 0) < MATURE);
  if (farmUnits(fields) >= target) return;
  if (young) { young.stage = (young.stage ?? 0) + 1; young.grew = tick; return; }
  const field = breakGround();
  if (field) fields.push(field);
}

/** Fields within three tiles of a river or the sea are flooded for water crops. */
function nearWater(w: World, x: number, y: number): boolean {
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const i = tileAt(w, Math.floor(x + dx), Math.floor(y + dy));
    if (i >= 0 && (w.grid.terrain.get(i) === Terrain.Ocean || w.admin.wet?.has(i))) return true;
  }
  return false;
}

/** Lose the newest growth first when farmers leave. */
function shrinkFields(fields: Built[], target: number): void {
  while (farmUnits(fields) > target) {
    const last = fields[fields.length - 1];
    if (last.stage) last.stage--; else fields.pop();
  }
}

const hash = (a: number, b: number, c: number) => (Math.imul(Math.imul(a ^ 0x9e3779b9, 2654435761) ^ b, 2246822519) ^ Math.imul(c, 3266489917)) >>> 0;
const xy = (w: World, t: number) => ({ x: t % w.grid.width, y: Math.floor(t / w.grid.width) });

function tileAt(w: World, x: number, y: number): number {
  return x < 0 || y < 0 || x >= w.grid.width || y >= w.grid.height ? -1 : y * w.grid.width + x;
}
/** Dry, level ground: not sea, mountain or river. */
const solid = (w: World, t: number) => t >= 0 && w.grid.terrain.get(t) !== Terrain.Ocean && w.grid.terrain.get(t) !== Terrain.Mountain && !w.admin.wet?.has(t);
const dry = (w: World, x: number, y: number) => solid(w, tileAt(w, Math.floor(x), Math.floor(y)));

/** True if every tile under a footprint is dry, level and inside the country's border. */
export function buildable(w: World, country: number, x: number, y: number, hw = 1, hh = 0.8): boolean {
  for (let ty = Math.floor(y - hh); ty <= Math.floor(y + hh); ty++) for (let tx = Math.floor(x - hw); tx <= Math.floor(x + hw); tx++) {
    const t = tileAt(w, tx, ty);
    if (!solid(w, t) || w.grid.owner.get(t) !== country) return false;
  }
  return true;
}

/**
 * buildable() for a spot in a town's layout. Layout offsets are projected units, as drawn, not tiles,
 * so every sample of the footprint goes back through the projection to the tile under it.
 */
export function plotClear(w: World, s: Settlement, x: number, y: number, hw = 1, hh = 0.8): boolean {
  const c = xy(w, s.tile), across = Math.ceil(hw / 0.5), down = Math.ceil(hh / 0.4);
  for (let j = -down; j <= down; j++) for (let i = -across; i <= across; i++) {
    const t = fromIso(x + (i * hw) / across, y + (j * hh) / down);
    if (!buildable(w, s.country, c.x + 0.5 + t.x, c.y + 0.5 + t.y, 0, 0)) return false;
  }
  return true;
}

/** The stretches of a town street that may be drawn: none over river, mountain, sea or foreign soil. */
export function onOwnGround(w: World, s: Settlement, line: [number, number][]): [number, number][][] {
  const runs: [number, number][][] = [[]];
  for (const p of along(line, 0.5)) {
    if (plotClear(w, s, p[0], p[1], ROAD, ROAD)) runs[runs.length - 1].push(p);
    else runs.push([]);
  }
  return runs.filter((r) => r.length > 1);
}

function layout(w: World, s: Settlement, capital: boolean): Town {
  const c = xy(w, s.tile), seed = w.admin.seed;
  const others = w.admin.settlements.filter((o) => o.id !== s.id).map((o) => xy(w, o.tile));
  const mine = (dx: number, dy: number) => others.every((o) => Math.hypot(o.x - c.x - dx, o.y - c.y - dy) >= Math.hypot(dx, dy));
  const jitter = (dx: number, dy: number) => (hash(seed, s.id, Math.round(dx * 31 + dy * 977)) % 1000) / 1000;
  // Water gives a linear town along it; otherwise the seed picks, and capitals get a focal plan.
  let across = 0, down = 0;
  for (let k = -9; k <= 9; k++) for (const off of [-7, -5, 5, 7]) {
    const wet = (dx: number, dy: number) => { const t = tileAt(w, c.x + dx, c.y + dy); return t >= 0 && (w.grid.terrain.get(t) === Terrain.Ocean || !!w.admin.wet?.has(t)); };
    if (wet(k, off)) across++;
    if (wet(off, k)) down++;
  }
  const pick = hash(seed, s.id, 11);
  const choices: readonly Layout[] = capital ? ["radial", "hybrid", "grid", "superblock", "organic", "linear"] : ["grid", "radial", "linear", "organic", "superblock", "hybrid"];
  const kind: Layout = across + down > 5 ? "linear" : choices[pick % choices.length];
  const lines = streets(kind, pick, down > across);
  // Layout spots are projected units; find the tile under one before testing it.
  const drySpot = (x: number, y: number) => { const t = fromIso(x, y); return dry(w, c.x + 0.5 + t.x, c.y + 0.5 + t.y); };
  const slots = plotsBeside(lines).filter((q) => mine(q.x, q.y) && [-1, 1].every((ox) => [-1, 1].every((oy) => drySpot(q.x + ox, q.y + oy * 0.8))))
    .map((q) => ({ x: q.x, y: q.y, door: q.door, d: Math.hypot(q.x * 0.8, q.y) + jitter(q.x, q.y) })), plots: (Spot & { d: number })[] = [];
  for (let dy = -11; dy <= 9; dy += 2) for (let dx = -15; dx <= 12; dx += 3) {
    const r = Math.hypot((dx + 1.5) / 1.4, dy + 1);
    if (r < 6 || r > 13 || !mine(dx, dy)) continue;
    // Fields stay clear of every building plot.
    if (slots.some((q) => q.x + PLOT.w / 2 > dx && q.x - PLOT.w / 2 < dx + 2.6 && q.y + PLOT.h / 2 > dy && q.y - PLOT.h / 2 < dy + 1.6)) continue;
    if ([[0, 0], [2.6, 0], [0, 1.6], [2.6, 1.6]].every(([ox, oy]) => dry(w, c.x + dx + ox, c.y + dy + oy))) plots.push({ x: dx, y: dy, d: r + jitter(dx, dy) * 3 });
  }
  // Clear of every house plot, so the monument never costs the town housing.
  const great = greatSite(lines, (x, y) => mine(x, y) && slots.every((q) => Math.abs(q.x - x) >= (GREAT.w + PLOT.w) / 2 || Math.abs(q.y - y) >= (GREAT.h + PLOT.h) / 2) && [-2, 2].every((ox) => [-2, 2].every((oy) => drySpot(x + ox, y + oy * 0.8))));
  const clear = (x: number, y: number, hw: number, hh: number) => !great || Math.abs(great.x - x) >= GREAT.w / 2 + hw || Math.abs(great.y - y) >= GREAT.h / 2 + hh;
  const byD = (a: { d: number }, b: { d: number }) => a.d - b.d;
  return { layout: kind, streets: lines, great, slots: slots.sort(byD), plots: plots.filter((q) => clear(q.x + 1.3, q.y + 0.8, 1.3, 0.8)).sort(byD), buildings: [], fields: [], works: [], tier: 0, next: w.tick + 5, nextField: w.tick + 20, target: 4, walled: false, revision: 0, districtSeed: hash(seed, s.id, 23) };
}

/** True if no building or field of any town already covers this spot (offsets from town s). */
function open(w: World, s: Settlement, dx: number, dy: number, house = false): boolean {
  const c = xy(w, s.tile), x = c.x + dx, y = c.y + dy;
  if (!(house ? plotClear(w, s, dx, dy) : buildable(w, s.country, x, y))) return false;
  return w.admin.settlements.every((o) => {
    const town = w.admin.towns[o.id];
    if (!town) return true;
    const p = xy(w, o.tile);
    if (Math.abs(p.x - x) > 40 || Math.abs(p.y - y) > 40) return true; // too far to overlap
    return town.buildings.every((b) => Math.abs(p.x + b.x - x) >= (b.kind === "monument" ? (PLOT.w + GREAT.w) / 2 : PLOT.w) || Math.abs(p.y + b.y - y) >= (b.kind === "monument" ? (PLOT.h + GREAT.h) / 2 : PLOT.h) || o.id === s.id && (p.x + b.x !== x || p.y + b.y !== y))
      && town.fields.every((f) => x < p.x + f.x - 0.5 || x > p.x + f.x + 2.5 || y < p.y + f.y - 0.5 || y > p.y + f.y + 1.5);
  });
}

/** Nearest tiles of one terrain around a town, for lumber huts and mines. */
function nearby(w: World, s: Settlement, terrain: number, count: number, kind: Kind): Built[] {
  const c = xy(w, s.tile), found: Built[] = [];
  for (let r = 4; r <= 18 && found.length < count; r++) for (let i = 0; i < r * 6 && found.length < count; i++) {
    const a = ((i + (s.id % 7)) / (r * 6)) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r);
    const t = tileAt(w, c.x + x, c.y + y);
    // Huts stand in forest; mines at the foot of a mountain, not on it.
    const wanted = t >= 0 && (terrain === Terrain.Mountain
      ? [-1, 1, -w.grid.width, w.grid.width].some((d) => t + d >= 0 && t + d < w.grid.width * w.grid.height && w.grid.terrain.get(t + d) === Terrain.Mountain)
      : w.grid.terrain.get(t) === terrain);
    if (wanted && buildable(w, s.country, c.x + x, c.y + y, 0.5, 0.5) && found.every((f) => Math.hypot(f.x - x, f.y - y) > 3)) {
      const profile = cultureProfile(w.admin.countries[s.country]?.culture);
      found.push({ x, y, kind, at: w.tick, style: profile.style, family: profile.family });
    }
  }
  return found;
}

/** Road route over admin cells inside the country. Every stretch stays off sea, mountain and foreign land; rivers are only bridged, never followed. */
function findPath(w: World, from: number, to: number, country: number): number[] | null {
  const { cell, cols, map } = w.admin, rows = map.length / cols, { width, height, owner, terrain } = w.grid;
  const cellOf = (t: number) => Math.floor(xy(w, t).y / cell) * cols + Math.floor(xy(w, t).x / cell);
  const own = (t: number) => owner.get(t) === country && terrain.get(t) !== Terrain.Ocean && terrain.get(t) !== Terrain.Mountain;
  const link = (a: number, b: number) => { let wet = 0; return clearLine(width, a, b, (t) => own(t) && (!w.admin.wet?.has(t) || ++wet <= 3)); };
  const start = cellOf(from), goal = cellOf(to), prev = new Map<number, number>([[start, start]]), at = new Map<number, number>([[start, from]]);
  const queue = [start];
  for (let head = 0; head < queue.length && head < 20000; head++) {
    const c = queue[head];
    if (c === goal) {
      const path = [to];
      for (let n = prev.get(c)!; n !== start; n = prev.get(n)!) path.push(at.get(n)!);
      if (goal !== start) path.push(from);
      return path.reverse();
    }
    const x = c % cols, y = Math.floor(c / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const nx = x + dx, ny = y + dy, n = ny * cols + nx;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || prev.has(n)) continue;
      const t = n === goal ? to : cellPoint(width, height, cell, nx, ny, (i) => own(i) && !w.admin.wet?.has(i));
      if (t < 0 || !link(at.get(c)!, t)) continue;
      prev.set(n, c); at.set(n, t);
      queue.push(n);
    }
  }
  return null;
}

/** Rivers are laid once, before anything is built beside them. */
export const ensureRivers = (w: World) => { if (!w.admin.rivers) rivers(w); };

/** Rivers run from far inland down to the sea. A barrier except where a road bridges them. */
function rivers(w: World): void {
  const a = w.admin, g = w.grid, W = g.width, n = W * g.height;
  const down = new Int32Array(n).fill(-1), far = new Int32Array(n), queue: number[] = [];
  for (let i = 0; i < n; i++) if (g.terrain.get(i) === Terrain.Ocean) { down[i] = i; queue.push(i); }
  for (let h = 0; h < queue.length; h++) {
    const c = queue[h];
    for (const d of [c % W ? c - 1 : -1, c % W < W - 1 ? c + 1 : -1, c - W, c + W]) if (d >= 0 && d < n && down[d] < 0) { down[d] = c; far[d] = far[c] + 1; queue.push(d); }
  }
  a.rivers = []; a.wet = new Set();
  const gaps: number[] = [];
  for (let k = 0; k < 4000 && a.rivers.length < 14; k++) {
    let c = hash(a.seed, k, 7) % n;
    if (far[c] < 18 || a.wet.has(c)) continue;
    const line: number[] = [];
    for (let step = 0; g.terrain.get(c) !== Terrain.Ocean; step++, c = down[c]) {
      const bend = Math.round(Math.sin(step / 5 + k) * 2), t = c + (down[c] === c - 1 || down[c] === c + 1 ? bend * W : bend);
      line.push(t >= 0 && t < n && g.terrain.get(t) !== Terrain.Ocean ? t : c);
      if (a.wet.has(c)) break;
      a.wet.add(c); a.wet.add(line[line.length - 1]);
    }
    a.rivers.push(line);
    // The bends leave holes between points: close them (and the mouth) so the barrier matches the drawn river.
    const course = [...line, c];
    for (let j = 1; j < course.length; j++) clearLine(W, course[j - 1], course[j], (t) => { if (g.terrain.get(t) !== Terrain.Ocean) gaps.push(t); return true; });
  }
  for (const t of gaps) a.wet.add(t);
  openCrossings(w);
}

/** The open plot that best continues the built-up area: near the centre and touching neighbours. */
function clustered(town: Town, open: Town["slots"]): Town["slots"][number] | undefined {
  const score = (q: { x: number; y: number }) => Math.hypot(q.x * 0.8, q.y)
    - 1.5 * Math.min(3, town.buildings.filter((b) => Math.abs(b.x - q.x) < PLOT.w * 1.7 && Math.abs(b.y - q.y) < PLOT.h * 1.7).length);
  return open.reduce<Town["slots"][number] | undefined>((best, q) => (!best || score(q) < score(best) ? q : best), undefined);
}

/** What the surrounding land makes of a town. */
function trade(w: World, s: Settlement): Kind {
  const c = xy(w, s.tile);
  let forest = 0, rock = 0, water = 0;
  for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) {
    const i = tileAt(w, c.x + dx, c.y + dy);
    if (i < 0) continue;
    const kind = w.grid.terrain.get(i);
    if (kind === Terrain.Forest) forest++; else if (kind === Terrain.Mountain) rock++; else if (kind === Terrain.Ocean || w.admin.wet?.has(i)) water++;
  }
  return water > 6 ? "barn" : rock > 8 ? "mine" : forest > 20 ? "hut" : "house";
}

/** True if a new town here would sit on top of another. */
export const crowded = (w: World, tile: number) => w.admin.settlements.some((s) => !s.razed && Math.hypot(xy(w, s.tile).x - xy(w, tile).x, xy(w, s.tile).y - xy(w, tile).y) < 16);

const note = (w: World, country: number, text: string) => { if (country === 0) w.admin.notices.push(text); };

/** Where one of the town's own streets meets a river with its own dry ground on both banks; the nearest to the centre. */
function streetCrossing(w: World, s: Settlement, town: Town): Bridge | undefined {
  const c = xy(w, s.tile), width = w.grid.width, wet = w.admin.wet!;
  let best: Bridge | undefined, nearest = 12; // tiles from the centre
  for (const line of town.streets) {
    let bank = -1;
    for (const p of along(line, 0.5)) {
      const q = fromIso(p[0], p[1]), t = tileAt(w, Math.floor(c.x + 0.5 + q.x), Math.floor(c.y + 0.5 + q.y));
      if (wet.has(t)) continue;
      if (!solid(w, t) || w.grid.owner.get(t) !== s.country) { bank = -1; continue; }
      if (bank >= 0) {
        const deck: number[] = [];
        const spans = clearLine(width, bank, t, (u) => { if (wet.has(u)) deck.push(u); return wet.has(u) || solid(w, u); });
        const tile = deck[deck.length >> 1], a = xy(w, bank), b = xy(w, t);
        const far = deck.length ? Math.hypot(xy(w, tile).x - c.x, xy(w, tile).y - c.y) : Infinity;
        if (spans && far < nearest && Math.hypot(a.x - b.x, a.y - b.y) <= 5) { nearest = far; best = { tier: 0, tile, banks: [bank, t] }; }
      }
      bank = t;
    }
  }
  return best;
}

/** The town starts its bridge, then improves it as it grows, whenever the country can pay. */
export function tickBridge(w: World, s: Settlement, town: Town): void {
  // Looking for a crossing walks every street, so only do it every few seconds.
  if (!town.bridge && (town.tier < 1 || (w.tick + s.id) % 50 || !(town.bridge = streetCrossing(w, s, town)))) return;
  const b = town.bridge!;
  if (b.finishes !== undefined) {
    if (w.tick < b.finishes) return;
    delete b.finishes;
    b.tier++;
    note(w, s.country, b.tier === 1 ? `Bridge completed in ${s.name}` : `Bridge improved to ${b.tier === 2 ? "Wood" : "Stone"} in ${s.name}`);
    return;
  }
  const next = BRIDGE_TIERS[b.tier], c = w.admin.countries[s.country];
  if (!next || town.tier <= b.tier || c.treasury < next.gold || c.eco.stock.timber < next.timber) return;
  gold(c, "bridge", -next.gold);
  c.eco.stock.timber -= next.timber;
  b.finishes = w.tick + next.ticks;
}

/** Ten times a second: one more building, field or stretch of road when due. */
export function tickTowns(w: World): void {
  const a = w.admin;
  ensureRivers(w);
  for (const s of a.settlements) {
    const p = a.provinces[s.province];
    if (s.country < 0 || !p) continue;
    const capital = a.countries[s.country].capital === s.id;
    const town = (a.towns[s.id] ??= layout(w, s, capital));
    tickBuildingConstruction(w, s.id);
    const share = a.settlements.filter((o) => o.province === p.id && o.country === s.country).length || 1;
    const people = s.population, jobs = p.eco?.jobs;
    // A stage needs people, sustained prosperity and development together. Only capitals and giants become a metropolis.
    const pros = s.prosperity ?? 0, dev = p.development;
    const tier = people >= (capital ? 40 : 60) && pros >= 85 && dev >= 4 ? 4 : people >= 25 && pros >= 80 && dev >= 3 ? 3 : people >= 12 && pros >= 50 && dev >= 2 ? 2 : people >= 4 && pros >= 20 ? 1 : 0;
    town.tier = tier;
    tickBridge(w, s, town);
    const culture = a.countries[s.country].culture ?? w.players[s.country]?.name ?? "unknown";
    const profile = cultureProfile(culture);
    const style = profile.style;
    town.culture = culture;
    town.family = profile.family;
    const seed = town.districtSeed ?? hash(a.seed, s.id, 23);
    // Only cultures with a defined landmark tradition receive one; mobile peoples do not get an arbitrary monument.
    if (tier >= 3 && profile.landmark !== "none" && town.great && plotClear(w, s, town.great.x, town.great.y, 2, 1.6) && town.buildings.length > 5 && w.tick >= town.next && !town.buildings.some((b) => b.kind === "monument")) {
      town.buildings.push({ x: town.great.x, y: town.great.y, kind: "monument", at: w.tick, stage: tier, style, family: profile.family, look: landmarkLook(profile.landmark) });
      town.revision = (town.revision ?? 0) + 1;
      town.next = w.tick + 90;
    }
    // Older buildings are rebuilt one at a time, on the same plot, as the town grows up.
    const stage = tier;
    const old = w.tick >= (town.renew ?? 0) && town.buildings.find((b) => (b.stage ?? 0) < stage);
    if (old) { old.stage = (old.stage ?? 0) + 1; old.at = w.tick; town.revision = (town.revision ?? 0) + 1; town.renew = w.tick + 90; }
    // Special facilities are never free house substitutions: they require paid construction orders.
    // Special facilities and monuments must not consume the housing-growth target.
    const naturalCount = town.buildings.filter((b) => !["market", "granary", "barracks", "academy", "guildHall", "monument"].includes(b.kind)).length;
    town.target = Math.min(town.slots.length, Math.round(4 + people * 1.5 + p.development * 6));
    if (w.tick >= town.next && naturalCount < town.target) {
      const n = naturalCount;
      const kind: Kind = n === 0 && capital ? "hall" : n % 9 === 3 && (jobs?.farms ?? 0) > 0 ? "barn" : n % 7 === 6 && p.development > 0 ? "workshop" : "house";
      // Residential and productive buildings grow into their own quarters; special facilities are paid separately.
      const preferred = kind === "workshop" ? "industrial" : "residential";
      const slot: Town["slots"][number] | undefined = kind === "hall"
        ? { x: 0, y: 0 }
        // Homes grow into blocks: a plot beside existing buildings beats a slightly nearer lonely one.
        : clustered(town, town.slots.filter((q) => open(w, s, q.x, q.y, true) && (district(q, seed, town.layout) === preferred || (preferred === "residential" && district(q, seed, town.layout) === "civic"))))
          ?? clustered(town, town.slots.filter((q) => open(w, s, q.x, q.y, true) && district(q, seed, town.layout) === "residential"));
      if (!slot) { town.next = w.tick + 90; continue; }
      const same = town.buildings.filter((b) => b.kind === kind);
      const form = appearance(slot, slot.door, same, hash(a.seed, s.id, Math.round(slot.x * 31 + slot.y * 977)));
      town.buildings.push({ x: slot.x, y: slot.y, door: slot.door, kind, at: w.tick, stage, style, family: profile.family, ...form });
      town.revision = (town.revision ?? 0) + 1;
      town.next = w.tick + 90;
    }
    const fields = Math.min(town.plots.length, Math.round(((jobs?.farms ?? 0) / share) * 6));
    // Fields never spill past the border.
    const at = xy(w, s.tile);
    // ...and never onto sea or river: every tile under the plot, with half a tile to spare, must be dry.
    const dry = (f: Spot) => {
      for (let y = Math.floor(at.y + f.y - 0.5); y <= Math.floor(at.y + f.y + 2.1); y++)
        for (let x = Math.floor(at.x + f.x - 0.5); x <= Math.floor(at.x + f.x + 3.1); x++) {
          const i = tileAt(w, x, y);
          if (i < 0 || w.grid.terrain.get(i) === Terrain.Ocean || w.grid.terrain.get(i) === Terrain.Mountain || w.admin.wet?.has(i)) return false;
        }
      return true;
    };
    const inside = (f: Spot) => dry(f) && buildable(w, s.country, at.x + f.x + 1.3, at.y + f.y + 0.8, 1.3, 0.8);
    town.fields = town.fields.filter(inside);
    shrinkFields(town.fields, fields);
    if (w.tick >= town.nextField && farmUnits(town.fields) < fields) {
      growFields(town.fields, fields, w.tick, () => {
        // Farm your own land first.
        const plot = town.plots.find((q) => open(w, s, q.x, q.y) && open(w, s, q.x + 2, q.y + 1) && inside(q));
        return plot && { x: plot.x, y: plot.y, kind: "barn", at: w.tick, grew: w.tick, stage: 0, paddy: nearWater(w, at.x + plot.x + 1.3, at.y + plot.y + 0.8) };
      });
      town.nextField = w.tick + 60;
    }
    if (w.tick % 20 === 0) {
      // Redraw the streets when a border moves across them.
      const clip = town.streets.map((line) => onOwnGround(w, s, line).map((r) => r.length).join()).join(";");
      if (town.clip !== clip) { town.clip = clip; town.revision = (town.revision ?? 0) + 1; }
      for (const [kind, on, terrain] of [["hut", trade(w, s) === "hut" || (jobs?.forestry ?? 0) > 0.05, Terrain.Forest], ["mine", trade(w, s) === "mine" || (jobs?.mines ?? 0) > 0.05, Terrain.Mountain]] as const) {
        const has = town.works.some((b) => b.kind === kind);
        if (on && !has) town.works.push(...nearby(w, s, terrain, 2, kind));
        else if (!on && has) town.works = town.works.filter((b) => b.kind !== kind);
      }
    }
  }
  tickRoads(w);
}

const noPath = new WeakMap<Settlement, number>();
function tickRoads(w: World): void {
  const a = w.admin;
  for (const s of a.settlements) {
    let road = a.roads[s.id];
    if (road && a.settlements[road.to].country !== s.country && a.settlements[road.to].country >= 0 && w.tick % 10 === 0) road = a.roads[s.id] = undefined;
    if (!road) {
      if (s.country < 0 || (w.tick + s.id) % 30 || (noPath.get(s) ?? 0) > w.tick) continue;
      const here = xy(w, s.tile), gap = (o: Settlement) => Math.hypot(xy(w, o.tile).x - here.x, xy(w, o.tile).y - here.y);
      const near = a.settlements.filter((o) => o.id < s.id && o.country === s.country).sort((p, q) => gap(p) - gap(q))[0];
      const path = near && findPath(w, s.tile, near.tile, s.country);
      if (path) a.roads[s.id] = { from: s.id, to: near.id, path, done: 0, finished: false, open: true, wear: 0, level: 0 };
      else if (near) noPath.set(s, w.tick + 600); // a failed search floods the whole country
      continue;
    }
    const end = a.settlements[road.to];
    if (w.tick % 10 === 0) {
      road.open = s.country >= 0 && end.country === s.country && road.path.every((t, i) => w.grid.owner.get(t) === s.country && (!i || clearLine(w.grid.width, road!.path[i - 1], t, (u) => w.grid.owner.get(u) === s.country)));
      const dev = Math.min(a.provinces[s.province]?.development ?? 0, a.provinces[end.province]?.development ?? 0);
      // Only traffic wears a road, so a cut one stops changing.
      if (road.finished && road.open) road.wear += cartCount(w, road) * (1 + dev);
      road.level = roadLevel(road.wear, dev);
    }
    if (road.finished || !road.open) continue;
    road.done = Math.min(road.path.length - 1, road.done + 0.08);
    if (road.done >= road.path.length - 1) {
      road.finished = true;
      if (s.country === 0 && !a.caravan) { a.caravan = true; note(w, 0, "First caravan left"); }
    }
  }
}
