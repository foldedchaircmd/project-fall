import { expect, test } from "vitest";
import { fromIso } from "../src/render/iso";
import { foundSettlement } from "../src/sim/admin";
import { clearLine, Terrain } from "../src/sim/grid";
import { findPath } from "../src/sim/military";
import { buildable, tickTowns } from "../src/sim/towns";
import { createWorld, type World } from "../src/sim/world";

const W = 400, H = 120, at = (x: number, y = 60) => y * W + x;

/** Flat, dry, all owned by the player. */
function flat() {
  const w = createWorld({ seed: 3, playerName: "You", opponents: 1, width: W, height: H });
  w.base.terrain.fill(Terrain.Land); w.grid.terrain.fill(Terrain.Land);
  for (let y = 5; y < H - 5; y++) for (let x = 5; x < W - 5; x++) w.grid.owner.set(at(x, y), 0);
  w.admin.settlements.length = w.admin.provinces.length = w.admin.towns.length = w.admin.roads.length = 0;
  w.admin.countries[0].capital = null; w.admin.countries[0].treasury = 100_000;
  w.admin.rivers = []; w.admin.wet = new Set();
  return w;
}
const wall = (set: (t: number) => void, x: number) => { for (let y = 0; y < H; y++) set(at(x, y)); };
const run = (w: World, ticks: number) => { for (let i = 0; i < ticks; i++, w.tick++) tickTowns(w); };
/** Every tile an army touches walking the route. */
function walked(from: number, path: number[]) {
  const tiles: number[] = [];
  path.reduce((a, b) => { clearLine(W, a, b, (t) => { tiles.push(t); return true; }); return b; }, from);
  return tiles;
}

test("a mountain ridge blocks the march; a pass lets it through", () => {
  const w = flat();
  wall((t) => w.grid.terrain.set(t, Terrain.Mountain), 200);
  expect(findPath(w, 0, at(100), at(300))).toBeNull();
  for (let y = 90; y < 100; y++) w.grid.terrain.set(at(200, y), Terrain.Land);
  const path = findPath(w, 0, at(100), at(300))!;
  expect(walked(at(100), path).filter((t) => w.grid.terrain.get(t) === Terrain.Mountain)).toEqual([]);
});

test("a river blocks the march until a finished road bridges it, and only there", () => {
  const w = flat();
  wall((t) => w.admin.wet!.add(t), 200);
  expect(findPath(w, 0, at(100), at(300))).toBeNull();
  const road = { from: 0, to: 0, path: [at(196, 30), at(204, 30)], done: 0, finished: false, open: true, wear: 0, level: 0 };
  w.admin.roads[0] = road;
  expect(findPath(w, 0, at(100), at(300))).toBeNull();
  road.finished = true;
  const path = findPath(w, 0, at(100), at(300))!;
  expect(walked(at(100), path).filter((t) => w.admin.wet!.has(t))).toEqual([at(200, 30)]);
});

test("towns refuse river and border sites", () => {
  const w = flat();
  wall((t) => w.admin.wet!.add(t), 101);
  expect(foundSettlement(w, 0, at(100))).toMatch(/river/);
  w.grid.owner.set(at(61), 1);
  expect(foundSettlement(w, 0, at(60))).toMatch(/border/);
});

test("a town grows only on its own dry, level side of a border, river and ridge", () => {
  const w = flat();
  expect(foundSettlement(w, 0, at(100))).toBeNull();
  for (let y = 0; y < H; y++) for (let x = 108; x < W; x++) w.grid.owner.set(at(x, y), 1);
  wall((t) => w.admin.wet!.add(t), 92);
  for (let x = 0; x < W; x++) w.grid.terrain.set(at(x, 53), Terrain.Mountain);
  w.admin.settlements[0].population = 60;
  run(w, 3000);
  const town = w.admin.towns[0];
  expect(town.buildings.length).toBeGreaterThan(5);
  // Buildings are stored in projected units: check the tile each one is drawn on.
  for (const b of town.buildings) { const p = fromIso(b.x, b.y); expect(buildable(w, 0, 100.5 + p.x, 60.5 + p.y, 0, 0), `${b.kind} at ${b.x},${b.y}`).toBe(true); }
  for (const f of town.fields) expect(buildable(w, 0, 100 + f.x + 1.3, 60 + f.y + 0.8, 1.3, 0.8)).toBe(true);
});

test("no house is drawn over a nearby river or border", () => {
  const w = flat();
  expect(foundSettlement(w, 0, at(100))).toBeNull();
  for (let y = 0; y < H; y++) for (let x = 104; x < W; x++) w.grid.owner.set(at(x, y), 1);
  wall((t) => w.admin.wet!.add(t), 96);
  w.admin.settlements[0].population = 60;
  run(w, 3000);
  const houses = w.admin.towns[0].buildings.filter((b) => b.kind !== "hall");
  expect(houses.length).toBeGreaterThan(0);
  for (const b of houses) for (const [x, y] of [[0, 0], [-1, 0], [1, 0], [0, -0.8], [0, 0.8]]) {
    const p = fromIso(b.x + x, b.y + y);
    expect(buildable(w, 0, 100.5 + p.x, 60.5 + p.y, 0, 0), `${b.kind} at ${b.x},${b.y}`).toBe(true);
  }
});
