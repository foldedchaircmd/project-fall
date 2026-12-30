/** Headless matches, one CSV each in runs/. Usage: npx vite-node scripts/balance.ts standard */
import { mkdirSync, writeFileSync } from "node:fs";
import { launchAttack } from "../src/sim/expansion";
import { troopCap } from "../src/sim/player";
import { createWorld, tickWorld } from "../src/sim/world";

const level = process.argv[process.argv.length - 1] as "standard";
mkdirSync("runs", { recursive: true });
for (const seed of [11, 22, 33, 44, 55]) {
  const w = createWorld({ seed, playerName: "Bot", opponents: 8, minors: 18, startTile: 0, region: "procedural", width: 480, height: 270, goldRush: true, difficulty: level });
  const me = w.players[0], rows = ["second,tiles,troops,attackers"];
  let peak = 0, mid = 0, piled = 0;
  for (let t = 1; t <= 6000; t++) {
    // Grab free land early, then only defend.
    if (t < 1800 && t % 50 === 0) { const a = launchAttack(me, 0.3, -1); if (a) w.attacks.push(a); }
    tickWorld(w);
    peak = Math.max(peak, me.tiles);
    if (t >= 1800 && me.alive) { mid++; if ((me.besieged ?? 0) >= 3) piled++; }
    if (t % 300 === 0) rows.push(`${t / 10},${me.tiles},${Math.round(me.troops)},${me.besieged ?? 0}`);
  }
  const kept = Math.round((100 * me.tiles) / peak);
  // Refill: a half-full army spends 40%.
  let n = 0;
  if (me.alive) {
    w.wars = []; w.attacks = [];
    const goal = troopCap(me, w.grid.unit) * 0.5;
    me.troops = goal * 0.6; me.committed = 0;
    while (me.troops < goal && n < 3000) { w.wars = []; tickWorld(w); n++; }
  }
  writeFileSync(`runs/${level}-${seed}.csv`, rows.join("\n"));
  console.log(`${level} ${seed} kept ${kept}% piled ${Math.round((100 * piled) / Math.max(1, mid))}% refill ${me.alive ? n / 10 : "-"}s`);
}
