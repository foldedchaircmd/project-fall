/** Headless tick cost, 20 majors + 30 minors. Usage: npx vite-node scripts/perf.ts */
import { createWorld, tickWorld } from "../src/sim/world";

const w = createWorld({ seed: 11, playerName: "Bot", opponents: 20, minors: 30, startTile: 0, region: "procedural", width: 480, height: 270, goldRush: true, difficulty: "standard" });
const ms: number[] = [];
for (let t = 0; t < 3000; t++) { const a = performance.now(); tickWorld(w); ms.push(performance.now() - a); }
const sorted = [...ms].sort((a, b) => a - b);
console.log(`avg ${(ms.reduce((a, b) => a + b) / ms.length).toFixed(2)}ms p95 ${sorted[2850].toFixed(2)}ms max ${sorted[2999].toFixed(1)}ms nations ${w.players.filter((p) => p.alive).length}/${w.players.length} minorTiles ${w.players.filter((p) => p.minor).reduce((s, p) => s + p.tiles, 0)}`);
console.log("state", w.players.map((p) => p.tiles).join(), "buildings", w.admin.towns.reduce((s, t) => s + (t?.buildings.length ?? 0) + (t?.fields.length ?? 0), 0));
