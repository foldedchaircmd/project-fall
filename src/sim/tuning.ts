/** Every balance number for refill, defence, war pacing and difficulty. */
export const TUNING = {
  unrestFloor: 0.8, // slowest regen for an overextended empire
  reserveGrowthScale: 0.2, // 20% of OpenFront's diminishing-return growth curve per 0.1s tick
  aiRestThreshold: 0.08, // AI keeps making smaller expansion waves until its reserve is nearly spent
  aiResumeThreshold: 0.22, // resume before waiting for nearly half of a rapidly growing cap
  populationGrowthPerSecond: 0.003,
  growthFloor: 4, // units of 10,000: the least population base a growing town counts as
  incomePerPop: 0.3,
  crownRents: 1.5,
  openingPeaceTicks: 4800, // AI declares no wars in the first eight minutes // logistic annualised-style growth coefficient applied once per simulation second
  rally: 0.3, // extra refill per attacker
  enemyCost: 2.4,
  minorCost: 0.8,
  siegeCost: 0.2, // extra attack cost per additional attacker
  defenderShare: 0.3, // defender loses this share of what the attacker pays
  denseRef: 8, // troops per tile that count as normally held
  shockLoss: 0.15, // share of land lost within 30s that raises the shield
  shockTicks: 200,
  road: { dirt: 500, packed: 2500, paved: 8000 }, // wear; +carts*(1+development) each second
  agriculture: {
    // With workforce = population * 0.65 * 0.92, these shares yield
    // about 105% and 118% of consumption respectively at full transport reach.
    balancedFoodWorkforceShare: 0.39,
    foodPriorityWorkforceShare: 0.44,
    foodPriorityLandMultiplier: 1.35,
    foodReserveBufferSeconds: 120,
    foodStorageCap: 500,
    aiFoodReserveTarget: 120,
    aiFoodStressThreshold: 0.98,
  },
  difficulty: {
    relaxed: { limit: 2, warning: 200, eager: 0.12, wave: 240, send: 0.13 },
    standard: { limit: 3, warning: 170, eager: 0.3, wave: 180, send: 0.16 },
    brutal: { limit: 5, warning: 80, eager: 0.9, wave: 110, send: 0.24 },
  },
};
