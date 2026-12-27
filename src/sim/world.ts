/** Match/world simulation: composes grid, players, expansion, AI into a ticking world. */

import { Terrain, createGrid, makeRng, idx, inBounds, countLandInRadius } from "./grid";
import type { Grid } from "./grid";
import { BASE_MAX, buildMap, refineTerrain } from "../geo/regions";
import type { MapId } from "../geo/regions";
import { DEFAULT_CONFIG, createPlayer, tickEconomy } from "./player";
import type { Player, WorldConfig } from "./player";
import { launchAttack, recountTiles, tickAttack } from "./expansion";
import type { Attack } from "./expansion";
import { createAdmin, foundSettlement, tickAdmin } from "./admin";
import type { Admin } from "./admin";
import { tickTowns } from "./towns";
import { createAIState, tickAI } from "./ai";
import type { AIState } from "./ai";

export const PLAYER_COLORS = [
  "#e6194b", // red
  "#4363d8", // blue
  "#3cb44b", // green
  "#f58231", // orange
  "#911eb4", // purple
  "#42d4f4", // cyan
  "#f032e6", // magenta
  "#c8b400", // yellow (darkened for map contrast)
  "#469990", // teal
  "#e08fd0", // light magenta
  "#9a6324", // brown
  "#8c4a4a", // muted maroon
];

const MINOR_COLORS = ["#8d8674", "#7d8a7a", "#948072", "#787f8c"];

const AI_NAMES = [
  "Ashfall", "Bryndel", "Corvinia", "Duskmoor", "Erenmark",
  "Faelith", "Grimsby", "Hollowmere", "Ironvale", "Jorunn",
  "Kelthara", "Lorvane",
];

export type MatchPhase = "running" | "won" | "lost";

export interface MatchOptions {
  seed: number;
  playerName: string;
  /** Number of AI opponents (1..11). */
  opponents: number;
  /** Small defensive nations filling the empty land. */
  minors?: number;
  width?: number;
  height?: number;
  /** Player-selected tile on the main landmass. */
  startTile?: number;
  /** Real-world theatre; defaults to the procedural map. */
  region?: MapId;
}

export interface World {
  grid: Grid;
  admin: Admin;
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
  const majors = Math.min(Math.max(1, options.opponents), PLAYER_COLORS.length - 1);
  const spawns = pickSpawns(base, 1 + majors + (options.minors ?? 0), rng, playable, wanted)
    .map((t) => (t === wanted ? options.startTile! : toWorld(t)));
  if (spawns.length < 2) throw new Error("Generated map does not contain enough connected land for a match.");

  // The selected player start is fixed; AI positions are picked deterministically
  // from the same landmass so every opponent can eventually reach the mainland.
  const players: Player[] = [];
  for (let i = 0; i < spawns.length; i++) {
    const isAI = i !== 0;
    const name = isAI ? AI_NAMES[(i - 1) % AI_NAMES.length] : options.playerName;
    const minor = i > majors;
    players.push(createPlayer(i, minor ? `Clan ${i - majors}` : name, minor ? MINOR_COLORS[i % MINOR_COLORS.length] : PLAYER_COLORS[i], isAI, DEFAULT_CONFIG));
    if (minor) { players[i].minor = true; players[i].troops = 1200; }
    claimStarterTerritory(grid, players[i], spawns[i], radius);
  }

  const aiStates = new Map<number, AIState>();
  for (let i = 1; i < players.length; i++) {
    aiStates.set(i, createAIState(0.3 + rng() * 0.6));
  }

  const world: World = {
    grid,
    base,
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
  // Rival countries start organised around a capital; the player chooses theirs.
  for (let i = 1; i < players.length; i++) {
    const tile = [spawns[i], ...(grid.owner.borders[i] ?? [])].find((t) => grid.owner.get(t) === i && grid.terrain.get(t) !== Terrain.Mountain);
    if (tile !== undefined) foundSettlement(world, i, tile);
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

  // 1. Economy: troops grow from territory and interest, capped by size.
  for (const p of players) {
    if (!p.alive) continue;
    const maxTroopsForTiles = p.minor ? 2500 : Math.max(config.startingTroops * 2, (p.tiles / grid.unit) * 30) + p.capBonus;
    tickEconomy(p, config, maxTroopsForTiles, grid.unit);
  }

  // 2. AI decisions (may launch attacks).
  for (const p of players) {
    if (!p.isAI || !p.alive) continue;
    const state = world.aiStates.get(p.id);
    if (!state) continue;
    const attack = tickAI(grid, players, p, state, world.rng);
    if (attack) world.attacks.push(attack);
  }

  // 3. Resolve all active attacks.
  resolveAttacks(world);

  // 4. Bookkeeping: keep committed troops equal to the remaining active pools.
  syncCommittedTroops(world);
  recountTiles(grid, players);
  checkEliminations(world);
  checkVictory(world);
  if (world.tick % 10 === 0) tickAdmin(world);
  tickTowns(world);
}

function resolveAttacks(world: World): void {
  const stillActive: Attack[] = [];
  for (const attack of world.attacks) {
    tickAttack(world.grid, world.players, attack);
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

/** Human API: launch an attack into neutral land (-1) or a player id. */
export function playerAttack(world: World, ratio: number, targetId: number, targetTile: number): boolean {
  if (world.phase !== "running") return false;
  const human = world.players[0];
  if (!human.alive || !canSelectAttackTarget(world, targetTile)) return false;
  if (world.grid.owner.get(targetTile) !== targetId) return false;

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
