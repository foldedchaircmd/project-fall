import { crowded as tooClose } from "./towns";
/** Rival administration. Uses the same actions, prices and treasury rules as the player. */
import { cityCost, foundSettlement, invest, siteError } from "./admin";
import { Terrain } from "./grid";
import { BUILDING_CATALOGUE, canStartConstruction, startConstruction } from "./settlementBuildings";
import type { BuildingId } from "./settlementBuildings";
import type { World } from "./world";

/** Best spot for a new town: unorganised land first, then far from existing towns. */
export function findSite(w: World, country: number): number | null {
  const { grid, admin } = w, width = grid.width;
  const towns = admin.settlements.filter((s) => s.country === country).map((s) => s.tile);
  const border = [...(grid.owner.borders[country] ?? [])];
  const step = Math.max(1, Math.floor(border.length / 150));
  let best: number | null = null, bestScore = 0;
  for (let i = 0; i < border.length; i += step) {
    const b = border[i];
    // Halfway between the frontier and a town is usually well inside the country.
    const t = towns.length
      ? Math.floor((Math.floor(b / width) + Math.floor(towns[0] / width)) / 2) * width + Math.floor(((b % width) + (towns[0] % width)) / 2)
      : b;
    if (grid.owner.get(t) !== country || grid.terrain.get(t) === Terrain.Ocean || grid.terrain.get(t) === Terrain.Mountain) continue;
    const gap = Math.min(30, ...towns.map((s) => Math.hypot((s % width) - (t % width), Math.floor(s / width) - Math.floor(t / width)) / admin.cell));
    if (gap < 6 || siteError(w, country, t)) continue;
    const cell = Math.floor(Math.floor(t / width) / admin.cell) * admin.cols + Math.floor((t % width) / admin.cell);
    const score = gap + (admin.map[cell] ? 0 : 100);
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}

/** Every five seconds each rival makes one decision. */
export function tickAdminAI(w: World): void {
  if (w.tick % 50) return;
  for (const player of w.players) {
    if (!player.isAI || !player.alive) continue;
    const c = player.id, state = w.admin.countries[c];
    const own = w.admin.provinces.filter((p) => p.country === c);
    const deficit = state.income < state.upkeep;
    for (const p of own) p.autonomy = deficit ? 0.2 : 0.4;
    // Broke and losing money: hold back expansion for a while.
    const ai = w.aiStates.get(c);
    if (deficit && state.treasury < 20 && ai) ai.cooldown = Math.max(ai.cooldown, 100);
    if (state.capital === null) {
      const site = findSite(w, c);
      if (site !== null && !tooClose(w, site)) foundSettlement(w, c, site);
      continue;
    }
    if (deficit) continue;
    const reserve = 20 + state.upkeep * 10;
    // AI towns invest using the exact same unlock, stock, price and build-time rules as the player.
    if (!deficit) {
      const foodNeedsStorage = state.eco.stock.food > 350 && state.eco.flow.food > 0;
      const order: BuildingId[] = ["market"];
      if (foodNeedsStorage) order.push("granary");
      order.push("barracks", "guildHall", "academy");
      const candidates = w.admin.settlements.filter((settlement) => settlement.country === c).sort((x, y) => y.population - x.population);
      let started = false;
      for (const settlement of candidates) {
        const town = w.admin.towns[settlement.id];
        if (!town || town.construction) continue;
        for (const id of order) {
          const def = BUILDING_CATALOGUE.find((item) => item.id === id)!;
          if (state.treasury < def.cost.gold + reserve) continue;
          if (canStartConstruction(w, settlement.id, id) !== null) continue;
          if (startConstruction(w, settlement.id, id) === null) { started = true; break; }
        }
        if (started) break;
      }
    }
    const crowded = own.some((p) => p.population > p.capacity * 0.8 && w.admin.settlements.filter((s) => s.province === p.id).length < 3);
    const sprawling = state.unorganised * w.grid.unit > player.tiles * 0.25;
    const site = crowded || sprawling ? findSite(w, c) : null;
    if (site !== null) {
      if (state.treasury >= cityCost(w, c) + reserve && !tooClose(w, site)) foundSettlement(w, c, site);
      if (state.treasury >= cityCost(w, c) * 0.6) continue; // close: save for it
    }
    const target = own.filter((p) => p.development < 10).sort((p, q) => q.population / q.capacity - p.population / p.capacity)[0];
    if (target && state.treasury >= 25 + reserve) invest(w, c, [target.id], 25);
  }
}
