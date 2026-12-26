/** Deterministic world grid: geography, ownership and local troop density. */

export const Terrain = {
  Ocean: 0,
  Land: 1,
  Mountain: 2,
  Forest: 3,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export interface Grid {
  width: number;
  height: number;
  terrain: Uint8Array;
  owner: Int16Array; // player id per tile, -1 = neutral
  /** Local garrison density (0..1023), used by rendering and combat. */
  density: Uint16Array;
}

export function createGrid(width: number, height: number): Grid {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || height < 8) {
    throw new Error("Grid dimensions must be integers of at least 8x8.");
  }
  return {
    width,
    height,
    terrain: new Uint8Array(width * height),
    owner: new Int16Array(width * height).fill(-1),
    density: new Uint16Array(width * height),
  };
}

export function idx(grid: Grid, x: number, y: number): number {
  return y * grid.width + x;
}

export function inBounds(grid: Grid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < grid.width && y < grid.height;
}

export function isLand(grid: Grid, x: number, y: number): boolean {
  return inBounds(grid, x, y) && grid.terrain[idx(grid, x, y)] !== Terrain.Ocean;
}

export function landTileCount(grid: Grid): number {
  let count = 0;
  for (const tile of grid.terrain) if (tile !== Terrain.Ocean) count++;
  return count;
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
      if (inBounds(grid, x, y) && grid.terrain[idx(grid, x, y)] !== Terrain.Ocean) count++;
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
  const { width, height, terrain } = grid;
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
  const { width, height, terrain } = grid;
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

  removeTinyIslands(grid, Math.max(10, Math.floor(width * height * 0.00018)));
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

function removeTinyIslands(grid: Grid, minSize: number): void {
  const { width, height, terrain } = grid;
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
