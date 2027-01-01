/** AI opponents: expansion into neutral land and opportunistic attacks. */

import { Terrain, inBounds } from "./grid";
import type { Grid } from "./grid";
import { DIFFICULTY, declare, mayAttack, warBetween, warsOf } from "./war";
import type { World } from "./world";
import { troopCap } from "./player";
import type { Player } from "./player";
import { launchAttack } from "./expansion";
import { TUNING } from "./tuning";
import type { Attack } from "./expansion";

export interface AIState {
  /** Ticks until this AI reconsiders its next move. */
  cooldown: number;
  /** Ratio of troops the AI likes to commit (varies per nation personality). */
  aggression: number;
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
  w?: World,
): Attack | null {
  if (!ai.alive || ai.tiles === 0) return null;
  state.cooldown--;
  if (state.cooldown > 0) return null;
  state.cooldown = ai.minor ? 25 + Math.floor(rng() * 25) : 8 + Math.floor(rng() * 10);
  // Stop when spent, and wait until well recovered.
  const full = (ai.troops + ai.committed) / Math.max(1, Math.min(troopCap(ai, grid.unit), ai.manpower ?? Infinity));
  if (full < TUNING.aiRestThreshold) state.resting = true;
  else if (full > TUNING.aiResumeThreshold) state.resting = false;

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
      const o = grid.owner.get(ni);
      if (o !== ai.id && grid.terrain.get(ni) !== Terrain.Ocean) adjacent.add(o);
    }
  }

  const neutralReachable = adjacent.has(-1);

  const army = (p: Player) => p.troops + p.committed;
  const raid = attacks.find((a) => a.targetId === ai.id && !a.finished);
  const settled = (id: number) => !!w && (players[id].graceUntil !== undefined || w.admin.settlements.some((s) => s.country === id && !s.razed));
  if (raid && adjacent.has(raid.attackerId) && !settled(raid.attackerId)) return army(ai) > army(players[raid.attackerId]) * 0.5 ? launchAttack(ai, 0.3, raid.attackerId) : null;
  if (state.resting) return null;
  if (neutralReachable && rng() > 0.15) {
    const rush = launchAttack(ai, ai.minor ? 0.3 : 0.4 + state.aggression * 0.25, -1);
    if (rush) return rush;
  }

  // Press the wars already declared, one wave at a time.
  const thin = (p: Player) => army(p) / Math.max(1, p.tiles);
  const near = [...adjacent].filter((id) => id >= 0 && players[id].alive).map((id) => players[id]).sort((p, q) => thin(p) - thin(q));
  if (!w) return near[0] && army(ai) > army(near[0]) * 1.2 ? launchAttack(ai, 0.3, near[0].id) : null;
  const foe = near.find((p) => mayAttack(w, ai.id, p.id));
  if (foe && full > 0.5 && !settled(foe.id)) {
    const x = warBetween(w, ai.id, foe.id)!;
    x.wave = w.tick + DIFFICULTY[w.difficulty].wave;
    return launchAttack(ai, DIFFICULTY[w.difficulty].send, foe.id);
  }
  if (foe && !settled(foe.id)) return null;

  // A new war needs a reason.
  // Opening peace: towns need time to stand up and raise a garrison.
  if (w.tick < TUNING.openingPeaceTicks) return null;
  if (warsOf(w, ai.id).length || full < 0.5 || rng() > DIFFICULTY[w.difficulty].eager) return null;
  const leader = players.reduce((m, p) => (p.tiles > m.tiles ? p : m));
  for (const p of near) {
    const reason = w.distrust[p.id] > w.tick && army(ai) > army(p) * 0.8 ? "you broke a truce"
      : army(ai) > army(p) * (ai.minor ? 1.8 : 1.2) ? "your border is weak"
      : leader === p && p.tiles > ai.tiles * 1.5 ? "you are the largest nation"
      : full > 0.9 && army(ai) >= army(p) ? "they have no room left to grow" : "";
    if (reason && declare(w, ai.id, p.id, reason)) return null;
  }
  return null;
}
