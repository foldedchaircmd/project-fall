import { expect, it } from "vitest";
import { createWorld, tickWorld } from "../src/sim/world";
import { findPath } from "../src/sim/military";
import { Terrain } from "../src/sim/grid";

it("lets armies march between capitals that share a landmass", () => {
  let pairs = 0, reached = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const w = createWorld({ seed, playerName: "You", opponents: 5, width: 480, height: 270 });
    tickWorld(w);
    const { width, height, terrain, owner } = w.grid, n = width * height;
    for (let t = 0; t < n; t++) owner.set(t, -1); // terrain only: borders and wars are tested elsewhere
    const caps = w.players.flatMap((p) => w.admin.settlements.find((s) => s.country === p.id)?.tile ?? []);
    caps.forEach((a, i) => {
      const seen = new Uint8Array(n), open = [a];
      seen[a] = 1;
      while (open.length) {
        const c = open.pop()!, x = c % width;
        for (const d of [x > 0 ? c - 1 : -1, x < width - 1 ? c + 1 : -1, c - width, c + width])
          if (d >= 0 && d < n && !seen[d] && terrain.get(d) !== Terrain.Ocean) { seen[d] = 1; open.push(d); }
      }
      for (const b of caps.slice(i + 1)) if (seen[b]) { pairs++; if (findPath(w, 0, a, b)) reached++; }
    });
  }
  console.log(`reachable capital pairs: ${reached}/${pairs}`);
  expect(pairs).toBeGreaterThan(50);
  expect(reached / pairs).toBeGreaterThanOrEqual(0.9);
});
