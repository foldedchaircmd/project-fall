/** The zoomed-out political map: soft solid colours, curved names, stars and towns. */
import type { World } from "../sim/world";

type Cam = { x: number; y: number; scale: number };
/** 0 when zoomed in (terrain), 1 when far out (parchment). */
export const farness = (s: number) => Math.max(0, Math.min(1, (4.5 - s) / 2));

let sheet: HTMLCanvasElement | undefined, painted = 0, world: World | undefined;
let names: { id: number; x: number; y: number; angle: number; length: number; size: number }[] = [];

function repaint(w: World): void {
  const { owner, terrain, width, height } = w.grid;
  sheet ??= document.createElement("canvas");
  sheet.width = width; sheet.height = height;
  const ctx = sheet.getContext("2d")!, img = ctx.createImageData(width, height);
  const rgb = w.players.map((p) => [1, 3, 5].map((i) => parseInt(p.color.slice(i, i + 2), 16)));
  const sum = w.players.map(() => [0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < width * height; i++) {
    const o = owner.get(i), x = i % width, y = Math.floor(i / width);
    const color = terrain.get(i) === 0 ? [150, 166, 148] : o < 0 ? [214, 196, 154] : rgb[o].map((v, k) => v * 0.62 + [214, 196, 154][k] * 0.38);
    img.data.set([color[0], color[1], color[2], 255], i * 4);
    if (o >= 0) [1, x, y, x * x, y * y, x * y].forEach((v, k) => (sum[o][k] += v));
  }
  ctx.putImageData(img, 0, 0);
  names = sum.flatMap(([n, sx, sy, sxx, syy, sxy], id) => {
    if (!n) return [];
    const x = sx / n, y = sy / n, a = sxx / n - x * x, b = syy / n - y * y, c = sxy / n - x * y;
    const length = Math.sqrt((a + b) / 2 + Math.hypot((a - b) / 2, c)) * 2.8;
    return [{ id, x, y, angle: Math.max(-1.1, Math.min(1.1, Math.atan2(2 * c, a - b) / 2)), length, size: Math.sqrt(n) }];
  });
}

export function drawParchment(ctx: CanvasRenderingContext2D, w: World, cam: Cam): void {
  if (world !== w || performance.now() - painted > (farness(cam.scale) ? 600 : 3000)) { world = w; painted = performance.now(); repaint(w); }
  const far = farness(cam.scale);
  if (!far) return;
  ctx.save();
  ctx.globalAlpha = far; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sheet!, -cam.x * cam.scale, -cam.y * cam.scale, w.grid.width * cam.scale, w.grid.height * cam.scale);
  ctx.restore();
}

export function drawLabels(ctx: CanvasRenderingContext2D, w: World, cam: Cam): void {
  const s = cam.scale, far = farness(s), X = (v: number) => (v - cam.x) * s, Y = (v: number) => (v - cam.y) * s;
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#1d150c";
  ctx.globalAlpha = 0.5 + 0.45 * far;
  for (const n of names) {
    const text = w.players[n.id].name.toUpperCase();
    const size = Math.min(56, (n.length * s * 1.3) / text.length, n.size * s * 0.3);
    if (size < 8) continue;
    ctx.font = `600 ${size}px Cinzel, Georgia, serif`;
    const span = Math.min(n.length * s * 0.85, text.length * size * 0.9);
    ctx.save(); ctx.translate(X(n.x), Y(n.y)); ctx.rotate(n.angle);
    [...text].forEach((letter, i) => {
      const t = text.length > 1 ? i / (text.length - 1) - 0.5 : 0;
      ctx.save(); ctx.translate(t * span, (t * t - 0.08) * span * 0.2); ctx.rotate(t * 0.4); ctx.fillText(letter, 0, 0); ctx.restore();
    });
    ctx.restore();
  }
  ctx.globalAlpha = far;
  if (far > 0) for (const town of w.admin.settlements) {
    if (town.country < 0) continue;
    const x = X((town.tile % w.grid.width) + 0.5), y = Y(Math.floor(town.tile / w.grid.width) + 0.5);
    const capital = w.admin.countries[town.country].capital === town.id;
    ctx.beginPath();
    if (capital) for (let k = 0; k < 10; k++) ctx.lineTo(x + Math.sin((k * Math.PI) / 5) * (k % 2 ? 3 : 7), y - Math.cos((k * Math.PI) / 5) * (k % 2 ? 3 : 7));
    else ctx.arc(x, y, 3.5, 0, 7);
    ctx.fillStyle = "#fff6d8"; ctx.strokeStyle = "#1d150c"; ctx.lineWidth = 1.2; ctx.closePath(); ctx.fill(); ctx.stroke();
    if (town.people) { ctx.font = "600 11px system-ui"; ctx.fillStyle = "#1d150c"; ctx.fillText(`${town.name} ${Math.round(town.people)}k`, x, y + 14); }
  }
  ctx.restore();
}
