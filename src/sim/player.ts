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
  /** Set when the player eliminated another player this match. */
  kills: number;
}

export interface WorldConfig {
  /** Base troops generated per tick per 1000 owned tiles. */
  growthPerThousandTiles: number;
  /** Interest-like multiplier applied per tick to stored troops (e.g. 1.0007). */
  interestPerTick: number;
  /** Troops awarded when the match starts. */
  startingTroops: number;
  /** Hard cap on stored troops (scaling with territory is applied by caller). */
  maxTroops: number;
}

export const DEFAULT_CONFIG: WorldConfig = {
  growthPerThousandTiles: 1.0,
  interestPerTick: 1.0017,
  startingTroops: 5000,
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

/** Troops generated this tick from territory + interest, subject to cap. */
export function tickEconomy(player: Player, config: WorldConfig, maxTroopsForTiles: number, unit = 1): number {
  const fromTerritory = (player.tiles / unit / 1000) * config.growthPerThousandTiles;
  const cap = Math.max(player.minor ? 0 : config.startingTroops, Math.min(config.maxTroops + player.capBonus, maxTroopsForTiles));
  const stored = player.troops + player.committed;
  const growth = stored * (config.interestPerTick - 1) + fromTerritory;
  const gained = Math.max(0, Math.min(growth, cap - stored));
  player.troops += gained;
  return gained;
}

/** Troops lost when a tile changes hands — attackers bleed a bit per tile claimed. */
export const ATTACK_COST_PER_TILE = 3;

/** Defender losses when one of their tiles is taken. */
export const DEFENSE_LOSS_PER_TILE = 12;

/** Attacker losses per enemy tile fought over (before density modifiers). */
export const BASE_COMBAT_LOSS = 15;
