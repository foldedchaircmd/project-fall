import { TUNING } from "./tuning";
/** Territorial expansion and combat resolution. Pure functions over Grid + Player state. */

import { Terrain, inBounds } from "./grid";
import type { Grid } from "./grid";
import {
  ATTACK_COST_PER_TILE,
  BASE_COMBAT_LOSS,
  DEFENSE_LOSS_PER_TILE,
} from "./player";
import type { Player } from "./player";
import { wallProtection } from "./settlementBuildings";
import type { World } from "./world";

/** An active offensive: attacker pours `committed` troops across their borders. */
export interface Attack {
  attackerId: number;
  /** Target player id, or -1 for neutral land. */
  targetId: number;
  /** Troops committed to this offensive (consumed per tile claimed/fought). */
  troops: number;
  /** Tile chosen by a human to set the preferred direction of an expansion. */
  targetTile?: number;
  /** Last tile fought over, for the front marker. */
  front?: number;
  /** Set when no further targets are reachable or the pool cannot pay the next tile. */
  finished?: boolean;
}

const NEIGHBOR_OFFSETS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/** Alignment of a candidate tile with the player's chosen expansion bearing (-1..1). */
export function directionalBias(dx: number, dy: number, aimX: number, aimY: number): number {
  const length = Math.hypot(dx, dy) * Math.hypot(aimX, aimY);
  if (length < 1e-9) return 0;
  return Math.max(-1, Math.min(1, (dx * aimX + dy * aimY) / length));
}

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
export function tickAttack(grid: Grid, players: Player[], attack: Attack, world?: World): number {
  // Larger worlds advance several rings per tick.
  let spent = 0;
  if (players[attack.targetId]?.shield) attack.finished = true;
  for (let ring = Math.min(4, Math.round(Math.sqrt(grid.unit))); ring > 0 && !attack.finished; ring--) spent += advance(grid, players, attack, world);
  return spent;
}

function advance(grid: Grid, players: Player[], attack: Attack, world?: World): number {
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

  const { width, owner, terrain } = grid;

  // Collect every unique target tile touching the owned border. A border tile
  // may expose two or more neutral neighbours; include all of them so the push
  // advances as a contiguous area instead of leaving one-tile tendrils.
  const frontier: number[] = [];
  const frontierSeen = new Set<number>();
  for (const i of owner.borders[attacker.id] ?? []) {
    const x = i % width;
    const y = (i / width) | 0;
    for (const [dx, dy] of NEIGHBOR_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(grid, nx, ny)) continue;
      const ni = ny * width + nx;
      if (terrain.get(ni) === Terrain.Ocean || owner.get(ni) !== attack.targetId || frontierSeen.has(ni)) continue;
      frontierSeen.add(ni);
      frontier.push(ni);
    }
  }

  if (frontier.length === 0) {
    attack.finished = true;
    return 0;
  }

  // Preserve a rounded front, but bias the leading side toward the cursor.
  // The average border position is a cheap, stable origin for the chosen bearing.
  const target2 = attack.targetTile;
  const far = frontier.map((t) => (target2 === undefined ? 0 : Math.hypot((t % width) - (target2 % width), Math.floor(t / width) - Math.floor(target2 / width))));
  const near = Math.min(...far), span = Math.max(1, Math.max(...far) - near);
  const border = [...(owner.borders[attacker.id] ?? [])];
  let borderX = 0, borderY = 0;
  for (const tile of border) { borderX += tile % width; borderY += Math.floor(tile / width); }
  if (border.length) { borderX /= border.length; borderY /= border.length; }
  const aimX = target2 === undefined ? 0 : (target2 % width) - borderX;
  const aimY = target2 === undefined ? 0 : Math.floor(target2 / width) - borderY;
  const score = new Map(frontier.map((t, k) => {
    let hug = 0;
    for (const [dx, dy] of NEIGHBOR_OFFSETS) {
      const x = (t % width) + dx, y = Math.floor(t / width) + dy;
      if (inBounds(grid, x, y) && owner.get(y * width + x) === attacker.id) hug += 1;
    }
    const noise = (Math.imul(t ^ Math.imul(attacker.tiles + 1, 0x9e3779b1), 0x85ebca6b) >>> 0) / 4294967296;
    const proximity = 1 - (far[k] - near) / span;
    if (target2 === undefined) return [t, hug + noise * 2 + proximity * 0.6];
    const direction = directionalBias((t % width) - borderX, Math.floor(t / width) - borderY, aimX, aimY);
    return [t, hug * 0.5 + noise * 0.35 + proximity * 0.35 + direction * 3.5];
  }));
  frontier.sort((a, b) => score.get(b)! - score.get(a)!);

  // Per-tick expansion budget: claim at most a slice of the frontier so big
  // attacks take several ticks to sweep, like territorial.io waves.
  const maxTilesThisTick = Math.max(4, Math.ceil(frontier.length * 0.5));

  let spent = 0;
  let claimed = 0;

  for (const tile of frontier) {
    if (claimed >= maxTilesThisTick) break;
    if (owner.get(tile) !== attack.targetId) continue; // already taken by a parallel attack

    let cost: number;
    // Bigger empires pay more for every tile.
    const size = attacker.tiles / grid.unit;
    if (attack.targetId < 0) {
      // Neutral land: cheaper, mountains cost more.
      cost =
        terrain.get(tile) === Terrain.Mountain
          ? ATTACK_COST_PER_TILE * 2
          : ATTACK_COST_PER_TILE;
      cost *= (1 + size / 8000) * 0.85;
    } else {
      // Enemy land: base combat loss scaled by local defender density (0..1023 => 1x..3x).
      const densityScale = 1 + (target ? Math.min(grid.density.get(tile), 1023) / 1023 : 0) * 2;
      // A well-held realm is hard to crack; a thin one is weak.
      const held = target ? Math.max(0.7, Math.min(2.5, ((target.troops + target.committed) * grid.unit) / Math.max(1, target.tiles) / TUNING.denseRef)) : 1;
      cost = BASE_COMBAT_LOSS * densityScale * (1 + size / 8000) * (target?.minor ? TUNING.minorCost : TUNING.enemyCost) * held * (1 + TUNING.siegeCost * Math.max(0, (target?.besieged ?? 0) - 1));
      if (world) cost *= 1 + wallProtection(world, attack.targetId, tile);
      // Defenders lose troops when their territory is contested.
      if (target) {
        const loss = Math.min(target.troops, DEFENSE_LOSS_PER_TILE / grid.unit, cost * TUNING.defenderShare);
        target.troops -= loss;
        if (target.troops <= 0 && target.tiles <= 1) {
          // Will be eliminated by world.ts when tiles hit 0.
        }
      }
    }

    cost /= grid.unit;
    if (attack.troops < cost) {
      // End the offensive; world.ts returns unaffordable leftovers to the player.
      attack.finished = true;
      break;
    }

    attack.troops -= cost;
    spent += cost;
    owner.set(tile, attacker.id);
    attack.front = tile;
    grid.density.set(tile, 64); // fresh claims start thinly garrisoned
    claimed++;
  }

  if (attack.troops <= 0) attack.finished = true;
  return spent;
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
  for (const p of players) p.tiles = grid.owner.counts[p.id] ?? 0;
}

/** True if the player still owns at least one land tile. */
export function hasTerritory(grid: Grid, playerId: number): boolean {
  return (grid.owner.counts[playerId] ?? 0) > 0;
}

