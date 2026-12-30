/** City walls around the built-up area: stone, mudbrick or palisade, open where streets leave. */
import { along } from "../sim/layout";
import { Terrain } from "../sim/grid";
import type { Built, Town } from "../sim/towns";
import type { World } from "../sim/world";

const LOOK = { classical: ["#c9bd9c", "#918566"], eastern: ["#d3a86a", "#96703f"], timber: ["#94693c", "#5c3f22"] } as const;

export function drawWalls(g: CanvasRenderingContext2D, w: World, id: number, town: Town, done: Built[], X: (x: number) => number, Y: (y: number) => number, PX: number, front: boolean): void {
  if (!done.length) return;
  const s = w.admin.settlements[id], cx = (s.tile % w.grid.width) + 0.5, cy = Math.floor(s.tile / w.grid.width) + 0.5;
  const l = Math.min(...done.map((b) => b.x)) - 2.2, r = Math.max(...done.map((b) => b.x)) + 2.2, t = Math.min(...done.map((b) => b.y)) - 2.4, b = Math.max(...done.map((q) => q.y)) + 2.2, k = 2;
  const ring: [number, number][] = front ? [[l, b - k], [l + k, b], [r - k, b], [r, b - k]] : [[l, b - k], [l, t + k], [l + k, t], [r - k, t], [r, t + k], [r, b - k]];
  const road = town.streets.flatMap((q) => along(q, 0.25));
  const [lit, dark] = LOOK[done[0].style ?? "classical"], stake = done[0].style === "timber";
  const post = (x: number, y: number, wide: number, high: number) => {
    g.fillStyle = dark; g.fillRect(X(x) - wide / 2, Y(y) - high, wide, high);
    g.fillStyle = lit; g.fillRect(X(x) - wide / 2, Y(y) - high, wide * 0.6, high - 2);
    if (stake) { g.beginPath(); g.moveTo(X(x) - wide / 2, Y(y) - high); g.lineTo(X(x), Y(y) - high - 5); g.lineTo(X(x) + wide / 2, Y(y) - high); g.fill(); }
    else if (wide > 12) { g.fillStyle = dark; for (let i = -wide / 2; i < wide / 2; i += 7) g.fillRect(X(x) + i, Y(y) - high - 4, 4, 4); }
  };
  let gap = false, n = 0;
  for (const [x, y] of along(ring, 5 / PX)) {
    const tile = Math.floor(cy + y) * w.grid.width + Math.floor(cx + x);
    if (w.grid.terrain.get(tile) === Terrain.Ocean || w.admin.wet?.has(tile)) continue;
    const gate = road.some(([u, v]) => Math.hypot(u - x, v - y) < 0.45);
    if (gate !== gap) post(x, y, 18, 30);
    else if (!gate) post(x, y, stake ? 5 : 8, stake ? 16 : 14 + (n % 3 ? 0 : 3));
    gap = gate; n++;
  }
  for (const [x, y] of ring.slice(1, -1)) post(x, y, 22, 32);
}
