/** Deterministic pixel-art scenery drawn over the simulation grid. Visual only.
 *  Chunks are painted in projected (screen-aligned) space: each canvas pixel is
 *  mapped back to world through the isometric inverse, so ground follows the
 *  projection while trees and mountains stay upright. */
import features from "../geo/features.json";
import { projection, REGIONS } from "../geo/regions";
import type { MapId } from "../geo/regions";
import { Terrain } from "../sim/grid";
import type { Grid } from "../sim/grid";
import { visibleWorld, type View } from "./iso";
import { RIVER_WIDTH, RiverMask } from "./riverMask";

const CHUNK = 256;
const CACHE_LIMIT = 160; // chunks kept across zoom levels, so zooming back never repaints
type Ctx = CanvasRenderingContext2D;
const SPRITES = {
  pine: ["...a...", "..aab..", ".aaabb.", "..aab..", ".aaabb.", "aaaabbb", "...t..."],
  oak: ["..aaa..", ".aaaab.", "aaaabbb", "aaabbbb", ".abbbb.", "...t...", "...t..."],
  palm: [".aa.bb.", "aaaabbb", "a..t..b", "...t...", "...t...", "..tt..."],
};
const GREENS = [["#71815d", "#536b49"], ["#657853", "#4e6446"], ["#849064", "#657650"]];

export function hash(x: number, y: number, s: number): number {
  let v = (Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ s) | 0;
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number, cell: number, s: number): number {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const tx = ease(x / cell - gx), ty = ease(y / cell - gy);
  const top = hash(gx, gy, s) * (1 - tx) + hash(gx + 1, gy, s) * tx;
  const low = hash(gx, gy + 1, s) * (1 - tx) + hash(gx + 1, gy + 1, s) * tx;
  return top * (1 - ty) + low * ty;
}
const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
/** Upright scenery, in art pixels (4 to a tile unit), anchored where it meets the ground. */
type Art = { canvas: HTMLCanvasElement; ax: number; ay: number };
const arts = new Map<string, Art>();
function art(key: string, w: number, h: number, ax: number, ay: number, paint: (c: Ctx) => void): Art {
  let a = arts.get(key);
  if (a) return a;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  paint(canvas.getContext("2d")!);
  arts.set(key, (a = { canvas, ax, ay }));
  return a;
}
const shape = (c: Ctx, color: string, ...p: [number, number][]) => {
  c.fillStyle = color; c.beginPath(); for (const q of p) c.lineTo(...q); c.fill();
};
/** Sun from the upper left, as on the buildings: the shadow lies to the right. */
function tree(kind: keyof typeof SPRITES, green: number): Art {
  const rows = SPRITES[kind], h = rows.length, [a, b] = GREENS[green];
  return art(`${kind}${green}`, 12, h + 3, 4, h, (c) => {
    shape(c, "rgba(30,45,25,.32)", [2, h], [6, h - 2], [11, h], [6, h + 2]);
    rows.forEach((row, j) => [...row].forEach((k, i) => {
      if (k !== ".") box(c, k === "a" ? a : k === "b" ? b : "#5b422b", 1 + i, j, 1, 1);
    }));
  });
}
/** A four-sided mountain on a 2:1 base: lit western face, shaded eastern face. */
function peakArt(h: number, snow: boolean): Art {
  const w = h, d = h / 2;
  return art(`peak${h}${snow}`, w * 2 + 6, Math.ceil(h + d), w, h, (c) => {
    const top: [number, number] = [w, 0], l: [number, number] = [0, h], f: [number, number] = [w, h + d], r: [number, number] = [w * 2, h];
    shape(c, "rgba(50,42,28,.28)", f, r, [w * 2 + 5, h + 1]);
    shape(c, "#b4a283", top, l, f);
    shape(c, "#77664d", top, f, r);
    shape(c, "#9b896b", top, [w * 0.45, h * 0.8], [w * 0.7, h + d * 0.4]);
    shape(c, "#655641", top, [w * 1.4, h * 0.85], f);
    if (!snow) return;
    const t = 0.34, mix = (p: [number, number]): [number, number] => [w + (p[0] - w) * t, p[1] * t];
    shape(c, "#f3f1e7", top, mix(l), [w * 0.9, h * 0.3], mix(f));
    shape(c, "#c6ced1", top, mix(f), [w * 1.1, h * 0.28], mix(r));
  });
}
export class TerrainArt {
  private readonly cache = new Map<string, HTMLCanvasElement>();
  private readonly land: Float32Array;
  private readonly depth: Float32Array;
  private readonly biome: Uint8Array;
  private readonly lat: Float32Array;
  private readonly rivers: [number, number][][] = [];

  private readonly water: RiverMask;

  private readonly grid: Grid;
  private readonly seed: number;

  constructor(grid: Grid, region: MapId, seed: number) {
    this.grid = grid;
    this.seed = seed;
    const { width, height } = grid;
    this.water = new RiverMask(width, height);
    const terrain = grid.terrain.toArray();
    this.land = Float32Array.from(terrain, (t) => (t === Terrain.Ocean ? 0 : 1));
    // Distance from land (two-pass), for shallow and deep water.
    const d = (this.depth = Float32Array.from(this.land, (l) => (l ? 0 : 30)));
    for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i], (d[i - 1] ?? 30) + 1, (d[i - width] ?? 30) + 1);
    for (let i = d.length - 1; i >= 0; i--) d[i] = Math.min(d[i], (d[i + 1] ?? 30) + 1, (d[i + width] ?? 30) + 1);
    // Preserve actual forest terrain. It must not be flattened into generic grass.
    this.biome = Uint8Array.from(terrain, (t) => t === Terrain.Mountain ? 1 : t === Terrain.Forest ? 3 : 0);
    this.lat = new Float32Array(height).fill(45);
    if (region === "procedural") return;

    const project = projection(region, width, height);
    const [west, , east] = REGIONS[region].bounds;
    for (let row = 0; row < height; row++) {
      let lo = -89, hi = 89;
      for (let n = 0; n < 20; n++) {
        const mid = (lo + hi) / 2;
        if (project((west + east) / 2, mid)[1] > row) lo = mid; else hi = mid;
      }
      this.lat[row] = lo;
    }
    const mask = document.createElement("canvas");
    mask.width = width;
    mask.height = height;
    const m = mask.getContext("2d", { willReadFrequently: true })!;
    for (const shift of [-360, 0, 360]) {
      const to = ([lon, lat]: number[]) => project(lon + shift, lat);
      for (const [rings, color] of [[features.deserts, "#0f0"], [features.mountains, "#f00"]] as const) {
        for (const ring of rings) {
          m.beginPath();
          for (const p of ring) m.lineTo(...to(p));
          m.fillStyle = color;
          m.fill();
        }
      }
      for (const line of features.rivers) {
        const points = line.map(to);
        if (points.some(([x, y]) => x >= 0 && x < width && y >= 0 && y < height)) {
          this.rivers.push(points);
          this.water.add(points);
        }
      }
    }
    const pixels = m.getImageData(0, 0, width, height).data;
    for (let i = 0; i < this.biome.length; i++) {
      // Real-world desert/mountain masks take priority; retain forest tiles elsewhere.
      this.biome[i] = pixels[i * 4] > 128 ? 1 : pixels[i * 4 + 1] > 128 ? 2 : this.biome[i] === 3 ? 3 : 0;
    }

  }

  /** Rivers drawn elsewhere (the match's own, in these coordinates) that scenery must also avoid. */
  addRivers(lines: [number, number][][]): void {
    for (const line of lines) this.water.add(line);
    this.cache.clear();
    this.pending.clear();
  }

  riverAt(u: number, v: number): boolean {
    return this.water.at(u, v);
  }

  private sample(field: Float32Array, u: number, v: number): number {
    const { width, height } = this.grid;
    const x = Math.max(0, Math.min(width - 1.001, u)), y = Math.max(0, Math.min(height - 1.001, v));
    const i = (y | 0) * width + (x | 0), tx = x % 1, ty = y % 1;
    return (field[i] * (1 - tx) + field[i + 1] * tx) * (1 - ty) + (field[i + width] * (1 - tx) + field[i + width + 1] * tx) * ty;
  }

  private kind(u: number, v: number): number {
    const { width, height } = this.grid;
    const x = Math.max(0, Math.min(width - 1, u | 0)), y = Math.max(0, Math.min(height - 1, v | 0));
    return this.biome[y * width + x];
  }

  /** Least recently used goes first: a hit moves the chunk to the back of the line. */
  private touch(key: string): HTMLCanvasElement | undefined {
    const hit = this.cache.get(key);
    if (hit) { this.cache.delete(key); this.cache.set(key, hit); }
    return hit;
  }

  private readonly pending = new Map<string, Generator<void, HTMLCanvasElement>>();

  private chunk(p: number, cx: number, cy: number): HTMLCanvasElement {
    const job = this.paint(p, cx, cy);
    for (;;) { const step = job.next(); if (step.done) return step.value; }
  }

  /** Projected extent of one chunk canvas: the world square's diamond plus margin for upright art. */
  private static extent(p: number, cx: number, cy: number) {
    const span = CHUNK / p, u0 = cx * span, v0 = cy * span;
    return { span, u0, v0, X0: u0 - v0 - span - 2, Y0: (u0 + v0) / 2 - 6, W: Math.ceil((2 * span + 4) * p), H: Math.ceil((span + 8) * p) };
  }

  /** Paints one chunk in projected space, pausing every 8 rows so a frame never waits for all of it. */
  private *paint(p: number, cx: number, cy: number): Generator<void, HTMLCanvasElement> {
    const key = `${p}:${cx}:${cy}`;
    let canvas = this.touch(key);
    if (canvas) return canvas;
    const { span, u0, v0, X0, Y0, W, H } = TerrainArt.extent(p, cx, cy);
    canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext("2d")!;
    const image = c.createImageData(W, H);
    const s = this.seed;
    const latAt = (v: number) => Math.abs(this.lat[Math.max(0, Math.min(this.grid.height - 1, v | 0))]);
    for (let my = 0; my < H; my++) {
      const py = Y0 + my / p;
      for (let mx = 0; mx < W; mx++) {
        const px = X0 + mx / p;
        // Inverse projection: this screen-aligned pixel's world coordinates.
        const u = py + px / 2, v = py - px / 2;
        const at = (my * W + mx) * 4;
        if (u < 0 || v < 0 || u >= this.grid.width || v >= this.grid.height) continue; // transparent beyond the map
        // Only this chunk's own square (plus a tile of overlap): the rest of the rectangle belongs to
        // neighbours, and opaque ground here would bury their trees and mountains.
        if (u < u0 - 1 || u >= u0 + span + 1 || v < v0 - 1 || v >= v0 + span + 1) continue;
        // Noise is sampled in map space, so nothing moves with zoom.
        const ax = Math.floor(u * 4), ay = Math.floor(v * 4);
        const l = this.sample(this.land, u - 0.5, v - 0.5) + (noise(ax, ay, 5, s) - 0.5) * 0.3;
        let color: number[];
        if (l <= 0.5) {
          const d = this.sample(this.depth, u - 0.5, v - 0.5) + (noise(ax, ay, 14, s) - 0.5) * 1.5;
          color = l > 0.36 ? [170, 214, 208] : d < 1.4 ? [66, 141, 170] : d < 3.5 ? [48, 111, 151] : d + noise(ax, ay, 90, s + 11) * 9 < 14 ? [39, 92, 135]
            : noise(ax, ay, 130, s + 12) > 0.56 ? [29, 71, 112] : [33, 80, 123];
          if (hash(ax >> 2, ay, s) > 0.985) color = color.map((n) => n + 16);
        } else {
          const wobble = (noise(ax, ay, 9, s + 1) - 0.5) * 2.5;
          const kind = this.kind(u + wobble, v + wobble), lat = latAt(v) + (noise(ax, ay, 40, s + 8) - 0.5) * 9;
          const shade = noise(ax, ay, 22, s + 2) + (noise(ax, ay, 7, s + 3) - 0.5) * 0.5;
          const tones = l < 0.66 ? [[213, 194, 138], [213, 194, 138]] : lat > 68 ? [[221, 226, 220], [205, 214, 211]]
            : kind === 2 ? [[210, 183, 121], [199, 169, 108]] : kind === 1 ? [[143, 145, 92], [128, 130, 84]]
            : kind === 3 ? [[119, 130, 94], [107, 119, 84]]
            : lat > 59 ? [[139, 146, 111], [126, 136, 101]] : [[145, 143, 108], [131, 132, 99]];
          color = tones[shade > 0.5 ? 0 : 1];
          // Rolling relief under the ranges, lit from the screen's left.
          if (kind === 1 && l >= 0.66) {
            const lift = Math.round((noise(ax, ay, 16, s + 24) - noise(ax - 6, ay + 6, 16, s + 24)) * 70);
            color = color.map((n) => n + lift);
          }
          if (hash(ax, ay, s + 4) > 0.975) color = color.map((n) => n - 14);
        }
        image.data.set([color[0], color[1], color[2], 255], at);
      }
      if (my % 8 === 7) yield;
    }
    c.putImageData(image, 0, 0);

    // Flat ground marks (rivers, desert lines, speckles) drawn on the ground plane.
    c.save();
    c.setTransform(p, p / 2, -p, p / 2, -X0 * p, -Y0 * p);
    c.beginPath(); c.rect(u0 - 1, v0 - 1, span + 2, span + 2); c.clip();
    const stroke = (points: [number, number][], color: string, width: number, dash: number[] = []) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.setLineDash(dash);
      c.lineJoin = "round";
      c.beginPath();
      for (const [u, v] of points) c.lineTo(u, v);
      c.stroke();
    };
    // Earthy banks first, so tributaries join without a seam; widths are in tiles, so zoom never changes them.
    for (const river of this.rivers) stroke(river, "#8d8a5e", RIVER_WIDTH + 1);
    for (const river of this.rivers) stroke(river, "#3f86ad", RIVER_WIDTH);
    c.setLineDash([]);

    const dry = (ax: number, ay: number, r: number) => [-r, r].every((o) => this.sample(this.land, (ax + o) / 4 - 0.5, ay / 4 - 0.5) > 0.85);
    const step = 8;
    type Item = { mx: number; my: number; a: Art };
    const items: Item[] = [];
    const latOf = (ay: number) => latAt(ay / 4);
    for (let gy = Math.floor((v0 - 6) * 4 / step) - 1; gy <= (v0 + span + 6) * 4 / step + 1; gy++) {
      for (let gx = Math.floor((u0 - 6) * 4 / step) - 1; gx <= (u0 + span + 6) * 4 / step + 1; gx++) {
        const ax = gx * step + Math.floor(hash(gx, gy, s) * 6), ay = gy * step + Math.floor(hash(gy, gx, s) * 6);
        const tu = ax / 4, tv = ay / 4;
        if (tu < 0 || tv < 0 || tu >= this.grid.width || tv >= this.grid.height || !dry(ax, ay, 5)) continue;
        const roll = hash(gx, gy, s + 5), lat = latOf(ay), kind = this.kind(tu, tv);
        const wood = noise(ax, ay, 46, s + 6) + (lat > 50 && lat < 66 ? 0.12 : lat < 15 ? 0.1 : 0);
        let a: Art | undefined;
        if (this.water.covers(tu, tv, 5, 5, 3, 5)) continue; // ground speckles stay off the banks too
        // Dense stands with clearings between them, not an even sprinkle.
        const cover = Math.max(0.12, Math.min(0.97, (noise(ax, ay, 30, s + 14) - 0.2) * 2.6));
        // Thinning trees where open land meets forest.
        const edge = kind === 0 && [[-4, 0], [4, 0], [0, -4], [0, 4]].some(([du, dv]) => this.kind(tu + du, tv + dv) === 3);
        if (kind === 1) {
          // Ranges stand tallest in their middle and fall away into foothills.
          const core = [[-6, 0], [6, 0], [0, -6], [0, 6]].filter(([du, dv]) => this.kind(tu + du, tv + dv) === 1).length / 4;
          const h = 5 + Math.floor(core * 6 + noise(ax, ay, 34, s + 9) * 8 + roll * 2);
          a = peakArt(h, lat > 40 && h > 14);
        } else if (kind === 3 && roll < cover) {
          a = tree(lat > 48 ? "pine" : lat < 23 && hash(gx, gy, s + 15) < 0.35 ? "palm" : "oak", Math.floor(hash(gx, gy, s + 7) * GREENS.length));
        } else if (kind === 0 && lat < 66 && ((edge && roll < 0.2) || (wood > 0.84 && roll < 0.12))) {
          // Very sparse woodland-edge trees; open grassland remains open.
          a = tree(lat > 48 ? "pine" : lat < 23 ? "palm" : "oak", Math.floor(hash(gx, gy, s + 7) * GREENS.length));
        } else if (kind === 2 && roll < 0.08) {
          c.fillStyle = "#e0c88e"; c.beginPath(); c.ellipse(ax / 4, ay / 4, 1.2, 0.6, 0, 0, 7); c.fill();
          c.fillStyle = "#a98d55"; c.beginPath(); c.ellipse(ax / 4, ay / 4 + 0.25, 1.2, 0.6, 0, 0, 7); c.fill();
          continue;
        } else if (kind === 0 && roll > 0.985) {
          c.fillStyle = "#c9b77d"; c.fillRect(ax / 4, ay / 4, 0.25, 0.25);
          continue;
        }
        if (!a || this.water.covers(tu, tv, a.ax, a.canvas.width - a.ax, a.ay, a.canvas.height - a.ay)) continue;
        // Anchor in this canvas's projected pixels; skip what cannot reach the canvas.
        const mx = (tu - tv - X0) * p, my = ((tu + tv) / 2 - Y0) * p;
        if (mx < -24 || mx > W + 24 || my < -8 || my > H + 6 * p) continue;
        items.push({ mx, my, a });
      }
    }
    // Painter's order: further up the screen first, then left to right.
    items.sort((q, r) => q.my - r.my || q.mx - r.mx);
    const k2 = p / 4;
    c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0);
    // Upscaled art stays crisp pixel art; only shrinking uses smoothing.
    c.imageSmoothingEnabled = k2 < 1;
    c.imageSmoothingQuality = "high";
    const snap = (n: number) => (k2 >= 1 ? Math.round(n) : n); // whole pixels only where art is enlarged
    for (const { mx, my, a } of items) c.drawImage(a.canvas, snap(mx - a.ax * k2), snap(my - a.ay * k2), a.canvas.width * k2, a.canvas.height * k2);

    while (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, canvas);
    return canvas;
  }

  private level = 0;
  private atlas: { canvas: HTMLCanvasElement; k: number } | undefined;

  /** The strategic map, painted once straight into projected space at 2-3 pixels per tile, so it is
   *  sharp at any zoom and needs no per-frame resampling: parchment land, faint relief, inked coasts. */
  private paintAtlas(): { canvas: HTMLCanvasElement; k: number } {
    const { width, height } = this.grid, s = this.seed;
    const k = Math.min(3, Math.max(1, 4096 / (width + height)));
    const W = Math.ceil((width + height) * k), H = Math.ceil(((width + height) / 2) * k);
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext("2d")!, image = c.createImageData(W, H);
    for (let my = 0; my < H; my++) {
      const py = my / k;
      for (let mx = 0; mx < W; mx++) {
        const px = mx / k - height, u = py + px / 2, v = py - px / 2;
        if (u < 0 || v < 0 || u >= width || v >= height) continue;
        const land = this.sample(this.land, u - 0.5, v - 0.5);
        const wob = (noise(u * 6, v * 6, 5, s + 26) - 0.5) * 0.22;
        const mottle = (noise(u, v, 40, s + 21) - 0.5) * 20 + (noise(u, v, 6, s + 22) - 0.5) * 9 + (hash(mx, my, s + 23) - 0.5) * 5;
        let color: number[], tone = mottle;
        if (land + wob <= 0.5) {
          const d = this.sample(this.depth, u - 0.5, v - 0.5);
          const dotted = d >= 4.4 && d < 5.6 && ((Math.floor(u * 1.5) + Math.floor(v * 1.5)) & 1) === 0 && hash(mx >> 1, my >> 1, s) > 0.2;
          color = d < 0.9 ? [92, 112, 106] : dotted ? [142, 150, 128] : d < 3.5 ? [95, 114, 108] : [79, 99, 99];
          tone = mottle * 0.5;
        } else {
          const kind = this.kind(u + (noise(u, v, 9, s + 1) - 0.5) * 2, v + (noise(u, v, 9, s + 1) - 0.5) * 2);
          color = kind === 2 ? [204, 177, 130] : kind === 1 ? [178, 148, 110] : kind === 3 ? [170, 156, 112] : [193, 164, 122];
          // Hillshade from the north-west: strong in the mountains, a hint elsewhere.
          const rise = (a: number, b: number) => noise(a, b, 7, s + 24) + noise(a, b, 3, s + 25) * 0.4;
          tone += (rise(u, v) - rise(u + 2, v + 2)) * (kind === 1 ? 95 : 16);

          if (land + wob < 0.62) { color = [58, 56, 45]; tone = 0; } // inked shoreline
        }
        image.data.set([color[0] + tone, color[1] + tone, color[2] + tone, 255], (my * W + mx) * 4);
      }
    }
    c.putImageData(image, 0, 0);
    c.setTransform(k, k / 2, -k, k / 2, height * k, 0);
    c.strokeStyle = "rgba(70,94,96,.75)"; c.lineWidth = 0.9; c.lineJoin = "round";
    for (const river of this.rivers) { c.beginPath(); for (const point of river) c.lineTo(...point); c.stroke(); }
    return { canvas, k };
  }

  get painting(): boolean { return this.pending.size > 0; }

  /** Paint the strategic map ahead of time (call once the screen is idle). */
  warm(): void { this.atlas ??= this.paintAtlas(); }

  /** Lay the strategic map over the scenery; alpha follows how far out the camera is. */
  drawAtlas(c: Ctx, camera: View, alpha: number): void {
    if (alpha <= 0) return;
    const { canvas, k } = (this.atlas ??= this.paintAtlas());
    c.save();
    c.globalAlpha = alpha;
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    const z = camera.scale / k, h = this.grid.height;
    c.drawImage(canvas, (-h - camera.x) * camera.scale, -camera.y * camera.scale, canvas.width * z, canvas.height * z);
    c.restore();
  }

  /** Draw the visible part of the map, at a detail level matched to the zoom. */
  draw(c: Ctx, camera: View, viewW: number, viewH: number): void {
    // Switch detail level only once the zoom is clearly past the midpoint, so hovering near it never flickers.
    const want = Math.log2(camera.scale / 1.7);
    if (Math.abs(want - this.level) > 0.7) this.level = Math.max(0, Math.min(4, Math.round(want)));
    const p = 2 ** this.level;
    const span = CHUNK / p;
    const view = visibleWorld(camera, viewW, viewH, this.grid);
    const s = camera.scale;
    const start = performance.now();
    c.save();
    c.imageSmoothingEnabled = false;
    for (let cy = Math.floor(view.y0 / span) - 1; cy * span < view.y1 + span; cy++) {
      for (let cx = Math.floor(view.x0 / span) - 1; cx * span < view.x1 + span; cx++) {
        if (cx < 0 || cy < 0 || cx * span >= this.grid.width || cy * span >= this.grid.height) continue;
        // Cull by the chunk's projected diamond (padded for upright art overhang).
        const { X0, Y0, W, H } = TerrainArt.extent(p, cx, cy);
        const left = (X0 - camera.x) * s, right = left + W * s / p;
        const top = (Y0 - camera.y) * s, bottom = top + H * s / p;
        if (right < 0 || left > viewW || bottom < 0 || top > viewH) continue;
        // Painting a tile is slow: after 5ms a frame, stretch a coarser one until later.
        const key = `${p}:${cx}:${cy}`;
        let done = this.touch(key) ?? (p === 1 ? this.chunk(p, cx, cy) : undefined);
        if (!done && performance.now() - start < 5) {
          const job = this.pending.get(key) ?? this.paint(p, cx, cy);
          this.pending.set(key, job);
          while (!done && performance.now() - start < 5) { const step = job.next(); if (step.done) done = step.value; }
          if (done) this.pending.delete(key);
        }
        if (done) { c.drawImage(done, left, top, W * s / p, H * s / p); continue; }
        let q = p / 2;
        while (q > 1 && !this.touch(`${q}:${Math.floor((cx * q) / p)}:${Math.floor((cy * q) / p)}`)) q /= 2;
        const cxc = Math.floor((cx * q) / p), cyc = Math.floor((cy * q) / p);
        const coarse = TerrainArt.extent(q, cxc, cyc);
        c.drawImage(this.chunk(q, cxc, cyc), (coarse.X0 - camera.x) * s, (coarse.Y0 - camera.y) * s, coarse.W * s / q, coarse.H * s / q);
      }
    }
    c.restore();
    this.prefetch(p, camera, viewW, viewH, start);
  }

  /** With time to spare in a frame, paint the neighbouring detail levels of what is on screen,
   *  so zooming in or out finds them ready instead of painting them in front of the player. */
  private prefetch(p: number, camera: View, viewW: number, viewH: number, start: number): void {
    const view = visibleWorld(camera, viewW, viewH, this.grid);
    for (const q of [p * 2, p / 2]) {
      if (q < 1 || q > 16) continue;
      const span = CHUNK / q;
      for (let cy = Math.floor(view.y0 / span); cy * span < view.y1; cy++) {
        for (let cx = Math.floor(view.x0 / span); cx * span < view.x1; cx++) {
          if (cx < 0 || cy < 0 || cx * span >= this.grid.width || cy * span >= this.grid.height) continue;
          const key = `${q}:${cx}:${cy}`;
          if (this.cache.has(key)) continue;
          const { X0, Y0, W, H } = TerrainArt.extent(q, cx, cy);
          const s = camera.scale, left = (X0 - camera.x) * s, top = (Y0 - camera.y) * s;
          if (left + W * s / q < 0 || left > viewW || top + H * s / q < 0 || top > viewH) continue;
          const job = this.pending.get(key) ?? this.paint(q, cx, cy);
          this.pending.set(key, job);
          while (performance.now() - start < 8) { if (job.next().done) { this.pending.delete(key); break; } }
          if (performance.now() - start >= 8) return;
        }
      }
    }
  }


}
