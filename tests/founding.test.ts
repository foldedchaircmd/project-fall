import { expect, test } from "vitest";
import { cityCost, foundSettlement, tickAdmin } from "../src/sim/admin";
import { Terrain } from "../src/sim/grid";
import { tickSites } from "../src/sim/sites";
import { createWorld } from "../src/sim/world";

function setup() {
  const w = createWorld({ seed: 7, playerName: "You", opponents: 2, width: 800, height: 200 });
  w.grid.terrain.fill(Terrain.Land);
  for (let y = 20; y < 180; y++) for (let x = 20; x < 760; x++) w.grid.owner.set(y * 800 + x, 0);
  const at = (x: number) => 100 * 800 + x, c = w.admin.countries[0];
  c.treasury = 100_000;
  expect(foundSettlement(w, 0, at(60))).toBeNull(); // capital
  return { w, at, c, owned: () => w.admin.settlements.filter((s) => s.country === 0).length };
}

test("paid towns cost 750 * n^2 and count once each; the capital does not count", () => {
  const { w, at, c } = setup();
  expect(c.paidTownFoundingCount ?? 0).toBe(0);
  [750, 3000, 6750, 12000, 18750].forEach((price, i) => {
    expect(cityCost(w, 0)).toBe(price);
    const before = c.treasury;
    expect(foundSettlement(w, 0, at(140 + i * 100))).toBeNull();
    expect(before - c.treasury).toBe(price);
    expect(c.paidTownFoundingCount).toBe(i + 1);
  });
});

test("failed foundings do not count, and marble still takes 25% off", () => {
  const { w, at, c } = setup();
  expect(foundSettlement(w, 0, at(61))).toMatch(/close/);
  c.treasury = 749;
  expect(foundSettlement(w, 0, at(200))).toMatch(/costs 750/);
  expect(c.paidTownFoundingCount ?? 0).toBe(0);
  w.admin.sites = [{ kind: "marble", tile: at(400), owner: 0 }];
  expect(cityCost(w, 0)).toBe(563);
});

test("free villages join and are owned without raising the price", () => {
  const { w, at, c, owned } = setup();
  w.admin.capitalPrice = 180; // sites only run in gold rush
  w.admin.sites = [{ kind: "village", tile: at(300), owner: -1 }];
  c.treasury = 0;
  const before = owned(); // may include a rival town inside the claimed land
  tickSites(w);
  expect(owned()).toBe(before + 1);
  expect(w.admin.settlements[w.admin.settlements.length - 1].population).toBeGreaterThan(0);
  expect(c.treasury).toBe(30); // the village tribute only
  expect(c.paidTownFoundingCount ?? 0).toBe(0);
  expect(cityCost(w, 0)).toBe(750);
});

test("captures change ownership but neither side's paid count; rivals pay the same curve", () => {
  const { w, at, c } = setup();
  expect(foundSettlement(w, 0, at(300))).toBeNull();
  for (let y = 80; y < 120; y++) for (let x = 280; x < 320; x++) w.grid.owner.set(y * 800 + x, 1);
  tickAdmin(w);
  const town = w.admin.settlements.find((s) => s.tile === at(300))!, rival = w.admin.countries[1];
  expect(town.country).toBe(1);
  expect(c.paidTownFoundingCount).toBe(1); // losing it keeps the history
  expect(cityCost(w, 0)).toBe(3000);
  expect(rival.paidTownFoundingCount ?? 0).toBe(0);
  if (rival.capital !== null) expect(cityCost(w, 1)).toBe(750);
});
