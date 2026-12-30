/** CPU time of renderer.render with canvas stubbed (no GPU). Usage: npx vite-node scripts/frame.ts */
import { Renderer } from "../src/render/renderer";
import { createWorld, tickWorld } from "../src/sim/world";

const ctx: unknown = new Proxy({} as Record<string, unknown>, { get: (t, k: string) => k in t ? t[k] : k === "createImageData" ? (a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4) }) : k === "getTransform" ? () => ({ a: 1 }) : k === "measureText" ? () => ({ width: 10 }) : () => ctx });
const canvas = () => ({ width: 1920, height: 1080, getContext: () => ctx });
Object.assign(globalThis, { document: { createElement: canvas }, Path2D: class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} quadraticCurveTo() {} } });
const w = createWorld({ seed: 11, playerName: "Bot", opponents: 20, minors: 30, startTile: 0, region: "procedural", width: 480, height: 270, difficulty: "standard" } as never);
for (let t = 0; t < 3000; t++) tickWorld(w);
const r = new Renderer(w, canvas() as never, "procedural", 11);
const town = w.admin.settlements[w.admin.settlements.length >> 1];
const tx = town.tile % 480, ty = Math.floor(town.tile / 480), ms: number[] = [];
for (let f = 0; f < 600; f++) {
  if (f % 6 === 0) tickWorld(w);
  const scale = Math.min(24, 2 + f / 10); // zoom in over 4s, then pan
  const cam = { x: tx - 960 / scale + Math.max(0, f - 300) / 20, y: ty - 540 / scale, scale };
  const a = performance.now(); r.render(cam as never); ms.push(performance.now() - a);
}
ms.shift();
const s = [...ms].sort((a, b) => a - b);
console.log(`frames p50 ${s[299].toFixed(1)} p95 ${s[570].toFixed(1)} p99 ${s[594].toFixed(1)} max ${s[598].toFixed(0)}ms, over16ms ${ms.filter((m) => m > 16).length}, settlements ${w.admin.settlements.length}`);
