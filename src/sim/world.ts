import { createMilitary, muster, tickMilitary } from "./military";
import type { Military } from "./military";
import { warBetween } from "./war";
import { tickPacts } from "./pacts";
import type { Offer } from "./pacts";
import { TUNING } from "./tuning";
import { tickWars } from "./war";
import type { Difficulty, War } from "./war";
import { troopCap } from "./player";
import { tickSites } from "./sites";
import { CAPITAL_PRICE, tickGold } from "./gold";
import { projection } from "../geo/regions";
import { CULTURE_PROFILES } from "./culture";
/** Match/world simulation: composes grid, players, expansion, AI into a ticking world. */

import { Terrain, createGrid, makeRng, idx, inBounds, countLandInRadius } from "./grid";
import type { Grid } from "./grid";
import { BASE_MAX, buildMap, refineTerrain } from "../geo/regions";
import type { MapId } from "../geo/regions";
import { DEFAULT_CONFIG, createPlayer, reserveCap, tickEconomy } from "./player";
import type { Player, WorldConfig } from "./player";
import { launchAttack, recountTiles, tickAttack } from "./expansion";
import type { Attack } from "./expansion";
import { createAdmin, foundSettlement, tickAdmin } from "./admin";
import type { Admin } from "./admin";
import { tickTowns } from "./towns";
import { createAIState, tickAI } from "./ai";
import type { AIState } from "./ai";

/** Restrained map dyes. Neighbouring entries differ in hue and depth; borders darken these. */
export const PLAYER_COLORS = [
  "#a8503f", "#4a6d8c", "#6f8a45", "#c09a52", "#7a577f", "#3f7d74", "#b8747a",
  "#8b6b3d", "#4f7a4c", "#c4774a", "#5f5f8f", "#8a3f45", "#5b93a3", "#9a9a5c",
  "#a3688f", "#6b5844", "#3f5577", "#c9985f", "#2f6458", "#96564a", "#748094",
];

/** Minor nations are pale washes, so the great powers read first. */
const MINOR_COLORS = [
  "#b9b48f", "#a3b496", "#c4a98c", "#9fb0b4", "#bda3a0",
  "#b3a7b8", "#c6b67c", "#a9ab92", "#b89a78", "#94aca2",
];

type Home = [string, number, number];
const homes = (list: string): Home[] => list.split(";").map((e) => { const [n, lon, lat] = e.split(","); return [n, +lon, +lat]; });
const MAJORS = homes("Babylon,44.4,32.5;Gaul,2,47;Germania,10,51;Persis,52.5,30;Kushans,69,35;Satavahana,75,19.5;Xiongnu,105,47;Bosporus,36.5,45.3;Phoenicia,35.5,33.9;Rome,12.5,41.9;Carthage,10.3,36.9;Egypt,31.2,30;Macedon,22.5,40.7;Parthia,57,36;Seleucids,44.5,33.1;Maurya,85,25.6;Han,109,34.3;Athens,23.7,38;Pontus,36,40.6;Armenia,44.5,40");
const MINORS = homes("Epirus,20.8,39.6;Nabataea,35.4,30.3;Saba,45.3,15.4;Numidia,6.6,36.4;Sparta,22.4,37.1;Syracuse,15.3,37.1;Massalia,5.4,43.3;Iberians,-1,39;Lusitanians,-7.5,39.5;Arverni,3,45.7;Belgae,4,50;Britons,-1,52;Caledonians,-4,57;Cherusci,9,52;Suebi,12,50;Boii,15,49.5;Dacians,24,45.6;Thracians,25.5,42;Illyrians,18,43;Scythians,34,47;Sarmatians,44,48;Colchis,42,42.2;Galatia,32.8,39.9;Bithynia,30,40.7;Pergamon,27.2,39.1;Rhodes,28,36.3;Judea,35.2,31.8;Tyre,35.2,33.3;Kush,33.7,16.9;Axum,38.7,14.1;Garamantes,13,26.5;Mauretania,-5,34;Gerrha,50,25.5;Media,48.5,34.8;Bactria,66.9,36.8;Sogdia,67,39.7;Kalinga,85.8,20.3;Pandya,78,10;Cyrene,21.9,32.8;Etruria,11.5,43");

export type MatchPhase = "running" | "won" | "lost";

export interface MatchOptions {
  seed: number;
  playerName: string;
  /** Number of AI opponents (1..11). */
  opponents: number;
  /** Small defensive nations filling the empty land. */
  minors?: number;
  difficulty?: Difficulty;
  /** Start with no gold; the first capital has to be earned. */
  goldRush?: boolean;
  width?: number;
  height?: number;
  /** Player-selected tile on the main landmass. */
  startTile?: number;
  /** Real-world theatre; defaults to the procedural map. */
  region?: MapId;
}

export interface World {
  allies: Set<string>; offers: Offer[]; distrust: number[]; wars: War[]; truces: Map<string, number>; shaken: number[]; before: number[][]; difficulty: Difficulty;
  grid: Grid;
  admin: Admin;
  military: Military;
  /** Base-resolution geography used for rendering and spawn selection. */
  base: Grid;
  players: Player[];
  aiStates: Map<number, AIState>;
  attacks: Attack[];
  config: WorldConfig;
  rng: () => number;
  tick: number;
  phase: MatchPhase;
  winnerId: number | null;
  landTiles: number;
}

export function createWorld(options: MatchOptions): World {
  const width = options.width ?? 480;
  const height = options.height ?? 270;
  const factor = Math.max(1, width / BASE_MAX);
  const base = createGrid(Math.round(width / factor), Math.round(height / factor));
  const playable = buildMap(base, options.region ?? "procedural", options.seed);
  const grid = factor > 1 ? createGrid(width, height) : base;
  if (factor > 1) refineTerrain(grid, base, options.seed);
  const radius = Math.max(4, Math.round(width / 250));
  grid.unit = (radius / 4) ** 2;

  const rng = makeRng((options.seed ^ 0x5f3759df) >>> 0);
  const toBase = (t: number) => Math.floor(Math.floor(t / width) / factor) * base.width + Math.floor((t % width) / factor);
  const toWorld = (t: number) => Math.floor((Math.floor(t / base.width) + 0.5) * factor) * width + Math.floor(((t % base.width) + 0.5) * factor);
  const wanted = options.startTile === undefined ? undefined : toBase(options.startTile);
  const majors = Math.min(Math.max(1, options.opponents), 20);
  const spawns = pickSpawns(base, 1 + majors + (options.minors ?? 0), rng, playable, wanted)
    .map((t) => (t === wanted ? options.startTile! : toWorld(t)));
  if (spawns.length < 2) throw new Error("Generated map does not contain enough connected land for a match.");

  // Nations take real names; on real maps each starts near its historical home.
  const region = options.region ?? "procedural";
  const project = region === "procedural" ? null : projection(region, base.width, base.height);
  const names: string[] = [];
  for (let i = 1; i < spawns.length; i++) for (const [name, lon, lat] of i <= majors ? MAJORS : MINORS) {
    if (names.includes(name)) continue;
    if (project) {
      const [px, py] = project(lon, lat);
      let best = -1, near = 145;
      for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
        const x = Math.round(px) + dx, y = Math.round(py) + dy, t = y * base.width + x, d = dx * dx + dy * dy;
        if (d >= near || x < 0 || x >= base.width || !playable[t] || base.terrain.get(t) === Terrain.Mountain) continue;
        if (spawns.every((o, j) => j === i || Math.hypot((toBase(o) % base.width) - x, Math.floor(toBase(o) / base.width) - y) >= 9)) { best = t; near = d; }
      }
      if (best < 0) continue;
      spawns[i] = toWorld(best);
    }
    names[i] = name;
    break;
  }

  // The selected player start is fixed; AI positions are picked deterministically
  // from the same landmass so every opponent can eventually reach the mainland.
  const players: Player[] = [];
  for (let i = 0; i < spawns.length; i++) {
    const isAI = i !== 0;
    const name = isAI ? names[i] ?? `Clan ${i}` : options.playerName;
    const minor = i > majors;
    players.push(createPlayer(i, name, minor ? MINOR_COLORS[(i - majors - 1) % MINOR_COLORS.length] : PLAYER_COLORS[i], isAI, DEFAULT_CONFIG));
    if (minor) { players[i].minor = true; players[i].troops = 1200; }
    claimStarterTerritory(grid, players[i], spawns[i], radius);
  }

  const aiStates = new Map<number, AIState>();
  for (let i = 1; i < players.length; i++) {
    aiStates.set(i, createAIState(0.3 + rng() * 0.6));
  }

  const world: World = {
    allies: new Set(), offers: [], distrust: [], wars: [], truces: new Map(), shaken: [], before: [], difficulty: options.difficulty ?? "standard",
    grid,
    base,
    military: createMilitary(),
    admin: createAdmin(grid.width, grid.height, players.length, options.seed),
    players,
    aiStates,
    attacks: [],
    config: DEFAULT_CONFIG,
    rng,
    tick: 0,
    phase: "running",
    winnerId: null,
    landTiles: Math.round(countLand(base) * factor * factor),
  };

  recountTiles(grid, players);
  if (options.goldRush) {
    world.admin.capitalPrice = CAPITAL_PRICE;
    for (const c of world.admin.countries) c.treasury = 0;
  }
  // Rival countries start organised around a capital; the player chooses theirs.
  const offsets: [number, number][] = [];
  for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) offsets.push([x, y]);
  offsets.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  for (let i = 1; i < players.length && !options.goldRush; i++) {
    // The nearest spot to the spawn that is dry, level and clear of the border.
    for (const [x, y] of offsets) if (foundSettlement(world, i, spawns[i] + y * grid.width + x) === null) break;
  }
  // The player builds like the historic homeland nearest the chosen start.
  const start = players.length && options.startTile !== undefined ? options.startTile : null;
  const near = project && start !== null ? [...MAJORS, ...MINORS].map(([name, lon, lat]) => { const [x, y] = project(lon, lat); return { name, d: Math.hypot(x - (start % grid.width) * base.width / grid.width, y - Math.floor(start / grid.width) * base.height / grid.height) }; }).sort((p, q) => p.d - q.d)[0].name : ["Rome", "Babylon", "Gaul"][options.seed % 3];
  const fallbackCultures = ["Rome", "Babylon", "Gaul", "Egypt", "Athens", "Persis", "Han", "Maurya", "Xiongnu", "Germania"];
  for (let i = 0; i < world.admin.countries.length; i++) {
    const candidate = i === 0 ? near : players[i].name;
    world.admin.countries[i].culture = CULTURE_PROFILES[candidate] ? candidate : fallbackCultures[(options.seed + i) % fallbackCultures.length];
  }

  return world;
}

function countLand(grid: Grid): number {
  let count = 0;
  for (let i = 0; i < grid.terrain.length; i++) if (grid.terrain.get(i) !== Terrain.Ocean) count++;
  return count;
}

/** Use a max-min spread so AI starts are distributed around the selected start. */
function pickSpawns(
  grid: Grid,
  count: number,
  rng: () => number,
  playable: Uint8Array,
  requestedStart?: number,
): number[] {
  const strongSites: number[] = [];
  const usableSites: number[] = [];
  const anyLand: number[] = [];
  for (let i = 0; i < playable.length; i++) {
    if (!playable[i]) continue;
    anyLand.push(i);
    if (grid.terrain.get(i) === Terrain.Mountain) continue;
    const nearbyLand = countLandInRadius(grid, i, 4);
    if (nearbyLand >= 38) strongSites.push(i);
    if (nearbyLand >= 30) usableSites.push(i);
  }
  const candidates = strongSites.length >= count ? strongSites : usableSites.length >= count ? usableSites : anyLand;
  if (!candidates.length) return [];

  let humanStart = requestedStart;
  if (humanStart === undefined || humanStart < 0 || humanStart >= playable.length || !playable[humanStart]
      || grid.terrain.get(humanStart) === Terrain.Mountain || countLandInRadius(grid, humanStart, 4) < 30) {
    humanStart = candidates[Math.floor(candidates.length / 2)];
  }

  const spawns = [humanStart];
  const minDistance = Math.max(12, Math.sqrt(candidates.length / count) * 0.42);
  const minDistanceSquared = minDistance * minDistance;

  while (spawns.length < count) {
    let bestTile = -1;
    let bestDistance = -1;
    // Deterministic candidate sampling keeps map setup cheap on large grids.
    const sampleCount = Math.min(candidates.length, 2500);
    for (let sample = 0; sample < sampleCount; sample++) {
      const tile = candidates[Math.floor(rng() * candidates.length)];
      const x = tile % grid.width;
      const y = (tile / grid.width) | 0;
      let nearest = Infinity;
      for (const spawn of spawns) {
        const dx = x - (spawn % grid.width);
        const dy = y - ((spawn / grid.width) | 0);
        const distance = dx * dx + dy * dy;
        if (distance < nearest) nearest = distance;
      }
      if (nearest > bestDistance) {
        bestDistance = nearest;
        bestTile = tile;
      }
    }
    if (bestTile < 0 || bestDistance < minDistanceSquared * 0.12) break;
    spawns.push(bestTile);
  }

  // In unusually narrow maps, fill any remaining slots from valid candidates
  // while still avoiding direct overlap with existing starter circles.
  if (spawns.length < count) {
    for (const tile of candidates) {
      if (spawns.length >= count) break;
      if (!spawns.includes(tile)) spawns.push(tile);
    }
  }
  return spawns;
}

/** Give a player a small circular starter territory around a spawn tile. */
function claimStarterTerritory(grid: Grid, player: Player, spawn: number, radius: number): void {
  const cx = spawn % grid.width;
  const cy = (spawn / grid.width) | 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!inBounds(grid, x, y)) continue;
      const i = idx(grid, x, y);
      if (grid.terrain.get(i) === Terrain.Ocean || grid.owner.get(i) !== -1) continue;
      grid.owner.set(i, player.id);
      grid.density.set(i, 256);
    }
  }
}

const ORTHOGONAL = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

/** Find an exact border tile that represents a reachable target nation. */
export function findReachableTargetTile(world: World, targetId: number): number | null {
  const { grid } = world;
  for (const i of grid.owner.borders[0] ?? []) {
    const x = i % grid.width;
    const y = (i / grid.width) | 0;
    for (const [dx, dy] of ORTHOGONAL) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(grid, nx, ny)) continue;
      const tile = idx(grid, nx, ny);
      if (grid.owner.get(tile) === targetId && grid.terrain.get(tile) !== Terrain.Ocean) return tile;
    }
  }
  return null;
}

export function canSelectAttackTarget(world: World, targetTile: number): boolean {
  const { grid } = world;
  if (!Number.isInteger(targetTile) || targetTile < 0 || targetTile >= grid.owner.length) return false;
  const targetId = grid.owner.get(targetTile);
  if (targetId === 0 || grid.terrain.get(targetTile) === Terrain.Ocean) return false;
  if (targetId === -1) return true; // Any land tile can direct the broad frontier push.
  // Clicking any tile in an enemy nation selects that nation, but the nation
  // must share a land border with the player. Water never creates adjacency.
  for (const i of grid.owner.borders[0] ?? []) {
    const px = i % grid.width;
    const py = (i / grid.width) | 0;
    if (ORTHOGONAL.some(([dx, dy]) => {
      const nx = px + dx;
      const ny = py + dy;
      return inBounds(grid, nx, ny) && grid.owner.get(idx(grid, nx, ny)) === targetId;
    })) return true;
  }
  return false;
}

/**
 * Advance the world one tick (10 tps).
 * Order: economy -> AI decisions -> attack resolution -> bookkeeping.
 */
export function tickWorld(world: World): void {
  if (world.phase !== "running") return;
  world.tick++;
  const { grid, players, config } = world;

  // No war, no fighting: a truce sends attackers home.
  for (const a of world.attacks) if (a.targetId >= 0 && !a.finished && (!warBetween(world, a.attackerId, a.targetId) || sheltered(world, a.targetId))) {
    players[a.attackerId].troops += a.troops; a.troops = 0; a.finished = true;
  }

  // 1. Economy: troops grow from territory and interest, capped by size.
  for (const p of players) {
    if (!p.alive) continue;
    const before = p.troops;
    const gained = tickEconomy(p, config, troopCap(p, grid.unit), grid.unit, world.landTiles);
    // Defenders rally: each extra enemy speeds the refill.
    p.troops += Math.min(gained * TUNING.rally * (p.besieged ?? 0), Math.max(0, reserveCap(p, config, troopCap(p, grid.unit)) - p.troops - p.committed));
    p.drafted = (p.drafted ?? 0) + p.troops - before;
  }

  // 2. AI decisions (may launch attacks).
  for (const p of players) {
    if (!p.isAI || !p.alive) continue;
    const state = world.aiStates.get(p.id);
    if (!state) continue;
    const attack = tickAI(grid, players, p, state, world.rng, world.attacks, world);
    if (attack) world.attacks.push(attack);
  }

  // 3. Resolve all active attacks.
  resolveAttacks(world);

  // 4. Bookkeeping: keep committed troops equal to the remaining active pools.
  syncCommittedTroops(world);
  expireGrace(world);
  recountTiles(grid, players);
  checkEliminations(world);
  checkVictory(world);
  if (world.tick % 10 === 0) { tickAdmin(world); muster(world); tickGold(world); tickSites(world); }
  tickTowns(world);
  tickWars(world);
  tickPacts(world);
  tickMilitary(world);
}

function resolveAttacks(world: World): void {
  const stillActive: Attack[] = [];
  for (const attack of world.attacks) {
    tickAttack(world.grid, world.players, attack, world);
    if (attack.troops > 0 && !attack.finished) {
      stillActive.push(attack);
    } else {
      const attacker = world.players[attack.attackerId];
      if (attacker && attack.troops > 0) attacker.troops += attack.troops;
      attack.troops = 0;
    }
  }
  world.attacks = stillActive;
}

function syncCommittedTroops(world: World): void {
  for (const player of world.players) player.committed = 0;
  for (const attack of world.attacks) {
    const player = world.players[attack.attackerId];
    if (player) player.committed += attack.troops;
  }
}

function checkEliminations(world: World): void {
  for (const p of world.players) {
    if (p.alive && p.tiles === 0) {
      p.alive = false;
      p.committed = 0;
    }
  }
}

function checkVictory(world: World): void {
  const alive = world.players.filter((p) => p.alive);
  if (alive.length === 1) {
    world.phase = alive[0].isAI ? "lost" : "won";
    world.winnerId = alive[0].id;
    return;
  }
  // Domination: a player holding >= 80% of all land wins outright.
  for (const p of alive) {
    if (p.tiles / world.landTiles >= 0.8) {
      world.phase = p.isAI ? "lost" : "won";
      world.winnerId = p.id;
      return;
    }
  }
}

/** A nation with towns is conquered by armies; settlers only overrun those without. */
export const hasTowns = (world: World, id: number) => world.admin.settlements.some((s) => s.country === id && !s.razed);

/** Settlers also stay out while a fallen nation still has time to found a new town. */
const sheltered = (world: World, id: number) => world.players[id].graceUntil !== undefined || hasTowns(world, id);

/** Time is up: a nation that still has no town loses its land, and so is eliminated. */
function expireGrace(world: World): void {
  const { owner } = world.grid;
  for (const p of world.players) {
    if (p.graceUntil === undefined || world.tick < p.graceUntil) continue;
    p.graceUntil = undefined;
    if (!p.alive || hasTowns(world, p.id)) continue; // an army may have won one back
    for (let t = 0; t < owner.length; t++) if (owner.get(t) === p.id) owner.set(t, -1);
    if (p.id === 0) world.admin.notices.push("Your territory is now open to settlers.");
  }
}

/** Human API: launch an attack into neutral land (-1) or a player id. */
export function playerAttack(world: World, ratio: number, targetId: number, targetTile: number): boolean {
  if (world.phase !== "running") return false;
  const human = world.players[0];
  if (!human.alive || !canSelectAttackTarget(world, targetTile)) return false;
  if (world.grid.owner.get(targetTile) !== targetId) return false;
  if (targetId >= 0 && (!warBetween(world, 0, targetId) || sheltered(world, targetId))) return false; // war first; towns fall only to armies

  // Keep one human neutral expansion order active. A new click redirects the
  // broad front instead of stacking several independent attacks into tendrils.
  if (targetId === -1) {
    const previous = world.attacks.filter((attack) => attack.attackerId === human.id && attack.targetId === -1);
    if (previous.length) {
      for (const attack of previous) human.troops += attack.troops;
      world.attacks = world.attacks.filter((attack) => !previous.includes(attack));
      syncCommittedTroops(world);
    }
  }

  const attack = launchAttack(human, ratio, targetId, targetTile);
  if (!attack) return false;
  world.attacks.push(attack);
  return true;
}
