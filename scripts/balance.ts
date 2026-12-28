/** Headless AI-only matches. Run: npx vite-node scripts/balance.ts */
import { launchAttack } from "../src/sim/expansion";
import { createWorld, tickWorld } from "../src/sim/world";

const level = (process.argv[process.argv.length - 1] as "standard");
for (const seed of [11, 22, 33]) {
  const w = createWorld({ seed, playerName: "Bot", opponents: 8, minors: 18, startTile: 0, region: "procedural", width: 480, height: 270, goldRush: true, difficulty: level });
  let peak = 0, mid = 0, dogpiled = 0, died = 0;
  const me = w.players[0];
  let capital = 0;
  const founded = new Map<number, number>();
  const out: string[] = [];
  for (let t = 1; t <= 6000; t++) {
    // The human grabs free land early, then only defends.
    if (t < 1800 && t % 50 === 0) { const a = launchAttack(me, 0.3, -1); if (a) w.attacks.push(a); }
    tickWorld(w);
    peak = Math.max(peak, me.tiles);
    if (!me.alive && !died) died = t / 10;
    if (t >= 1800 && me.alive) { mid++; if ((me.besieged ?? 0) >= 3) dogpiled++; }
    w.admin.countries.forEach((c, i) => { if (c.capital !== null && !founded.has(i)) founded.set(i, t / 10); });
    capital = [...founded.values()][0] ?? 0;
    if (t === 600 || t === 1800 || t === 6000) {
      const tiles = w.players.map((p) => p.tiles), pct = (n: number) => Math.round((100 * n) / w.landTiles);
      out.push(`${t / 600}min claimed ${pct(tiles.reduce((a, b) => a + b, 0))}% top ${pct(Math.max(...tiles))}% alive ${w.players.filter((p) => p.alive).length}`);
    }
  }
  console.log(`${level} seed ${seed} | human ${died ? `died ${died}s` : "alive"}, kept ${Math.round((100 * me.tiles) / peak)}% of peak, 3+ attackers ${Math.round((100 * dogpiled) / Math.max(1, mid))}% | first capital ${capital}s, median ${[...founded.values()][founded.size >> 1]}s | ${out.join(" | ")} | ${w.phase}`);
}

// Refill after spending 40% of the army.
const r = createWorld({ seed: 11, playerName: "Bot", opponents: 8, minors: 18, startTile: 0, region: "procedural", width: 480, height: 270, goldRush: true });
for (let t = 0; t < 900; t++) { if (t % 50 === 0) { const a = launchAttack(r.players[0], 0.3, -1); if (a) r.attacks.push(a); } tickWorld(r); }
r.attacks = r.attacks.filter((a) => a.attackerId !== 0);
const full = r.players[0].troops + r.players[0].committed;
r.players[0].troops = full * 0.6; r.players[0].committed = 0;
let n = 0;
while (r.players[0].troops < full && n < 3000) { tickWorld(r); n++; }
console.log(`refill after 40%: ${n / 10}s`);
