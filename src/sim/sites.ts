/** Rare resources, ruins and neutral villages: fixed places worth fighting over. */
import { foundSettlement, cityCost } from "./admin";
import { Terrain } from "./grid";
import { crowded } from "./towns";
import type { World } from "./world";

export type SiteKind = "gold" | "salt" | "horses" | "marble" | "ruin" | "village";
export interface Site { tile: number; kind: SiteKind; owner: number; paid?: boolean }
const COUNTS: [SiteKind, number][] = [["gold", 6], ["salt", 6], ["horses", 7], ["marble", 6], ["ruin", 14], ["village", 16]];
export const BONUS: Record<SiteKind, string> = { gold: "+2 gold a second", salt: "+1 gold a second", horses: "+15 troops a second", marble: "cities cost 25% less", ruin: "80 gold", village: "60 gold and a new town" };

function place(w: World): Site[] {
  const g = w.grid, sites: Site[] = [], gap = Math.sqrt(w.landTiles / 90);
  let h = (w.admin.seed ^ 0x2545f491) >>> 0;
  for (const [kind, count] of COUNTS) for (let n = 0, tries = 0; n < count && tries < 4000; tries++) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const tile = Math.floor((h / 4294967296) * g.owner.length), t = g.terrain.get(tile);
    if (t === Terrain.Ocean || t === Terrain.Mountain || g.owner.get(tile) >= 0) continue;
    const x = tile % g.width, y = Math.floor(tile / g.width);
    if (sites.some((s) => Math.hypot((s.tile % g.width) - x, Math.floor(s.tile / g.width) - y) < gap)) continue;
    sites.push({ tile, kind, owner: -1 });
    n++;
  }
  return sites;
}

/** Once a second: claim sites and pay their bonuses. */
export function tickSites(w: World): void {
  const a = w.admin;
  if (!a.capitalPrice) return;
  a.sites ??= place(w);
  a.sites = a.sites.filter((site) => {
    const o = w.grid.owner.get(site.tile), taken = o !== site.owner;
    site.owner = o;
    if (o < 0) return true;
    const c = a.countries[o];
    if (o === 0 && taken) a.notices.push(`Took a ${site.kind} site: ${BONUS[site.kind]}`);
    if (site.kind === "gold") c.treasury += 2;
    else if (site.kind === "salt") c.treasury += 1;
    else if (site.kind === "horses") w.players[o].troops += 15;
    else if (site.kind === "ruin") { c.treasury += 80; return false; }
    else if (site.kind === "village") {
      if (!site.paid) { c.treasury += 60; site.paid = true; }
      // It joins as a town once its captor has a capital to join.
      if (c.capital === null) return true;
      const cost = cityCost(w, o);
      c.treasury += cost;
      if (crowded(w, site.tile) || foundSettlement(w, o, site.tile) !== null) c.treasury -= cost;
      return false;
    }
    return true;
  });
}
