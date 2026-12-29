/** Deterministic pixel-art scenery drawn over the simulation grid. Visual only. */
import features from "../geo/features.json";
import { projection, REGIONS } from "../geo/regions";
import type { MapId } from "../geo/regions";
import { Terrain } from "../sim/grid";
import type { Grid } from "../sim/grid";

const CHUNK = 256;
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
function sprite(c: Ctx, rows: string[], x: number, y: number, a: string, b: string): void {
  if (c.getTransform().a < 0.5) return box(c, a, x - 2, y - 5, 5, 5); // far out: one block
  box(c, "rgba(30,45,25,.3)", x - 1, y - 1, 6, 2);
  rows.forEach((row, j) => [...row].forEach((k, i) => {
    if (k !== ".") box(c, k === "a" ? a : k === "b" ? b : "#5b422b", x - 3 + i, y - rows.length + j, 1, 1);
  }));
}
function peak(c: Ctx, x: number, y: number, h: number, snow: boolean): void {
  for (let j = 0; j < h; j++) {
    const half = Math.ceil((j + 1) * 0.8);
    box(c, snow && j < h * 0.3 ? "#f1efe4" : "#b9a88a", x - half, y - h + j, half, 1);
    box(c, snow && j < h * 0.3 ? "#c9d0d2" : "#79684f", x, y - h + j, half, 1);
  }
}
export class TerrainArt {
  private readonly cache = new Map<string, HTMLCanvasElement>();
  private readonly land: Float32Array;
  private readonly depth: Float32Array;
  private readonly biome: Uint8Array;
  private readonly lat: Float32Array;
  private readonly rivers: [number, number][][] = [];

  private readonly grid: Grid;
  private readonly seed: number;

  constructor(grid: Grid, region: MapId, seed: number) {
    this.grid = grid;
    this.seed = seed;
    const { width, height } = grid;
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
        if (points.some(([x, y]) => x >= 0 && x < width && y >= 0 && y < height)) this.rivers.push(points);
      }
    }
    const pixels = m.getImageData(0, 0, width, height).data;
    for (let i = 0; i < this.biome.length; i++) {
      // Real-world desert/mountain masks take priority; retain forest tiles elsewhere.
      this.biome[i] = pixels[i * 4] > 128 ? 1 : pixels[i * 4 + 1] > 128 ? 2 : this.biome[i] === 3 ? 3 : 0;
    }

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

  private readonly pending = new Map<string, Generator<void, HTMLCanvasElement>>();

  private chunk(p: number, cx: number, cy: number): HTMLCanvasElement {
    const job = this.paint(p, cx, cy);
    for (;;) { const step = job.next(); if (step.done) return step.value; }
  }

  /** Paints one tile, pausing every 8 rows so a frame never waits for all of it. */
  private *paint(p: number, cx: number, cy: number): Generator<void, HTMLCanvasElement> {
    const key = `${p}:${cx}:${cy}`;
    let canvas = this.cache.get(key);
    if (canvas) return canvas;
    canvas = document.createElement("canvas");
    canvas.width = canvas.height = CHUNK;
    const c = canvas.getContext("2d")!;
    const image = c.createImageData(CHUNK, CHUNK);
    const ox = cx * CHUNK, oy = cy * CHUNK, s = this.seed;
    const latAt = (v: number) => Math.abs(this.lat[Math.max(0, Math.min(this.grid.height - 1, v | 0))]);
    for (let y = 0; y < CHUNK; y++) {
      for (let x = 0; x < CHUNK; x++) {
        // Noise is sampled in map space, so nothing moves with zoom.
        const u = (ox + x + 0.5) / p, v = (oy + y + 0.5) / p, ax = Math.floor(u * 4), ay = Math.floor(v * 4);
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
          if (hash(ax, ay, s + 4) > 0.975) color = color.map((n) => n - 14);
        }
        image.data.set([...color, 255], (y * CHUNK + x) * 4);
      }
      if (y % 8 === 7) yield;
    }
    c.putImageData(image, 0, 0);

    const at = (u: number, v: number): [number, number] => [Math.round(u * p - ox), Math.round(v * p - oy)];
    const stroke = (points: [number, number][], color: string, width: number, dash: number[] = []) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.setLineDash(dash);
      c.lineJoin = "round";
      c.beginPath();
      for (const [u, v] of points) c.lineTo(...at(u, v));
      c.stroke();
    };
    for (const river of this.rivers) stroke(river, "#3f86ad", Math.max(1, p / 2));
    c.setLineDash([]);

    const dry = (ax: number, ay: number, r: number) => [-r, r].every((o) => this.sample(this.land, (ax + o) / 4 - 0.5, ay / 4 - 0.5) > 0.85);
    const step = 8, k = p / 4;
    c.setTransform(k, 0, 0, k, -ox, -oy);
    for (let gy = Math.floor(oy / k / step) - 2; gy <= (oy + CHUNK) / k / step + 2; gy++) {
      for (let gx = Math.floor(ox / k / step) - 2; gx <= (ox + CHUNK) / k / step + 2; gx++) {
        const ax = gx * step + Math.floor(hash(gx, gy, s) * 6), ay = gy * step + Math.floor(hash(gy, gx, s) * 6);
        if (!dry(ax, ay, 5)) continue;
        const x = ax, y = ay, roll = hash(gx, gy, s + 5), lat = latAt(ay / 4), kind = this.kind(ax / 4, ay / 4);
        const wood = noise(ax, ay, 46, s + 6) + (lat > 50 && lat < 66 ? 0.12 : lat < 15 ? 0.1 : 0);
        if (kind === 1) {
          const h = 7 + Math.floor(noise(ax, ay, 34, s + 9) * 9 + roll * 3);
          peak(c, x, y, h, lat > 40 && h > 13);
          peak(c, x + 5, y + 3, Math.ceil(h * 0.6), false);
        } else if (kind === 2) {
          if (roll < 0.08) { box(c, "#e0c88e", x - 5, y, 9, 1); box(c, "#a98d55", x - 3, y + 1, 9, 1); }
        } else if (kind === 3 && roll < 0.78) {
          // Trees follow the actual forest biome, forming restrained woodland clusters.
          const [a, b] = GREENS[Math.floor(hash(gx, gy, s + 7) * GREENS.length)];
          const tree = lat > 48 ? SPRITES.pine : lat < 23 && roll < 0.3 ? SPRITES.palm : SPRITES.oak;
          sprite(c, tree, x, y, a, b);
          if (roll < 0.28) sprite(c, tree, x + 5, y + 2, a, b);
        } else if (kind === 0 && wood > 0.84 && roll < 0.12 && lat < 66) {
          // Very sparse woodland-edge trees; open grassland remains open.
          const [a, b] = GREENS[Math.floor(hash(gx, gy, s + 7) * GREENS.length)];
          sprite(c, lat > 48 ? SPRITES.pine : lat < 23 ? SPRITES.palm : SPRITES.oak, x, y, a, b);
        } else if (kind === 0 && roll > 0.985) {
          box(c, "#c9b77d", x, y, 1, 1);
        }
      }
    }

    if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, canvas);
    return canvas;
  }

  private atlas: HTMLCanvasElement | undefined;

  /** The strategic map, painted once: parchment land with faint relief, grey-teal sea, inked and dotted coasts. */
  private paintAtlas(): HTMLCanvasElement {
    const { width, height } = this.grid, s = this.seed, size = width * height;
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const c = canvas.getContext("2d")!, image = c.createImageData(width, height);
    // Distance from land with diagonals, so the offshore dots follow the coast smoothly.
    const d = Float32Array.from(this.land, (l) => (l ? 0 : 30));
    const relax = (i: number, x: number, dx: number, dy: number) => {
      const j = i + dy * width + dx;
      if (x + dx >= 0 && x + dx < width && j >= 0 && j < size) d[i] = Math.min(d[i], d[j] + (dx && dy ? 1.41 : 1));
    };
    for (let i = 0; i < size; i++) { const x = i % width; relax(i, x, -1, 0); relax(i, x, 0, -1); relax(i, x, -1, -1); relax(i, x, 1, -1); }
    for (let i = size - 1; i >= 0; i--) { const x = i % width; relax(i, x, 1, 0); relax(i, x, 0, 1); relax(i, x, 1, 1); relax(i, x, -1, 1); }
    for (let i = 0; i < size; i++) {
      const x = i % width, y = Math.floor(i / width);
      const mottle = (noise(x, y, 40, s + 21) - 0.5) * 20 + (noise(x, y, 6, s + 22) - 0.5) * 9 + (hash(x, y, s + 23) - 0.5) * 6;
      let color: number[], tone = mottle;
      if (!this.land[i]) {
        const dotted = d[i] >= 5 && d[i] < 6 && (((x >> 1) + (y >> 1)) & 1) === 0;
        color = d[i] <= 1.5 ? [58, 56, 45] : dotted ? [142, 150, 128] : d[i] < 3.5 ? [95, 114, 108] : [79, 99, 99];
        tone = d[i] <= 1.5 ? 0 : mottle * 0.5;
      } else {
        const kind = this.biome[i];
        color = kind === 2 ? [204, 177, 130] : kind === 3 ? [170, 156, 112] : kind === 1 ? [178, 148, 110] : [193, 164, 122];
        // Hillshade from the north-west: strong in the mountains, a hint elsewhere.
        const rise = (u: number, v: number) => noise(u, v, 7, s + 24) + noise(u, v, 3, s + 25) * 0.4;
        tone += (rise(x, y) - rise(x + 2, y + 2)) * (kind === 1 ? 95 : 16);
      }
      image.data.set([color[0] + tone, color[1] + tone, color[2] + tone, 255], i * 4);
    }
    c.putImageData(image, 0, 0);
    c.strokeStyle = "rgba(70,94,96,.7)"; c.lineWidth = 1; c.lineJoin = "round";
    for (const river of this.rivers) { c.beginPath(); for (const point of river) c.lineTo(...point); c.stroke(); }
    return canvas;
  }

  /** Lay the strategic map over the scenery; alpha follows how far out the camera is. */
  drawAtlas(c: Ctx, camera: { x: number; y: number; scale: number }, alpha: number): void {
    if (alpha <= 0) return;
    const { width, height } = this.grid;
    c.save();
    c.globalAlpha = alpha;
    c.imageSmoothingEnabled = true;
    c.drawImage((this.atlas ??= this.paintAtlas()), -camera.x * camera.scale, -camera.y * camera.scale, width * camera.scale, height * camera.scale);
    c.restore();
  }

  /** Draw the visible part of the map, at a detail level matched to the zoom. */
  draw(c: Ctx, camera: { x: number; y: number; scale: number }, viewW: number, viewH: number): void {
    const { width, height } = this.grid;
    const p = 2 ** Math.max(0, Math.min(4, Math.round(Math.log2(camera.scale / 1.7))));
    const span = CHUNK / p;
    const sx = (u: number) => Math.floor((u - camera.x) * camera.scale);
    const sy = (v: number) => Math.floor((v - camera.y) * camera.scale);
    c.save();
    c.imageSmoothingEnabled = false;
    c.beginPath();
    c.rect(sx(0), sy(0), sx(width) - sx(0), sy(height) - sy(0));
    c.clip();
    const start = performance.now();
    for (let cy = Math.max(0, Math.floor(camera.y / span)); cy * span < Math.min(height, camera.y + viewH / camera.scale); cy++) {
      for (let cx = Math.max(0, Math.floor(camera.x / span)); cx * span < Math.min(width, camera.x + viewW / camera.scale); cx++) {
        const x = sx(cx * span), y = sy(cy * span);
        const w = sx((cx + 1) * span) - x, h = sy((cy + 1) * span) - y;
        // Painting a tile is slow: after 8ms a frame, stretch a coarser one until later.
        const key = `${p}:${cx}:${cy}`;
        let done = this.cache.get(key) ?? (p === 1 ? this.chunk(p, cx, cy) : undefined);
        if (!done && performance.now() - start < 5) {
          const job = this.pending.get(key) ?? this.paint(p, cx, cy);
          this.pending.set(key, job);
          while (!done && performance.now() - start < 5) { const step = job.next(); if (step.done) done = step.value; }
          if (done) this.pending.delete(key);
        }
        if (done) { c.drawImage(done, x, y, w, h); continue; }
        let q = p / 2;
        while (q > 1 && !this.cache.has(`${q}:${Math.floor((cx * q) / p)}:${Math.floor((cy * q) / p)}`)) q /= 2;
        const k = p / q, size = CHUNK / k;
        c.drawImage(this.chunk(q, Math.floor(cx / k), Math.floor(cy / k)), (cx % k) * size, (cy % k) * size, size, size, x, y, w, h);
      }
    }
    c.restore();
  }


}
