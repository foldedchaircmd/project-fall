/** Deterministic world grid: geography, ownership and local troop density. */

export const Terrain = {
  Ocean: 0,
  Land: 1,
  Mountain: 2,
  Forest: 3,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export const CHUNK = 256;
type Data = Uint8Array | Int8Array | Uint16Array;

/** Sparse 256x256-chunked tile layer. A chunk exists only once written or lazily generated. */
export class Layer {
  readonly chunks: (Data | undefined)[] = [];
  readonly cols: number;
  readonly length: number;
  gen: ((data: Data, x0: number, y0: number) => void) | null = null;

  readonly width: number;
  readonly height: number;
  private make: new (n: number) => Data;
  private empty: number;

  constructor(width: number, height: number, make: new (n: number) => Data, empty = 0) {
    this.width = width;
    this.height = height;
    this.make = make;
    this.empty = empty;
    this.cols = Math.ceil(width / CHUNK);
    this.length = width * height;
  }
  private alloc(k: number): Data {
    const data = (this.chunks[k] = new this.make(CHUNK * CHUNK));
    if (this.empty) data.fill(this.empty);
    this.gen?.(data, (k % this.cols) * CHUNK, Math.floor(k / this.cols) * CHUNK);
    return data;
  }
  get(i: number): number {
    const x = i % this.width, y = (i - x) / this.width;
    const k = (y >> 8) * this.cols + (x >> 8);
    const data = this.chunks[k] ?? (this.gen ? this.alloc(k) : undefined);
    return data ? data[((y & 255) << 8) | (x & 255)] : this.empty;
  }
  set(i: number, value: number): void {
    const x = i % this.width, y = (i - x) / this.width;
    const k = (y >> 8) * this.cols + (x >> 8);
    (this.chunks[k] ?? this.alloc(k))[((y & 255) << 8) | (x & 255)] = value;
  }
  fill(value: number): void {
    this.empty = value;
    this.gen = null;
    this.chunks.length = 0;
  }
  load(source: ArrayLike<number>): void {
    for (let i = 0; i < this.length; i++) this.set(i, source[i]);
  }
  /** Dense copy. Only for base-resolution grids and tests. */
  toArray(): Int16Array {
    const out = new Int16Array(this.length);
    for (let i = 0; i < out.length; i++) out[i] = this.get(i);
    return out;
  }
}

/** Ownership that keeps tile counts, border sets and dirty chunk versions current. */
export class OwnerLayer extends Layer {
  counts: number[] = [];
  borders: Set<number>[] = [];
  readonly versions: number[] = [];

  override set(i: number, value: number): void {
    const old = this.get(i);
    if (old === value) return;
    super.set(i, value);
    if (old >= 0) { this.counts[old]--; this.borders[old]?.delete(i); }
    if (value >= 0) this.counts[value] = (this.counts[value] ?? 0) + 1;
    const x = i % this.width;
    for (const n of [i, x > 0 ? i - 1 : -1, x < this.width - 1 ? i + 1 : -1, i - this.width, i + this.width]) {
      if (n < 0 || n >= this.length) continue;
      this.refresh(n);
      const nx = n % this.width;
      const k = (Math.floor(n / this.width) >> 8) * this.cols + (nx >> 8);
      this.versions[k] = (this.versions[k] ?? 0) + 1;
    }
  }
  private refresh(i: number): void {
    const owner = this.get(i);
    if (owner < 0) return;
    const x = i % this.width, w = this.width;
    const edge = (x > 0 && this.get(i - 1) !== owner) || (x < w - 1 && this.get(i + 1) !== owner)
      || (i >= w && this.get(i - w) !== owner) || (i < this.length - w && this.get(i + w) !== owner);
    const set = (this.borders[owner] ??= new Set());
    if (edge) set.add(i); else set.delete(i);
  }
  override fill(value: number): void {
    super.fill(value);
    this.counts = [];
    this.borders = [];
    this.versions.length = 0;
  }
}

export interface Grid {
  width: number;
  height: number;
  terrain: Layer;
  owner: OwnerLayer; // player id per tile, -1 = neutral
  /** Local garrison density (0..1023), used by rendering and combat. */
  density: Layer;
  /** Tiles per economic tile, so pacing holds on large worlds. */
  unit: number;
}

export function createGrid(width: number, height: number): Grid {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || height < 8) {
    throw new Error("Grid dimensions must be integers of at least 8x8.");
  }
  return {
    width,
    height,
    terrain: new Layer(width, height, Uint8Array),
    owner: new OwnerLayer(width, height, Int8Array, -1),
    density: new Layer(width, height, Uint16Array),
    unit: 1,
  };
}

export function idx(grid: Grid, x: number, y: number): number {
  return y * grid.width + x;
}

export function inBounds(grid: Grid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < grid.width && y < grid.height;
}

export function isLand(grid: Grid, x: number, y: number): boolean {
  return inBounds(grid, x, y) && grid.terrain.get(idx(grid, x, y)) !== Terrain.Ocean;
}

export function landTileCount(grid: Grid): number {
  let count = 0;
  for (let i = 0; i < grid.terrain.length; i++) if (grid.terrain.get(i) !== Terrain.Ocean) count++;
  return count;
}

/** True if every tile the straight line between two tile centres touches passes `ok`. The first tile is not tested. */
export function clearLine(width: number, from: number, to: number, ok: (tile: number) => boolean): boolean {
  const tx = to % width, ty = Math.floor(to / width);
  let x = from % width, y = Math.floor(from / width);
  const nx = Math.abs(tx - x), ny = Math.abs(ty - y), sx = Math.sign(tx - x), sy = Math.sign(ty - y);
  for (let ix = 0, iy = 0; ix < nx || iy < ny;) {
    const side = (1 + 2 * ix) * ny - (1 + 2 * iy) * nx;
    if (side === 0) { // through a corner: never squeeze between two blocked neighbours
      if (!ok(y * width + x + sx) || !ok((y + sy) * width + x)) return false;
      x += sx; y += sy; ix++; iy++;
    } else if (side < 0) { x += sx; ix++; } else { y += sy; iy++; }
    if (!ok(y * width + x)) return false;
  }
  return true;
}

/** The passable tile nearest the middle of a square cell, or -1 if the cell has none. */
export function cellPoint(width: number, height: number, size: number, cx: number, cy: number, ok: (tile: number) => boolean): number {
  const x0 = cx * size, y0 = cy * size, x1 = Math.min(width, x0 + size), y1 = Math.min(height, y0 + size);
  const mx = Math.min(width - 1, x0 + (size >> 1)), my = Math.min(height - 1, y0 + (size >> 1));
  if (ok(my * width + mx)) return my * width + mx;
  let best = -1, near = Infinity;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const d = (x - mx) ** 2 + (y - my) ** 2;
    if (d < near && ok(y * width + x)) { best = y * width + x; near = d; }
  }
  return best;
}

/** Count claimable land in a circular starter-area radius around a tile. */
export function countLandInRadius(grid: Grid, centerTile: number, radius = 4): number {
  if (!Number.isInteger(centerTile) || centerTile < 0 || centerTile >= grid.terrain.length) return 0;
  const cx = centerTile % grid.width;
  const cy = (centerTile / grid.width) | 0;
  let count = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (inBounds(grid, x, y) && grid.terrain.get(idx(grid, x, y)) !== Terrain.Ocean) count++;
    }
  }
  return count;
}

export function clearOwnership(grid: Grid): void {
  grid.owner.fill(-1);
  grid.density.fill(0);
}

/** Return a mask for the largest 4-connected landmass. Small islands remain visible but are not valid starts. */
export function largestLandmassMask(grid: Grid): Uint8Array {
  const { width, height } = grid;
  const terrain = grid.terrain.toArray();
  const visited = new Uint8Array(terrain.length);
  const best = new Uint8Array(terrain.length);
  let bestTiles: number[] = [];
  const stack: number[] = [];
  const offsets = [-1, 1, -width, width];

  for (let start = 0; start < terrain.length; start++) {
    if (terrain[start] === Terrain.Ocean || visited[start]) continue;
    const component: number[] = [];
    stack.push(start);
    visited[start] = 1;
    while (stack.length) {
      const current = stack.pop()!;
      component.push(current);
      const x = current % width;
      const y = (current / width) | 0;
      for (const offset of offsets) {
        if ((offset === -1 && x === 0) || (offset === 1 && x === width - 1)) continue;
        if ((offset === -width && y === 0) || (offset === width && y === height - 1)) continue;
        const next = current + offset;
        if (visited[next] || terrain[next] === Terrain.Ocean) continue;
        visited[next] = 1;
        stack.push(next);
      }
    }
    if (component.length > bestTiles.length) bestTiles = component;
  }
  for (const tile of bestTiles) best[tile] = 1;
  return best;
}

// ---------------------------------------------------------------------------
// Deterministic geography generation
// ---------------------------------------------------------------------------

/** xorshift32 PRNG. Identical seed -> identical sequence. */
export function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

function valueNoise2D(seed: number): (x: number, y: number) => number {
  const hash = (x: number, y: number): number => {
    let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const u = smooth(x - x0);
    const v = smooth(y - y0);
    const a = hash(x0, y0);
    const b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1);
    const d = hash(x0 + 1, y0 + 1);
    const top = a + (b - a) * u;
    const bottom = c + (d - c) * u;
    return top + (bottom - top) * v;
  };
}

export interface MapOptions {
  seed: number;
  /** Approximate land fraction, including forests and mountains. */
  landRatio?: number;
}

/**
 * Build broad, irregular continents using deterministic fractal noise. The map
 * intentionally contains a dominant connected landmass plus smaller islands;
 * players start on the dominant landmass until naval travel exists.
 */
export function generateTerrain(grid: Grid, options: MapOptions): void {
  const { width, height } = grid;
  const terrain = new Uint8Array(width * height);
  const seed = options.seed >>> 0;
  const landRatio = Math.max(0.28, Math.min(0.52, options.landRatio ?? 0.39));
  const elevationNoise = [0, 1, 2, 3].map((octave) => valueNoise2D((seed + octave * 7919) >>> 0));
  const forestNoise = valueNoise2D((seed ^ 0x68bc21eb) >>> 0);
  const elevations = new Float32Array(width * height);
  const sorted = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const v = y / (height - 1);
      const elevation = elevationAt(elevationNoise, u, v, width, height);
      const i = y * width + x;
      elevations[i] = elevation;
      sorted[i] = elevation;
    }
  }

  // TypedArray.sort is numeric; Array.prototype.sort would compare stringified values.
  sorted.sort();
  const threshold = sorted[Math.floor(sorted.length * (1 - landRatio))] ?? 0.5;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const elevation = elevations[i];
      if (elevation <= threshold) {
        terrain[i] = Terrain.Ocean;
      } else if (elevation >= threshold + 0.17) {
        terrain[i] = Terrain.Mountain;
      } else if (forestNoise((x / width) * 5.5, (y / height) * 5.5) > 0.47) {
        terrain[i] = Terrain.Forest;
      } else {
        terrain[i] = Terrain.Land;
      }
    }
  }

  removeTinyIslands(terrain, width, height, Math.max(10, Math.floor(width * height * 0.00018)));
  grid.terrain.load(terrain);
}

function elevationAt(
  noise: ((x: number, y: number) => number)[],
  u: number,
  v: number,
  width: number,
  height: number,
): number {
  let value = 0;
  let amplitude = 1;
  let frequency = 2.7;
  let normalizer = 0;
  for (let octave = 0; octave < noise.length; octave++) {
    value += noise[octave](u * frequency, (v * frequency * height) / width + octave * 11.3) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.52;
    frequency *= 2.05;
  }
  value /= normalizer;

  // Irregular ocean margin keeps continents from looking like a rectangular blob.
  const edgeDistance = Math.min(u, 1 - u, v, 1 - v);
  const edge = Math.min(1, edgeDistance / 0.045);
  return value * (0.62 + 0.38 * edge) - (1 - edge) * 0.28;
}

function removeTinyIslands(terrain: Uint8Array, width: number, height: number, minSize: number): void {
  const visited = new Uint8Array(terrain.length);
  const stack: number[] = [];
  for (let start = 0; start < terrain.length; start++) {
    if (terrain[start] === Terrain.Ocean || visited[start]) continue;
    const component: number[] = [];
    stack.push(start);
    visited[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      component.push(i);
      const x = i % width;
      const y = (i / width) | 0;
      if (x > 0 && terrain[i - 1] !== Terrain.Ocean && !visited[i - 1]) { visited[i - 1] = 1; stack.push(i - 1); }
      if (x < width - 1 && terrain[i + 1] !== Terrain.Ocean && !visited[i + 1]) { visited[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && terrain[i - width] !== Terrain.Ocean && !visited[i - width]) { visited[i - width] = 1; stack.push(i - width); }
      if (y < height - 1 && terrain[i + width] !== Terrain.Ocean && !visited[i + width]) { visited[i + width] = 1; stack.push(i + width); }
    }
    if (component.length < minSize) {
      for (const tile of component) terrain[tile] = Terrain.Ocean;
    }
  }
}
