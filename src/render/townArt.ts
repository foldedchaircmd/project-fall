import { drawSites } from "./siteArt";
import { drawPeople } from "./peopleArt";
/** Original pixel art for towns, fields, roads and carts. Sprites are drawn once, then scaled. */
import { cartCount, SCAFFOLD, type Town, type Kind, type Road } from "../sim/towns";
import type { World } from "../sim/world";
import type { Camera } from "./renderer";

const INK: Record<string, string> = { k: "#3a2a1c", r: "#b8452f", R: "#8f2f22", w: "#ead9b0", W: "#c8b187", d: "#5a3b22", s: "#8d8a83", S: "#bbb7ac", y: "#e5b84b", b: "#3f6ea5", t: "#a57a43", g: "#4d6b35" };
const ART: Record<"hut" | "mine" | "ox" | "horse", string[]> = {
  ox: [".wwww.........", "wwwwww..y...kk", "wwwwww..b..ddd", "ttttttttttdddd", ".kk...kk..d..d", ".kk...kk..d..d"],
  horse: [".wwww.......d.", "wwwwww..y...dd", "wwwwww..b..kd.", "ttttttttttttt.", ".kk...kk..t..t", ".kk...kk..t..t"],
  hut: ["...gg...", ".gggggg.", "gggggggg", ".tdtdtd.", ".tdddtd.", "dd......"],
  mine: ["...ss...", ".ssSSss.", "ssSSSSss", "sdkkkkds", "sdkkkkds", "sdkkkkds"],
};
/** Footprint in tiles. */
const SIZE: Record<Kind, [number, number]> = { house: [1.6, 1.3], market: [1.9, 1.5], workshop: [1.8, 1.45], barn: [1.8, 1.4], hall: [2.8, 1.9], hut: [1.15, 0.86], mine: [1.15, 0.86] };
const PX = 12; // cached pixels per tile
const ROOF: Partial<Record<Kind, [string, string]>> = { house: ["#c96a42", "#9c4630"], hall: ["#b8452f", "#8f2f22"], workshop: ["#8293a8", "#5d6b80"], barn: ["#c09a55", "#93703a"] };

const sprites = new Map<string, HTMLCanvasElement>();
function sprite(kind: keyof typeof ART | Kind, turned = false): HTMLCanvasElement {
  const key = kind + turned;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const box = (color: string, x: number, y: number, w: number, h: number) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  if (kind === "hut" || kind === "mine" || kind === "ox" || kind === "horse") {
    const rows = ART[kind];
    c.width = rows[0].length; c.height = rows.length;
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (INK[ch]) box(INK[ch], x, y, 1, 1); }));
  } else {
    const [tw, th] = turned ? [SIZE[kind][0] * 0.75, SIZE[kind][1] * 1.15] : SIZE[kind];
    const W = (c.width = Math.round(tw * PX)), H = (c.height = Math.round(th * PX)), eave = H - Math.round(H * 0.28);
    const roof = ROOF[kind];
    if (!roof) { // market: paved square with awnings
      box("#d8cfb2", 0, 0, W, H);
      [["#d98a2b", 2, 2], ["#3f6ea5", W / 2 + 1, 4], ["#b8452f", 5, H - 8]].forEach(([color, x, y]) => {
        box("#5a3b22", +x, +y + 5, 8, 2);
        for (let k = 0; k < 8; k += 2) { box(String(color), +x + k, +y, 1, 5); box("#f1e6c8", +x + k + 1, +y, 1, 5); }
      });
    } else {
      box("#ece0c2", 1, eave, W - 2, H - eave);
      for (let x = 3; x < W - 3; x += 5) box("#5a3b22", x, eave + 1, 2, 2);
      if (turned) { box(roof[0], 0, 0, W / 2, eave); box(roof[1], W / 2, 0, W / 2, eave); }
      else { box(roof[0], 0, 0, W, eave / 2); box(roof[1], 0, eave / 2, W, eave / 2); }
      g.fillStyle = "#0002";
      for (let k = 2; k < (turned ? eave : W); k += 3) turned ? g.fillRect(0, k, W, 1) : g.fillRect(k, 0, 1, eave);
      box("#e8a06f", turned ? W / 2 - 1 : 0, turned ? 0 : eave / 2 - 1, turned ? 1 : W, turned ? eave : 1); // ridge
    }
  }
  sprites.set(key, c);
  return c;
}

const layers = new WeakMap<Town, { key: string; canvas: HTMLCanvasElement }>();
/** Streets, walls and finished buildings, redrawn only when the town changes. */
function townLayer(w: World, town: Town, id: number): HTMLCanvasElement {
  const done = town.buildings.filter((b) => w.tick - b.at >= SCAFFOLD).sort((p, q) => p.y - q.y);
  const key = `${id}:${town.buildings.length}:${done.length}`;
  let layer = layers.get(town);
  if (layer?.key === key) return layer.canvas;
  const canvas = layer?.canvas ?? document.createElement("canvas");
  canvas.width = 15 * PX; canvas.height = 11 * PX; // also clears it
  layers.set(town, { key, canvas });
  const g = canvas.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  const X = (x: number) => (x + 7.5) * PX, Y = (y: number) => (y + 5.5) * PX;
  const box = (color: string, x: number, y: number, bw: number, bh: number) => { g.fillStyle = color; g.fillRect(X(x), Y(y), bw * PX, bh * PX); };
  // Trodden ground, then streets as long as the houses on them.
  for (const b of town.buildings) box("#b9ad7c", b.x - 0.9, b.y - 0.7, 1.8, 1.4);
  let top = 0, bottom = 0;
  for (const street of [-3, 0, 3]) {
    const on = town.buildings.filter((b) => Math.abs(b.y - street) <= 1);
    if (!on.length) continue;
    top = Math.min(top, street); bottom = Math.max(bottom, street);
    const left = Math.min(0, ...on.map((b) => b.x)), right = Math.max(0, ...on.map((b) => b.x));
    box("#d6c59a", left, street - 0.18, right - left, 0.36);
  }
  box("#d6c59a", -0.18, top, 0.36, bottom - top);
  for (const [tx, ty] of [[-6.8, -1.5], [6.7, 1.4], [-4.5, 4.9], [3.8, -4.9], [6.4, -3], [-6.3, 2.8]]) {
    for (const [color, r, d] of [["#3f5a2c", 0.45, 0.1], ["#5f8040", 0.38, 0]] as const) {
      g.fillStyle = color; g.beginPath(); g.arc(X(tx + d), Y(ty + d), r * PX, 0, 7); g.fill();
    }
  }
  for (const b of done) {
    if (b.kind === "hall") { // walled compound with gates on the main street
      box("#cdb98c", -2.3, -3.1, 4.6, 3.2);
      for (const y of [-3.1, -0.15]) for (const x of [-2.3, 0.45]) box("#a7a49b", x, y, 1.85, 0.25);
      for (const x of [-2.3, 2.05]) box("#a7a49b", x, -3.1, 0.25, 3.2);
    }
    const turned = b.kind === "house" && (b.x + b.y) % 2 !== 0, img = sprite(b.kind, turned);
    g.save();
    g.translate(X(b.x), Y(b.kind === "hall" ? -1.5 : b.y));
    if (b.kind !== "hall") g.rotate((Math.abs(b.x * 7 + b.y * 13) % 5 - 2) * 0.07);
    g.fillStyle = "#0004"; g.fillRect(-img.width / 2 + 3, -img.height / 2 + 3, img.width, img.height);
    g.drawImage(img, -img.width / 2, -img.height / 2);
    g.restore();
    if (b.kind === "hall") for (const x of [-2.5, 1.85]) for (const y of [-3.3, -0.35]) { box("#5f5b52", x, y, 0.65, 0.65); box("#dcd8cc", x + 0.08, y + 0.08, 0.49, 0.45); }
  }
  return canvas;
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

export function drawTowns(ctx: CanvasRenderingContext2D, w: World, cam: Camera, width: number, height: number): void {
  const a = w.admin, s = cam.scale, detail = detailAlpha(s);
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
    ctx.drawImage(townLayer(w, town, id), X(c.x - 7.5), Y(c.y - 5.5), 15 * s, 11 * s);
    // Only building sites and outlying works are drawn live.
    for (const b of [...town.works, ...town.buildings.filter((q) => w.tick - q.at < SCAFFOLD)]) {
      const img = sprite(b.kind);
      const bw = SIZE[b.kind][0] * s, bh = SIZE[b.kind][1] * s, x = X(c.x + b.x) - bw / 2, y = Y(c.y + b.y) + s / 2 - bh;
      const t = Math.min(1, (w.tick - b.at) / SCAFFOLD);
      if (t >= 1) {
        ctx.fillStyle = "#0004"; ctx.fillRect(x + bw * 0.15, y + bh - s * 0.1, bw * 0.85, s * 0.2);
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
