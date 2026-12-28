/** AI opponents: expansion into neutral land and opportunistic attacks. */

import { Terrain, inBounds } from "./grid";
import type { Grid } from "./grid";
import { troopCap } from "./player";
import type { Player } from "./player";
import { launchAttack } from "./expansion";
import type { Attack } from "./expansion";

export interface AIState {
  /** Ticks until this AI reconsiders its next move. */
  cooldown: number;
  /** Ratio of troops the AI likes to commit (varies per nation personality). */
  aggression: number;
  /** Nation this AI is at war with. */
  war?: number;
  resting?: boolean;
}

export function createAIState(aggression: number): AIState {
  return { cooldown: 3 + Math.floor(aggression * 12), aggression };
}

const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/**
 * Decide and possibly launch this AI's next action.
 *
 * Behavior: expand into neutral land while it's available near their borders;
 * otherwise attack the weakest adjacent nation when they have a strong troop
 * advantage. Moves are spaced out by a cooldown so nations act in waves.
 */
export function tickAI(
  grid: Grid,
  players: Player[],
  ai: Player,
  state: AIState,
  rng: () => number,
  attacks: Attack[] = [],
): Attack | null {
  if (!ai.alive || ai.tiles === 0) return null;
  state.cooldown--;
  if (state.cooldown > 0) return null;
  state.cooldown = ai.minor ? 25 + Math.floor(rng() * 25) : 8 + Math.floor(rng() * 10);
  // Stop when spent, and wait until well recovered.
  const full = (ai.troops + ai.committed) / troopCap(ai, grid.unit);
  if (full < 0.2) state.resting = true;
  else if (full > 0.45) state.resting = false;

  // Survey borders: which targets are adjacent, and how much neutral land is reachable?
  const adjacent = new Set<number>(); // -1 included for neutral
  for (const i of grid.owner.borders[ai.id] ?? []) {
    const x = i % grid.width;
    const y = (i / grid.width) | 0;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(grid, nx, ny)) continue;
      const ni = ny * grid.width + nx;
      if (grid.terrain.get(ni) === Terrain.Ocean) continue;
      adjacent.add(grid.owner.get(ni));
    }
  }

  const neutralReachable = adjacent.has(-1);

  const army = (p: Player) => p.troops + p.committed;
  // Defend: hit back at whoever is attacking us, otherwise hold.
  const raid = attacks.find((a) => a.targetId === ai.id && !a.finished);
  if (raid && adjacent.has(raid.attackerId)) {
    state.war = raid.attackerId;
    return army(ai) > army(players[raid.attackerId]) * 0.6 ? launchAttack(ai, 0.35, raid.attackerId) : null;
  }
  if (state.resting) return null;
  // Rush free land while there is any.
  if (neutralReachable && rng() > 0.15) {
    const rush = launchAttack(ai, ai.minor ? 0.3 : 0.4 + state.aggression * 0.25, -1);
    if (rush) return rush;
  }

  // Boxed in: declare war on the weakest neighbour we can beat, then attack in waves.
  const margin = ai.minor ? 1.8 : 1.15;
  let target = state.war !== undefined && adjacent.has(state.war) ? players[state.war] : undefined;
  if (!target?.alive || army(target) > army(ai) * 1.4) {
    const thin = (p: Player) => army(p) / Math.max(1, p.tiles);
    target = [...adjacent].filter((id) => id >= 0 && players[id].alive && (army(ai) > army(players[id]) * margin || full > 0.9))
      .map((id) => players[id]).sort((p, q) => thin(p) - thin(q))[0];
  }
  state.war = target?.id;
  return target && full > 0.5 ? launchAttack(ai, Math.min(0.6, 0.3 + state.aggression * 0.3), target.id) : null;
}
