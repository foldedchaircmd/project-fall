import { gold } from "./ledger";
/** Gold rush rules: earning the first capital, loot, and hiring mercenaries. */
import type { World } from "./world";

export const CAPITAL_PRICE = 180;
export const MERC_PRICE = 100;
export const MERC_TROOPS = 1500;

export function hireMercenaries(w: World, country: number): boolean {
  const c = w.admin.countries[country];
  if (c.treasury < MERC_PRICE) return false;
  gold(c, "mercenaries", -MERC_PRICE);
  w.players[country].troops += MERC_TROOPS;
  return true;
}

/** Once a second: gold for new land. */
export function tickGold(w: World): void {
  const a = w.admin;
  if (!a.capitalPrice) return;
  const peak = (a.peak ??= w.players.map((p) => p.tiles));
  for (const p of w.players) {
    if (!p.alive) continue;
    const c = a.countries[p.id];
    if (c.capital === null) gold(c, "settling stipend", 2);
    if (p.tiles > peak[p.id]) { gold(c, "new land", ((p.tiles - peak[p.id]) / w.grid.unit) * 0.025); peak[p.id] = p.tiles; }
    if (p.isAI && c.capital !== null && p.troops < 600 && c.treasury >= MERC_PRICE + 50) hireMercenaries(w, p.id);
  }
}
