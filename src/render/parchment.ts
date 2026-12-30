/** Cartographic nation names, plus capital and town marks on the far map. */
import { MILITARY } from "../sim/units";
import type { World } from "../sim/world";
import { isoX, isoY } from "./iso";

type Cam = { x: number; y: number; scale: number };
/** 0 when zoomed in (terrain), 1 when far out. */
/** Zoom scale where the parchment starts to fade in, and where it is fully on. Tune these two. */
export const PARCHMENT_FADE_START = 2.4;
export const PARCHMENT_FADE_FULL = 1.2;
export const farness = (s: number) =>
  Math.max(0, Math.min(1, (PARCHMENT_FADE_START - s) / (PARCHMENT_FADE_START - PARCHMENT_FADE_FULL)));

type Name = { id: number; x: number; y: number; angle: number; fit: number; text: string; widths: number[]; em: number; people: string };
let names: Name[] = [], placed = 0, world: World | undefined;

const face = (weight: number, size: number) => `${weight} ${size}px Cinzel, 'Palatino Linotype', Georgia, serif`;
const ANGLES = [0, -0.25, 0.25, -0.5, 0.5, -0.8, 0.8, -1.05, 1.05];

/**
 * Lay each name along the roomiest straight run of its nation's largest territory,
 * so it never crosses an enclave, a neighbour or a bay, and leans away from the capital.
 */
function place(ctx: CanvasRenderingContext2D, w: World): Name[] {
  const { owner, width, height } = w.grid, k = Math.max(1, Math.ceil(width / 320));
  const cols = Math.ceil(width / k), rows = Math.ceil(height / k), size = cols * rows;
  const ids = new Int32Array(size), seen = new Uint8Array(size), room = new Float32Array(size);
  for (let i = 0; i < size; i++) ids[i] = owner.get(Math.min(height - 1, Math.floor(i / cols) * k) * width + Math.min(width - 1, (i % cols) * k));
  // Distance from every cell to the nearest border (two-pass chamfer).
  for (let i = 0; i < size; i++) {
    const x = i % cols, id = ids[i];
    room[i] = x === 0 || x === cols - 1 || i < cols || i >= size - cols || ids[i - 1] !== id || ids[i + 1] !== id || ids[i - cols] !== id || ids[i + cols] !== id ? 0.5 : 1e6;
  }
  const relax = (i: number, j: number, d: number) => { if (j >= 0 && j < size && room[j] + d < room[i]) room[i] = room[j] + d; };
  for (let i = 0; i < size; i++) { relax(i, i - 1, 1); relax(i, i - cols, 1); relax(i, i - cols - 1, 1.41); relax(i, i - cols + 1, 1.41); }
  for (let i = size - 1; i >= 0; i--) { relax(i, i + 1, 1); relax(i, i + cols, 1); relax(i, i + cols + 1, 1.41); relax(i, i + cols - 1, 1.41); }

  const best: number[][] = [];
  for (let start = 0; start < size; start++) {
    const id = ids[start];
    if (id < 0 || seen[start]) continue;
    const part = [start]; seen[start] = 1;
    for (let n = 0; n < part.length; n++) {
      const i = part[n], x = i % cols;
      for (const j of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) if (j >= 0 && j < size && !seen[j] && ids[j] === id) { seen[j] = 1; part.push(j); }
    }
    if (part.length > (best[id]?.length ?? 0)) best[id] = part;
  }

  const people: number[] = [];
  for (const p of w.admin.provinces) if (p.country >= 0) people[p.country] = (people[p.country] ?? 0) + p.population;

  return best.flatMap((part, id) => {
    const player = w.players[id], text = player.name.toUpperCase(), gap = player.minor ? 0.05 : 0.1;
    ctx.font = face(player.minor ? 500 : 600, 100);
    const widths = [...text].map((l) => ctx.measureText(l).width / 100);
    const em = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
    let cx = 0, cy = 0, deepest = 0;
    for (const i of part) { cx += i % cols; cy += Math.floor(i / cols); deepest = Math.max(deepest, room[i]); }
    cx /= part.length; cy /= part.length;
    const inner = part.filter((i) => room[i] >= deepest * 0.45), stride = Math.max(1, Math.floor(inner.length / 80));
    const seat = w.admin.countries[id]?.capital, town = seat == null ? undefined : w.admin.settlements[seat];
    const tx = town ? (town.tile % width) / k : -1e6, ty = town ? Math.floor(town.tile / width) / k : -1e6;
    let found: { score: number; x: number; y: number; angle: number; fit: number } | undefined;
    for (let n = 0; n < inner.length; n += stride) {
      const x = inner[n] % cols, y = Math.floor(inner[n] / cols);
      const off = 1 - Math.min(0.35, Math.hypot(x - cx, y - cy) / Math.sqrt(part.length) * 0.3);
      for (const angle of ANGLES) {
        const dx = Math.cos(angle), dy = Math.sin(angle);
        let narrow = room[inner[n]];
        for (let r = 1; ; r++) {
          const ax = Math.round(x + dx * r), ay = Math.round(y + dy * r), bx = Math.round(x - dx * r), by = Math.round(y - dy * r);
          if (ax < 0 || bx < 0 || ax >= cols || bx >= cols || ay < 0 || by < 0 || ay >= rows || by >= rows) break;
          const a = ay * cols + ax, b = by * cols + bx;
          if (ids[a] !== id || ids[b] !== id) break;
          narrow = Math.min(narrow, room[a], room[b]);
          // Font height in cells: limited by the run's length and by its tightest point.
          const fit = Math.min((r * 2 * 0.86) / em, narrow * 1.7);
          const along = (tx - x) * dx + (ty - y) * dy, across = (ty - y) * dx - (tx - x) * dy;
          const hidden = Math.abs(along) < (fit * em) / 2 && Math.abs(across) < fit ? 0.7 : 1;
          const score = fit * off * hidden * (1 - Math.abs(angle) * 0.14);
          if (!found || score > found.score) found = { score, x, y, angle, fit };
        }
      }
    }
    if (!found) return [];
    const n = (people[id] ?? 0) * MILITARY.peoplePerPop / 1000; // thousands of people
    return [{ id, x: (found.x + 0.5) * k, y: (found.y + 0.5) * k, angle: found.angle, fit: found.fit * k, text, widths, em,
      people: n >= 1000 ? `${(n / 1000).toFixed(1)}M` : n >= 0.1 ? `${n.toFixed(1)}k` : "" }];
  });
}

export function drawLabels(ctx: CanvasRenderingContext2D, w: World, cam: Cam): void {
  if (world !== w || performance.now() - placed > 1000) { world = w; placed = performance.now(); names = place(ctx, w); }
  const s = cam.scale, far = farness(s);
  // Name anchors and town marks are world cells/tiles: project them like everything else.
  const X = (u: number, v: number) => (isoX(u, v) - cam.x) * s, Y = (u: number, v: number) => (isoY(u, v) - cam.y) * s;
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  const fade = Math.max(0, Math.min(1, (13 - s) / 6)); // names give way to towns up close
  for (const n of names) {
    const minor = !!w.players[n.id].minor, weight = minor ? 500 : 600, gap = minor ? 0.05 : 0.1;
    const size = Math.min(minor ? 16 : 38, n.fit * s);
    if (size < (minor ? 9 : 10) || !fade) continue;
    ctx.font = face(weight, size);
    ctx.fillStyle = "#17100a";
    ctx.globalAlpha = fade * (minor ? 0.74 : 0.72 + 0.14 * far);
    // Letters follow a very shallow arc, spaced by their own widths.
    const span = n.em * size, radius = span * 3.5;
    ctx.save(); ctx.translate(X(n.x, n.y), Y(n.x, n.y)); ctx.rotate(n.angle);
    let at = -span / 2;
    [...n.text].forEach((letter, i) => {
      const turn = (at + (n.widths[i] * size) / 2) / radius;
      ctx.save(); ctx.translate(Math.sin(turn) * radius, (1 - Math.cos(turn)) * radius); ctx.rotate(turn);
      ctx.fillText(letter, 0, 0); ctx.restore();
      at += (n.widths[i] + gap) * size;
    });
    // A quiet population figure sits under the larger names.
    if (size >= 15 && n.people) {
      ctx.font = `600 ${Math.max(10, size * 0.44)}px 'Barlow Condensed', sans-serif`;
      ctx.globalAlpha *= 0.82;
      ctx.fillText(n.people, 0, size * 0.82);
    }
    ctx.restore();
  }
  ctx.globalAlpha = far;
  if (far > 0) for (const town of w.admin.settlements) {
    if (town.country < 0) continue;
    const tx = (town.tile % w.grid.width) + 0.5, ty = Math.floor(town.tile / w.grid.width) + 0.5;
    const x = X(tx, ty), y = Y(tx, ty);
    const capital = w.admin.countries[town.country].capital === town.id;
    ctx.beginPath();
    if (capital) for (let k = 0; k < 10; k++) ctx.lineTo(x + Math.sin((k * Math.PI) / 5) * (k % 2 ? 3 : 7), y - Math.cos((k * Math.PI) / 5) * (k % 2 ? 3 : 7));
    else ctx.arc(x, y, 3.5, 0, 7);
    ctx.fillStyle = "#fff6d8"; ctx.strokeStyle = "#1d150c"; ctx.lineWidth = 1.2; ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
