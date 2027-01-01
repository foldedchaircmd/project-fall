import { farmUnits, ensureRivers } from "./towns";
import { gold } from "./ledger";
import { GRACE_CITY_COST } from "./player";
import { TUNING } from "./tuning";
/** Administrative layer: settlements, provinces, regions. Reads ownership, never writes it. */
import { claimLand, regionOfTile, townsIn, updateRegions } from "./regions";
import { tickAdminAI } from "./aiAdmin";
import { serving } from "./military";
import { MILITARY } from "./units";
import { aiFocus, national, produce, settleFood, settleResources, GOODS, FOOD_STORAGE_CAP, type Economy, type National } from "./economy";
import { buildingCount, buildingUpkeep, foodStorageBonus, tradeValueBonus } from "./settlementBuildings";
import { Terrain } from "./grid";
import type { Road, Town } from "./towns";
import type { World } from "./world";

export interface Settlement { /** Destroyed for good: no owner, no activity. */ razed?: boolean; unrestUntil?: number; sackedUntil?: number; classes?: Record<import("./units").PopClass, number>; id: number; name: string; tile: number; country: number; province: number; /** Thousands. Authoritative per settlement. */ population: number; prosperity?: number }
export interface Province {
  id: number; name: string; country: number; region: number; seat: number;
  cells: number; lowland: number; forest: number; mountain: number; coast: number;
  development: number; progress: number; funds: number; autonomy: number; income: number;
  /** Thousands of people, and how many the province can currently support. */
  population: number; counted?: number; capacity: number; upkeep: number; merged?: boolean;
  eco?: Economy; mined?: number;
}
export interface Country { /** Homeland whose building style this country uses. */ culture?: string; ledger?: Record<string, number>; /** Towns ever bought (not the capital, villages or captures); sets the next price. */ paidTownFoundingCount?: number; capital: number | null; treasury: number; income: number; upkeep: number; unorganised: number; eco: National }
export interface Admin {
  sites?: import("./sites").Site[]; capitalPrice?: number; peak?: number[]; held?: number[];
  rivers?: number[][]; wet?: Set<number>; passes?: Set<number>; fords?: Set<number>; regionCells?: Int32Array; regionOwner?: Record<number, number>;
  /** Side of one administrative cell in tiles, and cell columns. */
  cell: number; cols: number;
  /** Province id + 1 per cell, 0 = unorganised. */
  map: Int32Array; version: number;
  countries: Country[]; settlements: Settlement[]; provinces: Province[];
  seed: number; towns: Town[]; roads: (Road | undefined)[]; notices: string[]; caravan: boolean;
}

export const REACH = 40; // cells a province can administer from its seat
const MAX_LEVEL = 10;
const NAMES = ["Alder", "Brackwater", "Corran", "Dunmere", "Eastholm", "Falkreach", "Greyford", "Harrow", "Ivybridge", "Kestrel", "Larkfield", "Marrow", "Northam", "Oakhurst", "Pinewatch", "Redcliff", "Stonegate", "Thornby", "Westmarch", "Yarrow"];

export function createAdmin(width: number, height: number, players: number, seed = 1): Admin {
  const cell = Math.max(2, Math.ceil(width / 500));
  const cols = Math.ceil(width / cell);
  return {
    cell, cols, map: new Int32Array(cols * Math.ceil(height / cell)), version: 0,
    countries: Array.from({ length: players }, () => ({ capital: null, treasury: 60, income: 0, upkeep: 0, unorganised: 0, eco: national() })),
    settlements: [], provinces: [], seed, towns: [], roads: [], notices: [], caravan: false,
  };
}

const cellOf = (w: World, tile: number) =>
  Math.floor(Math.floor(tile / w.grid.width) / w.admin.cell) * w.admin.cols + Math.floor((tile % w.grid.width) / w.admin.cell);

export const populationLabel = (s: Settlement) => Math.round(s.population * MILITARY.peoplePerPop).toLocaleString("en-US");

/** Growth and recruiting change a province total; pass that change to its towns, then total them. */
/** Recruiting and discharge move civilians of one town, not of the whole province. */
export function moveCivilians(a: Admin, town: number, thousands: number): void {
  const s = a.settlements[town], p = a.provinces[s.province];
  if (!p) return;
  s.population = Math.max(0.1, s.population + thousands);
  p.population += thousands;
  if (p.counted !== undefined) p.counted += thousands;
}

export function reconcile(a: Admin): void {
  for (const p of a.provinces) {
    const towns = a.settlements.filter((s) => s.province === p.id && s.country === p.country && s.country >= 0);
    const sum = towns.reduce((n, s) => n + s.population, 0);
    if (!sum) continue;
    const change = p.population - (p.counted ?? p.population);
    for (const s of towns) s.population = Math.max(0.1, s.population + (change * s.population) / sum);
    p.population = p.counted = towns.reduce((n, s) => n + s.population, 0);
  }
}

export const cityCost = (w: World, country: number) =>
  w.admin.countries[country].capital === null ? (w.players[country].graceUntil !== undefined ? GRACE_CITY_COST : w.admin.capitalPrice ?? 0) : Math.round(750 * ((w.admin.countries[country].paidTownFoundingCount ?? 0) + 1) ** 2 * (w.admin.sites?.some((s) => s.kind === "marble" && s.owner === country) ? 0.75 : 1));

/** Why a town cannot stand here, or null. Shared by founding and the AI's site search. */
export function siteError(w: World, country: number, tile: number): string | null {
  const a = w.admin, g = w.grid;
  if (g.terrain.get(tile) === Terrain.Ocean || g.owner.get(tile) !== country) return "Found settlements on your own land.";
  if (g.terrain.get(tile) === Terrain.Mountain) return "Mountains are too steep to settle.";
  const width = g.width, near = (t: number) => Math.hypot((t % width) - (tile % width), Math.floor(t / width) - Math.floor(tile / width)) / a.cell;
  if (a.settlements.some((s) => !s.razed && near(s.tile) < 7)) return "Too close to another settlement.";
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (g.terrain.get(tile + y * width + x) === Terrain.Mountain) return "Too close to the mountains to build a town.";
  ensureRivers(w);
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const t = tile + y * width + x;
    if (a.wet?.has(t)) return "Too close to a river to build a town.";
    const o = g.owner.get(t);
    if (o >= 0 && o !== country) return "Too close to a border to build a town.";
  }
  return null;
}

/** Found a capital (first) or a city. Returns an error message, or null on success. */
export function foundSettlement(w: World, country: number, tile: number, free = false): string | null {
  const a = w.admin, g = w.grid, state = a.countries[country];
  const invalid = siteError(w, country, tile);
  if (invalid) return invalid;
  const width = g.width, near = (t: number) => Math.hypot((t % width) - (tile % width), Math.floor(t / width) - Math.floor(tile / width)) / a.cell;
  const cost = free ? 0 : cityCost(w, country);
  if (state.treasury < cost) return `A new city costs ${cost}. Treasury: ${Math.floor(state.treasury)}.`;
  gold(state, "founding", -cost);
  if (cost > 0 && state.capital !== null) state.paidTownFoundingCount = (state.paidTownFoundingCount ?? 0) + 1;

  const id = a.settlements.length;
  const name = NAMES[id % NAMES.length] + (id >= NAMES.length ? ` ${Math.floor(id / NAMES.length) + 1}` : "");
  // Join the surrounding province unless it is far enough out to merit its own.
  const host = a.provinces[a.map[cellOf(w, tile)] - 1];
  const joins = host && host.country === country && near(a.settlements[host.seat].tile) < REACH * 0.6;
  const settlement = { id, name, tile, country, province: joins ? host.id : a.provinces.length,
    population: 0.5 + ((id * 37) % 150) / 1000 };
  reconcile(a);
  // Settling claims the region's unclaimed land; beside a foreign town, only the near fields.
  const region = regionOfTile(w, tile), foreign = townsIn(w, region).some((o) => o.country !== country);
  claimLand(w, tile, country, region, (o) => o < 0, 6 * a.cell, foreign ? 8 * a.cell : Infinity);
  a.settlements.push(settlement);
  w.players[country].hadCity = true;
  w.players[country].graceUntil = undefined;
  if (!joins) {
    addProvince(a, settlement, settlement.population);
  }
  if (state.capital === null) state.capital = id;
  organise(w);
  reconcile(a);
  return null;
}

function addProvince(a: Admin, seat: Settlement, population: number): Province {
  const p: Province = { id: a.provinces.length, name: `${seat.name} Province`, country: seat.country, region: 0, seat: seat.id, cells: 0, lowland: 0, forest: 0, mountain: 0, coast: 0, development: 0, progress: 0, funds: 0, autonomy: 0.4, income: 0, population, capacity: population, upkeep: 0 };
  a.provinces.push(p);
  seat.province = p.id;
  return p;
}

const cellsApart = (w: World, s: number, t: number) =>
  Math.hypot((s % w.grid.width) - (t % w.grid.width), Math.floor(s / w.grid.width) - Math.floor(t / w.grid.width)) / w.admin.cell;

/** Manual reorganisation: a town far enough from its seat starts its own province. */
export const canSplit = (w: World, country: number, townId: number) => {
  const a = w.admin, town = a.settlements[townId], p = a.provinces[town?.province];
  return !!p && town.country === country && p.country === country && p.seat !== townId && cellsApart(w, town.tile, a.settlements[p.seat].tile) >= 8;
};
export function splitProvince(w: World, country: number, townId: number): boolean {
  const a = w.admin, state = a.countries[country];
  if (!canSplit(w, country, townId) || state.treasury < 40) return false;
  const town = a.settlements[townId], old = a.provinces[town.province];
  gold(state, "reorganisation", -40);
  addProvince(a, town, town.population).development = old.development >> 1;
  old.population -= town.population;
  if (old.counted !== undefined) old.counted -= town.population;
  organise(w);
  return true;
}

export function mergeTarget(w: World, p: Province): Province | undefined {
  const a = w.admin, from = a.settlements[p.seat].tile;
  const gap = (q: Province) => cellsApart(w, a.settlements[q.seat].tile, from);
  return a.provinces.filter((q) => q !== p && q.country === p.country && gap(q) <= REACH * 0.9).sort((q, r) => gap(q) - gap(r))[0];
}
export function mergeProvince(w: World, country: number, provinceId: number): boolean {
  const a = w.admin, p = a.provinces[provinceId];
  const into = p?.country === country ? mergeTarget(w, p) : undefined;
  if (!into) return false;
  const people = into.population + p.population;
  into.development = Math.floor((into.development * into.population + p.development * p.population) / people);
  into.population = into.counted = people;
  into.funds += p.funds;
  for (const s of a.settlements) if (s.province === p.id) s.province = into.id;
  p.merged = true;
  p.country = -1;
  organise(w);
  return true;
}

/** Assign connected owned cells to the nearest seat (multi-source flood fill), then group regions. */
export function organise(w: World): void {
  const a = w.admin, g = w.grid;
  const rows = a.map.length / a.cols;
  const tileAt = (c: number) => Math.min(g.height - 1, Math.floor(c / a.cols) * a.cell + (a.cell >> 1)) * g.width
    + Math.min(g.width - 1, (c % a.cols) * a.cell + (a.cell >> 1));
  a.map.fill(0);
  let queue: number[] = [];
  for (const s of a.settlements) s.country = s.razed ? -1 : g.owner.get(s.tile);
  for (const p of a.provinces) {
    if (p.merged) continue;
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
    if (s.razed) { s.province = -1; continue; }
    const reached = a.map[cellOf(w, s.tile)] - 1;
    // A cut-off town stays on its old province's books while the same country holds both.
    if (reached >= 0) s.province = reached;
    else if (a.provinces[s.province]?.country !== s.country) s.province = -1;
  }

  // A town cut off from every province of its new owner starts one of its own.
  for (const s of a.settlements) if (s.province < 0 && s.country >= 0) addProvince(a, s, 5);

  reconcile(a);

  // Province adjacency is derived from the administrative map once per organise pass.
  // Region borders can therefore follow actual shared borders rather than straight-line distance.
  const adjacency = a.provinces.map(() => new Set<number>());
  for (let y = 0; y < rows; y++) for (let x = 0; x < a.cols; x++) {
    const cell = y * a.cols + x, here = a.map[cell] - 1;
    if (here < 0) continue;
    const link = (otherCell: number) => {
      const other = a.map[otherCell] - 1;
      if (other >= 0 && other !== here) {
        adjacency[here].add(other);
        adjacency[other].add(here);
      }
    };
    if (x + 1 < a.cols) link(cell + 1);
    if (y + 1 < rows) link(cell + a.cols);
  }

  a.countries.forEach((state, country) => {
    const own = a.provinces.filter((p) => p.country === country);
    if (state.capital === null || a.settlements[state.capital].country !== country) {
      state.capital = [...own].sort((p, q) => q.population - p.population)[0]?.seat ?? null;
    }
    const home = state.capital === null ? -1 : a.settlements[state.capital].province;
    const remaining = new Set(own.map((p) => p.id));
    const reach = REACH * 2.5;
    let nextRegion = 0;

    // Disconnected enclaves/islands form their own regional components.
    while (remaining.size) {
      let start = remaining.has(home) ? home : Number.POSITIVE_INFINITY;
      if (!Number.isFinite(start)) for (const id of remaining) start = Math.min(start, id);
      const component = [start];
      remaining.delete(start);
      for (let head = 0; head < component.length; head++) {
        for (const neighbour of adjacency[component[head]]) {
          if (remaining.delete(neighbour)) component.push(neighbour);
        }
      }

      // Keep the capital province as the first regional seat. Add further seats only
      // when a connected part of the country stretches beyond the regional spacing.
      const anchors = [start];
      const anchorSet = new Set(anchors);
      while (true) {
        let farthest = -1, farthestGap = reach;
        for (const id of component) {
          if (anchorSet.has(id)) continue;
          const tile = a.settlements[a.provinces[id].seat].tile;
          let nearest = Number.POSITIVE_INFINITY;
          for (const anchor of anchors) {
            nearest = Math.min(nearest, cellsApart(w, a.settlements[a.provinces[anchor].seat].tile, tile));
          }
          if (nearest > farthestGap) { farthest = id; farthestGap = nearest; }
        }
        if (farthest < 0) break;
        anchors.push(farthest);
        anchorSet.add(farthest);
      }

      // Multi-source flood fill makes every generated region geographically contiguous.
      const componentSet = new Set(component), assigned = new Map<number, number>(), queue: number[] = [];
      anchors.forEach((id, index) => {
        assigned.set(id, nextRegion + index);
        queue.push(id);
      });
      for (let head = 0; head < queue.length; head++) {
        const id = queue[head], region = assigned.get(id)!;
        for (const neighbour of adjacency[id]) {
          if (componentSet.has(neighbour) && !assigned.has(neighbour)) {
            assigned.set(neighbour, region);
            queue.push(neighbour);
          }
        }
      }
      for (const id of component) a.provinces[id].region = assigned.get(id) ?? nextRegion;
      nextRegion += anchors.length;
    }
  });
  a.version++;
}

export const provinceTiles = (w: World, p: Province) => p.cells * w.admin.cell ** 2;
export const levelCost = (p: Province) => Math.round(60 * (p.development + 1) ** 1.5);
export const focusOf = (p: Province) => {
  const n = Math.max(1, p.cells);
  return p.mountain / n > 0.2 ? "Mining hills" : p.forest / n > 0.35 ? "Timber country" : p.coast / n > 0.15 ? "Coastal" : "Farmland";
};

export function invest(w: World, country: number, provinceIds: number[], amount: number): boolean {
  const state = w.admin.countries[country];
  const targets = provinceIds.map((id) => w.admin.provinces[id]).filter((p) => p?.country === country);
  if (!targets.length || state.treasury < amount) return false;
  gold(state, "investment", -amount);
  for (const p of targets) p.funds += amount / targets.length;
  return true;
}

/** Once per second: people grow, provinces produce, the nation pays for what it holds. */
export function tickAdmin(w: World): void {
  organise(w);
  updateRegions(w);
  reconcile(w.admin);
  const a = w.admin, unit = w.grid.unit;
  const organised = a.countries.map(() => 0);
  const development = a.countries.map(() => 0);
  const foodProduced = a.countries.map(() => 0);
  const foodConsumed = a.countries.map(() => 0);
  const resources: { economy: Economy; tradeBonus: number }[][] = a.countries.map(() => []);
  const provinceWork: {
    p: Province; land: number; distance: number; academyCount: number; facilityUpkeep: number;
  }[][] = a.countries.map(() => []);

  for (const c of a.countries) {
    c.income = c.upkeep = 0;
    for (const k of GOODS) c.eco.flow[k] = 0;
  }
  for (const player of w.players) if (player.isAI) {
    const hasFarmableLand = a.provinces.some((p) => p.country === player.id && p.lowland + p.coast * 0.5 + p.forest * 0.25 > 0);
    a.countries[player.id].eco.focus = aiFocus(a.countries[player.id].eco, hasFarmableLand);
  }
  for (const player of w.players) player.capBonus = 0;

  // Pass one: update each province's population and calculate its production.
  // Shared national stocks remain unchanged until every province has contributed.
  for (const p of a.provinces) {
    if (p.country < 0) continue;
    const country = p.country, state = a.countries[country];
    const n = Math.max(1, p.cells);
    const quality = (p.lowland + p.forest * 0.9 + p.mountain * 0.7 + p.coast * 0.3) / n;
    const land = provinceTiles(w, p) / unit;
    organised[country] += land;
    const members = a.settlements.filter((s) => s.province === p.id && s.country === country);
    const housing = members.map((s) => 10
      + (a.towns[s.id]?.buildings.filter((b) => b.kind === "house" || b.kind === "hall").length ?? 0) * 1.5
      + farmUnits(a.towns[s.id]?.fields ?? []) * 1.5
      + p.development * 20 + Math.sqrt(land / members.length) + (state.capital === s.id ? 8 : 0));
    const room = Math.max(1, 8 + land * quality * 0.5 - serving(w, p.id) / MILITARY.peoplePerPop);
    const fit = Math.min(1, room / Math.max(1, housing.reduce((x, y) => x + y, 0)));
    const fed = Math.max(0, Math.min(1, state.eco.fed));
    const academyCount = members.reduce((count, s) => count + buildingCount(w, s.id, "academy"), 0);
    const tradeBonus = members.reduce((count, s) => count + tradeValueBonus(w, s.id), 0);
    const facilityUpkeep = members.reduce((count, s) => count + buildingUpkeep(w, s.id), 0);
    p.capacity = 0;
    members.forEach((s, index) => {
      // Food availability affects growth and prosperity, not the settlement's physical housing capacity.
      const cap = housing[index] * fit;
      const road = a.roads.some((r) => r?.finished && r.open && (r.from === s.id || r.to === s.id));
      let rate = Math.max(-1, 1 - s.population / cap);
      if (fed < 1) {
        const shortage = 1 - fed;
        rate = Math.max(-1, rate >= 0 ? rate * fed - shortage * 0.1 : rate - shortage * 0.1);
      } else if (road && rate > 0) rate *= 1.25;
      const unsettled = (s.unrestUntil ?? 0) > w.tick;
      if (unsettled && rate > 0) rate *= 0.3;
      const prosperityChange = (fed < 0.98 ? -(1 - fed) : rate > -0.05 && !unsettled ? (road ? 0.3 : 0.2) : 0)
        + (fed >= 0.98 ? Math.min(0.12, academyCount * 0.04) : 0);
      // A floor on the growth base: small, isolated towns still draw people from the countryside.
      const base = rate > 0 ? Math.max(s.population, TUNING.growthFloor) : s.population;
      s.population = Math.max(0.5, s.population + TUNING.populationGrowthPerSecond * (0.5 + p.autonomy) * base * rate);
      s.prosperity = Math.max(0, Math.min(100, (s.prosperity ?? 0) + prosperityChange));
      p.capacity += cap;
    });
    if (members.length) p.population = p.counted = members.reduce((sum, s) => sum + s.population, 0);

    p.income = p.population * TUNING.incomePerPop * quality * (1 + p.development * 0.08);
    const distance = state.capital === null ? 0 : cellsApart(w, a.settlements[state.capital].tile, a.settlements[p.seat].tile) / (REACH * 4);
    const linked = a.roads.some((r) => r?.finished && r.open && (a.settlements[r.from].province === p.id || a.settlements[r.to].province === p.id));
    // A finished road halves transport losses.
    const production = produce(p, state, a.settlements[p.seat].tile, linked ? distance * 0.5 : distance, true, tradeBonus);
    resources[country].push({ economy: production, tradeBonus });
    foodProduced[country] += production.output.food;
    foodConsumed[country] += production.used.food;
    provinceWork[country].push({ p, land, distance, academyCount, facilityUpkeep });
  }

  // Commit national production once, independent of province iteration order.
  // Factories share the opening resource stock proportionally; newly produced
  // raw materials are available to factories on the next economy tick.
  for (let country = 0; country < a.countries.length; country++) {
    const state = a.countries[country];
    settleResources(state.eco, resources[country]);
    const granaries = a.settlements.filter((s) => s.country === country).reduce((sum, s) => sum + foodStorageBonus(w, s.id), 0);
    settleFood(state.eco, foodProduced[country], foodConsumed[country], FOOD_STORAGE_CAP + granaries);
  }

  // Pass two: income, upkeep and development use the fully settled national economy.
  for (let country = 0; country < a.countries.length; country++) {
    const state = a.countries[country];
    const work = provinceWork[country];
    for (const item of work) {
      const { p, land, distance, facilityUpkeep } = item;
      p.income = p.income * 0.75 + (p.eco?.value ?? 0) * 0.5;
      // Unrest in an occupied town halves what it pays.
      const towns = a.settlements.filter((s) => s.province === p.id && s.country === country);
      p.income *= 1 - 0.5 * towns.filter((s) => (s.unrestUntil ?? 0) > w.tick).length / Math.max(1, towns.length);
      const tax = p.income * (1 - p.autonomy);
      const works = p.development * 0.4;
      p.upkeep = land * 0.0002 * (1 + distance) + works + facilityUpkeep;
      development[country] += works;
      state.income += tax;
      state.upkeep += p.upkeep;
      p.funds += p.income - tax;
      w.players[country].capBonus += Math.round(p.population) * 50;
    }

    // Timber shortages slow every active provincial works project equally.
    // This replaces the previous province-order rule where early provinces
    // received full speed and later provinces could receive none.
    const projects = work.filter(({ p }) => p.development < MAX_LEVEL && p.funds > 0);
    const timberShare = projects.length
      ? Math.max(0, Math.min(1, state.eco.stock.timber / (0.2 * projects.length)))
      : 0;
    let timberUsed = 0;
    for (const { p, academyCount } of projects) {
      const spend = Math.min(p.funds, (2 + p.development) * (0.5 + 0.5 * timberShare));
      if (spend <= 0) continue;
      p.funds -= spend;
      timberUsed += 0.2 * timberShare;
      p.progress += spend * (1 + Math.min(0.45, academyCount * 0.15));
      if (p.progress >= levelCost(p)) { p.progress -= levelCost(p); p.development++; }
    }
    if (timberUsed > 0) {
      state.eco.stock.timber = Math.max(0, state.eco.stock.timber - timberUsed);
      state.eco.flow.timber -= timberUsed;
    }
  }

  a.countries.forEach((state, country) => {
    state.unorganised = Math.max(0, w.players[country].tiles / unit - organised[country]);
    // Running land never takes more than 70% of tax, so sprawl hurts without locking a country up.
    const land = state.upkeep - development[country] + state.unorganised * 0.0001;
    // Running costs, works included, never exceed 80% of tax, so a town always saves something.
    state.upkeep = Math.min(land + development[country], state.income * 0.8);
    if (state.capital !== null) gold(state, "crown rents", TUNING.crownRents);
    gold(state, "tax", state.income);
    gold(state, "upkeep", -state.upkeep);
    if (state.treasury >= 0) return;
    // Unpaid upkeep wears infrastructure down.
    const own = a.provinces.filter((p) => p.country === country);
    for (const p of own) {
      p.progress += state.treasury / own.length;
      if (p.progress >= 0) continue;
      if (p.development > 0) { p.development--; p.progress = Math.max(0, p.progress + levelCost(p)); } else p.progress = 0;
    }
    gold(state, "unpaid (written off)", -state.treasury);
  });
  tickAdminAI(w);
}
