/** AI opponents: expansion into neutral land and opportunistic attacks. */

import { Terrain, inBounds } from "./grid";
import type { Grid } from "./grid";
import type { Player } from "./player";
import { launchAttack } from "./expansion";
import type { Attack } from "./expansion";

export interface AIState {
  /** Ticks until this AI reconsiders its next move. */
  cooldown: number;
  /** Ratio of troops the AI likes to commit (varies per nation personality). */
  aggression: number;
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
): Attack | null {
  if (!ai.alive || ai.tiles === 0) return null;
  state.cooldown--;
  if (state.cooldown > 0) return null;
  state.cooldown = ai.minor ? 40 + Math.floor(rng() * 40) : 10 + Math.floor(rng() * 15);
  // Rest while low on soldiers.
  if (ai.troops < (ai.minor ? 350 : 1000)) return null;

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

  // Prefer expanding into neutral land early; attack when boxed in or clearly stronger.
  if (neutralReachable && rng() > 0.15 * state.aggression) {
    const attack = launchAttack(ai, ai.minor ? 0.25 : 0.4 + state.aggression * 0.3, -1);
    if (attack) return attack;
  }

  // Pick the weakest adjacent enemy relative to our strength.
  let bestTarget: Player | null = null;
  let bestScore = 0;
  let weakest: Player | null = null;
  let weakestStrength = Infinity;
  const mine = ai.troops + ai.committed + (ai.tiles / grid.unit) * 2;
  for (const id of adjacent) {
    if (id < 0) continue;
    const enemy = players[id];
    if (!enemy || !enemy.alive) continue;
    const strength = enemy.troops + enemy.committed + (enemy.tiles / grid.unit) * 2;
    if (strength < weakestStrength) {
      weakestStrength = strength;
      weakest = enemy;
    }
    // Only attack if we outgun them by a factor; weaker enemies score higher.
    if (mine < strength * (ai.minor ? 2 : 1.2)) continue;
    const score = 1 / (strength + 1);
    if (score > bestScore) {
      bestScore = score;
      bestTarget = enemy;
    }
  }

  // Escalation: a nation stockpiled to its cap must go to war even against
  // peers, or the map deadlocks in a stalemate.
  const cap = Math.max(10_000, (ai.tiles / grid.unit) * 30);
  if (!bestTarget && weakest && ai.troops + ai.committed >= cap * 0.9) {
    bestTarget = weakest;
  }

  if (bestTarget) {
    const ratio = Math.min(0.8, 0.35 + state.aggression * 0.3);
    const attack = launchAttack(ai, ratio, bestTarget.id);
    if (attack) return attack;
  }

  // Nothing worth doing — grow troops and wait.
  return null;
}
