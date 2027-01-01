/** Every military tuning value: unit roster, regional traditions and campaign numbers. */
export type UnitType = "levy" | "spear" | "archer" | "sword" | "lightCav" | "heavyCav";
/** Who serves: each town keeps a separate pool of military-age men per class. */
export type PopClass = "noble" | "citizen" | "commoner";
export const CLASSES: Record<PopClass, { name: string; share: number }> = {
  noble: { name: "Nobles", share: 0.04 }, citizen: { name: "Citizens", share: 0.31 }, commoner: { name: "Commoners", share: 0.65 },
};
export interface Unit {
  cls: PopClass; name: string; men: number; gold: number; timber: number; iron: number; seconds: number;
  /** Settlement rank: 0 camp, 1 village, 2 town or capital. */
  tier: number; development: number; horses?: boolean; mounted?: boolean; morale: number; quality: number;
}

export const UNITS: Record<UnitType, Unit> = {
  levy: { cls: "commoner", name: "Levy", men: 400, gold: 15, timber: 0, iron: 0, seconds: 10, tier: 0, development: 0, morale: 55, quality: 0.7 },
  spear: { cls: "citizen", name: "Spearmen", men: 300, gold: 25, timber: 3, iron: 0, seconds: 18, tier: 1, development: 0, morale: 70, quality: 1 },
  archer: { cls: "commoner", name: "Archers", men: 250, gold: 30, timber: 4, iron: 0, seconds: 20, tier: 1, development: 0, morale: 60, quality: 0.9 },
  sword: { cls: "citizen", name: "Swordsmen", men: 300, gold: 45, timber: 1, iron: 2, seconds: 28, tier: 2, development: 1, morale: 75, quality: 1.3 },
  lightCav: { cls: "citizen", name: "Light cavalry", men: 150, gold: 55, timber: 2, iron: 0, seconds: 30, tier: 2, development: 0, horses: true, mounted: true, morale: 65, quality: 1.4 },
  heavyCav: { cls: "noble", name: "Heavy cavalry", men: 120, gold: 100, timber: 2, iron: 5, seconds: 45, tier: 2, development: 3, horses: true, mounted: true, morale: 85, quality: 2.2 },
};

interface Tradition { lacks: UnitType[]; horsemen?: boolean; names: Partial<Record<UnitType, string>> }
const legion: Tradition = { lacks: [], names: { sword: "Legionaries", spear: "Auxiliaries" } };
const hellenic: Tradition = { lacks: [], names: { spear: "Hoplites", sword: "Thureophoroi" } };
const successor: Tradition = { lacks: [], names: { spear: "Phalangites", heavyCav: "Companions" } };
const iranian: Tradition = { lacks: ["sword"], horsemen: true, names: { heavyCav: "Cataphracts", lightCav: "Horse archers" } };
const steppe: Tradition = { lacks: ["sword"], horsemen: true, names: { lightCav: "Horse archers", heavyCav: "Armoured lancers" } };
const tribal: Tradition = { lacks: ["heavyCav"], names: { sword: "Warband", levy: "Tribesmen" } };

const each = (t: Tradition, names: string) => Object.fromEntries(names.split(",").map((n) => [n, t]));
export const TRADITIONS: Record<string, Tradition> = {
  default: { lacks: [], names: {} },
  ...each(legion, "Rome"),
  ...each(hellenic, "Athens,Sparta,Epirus,Syracuse,Massalia,Rhodes"),
  ...each(successor, "Macedon,Seleucids,Egypt,Pergamon,Pontus,Bithynia"),
  ...each(iranian, "Persis,Parthia,Media,Armenia"),
  ...each(steppe, "Xiongnu,Scythians,Sarmatians,Kushans,Sogdia,Bactria"),
  ...each(tribal, "Gaul,Germania,Britons,Caledonians,Belgae,Arverni,Cherusci,Suebi,Boii,Iberians,Lusitanians,Garamantes"),
};

export const MILITARY = {
  peoplePerPop: 10_000, // people in one unit of settlement population
  serveShare: 0.3, // most of a nation that may be under arms
  classService: 0.2, // share of each class fit to serve
  classRecovery: 480, // seconds for an empty pool to refill
  refillPerSecond: 15, // replacements one regiment can absorb at a friendly town
  refillCost: 0.5, // share of the recruiting price paid per replaced man
  queueLimit: 5,
  armyLimit: 3,
  pay: 0.00015, // gold per soldier in the field per second
  speed: 0.15, // cells per tick on open ground
  forcedSpeed: 1.8,
  roadCost: 0.6,
  terrainCost: [99, 1, 3.5, 1.6], // ocean, land, mountain, forest
  pathBudget: 50_000,
  pathColumns: 200,
  pathGreed: 1.2, // above roadCost: fewer cells searched, slightly less optimal routes
  townReach: 2, // cells
  transferReach: 4,
  contactReach: 3,
  ambushReach: 6,
  detectHidden: 2,
  campTicks: 200,
  campGold: 10,
  campTimber: 5,
  campDefence: 1.6,
  ambushTicks: 50,
  retreatTicks: 100,
  aiPeaceSize: 3,
  aiWarSize: 7,
  generals: ["Aulus", "Bardiya", "Cassander", "Dion", "Eumenes", "Gannicus", "Hanno", "Kleitos", "Lucan", "Mithran", "Nasir", "Orontes", "Segimer", "Tarkas", "Vercassus", "Xerxis",
    "Aemilius", "Artaxias", "Brennus", "Crixus", "Deiotarus", "Epiphanes", "Fritigern",
    "Gaius", "Hasdrubal", "Indutiomarus", "Juba", "Kanishka", "Lysimachus", "Mardonius",
    "Nicomedes", "Orodes", "Ptolemy", "Quintus", "Radamistus", "Seleucus", "Tigranes",
    "Ulfilas", "Viriathus", "Xerxes", "Zenobia", "Ariobarzanes", "Bahram", "Chosroes",
    "Darius", "Eucratides", "Pharnaces", "Sapor", "Tiridates"],
};
