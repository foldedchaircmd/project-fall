import { expect, test } from "vitest";
import { cityCost, foundSettlement } from "../src/sim/admin";
import { findSite } from "../src/sim/aiAdmin";
import { gold } from "../src/sim/ledger";
import { crowded } from "../src/sim/towns";
import { createWorld, tickWorld } from "../src/sim/world";

const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);

test("food and gold over 10 minutes, three seeds, gold rush (towns=0) and standard mode with 1-3 towns", () => {
  for (const towns of [0, 1, 2, 3]) for (const seed of [11, 23, 47]) {
    const w = createWorld({ seed, playerName: "You", opponents: 5, width: 1000, height: 500, goldRush: towns === 0 });
    const a = w.admin, start = a.countries.map((c) => c.treasury - sum(Object.values(c.ledger ?? {})));
    const count = (id: number) => a.settlements.filter((s) => s.country === id).length;
    let starving = 0, samples = 0;
    for (let i = 1; i <= 6000; i++) {
      tickWorld(w);
      const rivals = w.players.filter((p) => p.isAI && p.alive);
      if (i === (towns ? 600 : 1500)) for (const p of rivals) while (a.countries[p.id].capital !== null && count(p.id) < towns) {
        const c = a.countries[p.id], cost = cityCost(w, p.id), site = findSite(w, p.id);
        gold(c, "test grant", cost);
        if (site === null || crowded(w, site) || foundSettlement(w, p.id, site) !== null) { gold(c, "test grant", -cost); break; }
      }
      if (i % 100 === 0 && i > (towns ? 600 : 1500)) for (const p of rivals) { samples++; if (a.countries[p.id].eco.stock.food <= 0) starving++; }
    }
    const rivals = w.players.filter((p) => p.isAI && p.alive), flows: Record<string, number> = {};
    a.countries.forEach((c, id) => expect(c.treasury - sum(Object.values(c.ledger ?? {}))).toBeCloseTo(start[id], 3));
    for (const p of rivals) for (const [k, v] of Object.entries(a.countries[p.id].ledger ?? {})) flows[k] = (flows[k] ?? 0) + v / rivals.length / 10;
    const mean = (f: (id: number) => number) => Math.round(sum(rivals.map((p) => f(p.id))) / rivals.length);
    console.log(`towns=${towns} seed=${seed} got=${(sum(rivals.map((p) => count(p.id))) / rivals.length).toFixed(1)} food=${mean((i) => a.countries[i].eco.stock.food)} starving=${Math.round((100 * starving) / samples)}% gold=${mean((i) => a.countries[i].treasury)} /min ${Object.entries(flows).map(([k, v]) => `${k}:${Math.round(v)}`).join(" ")}`);
  }
}, 180000);
