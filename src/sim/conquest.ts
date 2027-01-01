/** Taking towns: the garrison fights, a siege runs its course, then the victor decides the town's fate. */
import { moveCivilians, organise } from "./admin";
import { GRACE_TICKS } from "./player";
import { battleRound, pursue, type Side } from "./battle";
import type { Terrain } from "./grid";
import { gold } from "./ledger";
import { cellsBetween, ground, hostile, orderMove, readiness, fortified, townPoint, type Army } from "./military";
import { claimLand, regionOfTile, updateRegions } from "./regions";
import { MILITARY as M } from "./units";
import type { World } from "./world";

export type Outcome = "loot" | "sack" | "occupy" | "raze";
export const OUTCOMES: [Outcome, string, string][] = [
  ["loot", "Loot and leave", "Take its wealth and stores. The town stays theirs, damaged."],
  ["sack", "Loot and occupy", "Take the wealth and the town. Long unrest, people and development lost."],
  ["occupy", "Occupy peacefully", "Take the town intact. Short unrest."],
  ["raze", "Raze", "Destroy the town for good. A little salvage."],
];
/** Seconds an army must hold an undefended town. */
export const siegeSeconds = (w: World, town: number) => (w.admin.towns[town]?.walled ? 30 : 10);
export const lootValue = (w: World, town: number) => Math.round(60 + w.admin.settlements[town].population * 30);

function besieged(w: World, army: Army) {
  return w.admin.settlements.find((s) => !s.razed && s.country >= 0 && s.country !== army.country && hostile(w, army.country, s.country)
    && (s.sackedUntil ?? 0) <= w.tick && cellsBetween(w, army, townPoint(w, s.id)) <= M.townReach);
}

/** Once a second. */
export function tickSieges(w: World): void {
  const m = w.military;
  m.pending = m.pending.filter((p) => m.armies.some((a) => a.id === p.army && besieged(w, a)?.id === p.town));
  for (const army of m.armies) {
    const town = army.engaged === null && !army.path.length ? besieged(w, army) : undefined;
    if (!town) { army.siege = undefined; continue; }
    if (m.pending.some((p) => p.town === town.id)) continue;
    const garrison = (m.garrisons[town.id] ?? []).filter((r) => r.men > 0 && r.country === town.country);
    if (garrison.length) {
      army.siege = { town: town.id, held: 0 };
      const attacker: Side = { regiments: army.regiments, skill: army.general.skill, readiness: readiness(army), defence: fortified(army) ? M.campDefence : 1 };
      const defender: Side = { regiments: garrison, skill: 0, readiness: 1, defence: w.admin.towns[town.id]?.walled ? 1.7 : 1.2 };
      const terrain = ground(w, town.tile) as Terrain, won = battleRound(attacker, defender, terrain);
      if (won === "a") {
        pursue(attacker, defender, terrain);
        for (const r of army.regiments) r.experience = Math.min(100, r.experience + 8);
        delete m.garrisons[town.id];
        if (town.country === 0 || army.country === 0) w.admin.notices.push(`The garrison of ${town.name} is broken`);
      } else if (won === "b") {
        pursue(defender, attacker, terrain);
        army.siege = undefined;
        army.safeUntil = w.tick + M.retreatTicks;
        const home = w.admin.settlements.filter((s) => s.country === army.country && !s.razed)
          .sort((p, q) => cellsBetween(w, army, townPoint(w, p.id)) - cellsBetween(w, army, townPoint(w, q.id)));
        home.some((s) => orderMove(w, army, s.tile));
        if (town.country === 0 || army.country === 0) w.admin.notices.push(`The assault on ${town.name} was thrown back`);
      }
      continue;
    }
    const held = (army.siege?.town === town.id ? army.siege.held : 0) + 1;
    if (held === 1 && town.country === 0) w.admin.notices.push(`${town.name} is under siege!`);
    army.siege = { town: town.id, held };
    if (held < siegeSeconds(w, town.id)) continue;
    army.siege = undefined;
    if (army.country === 0) m.pending.push({ army: army.id, town: town.id });
    else resolveCapture(w, army, town.id, w.admin.countries[army.country].treasury < 250 ? "sack" : "occupy");
  }
}

/** The player's answer to a fallen town. */
export function decide(w: World, outcome: Outcome): void {
  const p = w.military.pending.shift(), army = p && w.military.armies.find((a) => a.id === p.army);
  if (p && army && besieged(w, army)?.id === p.town) resolveCapture(w, army, p.town, outcome);
}

export function resolveCapture(w: World, army: Army, townId: number, outcome: Outcome): void {
  const a = w.admin, s = a.settlements[townId], victim = s.country, victor = army.country;
  if (s.razed || victim < 0 || victim === victor) return;
  const theirs = a.countries[victim], mine = a.countries[victor], name = s.name;

  if (outcome !== "occupy") {
    const share = outcome === "raze" ? 0.5 : 1, value = lootValue(w, townId) * share;
    // Part comes out of their treasury, part out of the townspeople's own goods.
    const taken = Math.max(0, Math.min(value, theirs.treasury));
    gold(theirs, "plundered", -taken);
    gold(mine, "loot", Math.round(taken + value * 0.5));
    for (const k of ["food", "timber", "iron"] as const) {
      const n = theirs.eco.stock[k] * 0.2 * share;
      theirs.eco.stock[k] -= n;
      mine.eco.stock[k] = Math.min(500, mine.eco.stock[k] + n);
    }
  }

  const lost = { loot: 0.15, sack: 0.25, occupy: 0.03, raze: 0.9 }[outcome];
  moveCivilians(a, townId, -s.population * lost);
  s.prosperity = (s.prosperity ?? 0) * (outcome === "occupy" ? 0.85 : 0.35);
  const province = a.provinces[s.province];
  let development = province?.development ?? 0;
  if (outcome !== "occupy" && development > 0) development--;
  if (province && province.seat === townId) province.development = development;
  s.sackedUntil = w.tick + (outcome === "loot" ? 3000 : 600);

  if (outcome === "loot") {
    if (province) province.development = development;
  } else {
    delete w.military.garrisons[townId];
    const region = regionOfTile(w, s.tile), town = a.towns[townId];
    if (town) town.construction = undefined;
    if (outcome === "raze") {
      s.razed = true;
      s.country = -1;
      a.towns[townId] = undefined as never;
      a.roads.forEach((r, i) => { if (r && (r.from === townId || r.to === townId)) a.roads[i] = undefined; });
      // With no town left, the region falls back to the wild.
      if (!a.settlements.some((o) => !o.razed && regionOfTile(w, o.tile) === region))
        for (let t = 0; t < w.grid.width * w.grid.height; t++) if (w.grid.owner.get(t) === victim && regionOfTile(w, t) === region) w.grid.owner.set(t, -1);
    } else {
      s.unrestUntil = w.tick + (outcome === "sack" ? 3000 : 900);
      // The town and its hinterland only; the rest of the region follows when every town in it has fallen.
      const reach = 10 * a.cell;
      w.grid.owner.set(s.tile, victor);
      const W = w.grid.width, gap = (p: number, q: number) => Math.hypot((p % W) - (q % W), Math.floor(p / W) - Math.floor(q / W));
      const others = a.settlements.filter((t) => t.country === victim && t.id !== townId);
      claimLand(w, s.tile, victor, region, (o, t) => o === victim && others.every((x) => gap(t, x.tile) >= gap(t, s.tile)), 5 * a.cell, reach);
    }
  }
  organise(w);
  const now = a.provinces[s.province];
  if (outcome !== "raze" && now && now.development < development) now.development = development;
  updateRegions(w);
  const loser = w.players[victim];
  const grace = loser.hadCity && w.grid.owner.counts[victim] > 0 && !a.settlements.some((t) => t.country === victim && !t.razed);
  if (grace) loser.graceUntil = w.tick + GRACE_TICKS;
  if (victim === 0 || victor === 0) {
    const did = { loot: "looted", sack: "sacked and took", occupy: "took", raze: "razed" }[outcome];
    a.notices.push(`${w.players[victor].name} ${did} ${name}`);
    if (grace && victim === 0) a.notices.push("Your last city has fallen. Found a new town within 30s or your territory opens to settlers.");
  }
}

