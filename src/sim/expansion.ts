/** Territorial expansion and combat resolution. Pure functions over Grid + Player state. */

import { Terrain, inBounds } from "./grid";
import type { Grid } from "./grid";
import {
  ATTACK_COST_PER_TILE,
  BASE_COMBAT_LOSS,
  DEFENSE_LOSS_PER_TILE,
} from "./player";
import type { Player } from "./player";
import { neighbors, neutralCost } from "./route";

/** An active offensive: attacker pours `committed` troops across their borders. */
export interface Attack {
  attackerId: number;
  /** Target player id, or -1 for neutral land. */
  targetId: number;
  /** Troops committed to this offensive (consumed per tile claimed/fought). */
  troops: number;
  /** Tile chosen by a human to set the preferred direction of an expansion. */
  targetTile?: number;
  /** Set when no further targets are reachable or the pool cannot pay the next tile. */
  finished?: boolean;
  /** Tiles to claim in order; set only for click-to-destination offensives. */
  route?: number[];
  /** Index of the next route tile. */
  progress?: number;
  stopReason?: "arrived" | "unaffordable" | "blocked";
}

const NEIGHBOR_OFFSETS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/**
 * Advance one attack for one tick.
 *
 * Territorial.io-style flow: the committed troops pool pushes outward from the
 * attacker's border into adjacent tiles of the target. Each claimed neutral tile
 * costs a fixed amount; each enemy tile costs a combat loss scaled by the local
 * defender density. When the pool is exhausted the attack ends.
 *
 * Returns troops actually spent this tick.
 */
export function tickAttack(grid: Grid, players: Player[], attack: Attack): number {
  const attacker = players[attack.attackerId];
  if (!attacker || !attacker.alive || attack.troops <= 0) {
    attack.finished = true;
    return 0;
  }
  const target = attack.targetId >= 0 ? players[attack.targetId] : undefined;
  if (attack.targetId >= 0 && (!target || !target.alive)) {
    attack.finished = true;
    return 0;
  }

  if (attack.route) return tickRoute(grid, attack, attack.route);

  const { width, owner, terrain } = grid;

  // Collect attacker border tiles adjacent to target tiles (frontline).
  const frontier: number[] = [];
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] !== attacker.id) continue;
    const x = i % width;
    const y = (i / width) | 0;
    for (const [dx, dy] of NEIGHBOR_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(grid, nx, ny)) continue;
      const ni = ny * width + nx;
      if (terrain[ni] === Terrain.Ocean) continue;
      if (owner[ni] === attack.targetId) {
        frontier.push(ni);
        break;
      }
    }
  }

  if (frontier.length === 0) {
    attack.finished = true;
    return 0;
  }

  // Prioritize the tile the player actually clicked, then spread outward from
  // that point. AI attacks omit targetTile and use a stable deterministic order.
  const targetTile = attack.targetTile;
  if (targetTile !== undefined) {
    const tx = targetTile % width;
    const ty = (targetTile / width) | 0;
    frontier.sort((a, b) => {
      const ax = a % width;
      const ay = (a / width) | 0;
      const bx = b % width;
      const by = (b / width) | 0;
      return Math.abs(ax - tx) + Math.abs(ay - ty) - (Math.abs(bx - tx) + Math.abs(by - ty)) || a - b;
    });
  } else {
    frontier.sort((a, b) => a - b);
  }

  // Per-tick expansion budget: claim at most a slice of the frontier so big
  // attacks take several ticks to sweep, like territorial.io waves.
  const maxTilesThisTick = Math.max(4, Math.ceil(frontier.length * 0.5));

  let spent = 0;
  let claimed = 0;

  for (const tile of frontier) {
    if (claimed >= maxTilesThisTick) break;
    if (owner[tile] !== attack.targetId) continue; // already taken by a parallel attack

    let cost: number;
    if (attack.targetId < 0) {
      // Neutral land: cheaper, mountains cost more.
      cost =
        terrain[tile] === Terrain.Mountain
          ? ATTACK_COST_PER_TILE * 2
          : ATTACK_COST_PER_TILE;
    } else {
      // Enemy land: base combat loss scaled by local defender density (0..1023 => 1x..3x).
      const densityScale = 1 + (target ? Math.min(grid.density[tile], 1023) / 1023 : 0) * 2;
      cost = BASE_COMBAT_LOSS * densityScale;
      // Defenders lose troops when their territory is contested.
      if (target) {
        const loss = Math.min(target.troops, DEFENSE_LOSS_PER_TILE);
        target.troops -= loss;
        if (target.troops <= 0 && target.tiles <= 1) {
          // Will be eliminated by world.ts when tiles hit 0.
        }
      }
    }

    if (attack.troops < cost) {
      // End the offensive; world.ts returns unaffordable leftovers to the player.
      attack.finished = true;
      break;
    }

    attack.troops -= cost;
    spent += cost;
    owner[tile] = attacker.id;
    grid.density[tile] = 64; // fresh claims start thinly garrisoned
    claimed++;
  }

  if (attack.troops <= 0) attack.finished = true;
  return spent;
}

/** Claim the next tile of a destination route (one per tick). Never skips or overwrites. */
function tickRoute(grid: Grid, attack: Attack, route: number[]): number {
  const { owner } = grid;
  const me = attack.attackerId;
  let at = attack.progress ?? 0;
  while (at < route.length && owner[route[at]] === me) at++; // taken by a parallel expansion
  attack.progress = at;
  const stop = (reason: NonNullable<Attack["stopReason"]>) => {
    attack.stopReason = reason;
    attack.finished = true;
  };
  if (at >= route.length) {
    stop("arrived");
    return 0;
  }
  const tile = route[at];
  // Another nation holds the tile, or the supply line behind it was lost.
  if (owner[tile] !== -1 || !neighbors(grid, tile).some((n) => owner[n] === me)) {
    stop("blocked");
    return 0;
  }
  const cost = neutralCost(grid, tile);
  if (attack.troops < cost) {
    stop("unaffordable");
    return 0;
  }
  attack.troops -= cost;
  owner[tile] = me;
  grid.density[tile] = 64;
  attack.progress = at + 1;
  if (at + 1 >= route.length) stop("arrived");
  else if (attack.troops <= 0) stop("unaffordable");
  return cost;
}

/**
 * Launch an attack: take troops from the player's available balance into the
 * committed pool. Returns null if the player cannot afford any attack.
 */
export function launchAttack(player: Player, ratio: number, targetId: number, targetTile?: number): Attack | null {
  const available = Math.floor(player.troops * Math.max(0, Math.min(1, ratio)));
  if (available < 1) return null;
  player.troops -= available;
  player.committed += available;
  return { attackerId: player.id, targetId, troops: available, ...(targetTile === undefined ? {} : { targetTile }) };
}

/** End-of-tick bookkeeping: finished attacks return leftover troops to balance. */
export function settleAttack(player: Player, attack: Attack): void {
  if (attack.troops <= 0) {
    player.committed = 0;
  }
}

/** Recount territory tiles per player (cheap enough at 10 tps for our grid sizes). */
export function recountTiles(grid: Grid, players: Player[]): void {
  for (const p of players) p.tiles = 0;
  for (let i = 0; i < grid.owner.length; i++) {
    const o = grid.owner[i];
    if (o >= 0 && players[o]) players[o].tiles++;
  }
}

/** True if the player still owns at least one land tile. */
export function hasTerritory(grid: Grid, playerId: number): boolean {
  const owner = grid.owner;
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] === playerId) return true;
  }
  return false;
}

