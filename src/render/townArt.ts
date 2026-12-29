import { paintBuilding, type Art } from "./buildingArt";
import { drawWalls } from "./wallArt";
import type { Style } from "../sim/culture";
import { ROAD, along } from "../sim/layout";
import { drawSites } from "./siteArt";
import { drawPeople } from "./peopleArt";
/** Original pixel art for towns, fields, roads and carts. Sprites are drawn once, then scaled. */
import { cartCount, SCAFFOLD, type Town, type Kind, type Road } from "../sim/towns";
import type { World } from "../sim/world";
import type { Camera } from "./renderer";

const INK: Record<string, string> = { k: "#3a2a1c", r: "#b8452f", R: "#8f2f22", w: "#ead9b0", W: "#c8b187", d: "#5a3b22", s: "#8d8a83", S: "#bbb7ac", y: "#e5b84b", b: "#3f6ea5", t: "#a57a43", g: "#4d6b35" };
const ART: Record<"ox" | "horse", string[]> = {
  ox: [".wwww.........", "wwwwww..y...kk", "wwwwww..b..ddd", "ttttttttttdddd", ".kk...kk..d..d", ".kk...kk..d..d"],
  horse: [".wwww.......d.", "wwwwww..y...dd", "wwwwww..b..kd.", "ttttttttttttt.", ".kk...kk..t..t", ".kk...kk..t..t"],
};
/** Sprite canvas in art pixels; on the map 28 of them span a tile, so roofs may rise above the plot. */
const ART_PX: Record<Kind, [number, number]> = { house: [70, 98], market: [70, 82], workshop: [70, 90], barn: [70, 82], hall: [106, 126], guildHall: [106, 126], granary: [70, 86], barracks: [70, 86], academy: [70, 86], monument: [124, 120], hut: [38, 36], mine: [38, 36] };
const SIZE = Object.fromEntries(Object.entries(ART_PX).map(([k, [w, h]]) => [k, [w / 28, h / 28]])) as Record<Kind, [number, number]>;
/** How far below the plot centre the sprite's front corner sits. */
const FOOT: Record<Kind, number> = { house: 1, market: 1, workshop: 1, barn: 1, granary: 1, barracks: 1, academy: 1, guildHall: 1.8, monument: 1.9, hall: 1.8, hut: 0.6, mine: 0.6 };
const PX = 32; // cached pixels per tile
const sprites = new Map<string, HTMLCanvasElement>();
function sprite(kind: keyof typeof ART | Kind, stage = 0, look = 0, turn = false, style: Style = "classical", family: string = style): HTMLCanvasElement {
  const key = `${kind}${stage}:${look}${turn}${style}:${family}`;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const box = (color: string, x: number, y: number, w: number, h: number) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  if (kind === "ox" || kind === "horse") {
    const rows = ART[kind];
    c.width = rows[0].length; c.height = rows.length;
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (INK[ch]) box(INK[ch], x, y, 1, 1); }));
  } else {
    [c.width, c.height] = ART_PX[kind];
    const artKind = kind === "guildHall" ? "hall" : kind;
    paintBuilding(g, artKind as Art, stage, c.width, c.height, look, turn, style, family);
  }
  sprites.set(key, c);
  return c;
}

const layers = new WeakMap<Town, Layer>();
type Layer = { key: string; canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number };
/** Streets, walls and finished buildings, redrawn only when the town changes. */
function townLayer(w: World, town: Town, id: number): Layer {
  const done = town.buildings.filter((b) => w.tick - b.at >= SCAFFOLD).sort((p, q) => p.y - q.y);
  const key = JSON.stringify([id, town.tier, town.walled, town.culture ?? null, town.family ?? null, town.revision ?? 0, done.map((b) => [b.x, b.y, b.kind, b.stage ?? 0, b.look ?? 0, b.turn ?? false, b.style ?? "classical", b.family ?? null, b.door ?? null])]);
  let layer = layers.get(town);
  if (layer?.key === key) return layer;
  const canvas = layer?.canvas ?? document.createElement("canvas");
  // Only as large as the town has grown.
  const x0 = Math.min(-7.5, ...town.buildings.map((b) => b.x - 4)), y0 = Math.min(-5.5, ...town.buildings.map((b) => b.y - 4));
  const wide = Math.max(7.5, ...town.buildings.map((b) => b.x + 4)) - x0, high = Math.max(5.5, ...town.buildings.map((b) => b.y + 3.5)) - y0;
  canvas.width = Math.ceil(wide * PX); canvas.height = Math.ceil(high * PX); // also clears it
  layer = { key, canvas, x: x0, y: y0, w: canvas.width / PX, h: canvas.height / PX };
  layers.set(town, layer);
  const g = canvas.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  const X = (x: number) => (x - x0) * PX, Y = (y: number) => (y - y0) * PX;
  // Trodden ground, then this town's street plan as far as building has reached.
  g.fillStyle = "#96975a"; g.beginPath(); // one soft worn patch under the whole town
  for (const b of town.buildings) { g.moveTo(X(b.x + 2.4), Y(b.y + 0.2)); g.ellipse(X(b.x), Y(b.y + 0.2), 2.4 * PX, 1.9 * PX, 0, 0, 7); }
  g.fill();
  const paved = town.tier >= 2;
  g.strokeStyle = ["#a88a58", "#d6c59a", "#cfc6ae", "#d9d2bf", "#ece6d6"][town.tier]; g.lineWidth = ROAD * (town.tier ? 2 : 1.2) * PX; g.lineCap = "round";
  for (const line of town.streets) {
    const pts = along(line, 0.5);
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i];
      if (!town.buildings.some((b) => Math.abs(b.x - x) < 3 && Math.abs(b.y - y) < 2.6)) continue;
      g.beginPath(); g.moveTo(X(pts[i - 1][0]), Y(pts[i - 1][1])); g.lineTo(X(x), Y(y)); g.stroke();
    }
  }
  if (paved) for (const line of town.streets) for (const [x, y] of along(line, 0.3)) {
    if (town.buildings.some((b) => Math.abs(b.x - x) < 3 && Math.abs(b.y - y) < 2.6)) { g.fillStyle = "#8f8670"; g.fillRect(X(x) - 3, Y(y) - 2, 4, 2); g.fillRect(X(x) + 2, Y(y) + 2, 4, 2); }
  }
  for (const [tx, ty] of [[-6.8, -1.5], [6.7, 1.4], [-4.5, 4.9], [3.8, -4.9], [6.4, -3], [-6.3, 2.8]]) {
    for (const [color, r, d] of [["#3f5a2c", 0.45, 0.1], ["#5f8040", 0.38, 0]] as const) {
      g.fillStyle = color; g.beginPath(); g.arc(X(tx + d), Y(ty + d), r * PX, 0, 7); g.fill();
    }
  }
  // A footpath from each street to its plot.
  g.lineWidth = 0.22 * PX;
  for (const b of done) if (b.door) { g.beginPath(); g.moveTo(X(b.door[0]), Y(b.door[1])); g.lineTo(X(b.x), Y(b.y + 0.6)); g.stroke(); }
  const walls = (front: boolean) => { if (town.walled) drawWalls(g, w, id, town, done, X, Y, PX, front); };
  walls(false);
  // Back to front, each sprite standing on the front of its plot.
  for (const b of done) {
    const img = sprite(b.kind, b.stage, b.look, b.turn, b.style, b.family);
    const [bw, bh] = SIZE[b.kind].map((n) => n * PX);
    g.drawImage(img, Math.round(X(b.x) - bw / 2), Math.round(Y(b.y + FOOT[b.kind]) - bh), Math.round(bw), Math.round(bh));
  }
  walls(true);
  return layer;
}

/** Road points in tile units, corners rounded once per road. */
const smooth = new WeakMap<Road, [number, number][]>();
function points(w: World, r: Road): [number, number][] {
  let p = smooth.get(r);
  if (p) return p;
  p = r.path.map((t) => [(t % w.grid.width) + 0.5, Math.floor(t / w.grid.width) + 0.5]);
  for (let k = 0; k < 2; k++) {
    const q: [number, number][] = [p[0]];
    for (let i = 0; i + 1 < p.length; i++) for (const f of [0.25, 0.75]) q.push([p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]);
    q.push(p[p.length - 1]);
    p = q;
  }
  smooth.set(r, p);
  return p;
}

export const detailAlpha = (scale: number) => Math.max(0, Math.min(1, (scale - 5) / 3));

/** Settlements fade in at medium zoom without forcing expensive high-detail ownership repainting. */
export const settlementDetailAlpha = (scale: number) => Math.max(0, Math.min(1, (scale - 1.5) / 2));

export function drawTowns(ctx: CanvasRenderingContext2D, w: World, cam: Camera, width: number, height: number): void {
  const a = w.admin, s = cam.scale, detail = settlementDetailAlpha(s);
  const X = (u: number) => (u - cam.x) * s, Y = (v: number) => (v - cam.y) * s;
  const onScreen = (x: number, y: number, pad: number) => x > -pad && y > -pad && x < width + pad && y < height + pad;
  const center = (t: number) => ({ x: (t % w.grid.width) + 0.5, y: Math.floor(t / w.grid.width) + 0.5 });
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";

  ctx.strokeStyle = "#4f86b0"; ctx.lineWidth = Math.max(1, s * 0.8);
  for (const line of a.rivers ?? []) {
    ctx.beginPath();
    line.forEach((t, i) => { const c = center(t); if (i) ctx.lineTo(X(c.x), Y(c.y)); else ctx.moveTo(X(c.x), Y(c.y)); });
    ctx.stroke();
  }

  // Fields lie under everything else.
  if (detail) for (const [id, town] of a.towns.entries()) {
    const at = a.settlements[id], c = center(at.tile);
    if (!town || at.country < 0 || !onScreen(X(c.x), Y(c.y), 20 * s)) continue;
    town.fields.forEach((f, i) => {
      const grown = Math.min(1, (w.tick - f.at + 1) / 40), x = X(c.x + f.x), y = Y(c.y + f.y);
      ctx.globalAlpha = detail * (0.3 + 0.7 * grown);
      ctx.fillStyle = i % 3 ? "#c9a84a" : "#8aa044";
      ctx.fillRect(x, y, 2.7 * s, 1.7 * s);
      ctx.fillStyle = i % 3 ? "#a8862f" : "#6d8233";
      for (let row = 0.25; row < 1.7; row += 0.45) ctx.fillRect(x, y + row * s, 2.7 * s * grown, s * 0.15);
    });
  }

  if (s > 2) for (const r of a.roads) {
    if (!r) continue;
    const p = points(w, r);
    if (!p.some(([u, q]) => onScreen(X(u), Y(q), 2 * s))) continue;
    const upTo = r.finished ? p.length - 1 : Math.floor((r.done / (r.path.length - 1)) * (p.length - 1));
    if (upTo < 1) continue;
    ctx.globalAlpha = r.open ? 0.95 : 0.3;
    ctx.beginPath();
    for (let i = 0; i <= upTo; i++) i ? ctx.lineTo(X(p[i][0]), Y(p[i][1])) : ctx.moveTo(X(p[0][0]), Y(p[0][1]));
    const line = (color: string, wide: number, dash: number[] = []) => { ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, s * wide); ctx.setLineDash(dash.map((d) => d * s)); ctx.stroke(); };
    if (r.level === 0) line("#8a6c42", 0.14, [0.5, 0.35]);
    else if (r.level === 1) { line("#6e5433", 0.42); line("#b59462", 0.28); }
    else if (r.level === 2) { line("#4d3a24", 0.55); line("#c2a574", 0.42); line("#8a6c42", 0.26); line("#c2a574", 0.12); } // ruts
    else {
      line("#4d3a24", 0.75);
      line("#eee8d6", 0.66, [0.22, 0.22]); // edge stones
      line("#bdb39b", 0.46);
      line("#a0967f", 0.3, [0.4, 1.3, 0.2, 2.1]); // worn patches
    }
    ctx.setLineDash([]);
  }

  if (detail) for (const [id, town] of a.towns.entries()) {
    const at = a.settlements[id], c = center(at.tile);
    if (!town || at.country < 0 || !onScreen(X(c.x), Y(c.y), 20 * s)) continue;
    ctx.globalAlpha = detail;
    const layer = townLayer(w, town, id);
    ctx.drawImage(layer.canvas, X(c.x + layer.x), Y(c.y + layer.y), layer.w * s, layer.h * s);
    // Only building sites and outlying works are drawn live.
    for (const b of [...town.works, ...town.buildings.filter((q) => w.tick - q.at < SCAFFOLD)]) {
      const img = sprite(b.kind, b.stage, b.look, b.turn, b.style, b.family);
      const bw = SIZE[b.kind][0] * s, bh = SIZE[b.kind][1] * s, x = X(c.x + b.x) - bw / 2, y = Y(c.y + b.y + FOOT[b.kind]) - bh;
      const t = Math.min(1, (w.tick - b.at) / SCAFFOLD);
      if (t >= 1) {
        ctx.drawImage(img, x, y, bw, bh);
        continue;
      }
      // Foundation, frame, walls, roof.
      const stage = Math.floor(t * 4);
      ctx.fillStyle = "#9a9283"; ctx.fillRect(x, y + bh - s * 0.2, bw, s * 0.2);
      if (stage >= 2) {
        const part = stage === 2 ? 0.6 : 1;
        ctx.drawImage(img, 0, img.height * (1 - part), img.width, img.height * part, x, y + bh * (1 - part), bw, bh * part);
      }
      if (stage >= 1) {
        ctx.strokeStyle = "#7a5530"; ctx.lineWidth = Math.max(1, s * 0.08);
        ctx.strokeRect(x, y + bh * 0.35, bw, bh * 0.65);
        ctx.beginPath(); ctx.moveTo(x, y + bh); ctx.lineTo(x + bw / 2, y + bh * 0.35); ctx.lineTo(x + bw, y + bh); ctx.stroke();
      }
    }
    if (s > 4) drawPeople(ctx, w, town, at, c.x, c.y, X, Y, s);
  }

  drawSites(ctx, w, X, Y, s);

  // Plank bridges where finished roads cross a river.
  if (s > 2) for (const road of a.roads) {
    if (!road?.finished) continue;
    for (const p of points(w, road)) {
      if (!onScreen(X(p[0]), Y(p[1]), 2 * s) || !a.wet?.has(Math.floor(p[1]) * w.grid.width + Math.floor(p[0]))) continue;
      ctx.fillStyle = "#4d3a24"; ctx.fillRect(X(p[0]) - s * 0.7, Y(p[1]) - s * 0.5, s * 1.4, s);
      ctx.fillStyle = "#c79c63"; ctx.fillRect(X(p[0]) - s * 0.6, Y(p[1]) - s * 0.3, s * 1.2, s * 0.6);
    }
  }

  // Carts shuttle along finished, open roads; bigger towns send more.
  if (detail) for (const r of a.roads) {
    if (!r?.finished || !r.open) continue;
    const p = points(w, r), n = p.length - 1;
    const carts = cartCount(w, r);
    for (let i = 0; i < carts; i++) {
      const phase = ((w.tick * 0.45 + (i * 2 * n) / carts) % (2 * n));
      const u = phase > n ? 2 * n - phase : phase, k = Math.min(n - 1, Math.floor(u)), f = u - k;
      const x = X(p[k][0] + (p[k + 1][0] - p[k][0]) * f), y = Y(p[k][1] + (p[k + 1][1] - p[k][1]) * f);
      if (!onScreen(x, y, s)) continue;
      ctx.globalAlpha = detail;
      const left = (p[k + 1][0] - p[k][0]) * (phase > n ? -1 : 1) < 0;
      ctx.save();
      ctx.translate(x, y); ctx.scale(left ? -1 : 1, 1);
      ctx.drawImage(sprite(i % 2 ? "horse" : "ox"), -s * 0.8, -s * 0.5, s * 1.6, (s * 1.6 * 6) / 14);
      ctx.restore();
    }
  }
  ctx.restore();
}
