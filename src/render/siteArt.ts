/** Original pixel art for resource sites, on a 12 by 12 grid. */
import type { World } from "../sim/world";

type Block = [string, number, number, number, number];
const horse = (x: number, y: number): Block[] => [["#6b4326", x, y + 2, 5, 2], ["#6b4326", x + 4, y, 2, 3], ["#2e1d10", x + 4, y, 1, 2], ["#2e1d10", x, y + 4, 1, 2], ["#2e1d10", x + 4, y + 4, 1, 2]];
const ART: Record<string, Block[]> = {
  gold: [["#6e5535", 1, 7, 10, 4], ["#8b6d43", 3, 4, 6, 3], ["#2b2015", 5, 8, 3, 3], ["#ffd23f", 3, 6, 2, 1], ["#ffd23f", 8, 8, 2, 2], ["#ffe98a", 5, 3, 2, 1]],
  salt: [["#b9a98c", 0, 3, 12, 9], ["#f7f6f0", 1, 4, 4, 3], ["#e3edf0", 7, 4, 4, 3], ["#e3edf0", 1, 8, 4, 3], ["#f7f6f0", 7, 8, 4, 3], ["#ffffff", 5, 1, 2, 2]],
  horses: [["#7d9c46", 0, 9, 12, 3], ...horse(0, 3), ...horse(6, 5)],
  marble: [["#bdb8ae", 0, 8, 12, 4], ["#d9d5cc", 2, 5, 9, 3], ["#f2efe8", 5, 2, 6, 3], ["#8f8a80", 0, 11, 12, 1], ["#ffffff", 1, 6, 2, 2]],
  ruin: [["#cfc6b0", 2, 3, 2, 8], ["#cfc6b0", 8, 6, 2, 5], ["#e6dfcc", 1, 2, 4, 1], ["#a89f8a", 0, 11, 12, 1], ["#a89f8a", 5, 9, 2, 2]],
  village: [["#d8b98a", 1, 7, 4, 4], ["#8c4b32", 0, 5, 6, 2], ["#d8b98a", 7, 6, 4, 4], ["#8c4b32", 6, 4, 6, 2], ["#4d3a24", 2, 9, 1, 2], ["#4d3a24", 8, 8, 1, 2]],
};

export function drawSites(ctx: CanvasRenderingContext2D, w: World, X: (v: number) => number, Y: (v: number) => number, s: number): void {
  // Fronts: the attacker's colour with crossed swords where fighting is.
  for (const a of w.attacks) {
    if (a.targetId < 0 || a.front === undefined || a.finished) continue;
    const fx = X((a.front % w.grid.width) + 0.5), fy = Y(Math.floor(a.front / w.grid.width) + 0.5), r = Math.max(8, s * 1.2) * (1 + ((w.tick >> 2) & 1) * 0.15);
    ctx.fillStyle = w.players[a.attackerId].color; ctx.beginPath(); ctx.arc(fx, fy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath();
    for (const d of [-1, 1]) { ctx.moveTo(fx - d * r * 0.6, fy - r * 0.6); ctx.lineTo(fx + d * r * 0.6, fy + r * 0.6); }
    ctx.stroke();
  }
  const size = Math.max(14, s * 3), u = size / 12, { width, height } = ctx.canvas;
  for (const site of w.admin.sites ?? []) {
    const x = X((site.tile % w.grid.width) + 0.5) - size / 2, y = Y(Math.floor(site.tile / w.grid.width) + 0.5) - size / 2;
    if (x < -size || y < -size || x > width || y > height) continue;
    for (const [color, bx, by, bw, bh] of ART[site.kind]) { ctx.fillStyle = color; ctx.fillRect(x + bx * u, y + by * u, bw * u + 0.5, bh * u + 0.5); }
    if (site.kind === "gold" && (w.tick >> 3) % 3 === 0) { ctx.fillStyle = "#fff"; ctx.fillRect(x + 8 * u, y + 7 * u, u, 3 * u); ctx.fillRect(x + 7 * u, y + 8 * u, 3 * u, u); }
  }
}
