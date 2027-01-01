import { ensureRivers } from "./towns";
import { gold } from "./ledger";
import { moveCivilians } from "./admin";
import { tickSieges } from "./conquest";
import { battleRound, pursue } from "./battle";
import type { Side, RoundEvent } from "./battle";
import { buildingCount, recruitmentSlots, recruitmentSpeed } from "./settlementBuildings";
/**
 * Campaign armies. Renderer-free.
 * Population model: province.population holds CIVILIANS only (units of MILITARY.peoplePerPop).
 * Civilians are drafted into the nation's one ready pool (player.troops). Attacks and regiments both
 * draw on that pool; cancelling or disbanding returns the survivors to it; the dead stay dead.
 */
import { Terrain, cellPoint, clearLine } from "./grid";
import { allied } from "./pacts";
import { warBetween, warsOf } from "./war";
import { MILITARY as M, UNITS, TRADITIONS, CLASSES } from "./units";
import type { PopClass, UnitType } from "./units";
import type { World } from "./world";

export type Stance = "march" | "forced" | "camp" | "ambush";
export interface Regiment { id: number; type: UnitType; name: string; men: number; maxMen: number; experience: number; equipment: number; morale: number; home: number; country: number }
export interface Recruit { id: number; type: UnitType; town: number; country: number; done: number; need: number }
export type Formation = "line" | "wedge" | "column" | "square";
/** One battle round, from a single army's point of view (for the panel log). */
export interface ArmyRound {
  lossesSelf: number;
  lossesEnemy: number;
  flank: number;
  menSelf: number;
  menEnemy: number;
  result: "continue" | "victory" | "defeat";
}
export interface Army {
  id: number; country: number; general: { name: string; skill: number }; regiments: Regiment[];
  /** Position in tiles. */
  x: number; y: number;
  path: number[]; goal: number | null; stance: Stance;
  fatigue: number; supplies: number;
  /** 0..1 progress of the camp or ambush being prepared. */
  setup: number;
  /** Enemy army this one is locked against, waiting for a tactical battle. */
  engaged: number | null; ambushed: boolean;
  /** Tick until which a retreating army cannot be re-engaged. */
  safeUntil: number;
  /** Town being assaulted, and seconds held. */
  siege?: { town: number; held: number };
  /** Men present when the current battle began. */
  entered?: number;
  /** Formation chosen by the player; read by future formation math. */
  formation?: Formation;
  /** Recent battle rounds from this army's perspective (last 30). */
  recentRounds?: ArmyRound[];
}
export interface Military { armies: Army[]; garrisons: Record<number, Regiment[]>; queue: Recruit[]; next: number; /** Fallen towns awaiting the player's decision. */ pending: { army: number; town: number }[] }

export const createMilitary = (): Military => ({ armies: [], garrisons: {}, queue: [], next: 1, pending: [] });

const tileOf = (w: World, a: Army) => Math.floor(a.y) * w.grid.width + Math.floor(a.x);
export const townPoint = (w: World, town: number) => {
  const t = w.admin.settlements[town].tile;
  return { x: (t % w.grid.width) + 0.5, y: Math.floor(t / w.grid.width) + 0.5 };
};
export const cellsBetween = (w: World, a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / w.admin.cell;
export const townAt = (w: World, a: Army) => w.admin.settlements.find((s) => s.country === a.country && cellsBetween(w, a, townPoint(w, s.id)) <= M.townReach);
export const menOf = (list: Regiment[]) => list.reduce((n, r) => n + r.men, 0);
export const moraleOf = (a: Army) => a.regiments.reduce((n, r) => n + r.morale * r.men, 0) / Math.max(1, menOf(a.regiments));
export const readiness = (a: Army) => Math.max(0.3, 1 - a.fatigue / 140) * (a.stance === "forced" ? 0.75 : 1) * (a.supplies > 0 ? 1 : 0.7);
export const fortified = (a: Army) => a.stance === "camp" && a.setup >= 1;
/** Rough fighting value, used by the AI. A tactical battle must not resolve from this alone. */
export const strength = (a: Army) => a.regiments.reduce((n, r) => n + r.men * UNITS[r.type].quality * r.equipment * (1 + r.experience / 200) * (r.morale / 100), 0)
  * readiness(a) * (1 + a.general.skill * 0.05) * (fortified(a) ? M.campDefence : 1);

const population = (w: World, town: number): { population: number; development: number } | undefined => w.admin.provinces[w.admin.settlements[town].province];
export const classCap = (w: World, town: number, c: PopClass) => w.admin.settlements[town].population * M.peoplePerPop * CLASSES[c].share * M.classService;
/** Military-age men of each class a town can still give. */
export function classPool(w: World, town: number): Record<PopClass, number> {
  return (w.admin.settlements[town].classes ??= { noble: classCap(w, town, "noble") * 0.6, citizen: classCap(w, town, "citizen") * 0.6, commoner: classCap(w, town, "commoner") * 0.6 });
}
/** Survivors go home to their own town if it is still theirs. */
function release(w: World, town: number, type: UnitType, men: number): void {
  const s = w.admin.settlements[town];
  if (s.razed) return;
  classPool(w, town)[UNITS[type].cls] += men;
  moveCivilians(w.admin, town, men / M.peoplePerPop);
}

/** Replace casualties from the town's own classes, for gold. Returns men added. */
export function refill(w: World, town: number, list: Regiment[], limit = M.refillPerSecond): number {
  const s = w.admin.settlements[town];
  if (!s || s.razed || (s.unrestUntil ?? 0) > w.tick) return 0;
  const pool = classPool(w, town), state = w.admin.countries[s.country];
  let added = 0;
  for (const r of list) {
    const u = UNITS[r.type], take = Math.floor(Math.min(limit, r.maxMen - r.men, pool[u.cls]));
    const cost = (take / u.men) * u.gold * M.refillCost;
    if (r.country !== s.country || take <= 0 || state.treasury < cost) continue;
    gold(state, "replacements", -cost);
    pool[u.cls] -= take; r.men += take; added += take;
    moveCivilians(w.admin, town, -take / M.peoplePerPop);
  }
  return added;
}

/** Once a second: newly raised troops leave civilian life, and people limit how many there can be. */
export function muster(w: World): void {
  const k = M.peoplePerPop;
  for (const p of w.players) {
    const towns = w.admin.settlements.filter((s) => s.country === p.id);
    const civilians = towns.reduce((n, s) => n + s.population, 0);
    const share = civilians ? Math.min(1, (p.drafted ?? 0) / k / civilians) : 0;
    for (const s of towns) if (share) moveCivilians(w.admin, s.id, -Math.min(s.population * share, Math.max(0, s.population - 0.1)));
    p.drafted = 0;
    for (const s of towns) if ((s.unrestUntil ?? 0) <= w.tick) {
      const pool = classPool(w, s.id);
      for (const c of Object.keys(CLASSES) as PopClass[]) pool[c] = Math.min(classCap(w, s.id, c), pool[c] + classCap(w, s.id, c) / M.classRecovery);
    }
    if (!towns.length) { p.manpower = undefined; continue; }
    const fielded = fieldedMen(w, p.id), people = (civilians * (1 - share)) * k + fielded + p.troops + p.committed;
    p.manpower = Math.max(0, people * M.serveShare - fielded);
  }
}

/** Soldiers of a nation in garrisons, armies and training. */
export const fieldedMen = (w: World, country: number) => {
  const m = w.military;
  return [...Object.values(m.garrisons), ...m.armies.map((a) => a.regiments)].reduce((n, list) => n + menOf(list.filter((r) => r.country === country)), 0)
    + m.queue.reduce((n, q) => n + (q.country === country ? UNITS[q.type].men : 0), 0);
};
/** Soldiers currently drawn from a province, including those still training. */
export function serving(w: World, province: number): number {
  const m = w.military, from = (home: number) => w.admin.settlements[home]?.province === province;
  let n = 0;
  for (const list of [...Object.values(m.garrisons), ...m.armies.map((a) => a.regiments)]) for (const r of list) if (from(r.home)) n += r.men;
  for (const q of m.queue) if (from(q.town)) n += UNITS[q.type].men;
  return n;
}

const tradition = (w: World, country: number) => TRADITIONS[w.players[country].name] ?? TRADITIONS.default;
export const unitName = (w: World, country: number, type: UnitType) => tradition(w, country).names[type] ?? UNITS[type].name;
export const roster = (w: World, country: number) => (Object.keys(UNITS) as UnitType[]).filter((t) => !tradition(w, country).lacks.includes(t));

/** Why this settlement cannot raise the unit right now, or null if it can. */
export function recruitBlock(w: World, town: number, type: UnitType): string | null {
  const s = w.admin.settlements[town], p = s && w.admin.provinces[s.province];
  if (!s || s.country < 0 || !p) return "No settlement";
  const u = UNITS[type], state = w.admin.countries[s.country], capital = state.capital === town;
  const rank = Math.max(w.admin.towns[town]?.tier ?? 0, capital ? 2 : 0);
  if (!roster(w, s.country).includes(type)) return "Not part of your military tradition";
  if (rank < u.tier) return u.tier >= 2 ? "Needs a town or capital" : "Needs a village";
  if (p.development < u.development) return `Needs development ${u.development}`;
  if (u.horses && !tradition(w, s.country).horsemen && p.development < 2 && !w.admin.sites?.some((x) => x.kind === "horses" && x.owner === s.country)) return "Needs horses (site or development 2)";
  if ((s.unrestUntil ?? 0) > w.tick) return "The town is in unrest";
  const have = Math.floor(classPool(w, town)[u.cls]);
  if (have < u.men) return `Needs ${u.men} ${CLASSES[u.cls].name.toLowerCase()} (${have} available)`;
  const occupiedSlots = (w.military.garrisons[town]?.length ?? 0) + w.military.queue.filter((q) => q.town === town).length;
  if (occupiedSlots >= recruitmentSlots(w, town)) return buildingCount(w, town, "barracks") ? "Garrison capacity is full." : "A settlement can maintain one regiment; construct a barracks for a larger garrison.";
  if (w.military.queue.filter((q) => q.town === town).length >= M.queueLimit) return "Queue is full";
  if (state.treasury < u.gold) return `Needs ${u.gold} gold`;
  if (state.eco.stock.timber < u.timber) return `Needs ${u.timber} timber`;
  if (state.eco.stock.iron < u.iron) return `Needs ${u.iron} iron`;
  return null;
}

export function recruit(w: World, town: number, type: UnitType): boolean {
  if (recruitBlock(w, town, type)) return false;
  const u = UNITS[type], country = w.admin.settlements[town].country, state = w.admin.countries[country];
  gold(state, "recruitment", -u.gold); state.eco.stock.timber -= u.timber; state.eco.stock.iron -= u.iron;
  classPool(w, town)[u.cls] -= u.men;
  moveCivilians(w.admin, town, -u.men / M.peoplePerPop);
  w.military.queue.push({ id: w.military.next++, type, town, country, done: 0, need: Math.max(10, Math.ceil(u.seconds / recruitmentSpeed(w, town))) });
  return true;
}

export function cancelRecruit(w: World, id: number): void {
  const q = w.military.queue.find((x) => x.id === id);
  if (!q) return;
  const u = UNITS[q.type], state = w.admin.countries[q.country];
  gold(state, "recruitment", u.gold); state.eco.stock.timber += u.timber; state.eco.stock.iron += u.iron;
  release(w, q.town, q.type, u.men);
  w.military.queue = w.military.queue.filter((x) => x !== q);
}

export function disband(w: World, town: number, regiment: number): void {
  const list = w.military.garrisons[town] ?? [], r = list.find((x) => x.id === regiment);
  if (!r) return;
  release(w, w.admin.settlements[r.home].country === r.country ? r.home : town, r.type, r.men);
  w.military.garrisons[town] = list.filter((x) => x !== r);
}

export function raiseArmy(w: World, town: number): Army | null {
  const s = w.admin.settlements[town], list = w.military.garrisons[town];
  if (!s || !list?.length || w.military.armies.filter((a) => a.country === s.country).length >= M.armyLimit) return null;
  const id = w.military.next++;
  const army: Army = { id, country: s.country, general: { name: M.generals[id % M.generals.length], skill: 1 + (id % 3) }, regiments: list, ...townPoint(w, town), path: [], goal: null, stance: "march", fatigue: 0, supplies: 100, setup: 0, engaged: null, ambushed: false, safeUntil: 0, formation: "line", recentRounds: [] };
  w.military.garrisons[town] = [];
  w.military.armies.push(army);
  return army;
}

export function reinforce(w: World, army: Army): void {
  const town = townAt(w, army);
  if (!town || army.engaged !== null) return;
  army.regiments.push(...(w.military.garrisons[town.id] ?? []).splice(0));
}

/** Leave a regiment in the settlement the army is standing at. */
export function detach(w: World, army: Army, regiment: number): void {
  const town = townAt(w, army), i = army.regiments.findIndex((r) => r.id === regiment);
  if (!town || i < 0 || army.engaged !== null) return;
  (w.military.garrisons[town.id] ??= []).push(...army.regiments.splice(i, 1));
  prune(w);
}

export const neighbourArmies = (w: World, army: Army) => w.military.armies.filter((o) => o !== army && o.country === army.country && cellsBetween(w, o, army) <= M.transferReach);
export function transfer(w: World, from: Army, to: Army, regiment: number): void {
  const i = from.regiments.findIndex((r) => r.id === regiment);
  if (i < 0 || from.engaged !== null || to.engaged !== null || !neighbourArmies(w, from).includes(to)) return;
  to.regiments.push(...from.regiments.splice(i, 1));
  prune(w);
}

/** Terrain from the prebuilt base map, so routing never forces large maps to generate detail. */
export function ground(w: World, tile: number): number {
  const f = w.grid.width / w.base.width, x = Math.floor((tile % w.grid.width) / f), y = Math.floor(Math.floor(tile / w.grid.width) / f);
  return w.base.terrain.get(Math.min(w.base.height - 1, y) * w.base.width + Math.min(w.base.width - 1, x));
}

const landmasses = new WeakMap<object, Int32Array>();
/** Which landmass a tile is on (0 = sea), so overseas targets fail at once. */
function landmass(w: World, tile: number): number {
  let ids = landmasses.get(w.base);
  const { width, height, terrain } = w.base;
  if (!ids) {
    landmasses.set(w.base, (ids = new Int32Array(width * height)));
    let next = 0;
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] || terrain.get(i) === Terrain.Ocean) continue;
      ids[i] = ++next;
      const open = [i];
      while (open.length) {
        const c = open.pop()!, x = c % width;
        for (const n of [x > 0 ? c - 1 : -1, x < width - 1 ? c + 1 : -1, c - width, c + width]) if (n >= 0 && n < ids.length && !ids[n] && terrain.get(n) !== Terrain.Ocean) { ids[n] = next; open.push(n); }
      }
    }
  }
  const f = w.grid.width / width;
  return ids[Math.min(height - 1, Math.floor(Math.floor(tile / w.grid.width) / f)) * width + Math.min(width - 1, Math.floor((tile % w.grid.width) / f))];
}

/** A war is live once its warning has run out. */
export const hostile = (w: World, a: number, b: number) => { const x = warBetween(w, a, b); return !!x && w.tick >= x.from; };

/**
 * Diplomacy: own, unclaimed, allied and live-war land are open (the defender may cross at once).
 * `leaving` is the nation whose land the army already stands on, so peace never traps it inside.
 */
export function mayEnter(w: World, country: number, tile: number, leaving = -1): boolean {
  if (ground(w, tile) === Terrain.Ocean || w.grid.terrain.get(tile) === Terrain.Mountain) return false;
  const o = w.grid.owner.get(tile);
  if (o < 0 || o === country || o === leaving || allied(w, country, o)) return true;
  const x = warBetween(w, country, o);
  return !!x && (x.by !== country || w.tick >= x.from);
}

/** Crossings made by town bridges and built stretches of road: each bank maps to the banks its bridges reach. */
function bridges(w: World) {
  const banks = new Map<number, number[]>(), deck = new Map<number, number[]>(), wet = w.admin.wet!, { width } = w.grid;
  const join = (a: number, b: number) => {
    banks.set(a, [...(banks.get(a) ?? []), b]); banks.set(b, [...(banks.get(b) ?? []), a]);
    clearLine(width, a, b, (t) => { if (wet.has(t)) deck.set(t, [a, b]); return true; });
  };
  for (const t of w.admin.towns) if (t?.bridge?.tier) join(...t.bridge.banks); // stays open during an upgrade
  for (const r of w.admin.roads) if (r) for (let i = 0; i < (r.finished ? r.path.length - 1 : Math.floor(r.done)); i++) {
    if (clearLine(width, r.path[i], r.path[i + 1], (t) => !wet.has(t))) continue;
    let bank = r.path[i], over = false;
    clearLine(width, r.path[i], r.path[i + 1], (t) => {
      if (wet.has(t)) over = true;
      else { if (over) join(bank, t); bank = t; over = false; }
      return true;
    });
  }
  return { banks, deck };
}

const pathCell = (w: World) => Math.max(w.admin.cell, Math.ceil(w.grid.width / M.pathColumns));

/**
 * Map generation: opens mountain passes and river fords, as few tiles as it can, so that each landmass can be
 * marched across. Works on the same cells and straight legs as findPath, so whatever it opens is walkable.
 */
export function openCrossings(w: World): void {
  const g = w.grid, W = g.width, size = pathCell(w), cols = Math.ceil(W / size), rows = Math.ceil(g.height / size), wet = w.admin.wet!;
  const passes = (w.admin.passes = new Set<number>()), fords = (w.admin.fords = new Set<number>()); // for the map to mark
  const land = (t: number) => ground(w, t) !== Terrain.Ocean;
  const walk = (t: number) => land(t) && g.terrain.get(t) !== Terrain.Mountain && !wet.has(t);
  // Opening a tile can move a cell's waypoint, so repeat until nothing is left to open.
  for (let pass = 0, opened = true; opened && pass < 6; pass++) {
    opened = false;
    const points = Array.from({ length: cols * rows }, (_, c) => {
      const p = cellPoint(W, g.height, size, c % cols, Math.floor(c / cols), walk);
      return p >= 0 ? p : cellPoint(W, g.height, size, c % cols, Math.floor(c / cols), land);
    });
    const near = (c: number) => {
      const out: number[] = [], x = c % cols, y = Math.floor(c / cols);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(cols - 1, x + 1); nx++)
        if (points[ny * cols + nx] >= 0 && ny * cols + nx !== c) out.push(ny * cols + nx);
      return out;
    };
    /** Blocked tiles on the straight leg between two cells; Infinity over sea. */
    const toll = (a: number, b: number) => { let n = 0; return clearLine(W, points[a], points[b], (t) => { if (!walk(t)) n++; return land(t); }) ? n : Infinity; };
    const parent = Array.from(points, (_, c) => c);
    const find = (c: number): number => (parent[c] === c ? c : (parent[c] = find(parent[c])));
    const dist = new Array<number>(points.length).fill(Infinity), from = new Int32Array(points.length).fill(-1), root = new Int32Array(points.length);
    const buckets: number[][] = [[]];
    points.forEach((p, c) => { if (p >= 0 && walk(p)) { dist[c] = 0; root[c] = c; buckets[0].push(c); } });
    for (const c of buckets[0]) for (const n of near(c)) if (dist[n] === 0 && toll(c, n) === 0) parent[find(n)] = find(c);
    // Cheapest way out from every open area, then join areas where those searches meet.
    for (let d = 0; d < buckets.length; d++) for (const c of buckets[d] ?? []) {
      if (dist[c] !== d) continue;
      for (const n of near(c)) {
        const next = d + toll(c, n);
        if (next < dist[n]) { dist[n] = next; from[n] = c; root[n] = root[c]; (buckets[next] ??= []).push(n); }
      }
    }
    const joins: [number, number, number][] = [];
    for (let c = 0; c < points.length; c++) if (dist[c] < Infinity) for (const n of near(c))
      if (n > c && dist[n] < Infinity && root[n] !== root[c]) { const cost = dist[c] + toll(c, n) + dist[n]; if (cost < Infinity) joins.push([cost, c, n]); }
    const carve = (a: number, b: number) => clearLine(W, points[a], points[b], (t) => {
      if (walk(t)) return true;
      if (g.terrain.get(t) === Terrain.Mountain) { g.terrain.set(t, Terrain.Land); passes.add(t); }
      if (wet.delete(t)) fords.add(t);
      return (opened = true);
    });
    for (const [, c, n] of joins.sort((p, q) => p[0] - q[0])) {
      if (find(root[c]) === find(root[n])) continue;
      parent[find(root[c])] = find(root[n]);
      carve(c, n);
      for (const end of [c, n]) for (let at = end; from[at] >= 0; at = from[at]) carve(from[at], at);
    }
  }
}

/**
 * A* over a coarse grid (at most pathColumns wide, so large maps stay cheap). Every tile of every leg is checked:
 * mountains block, and rivers can only be crossed where a road has bridged them.
 * Returns tile waypoints, or null when no lawful land route exists.
 */
export function findPath(w: World, country: number, from: number, to: number): number[] | null {
  ensureRivers(w);
  const g = w.grid, size = pathCell(w), cols = Math.ceil(g.width / size), rows = Math.ceil(g.height / size);
  const cellOfTile = (t: number) => Math.floor(Math.floor(t / g.width) / size) * cols + Math.floor((t % g.width) / size);
  const apart = (a: number, b: number) => Math.hypot((a % g.width) - (b % g.width), Math.floor(a / g.width) - Math.floor(b / g.width)) / size;
  const walk = (t: number) => ground(w, t) !== Terrain.Ocean && g.terrain.get(t) !== Terrain.Mountain && !w.admin.wet!.has(t);
  if (!mayEnter(w, country, to) || landmass(w, from) !== landmass(w, to)) return null;
  const under = g.owner.get(from), leaving = under === g.owner.get(to) ? -1 : under;
  const roads = new Set<number>();
  for (const r of w.admin.roads) if (r?.open) for (const t of r.path.slice(0, r.finished ? r.path.length : r.done)) roads.add(cellOfTile(t));
  const { banks, deck } = bridges(w), banksIn = new Map<number, number[]>();
  for (const t of banks.keys()) banksIn.set(cellOfTile(t), [...(banksIn.get(cellOfTile(t)) ?? []), t]);
  const points = new Map<number, number>();
  const point = (c: number) => {
    let p = points.get(c);
    if (p === undefined) points.set(c, (p = cellPoint(g.width, g.height, size, c % cols, Math.floor(c / cols), walk)));
    return p;
  };
  const cost = new Map<number, number>([[from, 0]]), came = new Map<number, number>();
  const heap: [number, number][] = [[0, from]];
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= heap[i][0]) break;
        [heap[i], heap[c]] = [heap[c], heap[i]]; i = c;
      }
    }
    return top;
  };
  const push = (e: [number, number]) => {
    heap.push(e);
    for (let i = heap.length - 1; i > 0;) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= heap[i][0]) break;
      [heap[i], heap[up]] = [heap[up], heap[i]]; i = up;
    }
  };
  for (let steps = 0; heap.length && steps < M.pathBudget; steps++) {
    const at = pop()[1];
    if (at === to) {
      const path = [to];
      for (let t = came.get(to); t !== undefined && t !== from; t = came.get(t)) path.push(t);
      return path.reverse();
    }
    const c = cellOfTile(at), x = c % cols, y = Math.floor(c / cols);
    const visit = (t: number, bridged: boolean) => {
      if (t < 0 || t === at) return;
      const next = cost.get(at)! + apart(at, t) * (roads.has(cellOfTile(t)) ? M.roadCost : M.terrainCost[ground(w, t)]);
      if (next >= (cost.get(t) ?? Infinity) || !mayEnter(w, country, t, leaving) || (!bridged && !clearLine(g.width, at, t, walk))) return;
      cost.set(t, next); came.set(t, at);
      push([next + apart(t, to) * M.pathGreed, t]);
    };
    for (const t of banks.get(at) ?? []) visit(t, true);
    // An army halted on a bridge can walk off either end.
    if (at === from) for (const t of deck.get(from) ?? []) visit(t, true);
    for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(cols - 1, x + 1); nx++) {
      const n = ny * cols + nx;
      visit(n === cellOfTile(to) ? to : point(n), false);
      for (const t of banksIn.get(n) ?? []) visit(t, false);
    }
  }
  return null;
}

const side = (x: Army): Side => ({ regiments: x.regiments, skill: x.general.skill, readiness: readiness(x), defence: fortified(x) ? M.campDefence : 1 });

/** Order a march. An engaged army that moves is retreating, and is cut at as it goes. */
export function orderMove(w: World, army: Army, tile: number): boolean {
  const path = findPath(w, army.country, tileOf(w, army), tile);
  if (!path) return false;
  if (army.engaged !== null) {
    const foe = w.military.armies.find((o) => o.id === army.engaged);
    if (foe) pursue(side(foe), side(army), ground(w, tileOf(w, army)) as Terrain);
    disengage(w, army);
  }
  if (army.stance === "camp" || army.stance === "ambush") { army.stance = "march"; army.setup = 0; }
  army.path = path; army.goal = tile;
  return true;
}

export function setStance(w: World, army: Army, stance: Stance): string | null {
  if (army.engaged !== null) return "Retreat first.";
  if (stance === army.stance) return null;
  const state = w.admin.countries[army.country];
  if (stance === "camp") {
    if (state.treasury < M.campGold || state.eco.stock.timber < M.campTimber) return `A camp needs ${M.campGold} gold and ${M.campTimber} timber.`;
    gold(state, "army camps", -M.campGold); state.eco.stock.timber -= M.campTimber;
  }
  if (stance === "camp" || stance === "ambush") { army.path = []; army.goal = null; }
  army.stance = stance; army.setup = 0;
  return null;
}

/** Forest underfoot, or hills close by, can hide an army. */
export function coverAt(w: World, a: Army): boolean {
  const g = w.grid, r = w.admin.cell * 2, x = Math.floor(a.x), y = Math.floor(a.y);
  return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => {
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= g.width || ty >= g.height) return false;
    const t = g.terrain.get(ty * g.width + tx);
    return t === Terrain.Mountain || (t === Terrain.Forest && !dx && !dy);
  });
}
export const hidden = (w: World, a: Army) => a.stance === "ambush" && a.setup >= 1 && coverAt(w, a);

/** Whether `country` can currently see the army. */
export function visibleTo(w: World, country: number, a: Army): boolean {
  if (a.country === country || allied(w, country, a.country) || !hidden(w, a)) return true;
  return w.military.armies.some((o) => o.country === country && (o.engaged === a.id || cellsBetween(w, o, a) <= M.detectHidden));
}

function disengage(w: World, army: Army): void {
  const foe = w.military.armies.find((o) => o.id === army.engaged);
  if (foe && foe.engaged === army.id) { foe.engaged = null; foe.ambushed = false; }
  army.engaged = null; army.ambushed = false;
  army.safeUntil = w.tick + M.retreatTicks;
}

function encounters(w: World): void {
  const list = w.military.armies;
  for (const a of list) if (a.engaged !== null) {
    const foe = list.find((o) => o.id === a.engaged);
    if (!foe || !warBetween(w, a.country, foe.country)) { a.engaged = null; a.ambushed = false; }
  }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.engaged !== null || b.engaged !== null || a.safeUntil > w.tick || b.safeUntil > w.tick || !hostile(w, a.country, b.country)) continue;
    const gap = cellsBetween(w, a, b);
    if (gap > M.ambushReach) continue;
    const lurker = hidden(w, a) && !hidden(w, b) ? a : hidden(w, b) && !hidden(w, a) ? b : null;
    const prey = lurker === a ? b : a;
    // A forced column blunders into an ambush from further out.
    const sprung = !!lurker && (prey.path.length > 0 && (prey.stance === "forced" || gap <= M.contactReach));
    // Otherwise someone must be free to attack: marching armies can, forced and waiting ones cannot.
    const attacks = gap <= M.contactReach && !lurker && (a.stance === "march" || b.stance === "march");
    if (!sprung && !attacks) continue;
    a.engaged = b.id; b.engaged = a.id;
    for (const x of [a, b]) { x.path = []; x.goal = null; x.entered = menOf(x.regiments); x.recentRounds = []; }
    if (sprung) {
      prey.ambushed = true;
      for (const r of prey.regiments) r.morale = Math.max(10, r.morale - (prey.stance === "forced" ? 35 : 20));
    }
    if (a.country === 0 || b.country === 0) {
      const foe = w.players[a.country === 0 ? b.country : a.country].name;
      w.admin.notices.push(sprung ? (prey.country === 0 ? `Your army was ambushed by ${foe}!` : `Your ambush caught ${foe}!`) : `Your army is face to face with ${foe}`);
    }
  }
}

function move(w: World, a: Army): void {
  const forced = a.stance === "forced";
  if (!a.path.length) {
    if (a.stance === "camp" || a.stance === "ambush") a.setup = Math.min(1, a.setup + 1 / (a.stance === "camp" ? M.campTicks : M.ambushTicks));
    a.fatigue = Math.max(0, a.fatigue - (fortified(a) ? 0.12 : 0.05));
    return;
  }
  const next = a.path[0];
  const under = w.grid.owner.get(tileOf(w, a)), goalOwner = a.goal === null ? -1 : w.grid.owner.get(a.goal);
  if (!mayEnter(w, a.country, next, under === goalOwner ? -1 : under)) {
    // Borders or diplomacy changed under us: find another lawful route, or halt.
    const path = a.goal === null ? null : findPath(w, a.country, tileOf(w, a), a.goal);
    a.path = path ?? [];
    if (!path) { a.goal = null; if (a.country === 0) w.admin.notices.push(`${a.general.name}'s march is blocked`); }
    return;
  }
  const tx = (next % w.grid.width) + 0.5, ty = Math.floor(next / w.grid.width) + 0.5;
  const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
  const cavalry = a.regiments.every((r) => UNITS[r.type].mounted);
  const step = (w.admin.cell * M.speed * (forced ? M.forcedSpeed : 1) * (cavalry ? 1.3 : 1) * (1 - a.fatigue / 250)) / M.terrainCost[ground(w, tileOf(w, a)) || Terrain.Land];
  if (d <= step) { a.x = tx; a.y = ty; a.path.shift(); if (!a.path.length) a.goal = null; }
  else { a.x += (dx / d) * step; a.y += (dy / d) * step; }
  a.fatigue = Math.min(100, a.fatigue + (forced ? 0.2 : 0.02));
}

/** Once a second: training, pay, supplies and recovery. */
function upkeep(w: World): void {
  const m = w.military, a = w.admin;
  // A captured settlement loses its trainees and garrison.
  for (const q of [...m.queue]) if (a.settlements[q.town].country !== q.country) cancelRecruit(w, q.id);
  for (const [key, list] of Object.entries(m.garrisons)) for (const r of [...list]) if (a.settlements[+key].country !== r.country) disband(w, +key, r.id);
  const busy = new Set<number>();
  for (const q of [...m.queue]) {
    if (busy.has(q.town)) continue;
    busy.add(q.town);
    if (++q.done < q.need) continue;
    const u = UNITS[q.type];
    (m.garrisons[q.town] ??= []).push({ id: q.id, type: q.type, name: `${a.settlements[q.town].name} ${unitName(w, q.country, q.type)}`, men: u.men, maxMen: u.men, experience: 0, equipment: 1 + ((population(w, q.town)?.development ?? 0) * 0.04), morale: u.morale, home: q.town, country: q.country });
    m.queue = m.queue.filter((x) => x !== q);
  }
  for (const [key, list] of Object.entries(m.garrisons)) if (!m.armies.some((x) => x.siege?.town === +key)) {
    for (const r of list) r.morale = Math.min(UNITS[r.type].morale, r.morale + 0.5);
    refill(w, +key, list);
  }
  for (const army of m.armies) {
    const home = army.engaged === null && !army.siege ? townAt(w, army) : undefined;
    if (home) refill(w, home.id, army.regiments);
    const state = a.countries[army.country], owner = w.grid.owner.get(tileOf(w, army));
    const supplied = owner === army.country || (owner >= 0 && allied(w, army.country, owner));
    const men = menOf(army.regiments);
    const pay = men * M.pay;
    const paid = state.treasury >= pay;
    gold(state, "army wages", -Math.min(state.treasury, pay));
    if (supplied && state.eco.stock.food > 0) { army.supplies = Math.min(100, army.supplies + 4); state.eco.stock.food = Math.max(0, state.eco.stock.food - men / 4000); }
    else {
      const had = army.supplies;
      army.supplies = Math.max(0, army.supplies - (fortified(army) ? 0.3 : 0.7));
      if (had > 0 && army.supplies === 0 && army.country === 0) w.admin.notices.push(`${army.general.name}'s army is starving: march home`);
    }
    for (const r of army.regiments) {
      const cap = UNITS[r.type].morale;
      if (army.supplies <= 0) { r.men = Math.floor(r.men * 0.995); r.morale = Math.max(10, r.morale - 1); }
      else if (!paid) r.morale = Math.max(20, r.morale - 0.5);
      else if (army.engaged === null) r.morale = Math.min(cap, r.morale + 0.5);
    }
  }
}

/** One round per second for every locked pair; the loser is pursued and falls back. */
/** Store a round in one army's own point of view for the panel log. */
function record(army: Army, e: RoundEvent, isA: boolean): void {
  const rounds = (army.recentRounds ??= []);
  rounds.push({
    lossesSelf: isA ? e.casualtiesA : e.casualtiesB,
    lossesEnemy: isA ? e.casualtiesB : e.casualtiesA,
    flank: e.flank,
    menSelf: isA ? e.menA : e.menB,
    menEnemy: isA ? e.menB : e.menA,
    result: e.broken === null ? "continue" : e.broken === (isA ? "a" : "b") ? "victory" : "defeat",
  });
  if (rounds.length > 30) rounds.splice(0, rounds.length - 30);
}

function battles(w: World): void {
  const list = w.military.armies;
  for (const a of list) {
    const b = a.engaged !== null && a.id < a.engaged ? list.find((o) => o.id === a.engaged) : undefined;
    if (!b || b.engaged !== a.id) continue;
    const terrain = ground(w, tileOf(w, b)) as Terrain, won = battleRound(side(a), side(b), terrain, (e) => {
      record(a, e, true);
      record(b, e, false);
    });
    if (!won) continue;
    const [winner, loser] = won === "a" ? [a, b] : [b, a];
    pursue(side(winner), side(loser), terrain);
    for (const r of winner.regiments) r.experience = Math.min(100, r.experience + 10);
    disengage(w, loser);
    const refuge = w.admin.settlements.filter((s) => s.country === loser.country).sort((p, q) => cellsBetween(w, winner, townPoint(w, q.id)) - cellsBetween(w, winner, townPoint(w, p.id)))[0];
    if (refuge) orderMove(w, loser, refuge.tile);
    if (a.country === 0 || b.country === 0) {
      const mine = a.country === 0 ? a : b, foe = mine === a ? b : a, lost = (x: Army) => (x.entered ?? 0) - menOf(x.regiments);
      w.admin.notices.push(`${winner === mine ? "Victory" : "Defeat"} against ${w.players[foe.country].name}: you lost ${lost(mine)} men, they lost ${lost(foe)}`);
    }
  }
}

function prune(w: World): void {
  const m = w.military;
  for (const a of m.armies) a.regiments = a.regiments.filter((r) => r.men > 0);
  m.armies = m.armies.filter((a) => a.regiments.length && w.players[a.country].alive);
}

/** AI uses the same recruit, raise, march and stance calls as the player. */
function think(w: World, country: number): void {
  const m = w.military, a = w.admin, state = a.countries[country];
  const towns = a.settlements.filter((s) => s.country === country);
  if (!towns.length) return;
  const mine = m.armies.filter((x) => x.country === country);
  const fielded = mine.reduce((n, x) => n + x.regiments.length, 0) + towns.reduce((n, s) => n + (m.garrisons[s.id]?.length ?? 0), 0) + m.queue.filter((q) => q.country === country).length;
  const atWar = warsOf(w, country).length > 0;
  const home = towns.find((s) => s.id === state.capital) ?? towns[0];
  if (fielded < (atWar ? M.aiWarSize : M.aiPeaceSize) && state.treasury > (atWar ? 40 : 120)) {
    const wanted = roster(w, country), offset = fielded % wanted.length;
    // Keep a reserve for attacks and defence.
    const type = [...wanted.slice(offset), ...wanted.slice(0, offset)].find((t) => !recruitBlock(w, home.id, t));
    if (type) recruit(w, home.id, type);
  }
  if (!mine.length && (m.garrisons[home.id]?.length ?? 0) >= Math.min(recruitmentSlots(w, home.id), atWar ? 2 : 3)) {
    // A barracks town keeps one regiment back as its garrison.
    const keep = buildingCount(w, home.id, "barracks") ? m.garrisons[home.id].splice(0, 1) : [];
    raiseArmy(w, home.id);
    if (keep.length) (m.garrisons[home.id] ??= []).push(...keep);
  }
  for (const army of mine) {
    if (army.siege) continue; // hold the assault
    const spare = m.garrisons[home.id] ?? [];
    if (!buildingCount(w, home.id, "barracks")) reinforce(w, army);
    else if (spare.length > 1 && townAt(w, army)?.id === home.id) army.regiments.push(...spare.splice(1));
    const foes = m.armies.filter((o) => warBetween(w, country, o.country) && visibleTo(w, country, o)).sort((p, q) => cellsBetween(w, army, p) - cellsBetween(w, army, q));
    const foe = foes[0], at = (p: { x: number; y: number }) => Math.floor(p.y) * w.grid.width + Math.floor(p.x);
    const homeward = () => cellsBetween(w, army, townPoint(w, home.id)) > M.townReach && orderMove(w, army, home.tile);
    if (army.engaged !== null) {
      const enemy = m.armies.find((o) => o.id === army.engaged);
      if (!enemy) { army.engaged = null; army.ambushed = false; continue; }
      if (strength(army) >= strength(enemy) * 0.7) continue;
      // Fall back on the town farthest from the enemy.
      const refuge = [...towns].sort((p, q) => cellsBetween(w, enemy, townPoint(w, q.id)) - cellsBetween(w, enemy, townPoint(w, p.id)))[0];
      orderMove(w, army, refuge.tile);
    } else if (army.fatigue > 70 || army.supplies < 30) {
      if (army.stance === "forced") setStance(w, army, "march");
      homeward();
    } else if (atWar && menOf(army.regiments) >= 300 && !(foe && cellsBetween(w, army, foe) < 20)
      && a.settlements.filter((s) => !s.razed && s.country >= 0 && hostile(w, country, s.country) && (s.sackedUntil ?? 0) <= w.tick)
        .sort((p, q) => cellsBetween(w, army, townPoint(w, p.id)) - cellsBetween(w, army, townPoint(w, q.id)))
        .slice(0, 3).some((s) => orderMove(w, army, s.tile))) {
      if (army.stance !== "march") setStance(w, army, "march");
    } else if (foe && strength(army) > strength(foe) * 1.1) {
      const urgent = cellsBetween(w, foe, townPoint(w, home.id)) < 25 && cellsBetween(w, army, foe) > 12;
      if (orderMove(w, army, at(foe))) setStance(w, army, urgent ? "forced" : "march");
    } else if (foe && cellsBetween(w, army, foe) < 30) {
      if (coverAt(w, army)) setStance(w, army, "ambush");
      else if (!army.path.length && army.stance !== "camp") setStance(w, army, "camp");
    } else {
      if (army.stance !== "march") setStance(w, army, "march");
      homeward();
    }
  }
}

export function tickMilitary(w: World): void {
  const m = w.military;
  for (const a of m.armies) if (a.engaged === null) move(w, a);
  encounters(w);
  if (w.tick % 10) return;
  upkeep(w);
  battles(w);
  tickSieges(w);
  prune(w);
  for (const p of w.players) if (p.isAI && p.alive && (w.tick / 10) % 5 === p.id % 5) think(w, p.id);
}
