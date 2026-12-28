/** Headless AI-only matches. Run: npx vite-node scripts/balance.ts */
import { createAIState } from "../src/sim/ai";
import { createWorld, tickWorld } from "../src/sim/world";

for (const seed of [11, 22, 33]) {
  const w = createWorld({ seed, playerName: "Bot", opponents: 8, minors: 18, startTile: 0, region: "procedural", width: 480, height: 270, goldRush: true });
  w.players[0].isAI = true;
  w.aiStates.set(0, createAIState(0.6));
  let capital = 0;
  const founded = new Map<number, number>();
  const out: string[] = [];
  for (let t = 1; t <= 6000; t++) {
    tickWorld(w);
    w.admin.countries.forEach((c, i) => { if (c.capital !== null && !founded.has(i)) founded.set(i, t / 10); });
    capital = [...founded.values()][0] ?? 0;
    if (t === 600 || t === 1800 || t === 6000) {
      const tiles = w.players.map((p) => p.tiles), pct = (n: number) => Math.round((100 * n) / w.landTiles);
      out.push(`${t / 600}min claimed ${pct(tiles.reduce((a, b) => a + b, 0))}% top ${pct(Math.max(...tiles))}% alive ${w.players.filter((p) => p.alive).length}`);
    }
  }
  console.log(`seed ${seed} | first capital ${capital}s, median ${[...founded.values()][founded.size >> 1]}s | ${out.join(" | ")} | ${w.phase}`);
}
