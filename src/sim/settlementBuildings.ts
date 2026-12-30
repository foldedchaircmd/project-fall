import { MILITARY } from "./units";
import { gold } from "./ledger";
import { cultureProfile } from "./culture";
import { appearance, district, PLOT, type District } from "./layout";
import { buildable, type Built, type Kind, type Town } from "./towns";
import type { World } from "./world";

export type BuildingId = "market" | "granary" | "barracks" | "guildHall" | "academy" | "walls";
export interface BuildingConstruction {
  id: BuildingId;
  started: number;
  finishes: number;
  plot?: { x: number; y: number; door?: [number, number]; look: number; turn: boolean };
}
export interface BuildingCost { gold: number; timber: number; iron: number; goods: number }
export interface BuildingDefinition {
  id: BuildingId; name: string; description: string; effect: string;
  cost: BuildingCost; minPopulation: number; minTier: number; district: District | null;
  seconds: number; upkeep: number; maxCount: number; requires?: BuildingId[];
}
export const BUILDING_FINISH_TICKS = 80;
export const BUILDING_CATALOGUE: BuildingDefinition[] = [
  { id: "market", name: "Market Stalls", description: "A permanent trading square with organized stalls and merchant space.", effect: "Raises caravan capacity by two and modestly improves traded-goods value.", cost: { gold: 1500, timber: 12, iron: 0, goods: 0 }, minPopulation: 1.5, minTier: 0, district: "commercial", seconds: 45, upkeep: 0.18, maxCount: 1 },
  { id: "granary", name: "Granary", description: "A raised, secure store for the nation's reserve harvest.", effect: "Adds 250 units to national food-storage capacity. It does not produce food.", cost: { gold: 900, timber: 20, iron: 0, goods: 0 }, minPopulation: 2.5, minTier: 0, district: "industrial", seconds: 40, upkeep: 0.07, maxCount: 2 },
  { id: "barracks", name: "Barracks", description: "A permanent garrison and recruitment compound.", effect: "Adds four regiment slots and trains recruits 20% faster.", cost: { gold: 2200, timber: 22, iron: 6, goods: 0 }, minPopulation: 5, minTier: 1, district: "military", seconds: 75, upkeep: 0.32, maxCount: 1 },
  { id: "guildHall", name: "Guild Hall", description: "A recognized home for merchants, contracts and high-value trade.", effect: "Raises the value of manufactured goods and adds two caravan slots.", cost: { gold: 3000, timber: 18, iron: 2, goods: 6 }, minPopulation: 8, minTier: 2, district: "commercial", seconds: 90, upkeep: 0.28, maxCount: 1, requires: ["market"] },
  { id: "academy", name: "Academy", description: "A school for administrators, engineers and scholars.", effect: "Improves provincial development progress by 15% and slowly raises prosperity.", cost: { gold: 3800, timber: 18, iron: 3, goods: 10 }, minPopulation: 12, minTier: 2, district: "civic", seconds: 120, upkeep: 0.35, maxCount: 1, requires: ["guildHall"] },
  { id: "walls", name: "Defensive Walls", description: "A defensive circuit with gates at the settlement's road exits.", effect: "Raises troop cost to attack land immediately around this town by 35%.", cost: { gold: 4800, timber: 30, iron: 10, goods: 5 }, minPopulation: 15, minTier: 3, district: null, seconds: 120, upkeep: 0.2, maxCount: 1 },
];
export const buildingDefinition = (id: BuildingId) => BUILDING_CATALOGUE.find((b) => b.id === id)!;
const townOf = (w: World, id: number): Town | undefined => w.admin.towns[id];
const settlementOf = (w: World, id: number) => w.admin.settlements[id];
const complete = (w: World, b: Built) => w.tick - b.at >= BUILDING_FINISH_TICKS;

/** Count completed, functioning buildings only; scaffolding never grants an effect. */
export function buildingCount(w: World, townId: number, id: BuildingId): number {
  const town = townOf(w, townId);
  if (!town) return 0;
  if (id === "walls") return town.walled ? 1 : 0;
  const kind: Kind = id;
  return town.buildings.filter((b) => b.kind === kind && complete(w, b)).length;
}
export const foodStorageBonus = (w: World, townId: number) => buildingCount(w, townId, "granary") * 250;
export const caravanCapacity = (w: World, townId: number) => Math.min(6, 1 + buildingCount(w, townId, "market") * 2 + buildingCount(w, townId, "guildHall") * 2);
export const tradeValueBonus = (w: World, townId: number) => buildingCount(w, townId, "market") * 0.05 + buildingCount(w, townId, "guildHall") * 0.2;
export const developmentBonus = (w: World, townId: number) => buildingCount(w, townId, "academy") * 0.15;
export const recruitmentSlots = (w: World, townId: number) => 1 + buildingCount(w, townId, "barracks") * 4;
export const recruitmentSpeed = (w: World, townId: number) => 1 + buildingCount(w, townId, "barracks") * 0.2;
export function buildingUpkeep(w: World, townId: number): number {
  return BUILDING_CATALOGUE.reduce((n, def) => n + buildingCount(w, townId, def.id) * def.upkeep, 0);
}
function availablePlot(w: World, townId: number, def: BuildingDefinition): Town["slots"][number] | undefined {
  if (!def.district) return undefined;
  const town = townOf(w, townId);
  if (!town) return undefined;
  const reserved = town.construction?.plot;
  const s = settlementOf(w, townId), x = s.tile % w.grid.width, y = Math.floor(s.tile / w.grid.width);
  return town.slots.find((slot) => {
    if (!buildable(w, s.country, x + slot.x, y + slot.y)) return false;
    if (district(slot, town.districtSeed ?? (w.admin.seed + townId), town.layout) !== def.district) return false;
    if (reserved && Math.abs(reserved.x - slot.x) < PLOT.w && Math.abs(reserved.y - slot.y) < PLOT.h) return false;
    return town.buildings.every((b) => Math.abs(b.x - slot.x) >= PLOT.w || Math.abs(b.y - slot.y) >= PLOT.h);
  });
}

/** Returns a precise reason when a building cannot yet be started. */
export function canStartConstruction(w: World, townId: number, id: BuildingId): string | null {
  const def = buildingDefinition(id), s = settlementOf(w, townId), town = townOf(w, townId);
  if (!s || s.country < 0 || !town) return "Settlement plan is not available yet.";
  if (town.construction) return `Already constructing ${buildingDefinition(town.construction.id).name}.`;
  if (s.population < def.minPopulation) return `Requires ${Math.round(def.minPopulation * MILITARY.peoplePerPop).toLocaleString("en-US")} inhabitants.`;
  if (town.tier < def.minTier) return `Requires settlement stage: ${["camp", "village", "town", "city", "metropolis"][def.minTier]}.`;
  if (buildingCount(w, townId, id) >= def.maxCount) return "Maximum number already built.";
  for (const req of def.requires ?? []) if (!buildingCount(w, townId, req)) return `Requires a ${buildingDefinition(req).name} first.`;
  if (def.district && !availablePlot(w, townId, def)) return `No free plot remains in the ${def.district} quarter.`;
  const state = w.admin.countries[s.country];
  if (state.treasury < def.cost.gold) return `Needs ${def.cost.gold} gold.`;
  for (const key of ["timber", "iron", "goods"] as const) if (state.eco.stock[key] < def.cost[key]) return `Needs ${def.cost[key]} ${key}.`;
  return null;
}

/** Start the same paid construction action for player and AI. */
export function startConstruction(w: World, townId: number, id: BuildingId): string | null {
  const blocked = canStartConstruction(w, townId, id);
  if (blocked) return blocked;
  const s = settlementOf(w, townId), town = townOf(w, townId), def = buildingDefinition(id);
  if (!s || !town) return "Settlement plan is not available yet.";
  let plot: BuildingConstruction["plot"];
  if (def.district) {
    const slot = availablePlot(w, townId, def);
    if (!slot) return "No suitable building plot is available.";
    const neighbours = town.buildings.filter((b) => Math.hypot(b.x - slot.x, b.y - slot.y) < 6);
    const form = appearance(slot, slot.door, neighbours, (Math.imul(w.admin.seed ^ townId, 0x9e3779b1) ^ Math.round(slot.x * 31 + slot.y * 977)) >>> 0);
    plot = { x: slot.x, y: slot.y, door: slot.door, ...form };
  }
  const state = w.admin.countries[s.country];
  gold(state, `construction: ${def.name}`, -def.cost.gold);
  state.eco.stock.timber -= def.cost.timber;
  state.eco.stock.iron -= def.cost.iron;
  state.eco.stock.goods -= def.cost.goods;
  town.construction = { id, started: w.tick, finishes: w.tick + def.seconds * 10, ...(plot ? { plot } : {}) };
  town.revision = (town.revision ?? 0) + 1;
  if (s.country === 0) w.admin.notices.push(`Construction started: ${def.name} in ${s.name}.`);
  return null;
}

/** Called by deterministic town simulation, never by the renderer. */
export function tickBuildingConstruction(w: World, townId: number): void {
  const town = townOf(w, townId), s = settlementOf(w, townId), job = town?.construction;
  if (!town || !s || !job || w.tick < job.finishes) return;
  const def = buildingDefinition(job.id);
  if (job.id === "walls") town.walled = true;
  else if (job.plot) {
    const style = cultureProfile(w.admin.countries[s.country]?.culture).style;
    town.buildings.push({
      x: job.plot.x, y: job.plot.y, door: job.plot.door,
      kind: job.id as Kind, at: w.tick - BUILDING_FINISH_TICKS,
      stage: town.tier, style, family: cultureProfile(s.country >= 0 ? w.admin.countries[s.country]?.culture : undefined).family, look: job.plot.look, turn: job.plot.turn,
    });
  }
  town.construction = undefined;
  town.revision = (town.revision ?? 0) + 1;
  if (s.country === 0) w.admin.notices.push(`${def.name} completed in ${s.name}.`);
}

/** Defensive effect applies only to land immediately around the actual walled town. */
export function wallProtection(w: World, country: number, tile: number): number {
  const x = tile % w.grid.width, y = Math.floor(tile / w.grid.width), radius = w.admin.cell * 5;
  for (const s of w.admin.settlements) {
    if (s.country !== country || !w.admin.towns[s.id]?.walled) continue;
    const sx = s.tile % w.grid.width, sy = Math.floor(s.tile / w.grid.width);
    if (Math.hypot(x - sx, y - sy) <= radius) return 0.35;
  }
  return 0;
}
