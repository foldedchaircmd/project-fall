/** Deterministic land-only routing for click-to-destination expansion. */

import { Terrain } from "./grid";
import type { Grid } from "./grid";
import { ATTACK_COST_PER_TILE } from "./player";

export function neutralCost(grid: Grid, tile: number): number {
  return grid.terrain[tile] === Terrain.Mountain ? ATTACK_COST_PER_TILE * 2 : ATTACK_COST_PER_TILE;
}

/** Orthogonal neighbours in a fixed order (left, right, up, down). */
export function neighbors(grid: Grid, tile: number): number[] {
  const { width, height } = grid;
  const x = tile % width;
  const y = (tile / width) | 0;
  const out: number[] = [];
  if (x > 0) out.push(tile - 1);
  if (x < width - 1) out.push(tile + 1);
  if (y > 0) out.push(tile - width);
  if (y < height - 1) out.push(tile + width);
  return out;
}

/**
 * Cheapest troop-cost route from the player's land to `destination`, crossing
 * neutral land only. Returns the tiles to claim in order, or null if unreachable.
 */
export function findRoute(grid: Grid, playerId: number, destination: number): number[] | null {
  const { owner, terrain } = grid;
  const open = (t: number) => owner[t] === -1 && terrain[t] !== Terrain.Ocean;
  if (!Number.isInteger(destination) || destination < 0 || destination >= owner.length || !open(destination)) return null;

  const cost = new Float64Array(owner.length).fill(Infinity);
  const previous = new Int32Array(owner.length).fill(-1);
  // Bucket queue: step weights are 1 (lowland/forest) or 2 (mountain).
  const buckets: number[][] = [[]];
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] !== playerId) continue;
    cost[i] = 0;
    buckets[0].push(i);
  }

  for (let d = 0; d < buckets.length; d++) {
    for (const tile of buckets[d] ?? []) {
      if (cost[tile] !== d) continue;
      if (tile === destination) {
        const route: number[] = [];
        for (let t = tile; owner[t] !== playerId; t = previous[t]) route.push(t);
        return route.reverse();
      }
      for (const next of neighbors(grid, tile)) {
        if (!open(next)) continue;
        const total = d + neutralCost(grid, next) / ATTACK_COST_PER_TILE;
        if (total >= cost[next]) continue;
        cost[next] = total;
        previous[next] = tile;
        (buckets[total] ??= []).push(next);
      }
    }
  }
  return null;
}
