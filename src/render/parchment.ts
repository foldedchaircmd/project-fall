/** Cartographic nation names, plus capital and town marks on the far map. */
import type { World } from "../sim/world";

type Cam = { x: number; y: number; scale: number };
/** 0 when zoomed in (terrain), 1 when far out. */
export const farness = (s: number) => Math.max(0, Math.min(1, (4.5 - s) / 2));

type Name = { id: number; x: number; y: number; angle: number; long: number; thick: number };
let names: Name[] = [], placed = 0, world: World | undefined;

/** Fit each name to its nation's largest connected territory, so outlying land never drags it off. */
function place(w: World): Name[] {
  const { owner, width, height } = w.grid, k = Math.max(1, Math.ceil(width / 320));
  const cols = Math.ceil(width / k), rows = Math.ceil(height / k), ids = new Int32Array(cols * rows), seen = new Uint8Array(cols * rows);
  for (let i = 0; i < ids.length; i++) ids[i] = owner.get(Math.min(height - 1, Math.floor(i / cols) * k) * width + Math.min(width - 1, (i % cols) * k));
  const best: number[][] = [];
  for (let start = 0; start < ids.length; start++) {
    const id = ids[start];
    if (id < 0 || seen[start]) continue;
    const part = [start]; seen[start] = 1;
    for (let n = 0; n < part.length; n++) {
      const i = part[n], x = i % cols;
      for (const j of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) if (j >= 0 && j < ids.length && !seen[j] && ids[j] === id) { seen[j] = 1; part.push(j); }
    }
    if (part.length > (best[id]?.length ?? 0)) best[id] = part;
  }
  return best.flatMap((part, id) => {
    let x = 0, y = 0, a = 0, b = 0, c = 0;
    for (const i of part) { x += i % cols; y += Math.floor(i / cols); }
    x /= part.length; y /= part.length;
    for (const i of part) { const u = (i % cols) - x, v = Math.floor(i / cols) - y; a += u * u; b += v * v; c += u * v; }
    a /= part.length; b /= part.length; c /= part.length;
    const mean = (a + b) / 2, spread = Math.hypot((a - b) / 2, c);
    // A concave nation's centre can fall outside it: use its nearest own cell.
    const near = part.reduce((p, q) => (Math.hypot((q % cols) - x, Math.floor(q / cols) - y) < Math.hypot((p % cols) - x, Math.floor(p / cols) - y) ? q : p));
    if (ids[Math.round(y) * cols + Math.round(x)] !== id) { x = near % cols; y = Math.floor(near / cols); }
    return [{ id, x: x * k, y: y * k, angle: Math.max(-0.75, Math.min(0.75, Math.atan2(2 * c, a - b) / 2)), long: Math.sqrt(mean + spread) * 3.1 * k, thick: Math.sqrt(Math.max(1, mean - spread)) * 3 * k }];
  });
}

export function drawLabels(ctx: CanvasRenderingContext2D, w: World, cam: Cam): void {
  if (world !== w || performance.now() - placed > 800) { world = w; placed = performance.now(); names = place(w); }
  const s = cam.scale, far = farness(s), X = (v: number) => (v - cam.x) * s, Y = (v: number) => (v - cam.y) * s;
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  const fade = Math.max(0, Math.min(1, (16 - s) / 6)); // names give way to towns up close
  for (const n of names) {
    const player = w.players[n.id], minor = !!player.minor, text = player.name.toUpperCase();
    const weight = minor ? 500 : 700, gap = minor ? 0.08 : 0.2;
    ctx.font = `${weight} 100px Cinzel, 'Palatino Linotype', Georgia, serif`;
    const widths = [...text].map((l) => ctx.measureText(l).width / 100);
    const em = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
    const size = Math.min(minor ? 19 : 46, (n.long * s * 0.85) / em, n.thick * s * 0.55);
    if (size < 9 || !fade) continue;
    ctx.font = `${weight} ${size}px Cinzel, 'Palatino Linotype', Georgia, serif`;
    ctx.globalAlpha = fade * (minor ? 0.66 : 0.55 + 0.33 * far);
    ctx.strokeStyle = "rgba(240,228,198,0.38)"; ctx.lineWidth = Math.max(2, size * 0.13); ctx.fillStyle = "#20170f";
    // Set the letters along a gentle arc, spaced by their own widths.
    const span = em * size, radius = span * 2.2;
    ctx.save(); ctx.translate(X(n.x), Y(n.y)); ctx.rotate(n.angle);
    let at = -span / 2;
    [...text].forEach((letter, i) => {
      const turn = (at + (widths[i] * size) / 2) / radius;
      ctx.save(); ctx.translate(Math.sin(turn) * radius, (1 - Math.cos(turn)) * radius); ctx.rotate(turn);
      ctx.strokeText(letter, 0, 0); ctx.fillText(letter, 0, 0); ctx.restore();
      at += (widths[i] + gap) * size;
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
  }
  ctx.restore();
}
