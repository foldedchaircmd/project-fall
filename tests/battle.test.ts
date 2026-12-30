import { describe, expect, it } from "vitest";
import { battleRound, pursue, type Side } from "../src/sim/battle";
import { Terrain } from "../src/sim/grid";
import type { Regiment } from "../src/sim/military";
import { UNITS, type UnitType } from "../src/sim/units";

const side = (...types: UnitType[]): Side => ({ skill: 1, readiness: 1, defence: 1, regiments: types.map((type, id): Regiment => ({ id, type, name: type, men: UNITS[type].men, maxMen: UNITS[type].men, experience: 0, equipment: 1, morale: UNITS[type].morale, home: 0, country: 0 })) });
const fight = (a: Side, b: Side, t = Terrain.Land) => {
  for (let round = 1; round <= 600; round++) { const won = battleRound(a, b, t); if (won) return { won, round }; }
  throw new Error("battle never ended");
};
const men = (s: Side) => s.regiments.reduce((n, r) => n + r.men, 0);

describe("battle", () => {
  it("is deterministic", () => {
    const run = () => { const a = side("spear", "archer"), b = side("sword", "lightCav"); return [fight(a, b), a, b]; };
    expect(run()).toEqual(run());
  });
  it("takes game time and the larger army wins with losses on both sides", () => {
    const a = side("spear", "spear", "spear"), b = side("spear");
    const { won, round } = fight(a, b);
    expect(won).toBe("a");
    expect(round).toBeGreaterThan(10);
    expect(men(a)).toBeLessThan(900);
    expect(men(b)).toBeLessThan(300);
  });
  it("limits how many fight at once in the hills", () => {
    const open = side("spear"), hills = side("spear");
    battleRound(side("levy", "levy", "levy", "levy"), open, Terrain.Land);
    battleRound(side("levy", "levy", "levy", "levy"), hills, Terrain.Mountain);
    expect(men(hills)).toBeGreaterThan(men(open));
  });
  it("cuts the loser down in pursuit", () => {
    const a = side("lightCav", "spear"), b = side("levy");
    fight(a, b);
    const before = men(b);
    pursue(a, b, Terrain.Land);
    expect(men(b)).toBeLessThan(before);
  });
});
