import { buildable, onOwnGround, plotClear } from "../sim/towns";
import { paintBuilding, type Art, type Flag } from "./buildingArt";
import { drawFlag } from "./flag";
import { drawWalls } from "./wallArt";
import type { Style } from "../sim/culture";
import { PLOT, ROAD, along } from "../sim/layout";
import { drawSites } from "./siteArt";
import { drawPeople } from "./peopleArt";
import { drawProp, drawTeam, dirtTile } from "./propArt";
/** Original pixel art for towns, fields, roads and carts. Sprites are drawn once, then scaled. */
import { cartCount, MATURE, SCAFFOLD, type Town, type Kind, type Road } from "../sim/towns";
import type { World } from "../sim/world";
import type { Camera } from "./renderer";
import { fromIso, groundTransform, isoX, isoY } from "./iso";

/** Sprite canvas in art pixels; on the map 28 of them span a tile, so roofs may rise above the plot. */
const ART_PX: Record<Kind, [number, number]> = { house: [70, 98], market: [70, 82], workshop: [70, 90], barn: [70, 82], hall: [106, 126], guildHall: [106, 126], granary: [70, 86], barracks: [70, 86], academy: [70, 86], monument: [124, 120], hut: [38, 36], mine: [38, 36] };
const BUILDING_SCALE = 1.2; // Give individual structures more presence without changing town simulation spacing.
const SIZE = Object.fromEntries(Object.entries(ART_PX).map(([k, [w, h]]) => [k, [w / 28 * BUILDING_SCALE, h / 28 * BUILDING_SCALE]])) as Record<Kind, [number, number]>;
/** How far below the plot centre the sprite's front corner sits. */
const FOOT: Record<Kind, number> = { house: 1, market: 1, workshop: 1, barn: 1, granary: 1, barracks: 1, academy: 1, guildHall: 1.8, monument: 1.9, hall: 1.8, hut: 0.6, mine: 0.6 };
const PX = 32; // cached pixels per tile
const sprites = new Map<string, HTMLCanvasElement>();
const cloth = new WeakMap<HTMLCanvasElement, Flag[]>();
function sprite(kind: Kind, stage = 0, look = 0, turn = false, style: Style = "classical", family: string = style): HTMLCanvasElement {
  const key = `${kind}${stage}:${look}${turn}${style}:${family}`;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  [c.width, c.height] = ART_PX[kind];
  const artKind = kind === "guildHall" ? "hall" : kind;
  cloth.set(c, paintBuilding(g, artKind as Art, stage, c.width, c.height, look, turn, style, family));
  sprites.set(key, c);
  return c;
}

const layers = new WeakMap<Town, Layer>();
type Layer = { key: string; canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number };
/** Streets, walls and finished buildings, redrawn only when the town changes. */
function townLayer(w: World, town: Town, id: number, blocked: (u: number, v: number) => boolean): Layer {
  const done = town.buildings.filter((b) => w.tick - b.at >= SCAFFOLD).sort((p, q) => p.y - q.y);
  const key = JSON.stringify([id, town.tier, town.walled, town.culture ?? null, town.family ?? null, town.revision ?? 0, done.map((b) => [b.x, b.y, b.kind, b.stage ?? 0, b.look ?? 0, b.turn ?? false, b.style ?? "classical", b.family ?? null, b.door ?? null])]);
  // Only as large as the town has grown.
  const x0 = Math.min(-7.5, ...town.buildings.map((b) => b.x - 4)), y0 = Math.min(-5.5, ...town.buildings.map((b) => b.y - 4));
  const wide = Math.max(7.5, ...town.buildings.map((b) => b.x + 4)) - x0, high = Math.max(5.5, ...town.buildings.map((b) => b.y + 3.5)) - y0;
  const blockedGround = offGround(w, w.admin.settlements[id], x0, y0, x0 + wide, y0 + high);
  let layer = layers.get(town);
  const fullKey = key + blockedGround.join(";");
  if (layer?.key === fullKey) return layer;
  const canvas = layer?.canvas ?? document.createElement("canvas");
  canvas.width = Math.ceil(wide * PX); canvas.height = Math.ceil(high * PX); // also clears it
  layer = { key: fullKey, canvas, x: x0, y: y0, w: canvas.width / PX, h: canvas.height / PX };
  layers.set(town, layer);
  const g = canvas.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  const X = (x: number) => (x - x0) * PX, Y = (y: number) => (y - y0) * PX;
  const paved = town.tier >= 2;
  const near = (x: number, y: number) => (Math.abs(x) < 3 && Math.abs(y) < 2.6) || done.some((b) => Math.abs(b.x - x) < 3 && Math.abs(b.y - y) < 2.6);
  // Each street runs unbroken between the first and last places it serves.
  const served = done.length ? town.streets.map((line) => { const p = along(line, 0.5), i = p.findIndex(([x, y]) => near(x, y)); let j = p.length - 1; while (j > i && !near(p[j][0], p[j][1])) j--; return i < 0 ? [] : p.slice(i, j + 1); }) : [];
  // Lanes from the square to streets that stop just short of it.
  for (const line of town.streets) for (const end of [line[0], line[line.length - 1]]) if (done.length && Math.hypot(end[0], end[1]) < 4.2) served.push([[0, 0], end]);
  const home = w.admin.settlements[id], drawn = served.flatMap((line) => onOwnGround(w, home, line));
  ground(g, town, done, drawn, x0, y0, wide, high);
  g.lineCap = g.lineJoin = "round";
  const run = (p: [number, number][]) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); };
  const road = ["#a58a5c", "#c3ac7e", "#bfb194", "#c9bea3", "#d8cfba"][town.tier];
  for (const [color, extra] of [[road, 0]] as const) { g.strokeStyle = color; g.lineWidth = (ROAD * (town.tier ? 2 : 1.5) + extra) * PX; drawn.forEach(run); }
  const diamond = (c: CanvasRenderingContext2D, x: number, y: number, hw: number) => { c.beginPath(); c.moveTo(x - hw, y); c.lineTo(x, y - hw / 2); c.lineTo(x + hw, y); c.lineTo(x, y + hw / 2); c.fill(); };
  if (done.length) { g.fillStyle = road; diamond(g, X(0), Y(0), 2.9 * PX); }
  // Staggered setts and kerb stones on paved streets; loose pebbles on earth ones. Drawn once into the cached layer.
  const half = (ROAD * (town.tier ? 2 : 1.5) * PX) / 2;
  for (const p of served) {
    const pts = along(p, 0.16);
    for (let k = 1; k < pts.length; k++) {
      const [u, v] = pts[k], dx = u - pts[k - 1][0], dy = v - pts[k - 1][1], d = Math.hypot(dx, dy) || 1;
      const stone = (off: number, color: string, w: number, h: number) => { g.fillStyle = color; g.fillRect(Math.round(X(u) - (dy / d) * off - w / 2), Math.round(Y(v) + (dx / d) * off - h / 2), w, h); };
      if (paved) {
        for (const o of [-0.55, 0, 0.55]) stone(o * half + (k % 2) * 1.5, ["#a89c82", "#e3dac4", "#b9ad92"][(k + Math.round(o * 2) + 3) % 3], 3, 2);
        for (const o of [-1, 1]) stone(o * half, k % 2 ? "#e8e0cc" : "#8f8268", 3, 3);
      } else if (k % 2) stone((((k * 7) % 5) / 5 - 0.4) * half * 1.6, k % 3 ? "#8a7048" : "#d3bd90", 2, 2);
    }
  }
  // Setts on the square run along the same two axes as the streets.
  if (paved && done.length) { g.fillStyle = "#a89c82"; for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) g.fillRect(X(0) + (i - j) * 8 - 2, Y(0) + (i + j) * 4 - 1, 4, 2); }
  g.strokeStyle = road;
  // A footpath from each street to its plot.
  g.lineWidth = 0.22 * PX;
  for (const b of done) if (b.door) { g.beginPath(); g.moveTo(X(b.door[0]), Y(b.door[1])); g.lineTo(X(b.x), Y(b.y + 0.6)); g.stroke(); }
  // Cut every flat mark (dirt, streets, square, paths) off river, sea, mountain and foreign tiles.
  g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000";
  for (const [u, v] of blockedGround) {
    g.beginPath();
    for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) g.lineTo(X(isoX(u + du, v + dv)), Y(isoY(u + du, v + dv)));
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  const walls = (front: boolean) => { if (town.walled) drawWalls(g, w, id, town, done, X, Y, PX, front); };
  walls(false);
  // Towns without a hall gather round a stone fountain.
  const dry = [[0, 0], [-1.5, 0], [1.5, 0], [0, -0.75], [0, 0.75]].every(([x, y]) => { const t = fromIso(x, y); return !blockedGround.some(([u, v]) => u === Math.floor(t.x + 0.5) - 0.5 && v === Math.floor(t.y + 0.5) - 0.5); });
  if (dry && done.length > 2 && !done.some((b) => b.kind === "hall")) {
    const oval = (c: string, y: number, rx: number, ry: number) => { g.fillStyle = c; g.beginPath(); g.ellipse(X(0), Y(0) + y, rx, ry, 0, 0, 7); g.fill(); };
    oval("#3a2a1c55", 6, 26, 13); oval("#8d8676", 2, 22, 12); oval("#d8d0bc", -2, 22, 12); oval("#4f86b0", -2, 16, 8);
    g.fillStyle = "#8d8676"; g.fillRect(X(0) - 3, Y(0) - 20, 6, 20); oval("#d8d0bc", -20, 8, 4); oval("#b8953e", -25, 3, 3);
  }
  // Back to front, each sprite standing on the front of its plot.
  // A dark halo keeps silhouettes readable at ordinary zoom and grounds them.
  g.shadowColor = "#2a1a10b0"; g.shadowBlur = 4; g.shadowOffsetY = 2;
  const yard = (b: Town["buildings"][number]) => {
    if (!town.tier || !["house", "hall", "workshop", "market", "granary"].includes(b.kind)) return;
    const hw = Math.min(PLOT.w / 2, PLOT.h) * PX - 2, mx = X(b.x), my = Y(b.y);
    const c: [number, number][] = [[mx - hw, my], [mx, my - hw / 2], [mx + hw, my], [mx, my + hw / 2]];
    g.shadowColor = "transparent";
    g.fillStyle = "#b8a47666"; g.beginPath(); c.forEach((q) => g.lineTo(...q)); g.fill();
    // The lower side nearest the door is left open as a gateway.
    const gate = b.door && b.door[0] < b.x ? 3 : 2;
    g.lineCap = "butt";
    c.forEach((a, i) => {
      const z = c[(i + 1) % 4];
      for (const [from, to] of i === gate ? [[0, 0.3], [0.7, 1]] : [[0, 1]]) for (const [color, drop] of [["#6f5538", 3], ["#cbb083", 0]] as const) {
        g.strokeStyle = color; g.lineWidth = 3; g.beginPath();
        g.moveTo(a[0] + (z[0] - a[0]) * from, a[1] + (z[1] - a[1]) * from + drop); g.lineTo(a[0] + (z[0] - a[0]) * to, a[1] + (z[1] - a[1]) * to + drop); g.stroke();
      }
    });
    g.lineCap = "round";
    const l = mx - hw / 2, bt = my + 9;
    // A shrub or storage jar in the corner of the yard.
    const odd = Math.abs(Math.round(b.x * 7 + b.y * 13)) % 2;
    g.fillStyle = odd ? "#4f6b34" : "#a5552f"; g.beginPath(); g.arc(l + 8, bt - 9, odd ? 5 : 3.5, 0, 7); g.fill();
  };
  // All yards go down first, so no wall is ever drawn over a neighbouring building.
  done.forEach(yard);
  // Empty plots hemmed in by buildings become orchard gardens, so blocks have no bald gaps.
  g.shadowColor = "transparent";
  for (const q of town.slots) {
    const t = w.admin.settlements[id].tile;
    const p = fromIso(q.x, q.y);
    if (blocked((t % w.grid.width) + 0.5 + p.x, Math.floor(t / w.grid.width) + 0.5 + p.y) || !plotClear(w, w.admin.settlements[id], q.x, q.y)) continue; // no garden in a river bed
    const close = (b: { x: number; y: number }, k: number) => Math.abs(b.x - q.x) < PLOT.w * k && Math.abs(b.y - q.y) < PLOT.h * k;
    if (town.buildings.some((b) => close(b, 0.9)) || done.filter((b) => close(b, 1.7)).length < 2) continue;
    for (const [ox, oy] of [[-0.45, -0.2], [0.35, -0.35], [0, 0.3]]) {
      const x = X(q.x + ox * PLOT.w), y = Y(q.y + oy * PLOT.h);
      const dot = (c: string, dx: number, dy: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); };
      dot("#2a1a1055", 3, 4, 6); dot("#45602f", 0, 0, 6.5); dot("#6c8a42", -2, -2, 3.5);
    }
  }
  g.shadowColor = "#2a1a10b0";
  for (const b of done) {
    const img = sprite(b.kind, b.stage, b.look, b.turn, b.style, b.family);
    const [bw, bh] = SIZE[b.kind].map((n) => n * PX);
    g.drawImage(img, Math.round(X(b.x) - bw / 2), Math.round(Y(b.y + FOOT[b.kind]) - bh), Math.round(bw), Math.round(bh));
  }
  g.shadowColor = "transparent";
  walls(true);
  return layer;
}

/** Tiles under the town layer that its ground may not cover, as offsets from the town's centre point. The layer is in projected units. */
export function offGround(w: World, home: { tile: number; country: number }, left: number, top: number, right: number, bottom: number): [number, number][] {
  const corners = [fromIso(left, top), fromIso(right, top), fromIso(left, bottom), fromIso(right, bottom)];
  const us = corners.map((c) => c.x), vs = corners.map((c) => c.y);
  const cx = (home.tile % w.grid.width) + 0.5, cy = Math.floor(home.tile / w.grid.width) + 0.5, out: [number, number][] = [];
  for (let v = Math.floor(Math.min(...vs) + cy); v <= Math.max(...vs) + cy; v++) for (let u = Math.floor(Math.min(...us) + cx); u <= Math.max(...us) + cx; u++) {
    if (!buildable(w, home.country, u, v, 0, 0)) out.push([u - cx, v - cy]);
  }
  return out;
}

/** One trodden footprint under the whole town: plots, lanes and streets merged, with pixel edges. */
function ground(g: CanvasRenderingContext2D, town: Town, done: Town["buildings"], served: [number, number][][], x0: number, y0: number, wide: number, high: number): void {
  const k = 8, m = document.createElement("canvas");
  m.width = Math.ceil(wide * k); m.height = Math.ceil(high * k);
  const c = m.getContext("2d")!;
  c.scale(k, k); c.translate(-x0, -y0); c.lineCap = c.lineJoin = "round";
  const run = (p: [number, number][], w: number) => { c.lineWidth = w; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  for (const p of served) run(p, 2);
  for (const b of done) {
    const big = b.kind === "monument" ? 1.6 : 1;
    c.beginPath(); c.moveTo(b.x - 2.4 * big, b.y); c.lineTo(b.x, b.y - 1.2 * big); c.lineTo(b.x + 2.4 * big, b.y); c.lineTo(b.x, b.y + 1.4 * big); c.fill();
    if (b.door) run([b.door, [b.x, b.y]], 2);
  }
  if (done.length) { c.beginPath(); c.moveTo(-4, 0); c.lineTo(0, -2.4); c.lineTo(4, 0); c.lineTo(0, 2.4); c.fill(); }
  c.globalCompositeOperation = "source-in"; c.fillStyle = town.tier >= 2 ? "#a2926a" : "#97875a"; c.fillRect(x0, y0, wide, high);
  c.globalCompositeOperation = "source-atop";
  for (let i = 0; i < wide * high * 5; i++) {
    const h = Math.imul(i + 1, 2654435761) >>> 0;
    c.fillStyle = h & 1 ? "#85764e" : "#b0a076";
    c.fillRect(x0 + ((h >>> 3) % 997) / 997 * wide, y0 + ((h >>> 13) % 991) / 991 * high, 1 / k, 1 / k);
  }
  g.globalAlpha = 0.82; g.drawImage(m, 0, 0, wide * PX, high * PX); g.globalAlpha = 1;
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
/** Buildings appear at normal strategy zoom and reach full detail before close inspection. */
export const settlementDetailAlpha = (scale: number) => Math.max(0, Math.min(1, (scale - 1.0) / 1.5));

export function drawTowns(ctx: CanvasRenderingContext2D, w: World, cam: Camera, width: number, height: number, blocked: (u: number, v: number) => boolean = () => false): void {
  const a = w.admin, s = cam.scale, detail = settlementDetailAlpha(s);
  // Flat ground marks (rivers, roads, bridges) draw through the shared projection;
  // upright sprites draw at screen positions computed with toScreen-style helpers.
  const S = (u: number, v: number): [number, number] => [(isoX(u, v) - cam.x) * s, (isoY(u, v) - cam.y) * s];
  const X = (u: number, v: number) => S(u, v)[0], Y = (u: number, v: number) => S(u, v)[1];
  const onScreen = (x: number, y: number, pad: number) => x > -pad && y > -pad && x < width + pad && y < height + pad;
  const onGround = (u: number, v: number, pad: number) => onScreen(...S(u, v), pad);
  const center = (t: number) => ({ x: (t % w.grid.width) + 0.5, y: Math.floor(t / w.grid.width) + 0.5 });
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";

  // Earthy banks under every river first, then the water.
  for (const [color, wide] of [["#8d8a5e", 1.6], ["#3f86ad", 0.8]] as const) {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, s * wide);
    for (const line of a.rivers ?? []) {
      ctx.beginPath();
      line.forEach((t, i) => { const c = center(t); if (i) ctx.lineTo(X(c.x, c.y), Y(c.x, c.y)); else ctx.moveTo(X(c.x, c.y), Y(c.x, c.y)); });
      ctx.stroke();
    }
  }

  // Crossings, as 2:1 tile diamonds over the river strokes and mountain art. Roads and towns still draw on top.
  const diamond = (x: number, y: number, half: number, color: string) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(X(x - half, y - half), Y(x - half, y - half));
    for (const [du, dv] of [[half, -half], [half, half], [-half, half]]) ctx.lineTo(X(x + du, y + dv), Y(x + du, y + dv));
    ctx.fill();
  };
  if (s > 1) {
    // Mountain pass: a worn dirt trail.
    for (const t of a.passes ?? []) {
      const c = center(t);
      if (!onGround(c.x, c.y, 2 * s)) continue;
      diamond(c.x, c.y, 0.65, "#a58a5c"); diamond(c.x - 0.1, c.y - 0.1, 0.4, "#c3ac7e");
    }
    // Ford: a pale bank wide enough to break the river, with stepping stones lit from the upper left.
    for (const t of a.fords ?? []) {
      const c = center(t);
      if (!onGround(c.x, c.y, 2 * s)) continue;
      diamond(c.x, c.y, 0.85, "#d8cba8");
      if (s > 4) for (const [du, dv] of [[-0.35, 0.1], [0.05, -0.05], [0.4, -0.25]]) {
        diamond(c.x + du + 0.05, c.y + dv + 0.05, 0.14, "#6f6757"); diamond(c.x + du, c.y + dv, 0.11, "#a89e88");
      }
    }
  }

  // Fields lie under everything else.
  if (detail) for (const [id, town] of a.towns.entries()) {
    const at = a.settlements[id], c = center(at.tile);
    if (!town || at.country < 0 || !onGround(c.x, c.y, 20 * s)) continue;
    [...town.fields].sort((p, q) => p.y - q.y).forEach((f) => {
      const grown = Math.min(1, (w.tick - f.at + 1) / 40), [x, y] = S(c.x + f.x, c.y + f.y);
      ctx.globalAlpha = detail * (0.3 + 0.7 * grown);
      // A 2:1 plot, same projection as the buildings, inside the reserved 2.6 x 1.6 rectangle.
      const A = 1.5, B = 1.1;
      const P = (u: number, v: number): [number, number] => [x + (1.3 + (B - A) / 2 + u - v) * s, y + (0.8 - (A + B) / 4 + (u + v) / 2) * s];
      const quad = (color: string, m: number, drop = 0) => {
        ctx.fillStyle = color; ctx.beginPath();
        for (const [u, v] of [[m, m], [A - m, m], [A - m, B - m], [m, B - m]]) { const [px, py] = P(u, v); ctx.lineTo(px, py + drop * s); }
        ctx.fill();
      };
      const stage = f.stage ?? 0, ease = Math.min(1, (w.tick - (f.grew ?? f.at) + 1) / 40);
      const growth = stage ? (stage - 1 + ease) / MATURE : 0; // 0 bare beds, 1 ready to reap
      const row = (color: string, v: number, wide: number, dash: number[] = []) => {
        ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, s * wide); ctx.setLineDash(dash.map((d) => d * s));
        ctx.beginPath(); ctx.moveTo(...P(0.1, v)); ctx.lineTo(...P(0.1 + (A - 0.2) * grown, v)); ctx.stroke();
      };
      // Dry crops sit in tilled earth; water crops stand in flooded beds behind mud bunds.
      const paddy = !!f.paddy, seed = Math.abs(Math.round(f.x * 7 + f.y * 13)), wheat = seed % 3 !== 0;
      quad("#4a3a22", 0, 0.08); quad(paddy ? "#a58a5c" : "#8d7a4c", 0); quad(paddy ? "#4f7f86" : "#6d5331", 0.07);
      for (let k = 0; k < 5; k++) {
        const v = 0.15 + k * 0.2;
        if (!paddy) row("#4f3820", v + 0.07, 0.06);
        else if (k % 2) row("#a9cfd0", v + 0.08, 0.025, [0.16, 0.3]); // glints on the water
        if (!stage) continue;
        const tall = (0.05 + 0.15 * growth) * s, ripe = stage === MATURE && ease > 0.6;
        for (let u = 0.14; u < A - 0.1; u += s > 6 ? (stage === MATURE ? 0.11 : 0.17) : 0.22) {
          const jit = ((k * 7 + Math.round(u * 40) + seed) % 3) * 0.012, [px, py] = P(u + jit, v);
          const stalk = paddy ? "#3f6b34" : wheat ? "#a8842f" : "#4f6d2c";
          const head = paddy ? (ripe ? "#c9c65a" : "#7fb552") : wheat ? (ripe ? "#e8c766" : "#8fa844") : "#8cb04e";
          ctx.fillStyle = stalk; ctx.fillRect(px - s * 0.03, py - tall * 0.6, s * 0.06, tall * 0.6);
          ctx.fillStyle = head; ctx.fillRect(px - s * 0.045, py - tall, s * 0.09, tall * 0.5);
        }
      }
      if (paddy) for (const u of [A / 3, (A * 2) / 3]) { ctx.strokeStyle = "#a58a5c"; ctx.lineWidth = Math.max(1, s * 0.05); ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(...P(u, 0.07)); ctx.lineTo(...P(u, B - 0.07)); ctx.stroke(); }
      ctx.setLineDash([]);
      // Fence posts along the two near edges of a worked dry field.
      if (s > 6 && stage && !paddy) for (let k = 0; k <= 6; k++) for (const [px, py] of [P((A * k) / 6, B), P(A, (B * k) / 6)]) { ctx.fillStyle = "#3f2f1c"; ctx.fillRect(px - s * 0.03, py - s * 0.1, s * 0.06, s * 0.13); }
      // A mature farm keeps its own silo at the back corner.
      if (stage === MATURE) drawProp(ctx, "silo", x + 0.3 * s, y + 0.5 * s, s * 0.75);
    });
  }

  const laid: { p: [number, number][]; upTo: number; wide: number; alpha: number }[] = [];
  if (s > 2) for (const r of a.roads) {
    if (!r) continue;
    const p = points(w, r);
    if (!p.some(([u, q]) => onGround(u, q, 2 * s))) continue;
    const upTo = r.finished ? p.length - 1 : Math.floor((r.done / (r.path.length - 1)) * (p.length - 1));
    // The stretch still to be built shows as a pegged-out road plot.
    if (!r.finished) {
      ctx.globalAlpha = r.open ? 1 : 0.4;
      let gap = 0;
      for (let i = Math.max(1, upTo + 1); i < p.length; i++) {
        gap += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        if (gap < 1.1) continue;
        gap = 0;
        const [px, py] = S(p[i][0], p[i][1]);
        if (onScreen(px, py, s)) drawProp(ctx, "roadPlot", px, py, s);
      }
    }
    if (upTo >= 1) laid.push({ p, upTo, wide: [0.42, 0.48, 0.54, 0.62][r.level], alpha: r.open ? 1 : 0.3 });
  }
  // Roads between towns are dirt (tiles are for town streets); busier ones are wider. Verges go down first so junctions merge.
  if (laid.length) {
    // Stroked through the ground transform so the dirt grain lies on the projected ground.
    ctx.save();
    groundTransform(ctx, cam);
    const earth = ctx.createPattern(dirtTile(), "repeat")!;
    earth.setTransform(new DOMMatrix([1 / 32, 0, 0, 1 / 32, 0, 0])); // pattern space is ground units now
    ctx.lineWidth = Math.max(1, s * 0); // lineWidth set per road below, in ground units
    for (const verge of [true, false]) for (const { p, upTo, wide, alpha } of laid) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = verge ? "#81724a" : earth;
      ctx.lineWidth = wide + (verge ? 0.1 : 0);
      ctx.beginPath();
      for (let i = 0; i <= upTo; i++) i ? ctx.lineTo(p[i][0], p[i][1]) : ctx.moveTo(p[0][0], p[0][1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Far out, a town still reads as a cluster of terracotta roofs.
  if (detail < 1 && s > 0.5) {
    ctx.globalAlpha = 1 - detail;
    const r = Math.max(1.5, s * 0.9);
    for (const [id, town] of a.towns.entries()) {
      const at = a.settlements[id], c = center(at.tile);
      if (!town || at.country < 0 || !onGround(c.x, c.y, 20 * s)) continue;
      const [lx0, ly0] = S(c.x, c.y);
      for (const b of town.buildings) {
        // Layout offsets are already projected: they add straight onto the town's screen point.
        const x = lx0 + b.x * s, y = ly0 + b.y * s;
        ctx.fillStyle = "#e8d9b4"; ctx.fillRect(x - r * 0.8, y, r * 1.6, r * 0.7);
        ctx.fillStyle = "#a4472b"; ctx.beginPath(); ctx.moveTo(x - r, y + 0.5); ctx.lineTo(x, y - r * 0.8); ctx.lineTo(x + r, y + 0.5); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  if (detail) for (const [id, town] of a.towns.entries()) {
    const at = a.settlements[id], c = center(at.tile);
    if (!town || at.country < 0 || !onGround(c.x, c.y, 20 * s)) continue;
    ctx.globalAlpha = detail;
    const layer = townLayer(w, town, id, blocked);
    // The layer canvas is painted in projected town-local units; the town's projected
    // ground point anchors it. Draw order across towns follows projected Y.
    const [lx, ly] = S(c.x, c.y);
    ctx.drawImage(layer.canvas, lx + layer.x * s, ly + layer.y * s, layer.w * s, layer.h * s);
    // Only building sites and outlying works are drawn live.
    for (const b of [...town.works, ...town.buildings.filter((q) => w.tick - q.at < SCAFFOLD)]) {
      const img = sprite(b.kind, b.stage, b.look, b.turn, b.style, b.family);
      const bw = SIZE[b.kind][0] * s, bh = SIZE[b.kind][1] * s;
      // Works sit at world-tile offsets; construction sites at pre-projected plot offsets.
      const world = town.works.includes(b);
      const [bx, by] = world ? S(c.x + b.x, c.y + b.y) : [lx + b.x * s, ly + b.y * s];
      const x = bx - bw / 2, y = by + FOOT[b.kind] * s - bh;
      const t = Math.min(1, (w.tick - b.at) / SCAFFOLD);
      if (t >= 1) {
        ctx.drawImage(img, x, y, bw, bh);
        continue;
      }
      // Foundation, frame, walls, roof, all on the same 2:1 footprint as the finished house.
      const stage = Math.floor(t * 4), hw = bw * 0.42, mx = x + bw / 2, my = y + bh - hw / 2, up = bh * 0.45;
      const corners: [number, number][] = [[mx - hw, my], [mx, my - hw / 2], [mx + hw, my], [mx, my + hw / 2]];
      const ring = (lift: number) => { ctx.beginPath(); corners.forEach(([px, py], i) => (i ? ctx.lineTo(px, py - lift) : ctx.moveTo(px, py - lift))); ctx.closePath(); };
      ctx.fillStyle = "#9a9283"; ring(0); ctx.fill();
      if (stage >= 2) {
        const part = stage === 2 ? 0.6 : 1;
        ctx.drawImage(img, 0, img.height * (1 - part), img.width, img.height * part, x, y + bh * (1 - part), bw, bh * part);
      }
      if (stage >= 1) {
        ctx.strokeStyle = "#7a5530"; ctx.lineWidth = Math.max(1, s * 0.08);
        ring(up); ctx.stroke(); ring(up / 2); ctx.stroke();
        ctx.beginPath(); for (const [px, py] of corners) { ctx.moveTo(px, py); ctx.lineTo(px, py - up); }
        ctx.moveTo(...corners[0]); ctx.lineTo(corners[3][0], corners[3][1] - up); ctx.lineTo(...corners[2]);
        ctx.stroke();
      }
    }
    // Flags stir above the cached layer, so nothing has to be repainted.
    town.buildings.forEach((b, i) => {
      if ((b.kind !== "barracks" && b.kind !== "monument") || w.tick - b.at < SCAFFOLD) return;
      const flags = cloth.get(sprite(b.kind, b.stage, b.look, b.turn, b.style, b.family)) ?? [];
      const [bw, bh] = SIZE[b.kind].map((n) => n * s), px = bw / ART_PX[b.kind][0];
      flags.forEach((f, j) => drawFlag(ctx, lx + b.x * s - bw / 2 + f.x * px, ly + (b.y + FOOT[b.kind]) * s - bh + f.y * px, 8, 6, px, id + i + j, { color: f.color, sway: 2 }));
    });
    if (s > 4) drawPeople(ctx, w, town, at, (_u, _v) => lx, (_u, _v) => ly, s);
  }

  drawSites(ctx, w, (u, v) => X(u, v), (u, v) => Y(u, v), s);

  // Plank bridges where finished roads cross a river.
  if (s > 2) for (const road of a.roads) {
    if (!road?.finished) continue;
    for (const p of points(w, road)) {
      if (!a.wet?.has(Math.floor(p[1]) * w.grid.width + Math.floor(p[0])) || !onGround(p[0], p[1], 2 * s)) continue;
      const [px, py] = S(p[0], p[1]);
      ctx.fillStyle = "#4d3a24"; ctx.fillRect(px - s * 0.7, py - s * 0.5, s * 1.4, s);
      ctx.fillStyle = "#c79c63"; ctx.fillRect(px - s * 0.6, py - s * 0.3, s * 1.2, s * 0.6);
    }
  }

  // Town bridges: a deck from bank to bank, heavier with each tier, lit from the upper left.
  if (s > 2) for (const town of a.towns) {
    if (!town?.bridge?.tier) continue;
    const { tier, tile, banks } = town.bridge, mid = center(tile);
    if (!onGround(mid.x, mid.y, 6 * s)) continue;
    const [from, to] = banks.map((t) => { const c = center(t); return S(c.x, c.y); });
    const wide = s * [1, 1.2, 1.3][tier - 1], len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    // Unit normal of the deck, turned to face the lower side of the screen.
    let nx = (from[1] - to[1]) / len, ny = (to[0] - from[0]) / len;
    if (ny < 0) { nx = -nx; ny = -ny; }
    const strip = (off: number, thick: number, color: string) => {
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, thick); ctx.beginPath();
      ctx.moveTo(from[0] + nx * off, from[1] + ny * off); ctx.lineTo(to[0] + nx * off, to[1] + ny * off); ctx.stroke();
    };
    const [edge, deck] = [["#4d3a24", "#c79c63"], ["#33261a", "#8a6038"], ["#4f4a40", "#a89e88"]][tier - 1];
    ctx.lineCap = "butt";
    strip(0, wide, edge);
    strip(-wide * 0.05, wide * 0.65, deck);
    if (tier === 2) {
      ctx.fillStyle = "#c79c63";
      for (const f of [0.1, 0.5, 0.9]) for (const side of [-0.45, 0.45])
        ctx.fillRect(from[0] + (to[0] - from[0]) * f + nx * wide * side - s * 0.08, from[1] + (to[1] - from[1]) * f + ny * wide * side - s * 0.25, s * 0.16, s * 0.3);
    } else if (tier === 3) {
      // Arch shadow in the downstream face, then a parapet along each side.
      ctx.fillStyle = "#2c4d63"; ctx.beginPath();
      ctx.ellipse((from[0] + to[0]) / 2 + nx * wide * 0.5, (from[1] + to[1]) / 2 + ny * wide * 0.5, len * 0.18, s * 0.22, Math.atan((to[1] - from[1]) / (to[0] - from[0])), Math.PI, Math.PI * 2);
      ctx.fill();
      strip(-wide * 0.45, s * 0.2, "#d8cba8");
      strip(wide * 0.45, s * 0.2, "#6f6757");
    }
    ctx.lineCap = "round";
  }

  // Carts shuttle along finished, open roads; bigger towns send more.
  if (detail) for (const r of a.roads) {
    if (!r?.finished || !r.open) continue;
    const p = points(w, r), n = p.length - 1;
    const carts = cartCount(w, r);
    for (let i = 0; i < carts; i++) {
      const phase = ((w.tick * 0.45 + (i * 2 * n) / carts) % (2 * n));
      const u = phase > n ? 2 * n - phase : phase, k = Math.min(n - 1, Math.floor(u)), f = u - k;
      const wx = p[k][0] + (p[k + 1][0] - p[k][0]) * f, wy = p[k][1] + (p[k + 1][1] - p[k][1]) * f;
      const [x, y] = S(wx, wy);
      if (!onScreen(x, y, s)) continue;
      ctx.globalAlpha = detail;
      // Turned to follow the projected road direction.
      const way = phase > n ? -1 : 1;
      const du = (p[k + 1][0] - p[k][0]) * way, dv = (p[k + 1][1] - p[k][1]) * way;
      drawTeam(ctx, i % 2 ? "horse" : "ox", x, y, s, Math.atan2(isoY(du, dv), isoX(du, dv)), (w.tick + r.from + i) & 1);
    }
  }
  ctx.restore();
}
