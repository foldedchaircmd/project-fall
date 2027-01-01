import { TUNING } from "./tuning";
/** Players/nations: troops, economy, identity. Pure data + pure functions. */

export interface Player {
  id: number;
  name: string;
  color: string;
  isAI: boolean;
  /** Small, weak nation that only defends. */
  minor?: boolean;
  alive: boolean;
  /** Troops immediately available for spending/attacks (the "balance"). */
  troops: number;
  /** Troops committed to an ongoing expansion/attack; released back when it ends. */
  committed: number;
  /** Last computed territory tile count (updated per tick). */
  tiles: number;
  /** Extra troop capacity from developed provinces. */
  capBonus: number;
  /** Most ready and attacking troops the people can supply; unset without settlements. */
  manpower?: number;
  /** Troops raised since the last muster, not yet taken from civilians. */
  drafted?: number;
  /** Set when the player eliminated another player this match. */
  kills: number;
  /** Number of nations at war on this one. */
  besieged?: number;
  /** Set briefly after heavy losses: attackers can take nothing. */
  shield?: boolean;
  /** Set once the nation has had a town. */
  hadCity?: boolean;
  /** Tick by which a nation that lost its last town must found another, or lose its land. */
  graceUntil?: number;
}
export const GRACE_TICKS = 300;
export const GRACE_CITY_COST = 750;

export interface WorldConfig {
  /** Troops awarded when the match starts. */
  startingTroops: number;
  /** Hard cap on stored troops (scaling with territory is applied by caller). */
  maxTroops: number;
}

export const DEFAULT_CONFIG: WorldConfig = {
  startingTroops: 1000,
  maxTroops: 250_000,
};

export function createPlayer(
  id: number,
  name: string,
  color: string,
  isAI: boolean,
  config: WorldConfig,
): Player {
  return {
    id,
    name,
    color,
    isAI,
    alive: true,
    troops: config.startingTroops,
    committed: 0,
    tiles: 0,
    capBonus: 0,
    kills: 0,
  };
}

/**
 * Diminishing reserve capacity from land. Preserve the old 2,500 opening cap
 * at the 49-tile radius-4 starting footprint, and the old 30,000 land cap at
 * 1,000 logical tiles. Settlement population contributes separately via
 * the province-derived capBonus.
 */
const STARTER_TILES = 49;
const TILE_TROOP_CAP_SCALE =
  (30_000 - 2_500) / (Math.pow(1_000, 0.6) - Math.pow(STARTER_TILES, 0.6));
export const troopCap = (p: Player, unit = 1) => {
  if (p.minor) return 2500 + 38 * Math.pow(Math.max(0, p.tiles / unit), 0.6);
  const tiles = p.tiles / unit;
  const landCap = 2500 + TILE_TROOP_CAP_SCALE * Math.max(
    0,
    Math.pow(tiles, 0.6) - Math.pow(STARTER_TILES, 0.6),
  );
  return landCap + p.capBonus;
};

/** The reserve limit: what the land supports, never more than the people can supply. */
export const reserveCap = (p: Player, config: WorldConfig, landCap: number) =>
  Math.min(Math.max(p.minor ? 0 : config.startingTroops, Math.min(config.maxTroops + p.capBonus, landCap)), p.manpower ?? Infinity);

/** Troops generated this tick from territory + interest, subject to cap. */
export function tickEconomy(player: Player, config: WorldConfig, maxTroopsForTiles: number, _unit = 1, land = 0): number {
  const cap = reserveCap(player, config, maxTroopsForTiles);
  const stored = player.troops + player.committed;
  // OpenFront-style momentum with a deliberately lower scale for Project Fall:
  // population momentum rises with the current reserve, while cap headroom and
  // overextension reduce the gain. This restores the opening land-grab cadence
  // without copying OpenFront's much larger raw troop numbers.
  const full = Math.min(1, stored / cap);
  const unrest = land ? Math.max(TUNING.unrestFloor, 1 - Math.max(0, player.tiles / land - 0.3) * 1.5) : 1;
  const momentum = 10 + Math.pow(Math.max(0, stored), 0.73) / 4;
  const growth = momentum * TUNING.reserveGrowthScale * (1 - full) * unrest;
  const gained = Math.max(0, Math.min(growth, cap - stored));
  player.troops += gained;
  return gained;
}

/** Troops lost when a tile changes hands — attackers bleed a bit per tile claimed. */
export const ATTACK_COST_PER_TILE = 0.8;

/** Defender losses when one of their tiles is taken. */
export const DEFENSE_LOSS_PER_TILE = 12;

/** Attacker losses per enemy tile fought over (before density modifiers). */
export const BASE_COMBAT_LOSS = 15;
