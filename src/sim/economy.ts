/** Provincial workforce and production. Aggregate only: one pass per province per economy tick. */
import { TUNING } from "./tuning";
import type { Province, Country } from "./admin";

export const SECTORS = ["farms", "forestry", "mines", "industry", "services"] as const;
export type Sector = (typeof SECTORS)[number];
export type Focus = "balanced" | "farms" | "mines" | "industry";
export const GOODS = ["food", "timber", "iron", "coal", "goods"] as const;
export type Stock = Record<(typeof GOODS)[number], number>;
export interface Economy {
  workforce: number; jobs: Record<Sector, number>; unemployed: number;
  output: Stock; used: Stock; value: number; reserve: number;
}
export interface National {
  stock: Stock; flow: Stock; focus: Focus; fed: number;
  /** Last economy tick's gross food output and demand, in stock units per second. */
  foodProduced: number; foodConsumed: number;
}

export const FOOD_STORAGE_CAP = TUNING.agriculture.foodStorageCap;
export const FOOD_RESERVE_BUFFER_SECONDS = TUNING.agriculture.foodReserveBufferSeconds;

const empty = (): Stock => ({ food: 0, timber: 0, iron: 0, coal: 0, goods: 0 });
export const national = (): National => ({
  stock: { ...empty(), food: 40, timber: 30 }, flow: empty(), focus: "balanced", fed: 1,
  foodProduced: 0, foodConsumed: 0,
});

/** Fixed geology from the seat's location: how rich the hills are in iron (the rest leans to coal). */
export const ironShare = (seatTile: number) => (((seatTile * 2654435761) >>> 0) % 100) / 100;

/**
 * Productive land capacity is based on the actual area of usable terrain, not town count.
 * Dividing by ten preserves the old one-town calibration for a ten-cell province while
 * allowing larger provinces to support proportionally more agricultural workers.
 */
export function agriculturalCapacity(p: Province, focus: Focus): number {
  const productiveCells = Math.max(0, p.lowland + p.coast * 0.5 + p.forest * 0.25);
  const base = (productiveCells / 10) * (20 + p.development * 6);
  return base * (focus === "farms" ? TUNING.agriculture.foodPriorityLandMultiplier : 1);
}

export interface FoodBalance {
  openingStock: number;
  produced: number;
  consumed: number;
  net: number;
  closingStock: number;
  fed: number;
}

/**
 * Apply national food accounting once after every province has produced.
 * Reserve stock buffers temporary deficits across a short planning horizon;
 * all settlements in the country then use this same sufficiency ratio.
 */
export function settleFood(eco: National, produced: number, consumed: number, storageCap = FOOD_STORAGE_CAP): FoodBalance {
  const cap = Math.max(FOOD_STORAGE_CAP, Number.isFinite(storageCap) ? storageCap : FOOD_STORAGE_CAP);
  const openingStock = Math.max(0, Math.min(cap, eco.stock.food));
  const output = Math.max(0, Number.isFinite(produced) ? produced : 0);
  const demand = Math.max(0, Number.isFinite(consumed) ? consumed : 0);
  const net = output - demand;
  const closingStock = Math.max(0, Math.min(cap, openingStock + net));
  const reserveSupport = openingStock / FOOD_RESERVE_BUFFER_SECONDS;
  const fed = demand <= 1e-9 ? 1 : Math.max(0, Math.min(1, (output + reserveSupport) / demand));

  eco.stock.food = closingStock;
  eco.flow.food = net;
  eco.foodProduced = output;
  eco.foodConsumed = demand;
  eco.fed = fed;

  return { openingStock, produced: output, consumed: demand, net, closingStock, fed };
}

/** Thousands of thousand-worker units: thousands of people in, goods per second out. */
export function produce(
  p: Province,
  state: Country,
  seatTile: number,
  distance: number,
  deferNationalSettlement = false,
  tradeBonus = 0,
): Economy {
  const eco = state.eco, stock = eco.stock, n = Math.max(1, p.cells);
  const workforce = p.population * 0.65 * 0.92; // working age, then participation
  const iron = ironShare(seatTile);
  const reserve = Math.max(0, p.mountain * 25 - (p.mined ?? 0));
  const boost = (s: Sector) => (eco.focus === s ? 1.35 : 1);
  const farmShare = eco.focus === "farms"
    ? TUNING.agriculture.foodPriorityWorkforceShare
    : TUNING.agriculture.balancedFoodWorkforceShare;
  const limit: Record<Sector, number> = {
    services: workforce * (0.12 + 0.01 * p.development),
    farms: Math.min(agriculturalCapacity(p, eco.focus), workforce * farmShare),
    forestry: (p.forest / n) * (4 + p.development * 2),
    mines: reserve > 0 && p.development > 0 ? (p.mountain / n) * p.development * 8 * boost("mines") : 0,
    industry: Math.max(0, p.development - 1) * 3 * boost("industry"),
  };
  const jobs = { farms: 0, forestry: 0, mines: 0, industry: 0, services: 0 };
  let free = workforce;
  const hire = (s: Sector, most = limit[s]) => {
    const x = Math.max(0, Math.min(free, most, limit[s] - jobs[s]));
    jobs[s] += x;
    free -= x;
  };

  // Services remain staffed, then agriculture receives its defined policy share.
  hire("services");
  hire("farms");
  if (eco.focus === "mines" || eco.focus === "industry") hire(eco.focus);
  for (const s of ["forestry", "mines", "industry"] as const) hire(s);

  const reach = Math.min(1, (1 + p.development * 0.05) / (1 + distance * 0.5)); // transport losses
  const output = empty(), used = empty();
  output.food = jobs.farms * 0.09 * reach;
  output.timber = jobs.forestry * 0.06 * reach;
  const dug = Math.min(reserve, jobs.mines * 0.05);
  p.mined = (p.mined ?? 0) + dug;
  output.iron = dug * iron * reach;
  output.coal = dug * (1 - iron) * reach;
  // A factory only makes what its inputs allow.
  // In the national simulation, factory inputs are allocated once across all provinces.
  // Standalone callers retain the immediate-settlement behaviour for focused calculations.
  const made = deferNationalSettlement ? 0 : Math.min(jobs.industry * 0.03, stock.timber, stock.iron, stock.coal);
  used.timber = used.iron = used.coal = made;
  used.food = p.population * 0.02;
  output.goods = made;

  for (const k of GOODS) {
    // Food is committed once nationally after all provinces have been processed.
    if (deferNationalSettlement) continue;
    const next = Math.min(FOOD_STORAGE_CAP, Math.max(0, stock[k] + output[k] - used[k]));
    eco.flow[k] += output[k] - used[k];
    stock[k] = next;
  }

  const value = output.food * 0.2 + output.timber * 0.4 + (output.iron + output.coal) * 0.6 + made * 3 * (1 + Math.max(0, Math.min(0.75, tradeBonus)));
  return (p.eco = { workforce, jobs, unemployed: free, output, used, value, reserve: reserve - dug });
}

/** AI focuses on food when supply is stressed and the country has usable agricultural land. */
/**
 * Settle shared non-food resources after every province has produced.
 *
 * Factory capacity is pooled nationally and scarce inputs are distributed in
 * proportion to each province's industrial workforce. This prevents province
 * iteration order from deciding which factories receive inputs, and prevents
 * multiple provinces from each spending the same national stock.
 *
 * Factories use opening stocks; raw materials produced this tick become
 * available to factories on the next economy tick.
 */
export function settleResources(
  eco: National,
  entries: readonly { economy: Economy; tradeBonus?: number }[],
  storageCap = FOOD_STORAGE_CAP,
): void {
  const cap = Math.max(FOOD_STORAGE_CAP, Number.isFinite(storageCap) ? storageCap : FOOD_STORAGE_CAP);
  const capacity = entries.map(({ economy }) => Math.max(0, economy.jobs.industry * 0.03));
  const totalCapacity = capacity.reduce((sum, value) => sum + value, 0);
  const availableInputs = Math.max(0, Math.min(eco.stock.timber, eco.stock.iron, eco.stock.coal));
  const goodsSpace = Math.max(0, cap - eco.stock.goods);
  const manufactured = Math.min(totalCapacity, availableInputs, goodsSpace);
  const allocation = totalCapacity > 0 ? manufactured / totalCapacity : 0;

  const output = empty(), used = empty();
  entries.forEach((entry, index) => {
    const made = capacity[index] * allocation;
    entry.economy.output.goods = made;
    entry.economy.used.timber = made;
    entry.economy.used.iron = made;
    entry.economy.used.coal = made;
    const bonus = Math.max(0, Math.min(0.75, Number.isFinite(entry.tradeBonus) ? entry.tradeBonus ?? 0 : 0));
    entry.economy.value += made * 3 * (1 + bonus);
    for (const key of GOODS) {
      output[key] += entry.economy.output[key];
      used[key] += entry.economy.used[key];
    }
  });

  // Food has its own reserve-aware national settlement in settleFood().
  for (const key of GOODS) {
    if (key === "food") continue;
    const net = output[key] - used[key];
    eco.flow[key] = net;
    eco.stock[key] = Math.max(0, Math.min(cap, eco.stock[key] + net));
  }
}

export function aiFocus(eco: National, canFarm = true): Focus {
  const foodDeficit = eco.flow.food < 0 && eco.stock.food < TUNING.agriculture.aiFoodReserveTarget;
  if (canFarm && (eco.fed < TUNING.agriculture.aiFoodStressThreshold || foodDeficit)) return "farms";
  if (Math.min(eco.stock.iron, eco.stock.coal) < 5) return "mines";
  return eco.stock.timber > 10 ? "industry" : "balanced";
}
