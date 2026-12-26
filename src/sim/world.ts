/** Match/world simulation: composes grid, players, expansion, AI into a ticking world. */

import { Terrain, createGrid, generateTerrain, makeRng, idx, inBounds, largestLandmassMask, countLandInRadius } from "./grid";
import type { Grid } from "./grid";
import { DEFAULT_CONFIG, createPlayer, tickEconomy } from "./player";
import type { Player, WorldConfig } from "./player";
import { launchAttack, recountTiles, tickAttack } from "./expansion";
import type { Attack } from "./expansion";
import { findRoute, neighbors, neutralCost } from "./route";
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
  width?: number;
  height?: number;
  /** Player-selected tile on the main landmass. */
  startTile?: number;
}

export interface World {
  grid: Grid;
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
  const grid = createGrid(width, height);
  generateTerrain(grid, { seed: options.seed });

  const rng = makeRng((options.seed ^ 0x5f3759df) >>> 0);
  const playable = largestLandmassMask(grid);
  const spawns = pickSpawns(grid, Math.min(1 + Math.max(1, options.opponents), PLAYER_COLORS.length), rng, playable, options.startTile);
  if (spawns.length < 2) throw new Error("Generated map does not contain enough connected land for a match.");

  // The selected player start is fixed; AI positions are picked deterministically
  // from the same landmass so every opponent can eventually reach the mainland.
  const players: Player[] = [];
  for (let i = 0; i < spawns.length; i++) {
    const isAI = i !== 0;
    const name = isAI ? AI_NAMES[(i - 1) % AI_NAMES.length] : options.playerName;
    players.push(createPlayer(i, name, PLAYER_COLORS[i], isAI, DEFAULT_CONFIG));
    claimStarterTerritory(grid, players[i], spawns[i]);
  }

  const aiStates = new Map<number, AIState>();
  for (let i = 1; i < players.length; i++) {
    aiStates.set(i, createAIState(0.3 + rng() * 0.6));
  }

  const world: World = {
    grid,
    players,
    aiStates,
    attacks: [],
    config: DEFAULT_CONFIG,
    rng,
    tick: 0,
    phase: "running",
    winnerId: null,
    landTiles: countLand(grid),
  };

  recountTiles(grid, players);
  return world;
}

function countLand(grid: Grid): number {
  let count = 0;
  for (const tile of grid.terrain) if (tile !== Terrain.Ocean) count++;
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
    if (grid.terrain[i] === Terrain.Mountain) continue;
    const nearbyLand = countLandInRadius(grid, i, 4);
    if (nearbyLand >= 38) strongSites.push(i);
    if (nearbyLand >= 30) usableSites.push(i);
  }
  const candidates = strongSites.length >= count ? strongSites : usableSites.length >= count ? usableSites : anyLand;
  if (!candidates.length) return [];

  let humanStart = requestedStart;
  if (humanStart === undefined || humanStart < 0 || humanStart >= playable.length || !playable[humanStart]
      || grid.terrain[humanStart] === Terrain.Mountain || countLandInRadius(grid, humanStart, 4) < 30) {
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
function claimStarterTerritory(grid: Grid, player: Player, spawn: number): void {
  const cx = spawn % grid.width;
  const cy = (spawn / grid.width) | 0;
  const radius = 4;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!inBounds(grid, x, y)) continue;
      const i = idx(grid, x, y);
      if (grid.terrain[i] === Terrain.Ocean || grid.owner[i] !== -1) continue;
      grid.owner[i] = player.id;
      grid.density[i] = 256;
    }
  }
}

const ORTHOGONAL = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

/** Find an exact border tile that represents a reachable target nation. */
export function findReachableTargetTile(world: World, targetId: number): number | null {
  const { grid } = world;
  for (let i = 0; i < grid.owner.length; i++) {
    if (grid.owner[i] !== 0) continue;
    const x = i % grid.width;
    const y = (i / grid.width) | 0;
    for (const [dx, dy] of ORTHOGONAL) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(grid, nx, ny)) continue;
      const tile = idx(grid, nx, ny);
      if (grid.owner[tile] === targetId && grid.terrain[tile] !== Terrain.Ocean) return tile;
    }
  }
  return null;
}

/** A neutral tile is selectable only when it directly touches the player's land. */
export function canSelectAttackTarget(world: World, targetTile: number): boolean {
  const { grid } = world;
  if (!Number.isInteger(targetTile) || targetTile < 0 || targetTile >= grid.owner.length) return false;
  const targetId = grid.owner[targetTile];
  if (targetId === 0 || grid.terrain[targetTile] === Terrain.Ocean) return false;
  const x = targetTile % grid.width;
  const y = (targetTile / grid.width) | 0;
  if (targetId === -1) {
    return ORTHOGONAL.some(([dx, dy]) => {
      const nx = x + dx;
      const ny = y + dy;
      return inBounds(grid, nx, ny) && grid.owner[idx(grid, nx, ny)] === 0;
    });
  }
  // Clicking any tile in an enemy nation selects that nation, but the nation
  // must share a land border with the player. Water never creates adjacency.
  for (let i = 0; i < grid.owner.length; i++) {
    if (grid.owner[i] !== 0) continue;
    const px = i % grid.width;
    const py = (i / grid.width) | 0;
    if (ORTHOGONAL.some(([dx, dy]) => {
      const nx = px + dx;
      const ny = py + dy;
      return inBounds(grid, nx, ny) && grid.owner[idx(grid, nx, ny)] === targetId;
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
    const maxTroopsForTiles = Math.max(config.startingTroops * 2, p.tiles * 30);
    tickEconomy(p, config, maxTroopsForTiles);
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
  if (world.grid.owner[targetTile] !== targetId) return false;
  const attack = launchAttack(human, ratio, targetId, targetTile);
  if (!attack) return false;
  world.attacks.push(attack);
  return true;
}

export type ExpandResult =
  | { ok: true; attack: Attack }
  | { ok: false; reason: "ocean" | "owned" | "no-land-route" | "enemy-blocked" | "troops" | "invalid" };

/** Human API: march toward a neutral destination. Replaces any earlier destination order. */
export function playerExpandTo(world: World, ratio: number, destination: number): ExpandResult {
  const { grid } = world;
  const human = world.players[0];
  if (world.phase !== "running" || !human.alive || grid.owner[destination] === undefined) return { ok: false, reason: "invalid" };
  if (grid.terrain[destination] === Terrain.Ocean) return { ok: false, reason: "ocean" };
  if (grid.owner[destination] !== -1) return { ok: false, reason: "owned" };
  const route = findRoute(grid, human.id, destination);
  if (!route) return { ok: false, reason: sharesLandmass(grid, human.id, destination) ? "enemy-blocked" : "no-land-route" };

  const previous = world.attacks.find((a) => a.attackerId === human.id && a.route);
  const available = Math.floor((human.troops + (previous?.troops ?? 0)) * Math.max(0, Math.min(1, ratio)));
  if (available < neutralCost(grid, route[0])) return { ok: false, reason: "troops" };
  if (previous) {
    human.troops += previous.troops;
    human.committed -= previous.troops;
    previous.troops = 0;
    world.attacks = world.attacks.filter((a) => a !== previous);
  }
  const attack = launchAttack(human, ratio, -1, destination)!;
  attack.route = route;
  attack.progress = 0;
  world.attacks.push(attack);
  return { ok: true, attack };
}

/** Whether the destination is connected to the player over land, ignoring ownership. */
function sharesLandmass(grid: Grid, playerId: number, destination: number): boolean {
  const seen = new Uint8Array(grid.owner.length);
  const stack = [destination];
  seen[destination] = 1;
  while (stack.length) {
    const tile = stack.pop()!;
    if (grid.owner[tile] === playerId) return true;
    for (const next of neighbors(grid, tile)) {
      if (seen[next] || grid.terrain[next] === Terrain.Ocean) continue;
      seen[next] = 1;
      stack.push(next);
    }
  }
  return false;
}

