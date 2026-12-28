/** Troop recovery, growth and terrain cost. Usage: npx vite-node scripts/regen.ts */
import { TerrainArt } from "../src/render/terrainArt";
import { launchAttack } from "../src/sim/expansion";
import { tickEconomy, troopCap } from "../src/sim/player";
import { createWorld, tickWorld } from "../src/sim/world";

for (const seed of [11, 22, 33]) {
  const w = createWorld({ seed, playerName: "Bot", opponents: 8, minors: 18, startTile: 0, region: "procedural", width: 480, height: 270, goldRush: true, difficulty: "standard" });
  const me = w.players[0], out: string[] = [];
  for (let t = 1; t <= 1800; t++) {
    if (t % 50 === 0) { const a = launchAttack(me, 0.3, -1); if (a) w.attacks.push(a); }
    tickWorld(w);
    if (t === 300 || t === 600 || t === 1800) out.push(`${t / 10}s ${Math.round(me.troops)}/${Math.round(troopCap(me, w.grid.unit))}`);
  }
  console.log(seed, out.join(" "));
}
for (const cap of [10_000, 150_000]) {
  const p = { tiles: 1000, troops: 0, committed: 0, capBonus: 0 } as never as Parameters<typeof tickEconomy>[0];
  const config = createWorld({ seed: 1, playerName: "a", opponents: 1, startTile: 0, region: "procedural", width: 96, height: 54 } as never).config;
  const rate = (f: number) => { p.troops = cap * f; return Math.round(10 * tickEconomy(p, config, cap)); };
  const back = (spent: number) => { p.troops = cap * 0.5 * (1 - spent); let n = 0; while (p.troops < cap * 0.5 - 1 && n < 9999) { tickEconomy(p, config, cap); n++; } return n / 10; };
  console.log(`cap ${cap}: /s at 1%,25%,50%,80% = ${[0.01, 0.25, 0.5, 0.8].map(rate)} | refill s after 25/40/60% = ${[0.25, 0.4, 0.6].map(back)}`);
}
// Terrain work in the first frame after zooming in (canvas calls stubbed).
const ctx: never = new Proxy({}, { get: (_, k) => k === "createImageData" ? (a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4) }) : k === "getTransform" ? () => ({ a: 1 }) : () => {}, set: () => true }) as never;

(globalThis as never as { document: unknown }).document = { createElement: () => ({ getContext: () => ctx }) };
const w = createWorld({ seed: 11, playerName: "Bot", opponents: 8, startTile: 0, region: "procedural", width: 480, height: 270 } as never);
const art = new TerrainArt(w.base, "procedural" as never, 11), f = w.grid.width / w.base.width;
const frame = () => { const a = performance.now(); art.draw(ctx, { x: 100 / f, y: 60 / f, scale: 24 * f }, 1920, 1080); return performance.now() - a; };
const first = frame(), rest = Array.from({ length: 60 }, frame);
console.log(`zoom-in terrain: first frame ${first.toFixed(0)}ms, worst of next 60 ${Math.max(...rest).toFixed(0)}ms`);
