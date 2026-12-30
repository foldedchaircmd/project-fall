/** How far territory reaches from spawn after a click far north. */
import { launchAttack, tickAttack } from "../src/sim/expansion";
import { createWorld } from "../src/sim/world";
for (const seed of [11, 22, 33]) {
  const w = createWorld({ seed, playerName: "a", opponents: 1, startTile: 0, region: "procedural", width: 480, height: 270 } as never);
  const me = w.players[0], W = 480, own = () => { const out: [number, number][] = []; for (let i = 0; i < W * 270; i++) if (w.grid.owner.get(i) === 0) out.push([i % W, Math.floor(i / W)]); return out; };
  const start = own(), cx = start.reduce((s, p) => s + p[0], 0) / start.length, cy = start.reduce((s, p) => s + p[1], 0) / start.length;
  me.troops = 1e6;
  const a = launchAttack(me, 1, -1, Math.floor(cx))!;
  while (!a.finished && me.tiles < 3000) { tickAttack(w.grid, w.players, a); me.tiles = w.grid.owner.counts[0]; }
  const t = own(), x = t.map((p) => p[0] - cx), y = t.map((p) => p[1] - cy), r = Math.max(...t.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
  console.log(seed, `N ${Math.round(-Math.min(...y))} S ${Math.round(Math.max(...y))} W ${Math.round(-Math.min(...x))} E ${Math.round(Math.max(...x))} fill-of-circle ${Math.round((100 * t.length) / (Math.PI * r * r))}%`);
}
