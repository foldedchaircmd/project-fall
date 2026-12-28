/** Provincial workforce and production. Aggregate only: one pass per province per economy tick. */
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
export interface National { stock: Stock; flow: Stock; focus: Focus; fed: number }

const empty = (): Stock => ({ food: 0, timber: 0, iron: 0, coal: 0, goods: 0 });
export const national = (): National => ({ stock: { ...empty(), food: 40, timber: 30 }, flow: empty(), focus: "balanced", fed: 1 });

/** Fixed geology from the seat's location: how rich the hills are in iron (the rest leans to coal). */
export const ironShare = (seatTile: number) => (((seatTile * 2654435761) >>> 0) % 100) / 100;

/** Thousands of thousand-worker units: thousands of people in, goods per second out. */
export function produce(p: Province, state: Country, seatTile: number, distance: number, towns = 1): Economy {
  const eco = state.eco, stock = eco.stock, n = Math.max(1, p.cells);
  const workforce = p.population * 0.65 * 0.92; // working age, then participation
  const iron = ironShare(seatTile);
  const reserve = Math.max(0, p.mountain * 25 - (p.mined ?? 0));
  const boost = (s: Sector) => (eco.focus === s ? 1.35 : 1);
  const limit: Record<Sector, number> = {
    services: workforce * (0.12 + 0.01 * p.development),
    farms: ((p.lowland + p.coast * 0.5 + p.forest * 0.25) / n) * (20 + p.development * 6) * Math.max(1, towns) * boost("farms") // each town works its own farmland
     ,
    forestry: (p.forest / n) * (4 + p.development * 2),
    mines: reserve > 0 && p.development > 0 ? (p.mountain / n) * p.development * 8 * boost("mines") : 0,
    industry: Math.max(0, p.development - 1) * 3 * boost("industry"),
  };
  const jobs = { farms: 0, forestry: 0, mines: 0, industry: 0, services: 0 };
  let free = workforce;
  const hire = (s: Sector, most = limit[s]) => { const x = Math.min(free, most, limit[s] - jobs[s]); jobs[s] += x; free -= x; };
  hire("services");
  hire("farms", p.population * 0.3); // feed the province first
  if (eco.focus !== "balanced") hire(eco.focus);
  for (const s of ["forestry", "mines", "industry", "farms"] as const) hire(s);

  const reach = Math.min(1, (1 + p.development * 0.05) / (1 + distance * 0.5)); // transport losses
  const output = empty(), used = empty();
  output.food = jobs.farms * 0.09 * reach;
  output.timber = jobs.forestry * 0.06 * reach;
  const dug = Math.min(reserve, jobs.mines * 0.05);
  p.mined = (p.mined ?? 0) + dug;
  output.iron = dug * iron * reach;
  output.coal = dug * (1 - iron) * reach;
  // A factory only makes what its inputs allow.
  const made = Math.min(jobs.industry * 0.03, stock.timber, stock.iron, stock.coal);
  used.timber = used.iron = used.coal = made;
  used.food = p.population * 0.02;
  output.goods = made;
  for (const k of GOODS) {
    const next = Math.min(500, Math.max(0, stock[k] + output[k] - used[k])); // storage is finite
    eco.flow[k] += output[k] - used[k];
    stock[k] = next;
  }
  const value = output.food * 0.2 + output.timber * 0.4 + (output.iron + output.coal) * 0.6 + made * 3;
  return (p.eco = { workforce, jobs, unemployed: free, output, used, value, reserve: reserve - dug });
}

export function aiFocus(eco: National): Focus {
  if (eco.stock.food < 20) return "farms";
  if (Math.min(eco.stock.iron, eco.stock.coal) < 5) return "mines";
  return eco.stock.timber > 10 ? "industry" : "balanced";
}
