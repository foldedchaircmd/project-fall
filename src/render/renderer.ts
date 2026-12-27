/** Canvas renderer: textured geography, transparent ownership overlay and borders. */

import { Terrain } from "../sim/grid";
import type { World } from "../sim/world";

export interface Camera {
  x: number;
  y: number;
  /** Pixels per world tile. */
  scale: number;
}

const COLORS = {
  deepWater: [19, 48, 70],
  water: [37, 77, 99],
  lowland: [142, 151, 111],
  forest: [78, 112, 75],
  mountain: [139, 135, 119],
  coast: [190, 174, 126],
} as const;

function hash(x: number, y: number, seed: number): number {
  let value = (Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ seed) | 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  value ^= value >>> 16;
  return (value >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Smooth deterministic value noise creates broad terrain patches instead of tile speckle. */
function valueNoise(x: number, y: number, scale: number, seed: number): number {
  const px = x / scale;
  const py = y / scale;
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const u = smooth(px - x0);
  const v = smooth(py - y0);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * u;
  const bottom = c + (d - c) * u;
  return top + (bottom - top) * v;
}

function colorAt(base: readonly number[], shade: number): [number, number, number] {
  return [
    Math.max(0, Math.min(255, Math.round(base[0] + shade))),
    Math.max(0, Math.min(255, Math.round(base[1] + shade))),
    Math.max(0, Math.min(255, Math.round(base[2] + shade))),
  ];
}

function parseColor(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export class Renderer {
  private readonly world: World;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly terrainCanvas: HTMLCanvasElement;
  private readonly terrainCtx: CanvasRenderingContext2D;
  private readonly ownershipCanvas: HTMLCanvasElement;
  private readonly ownershipCtx: CanvasRenderingContext2D;
  private ownerImageData: ImageData | null = null;
  private selectedTile: number | null = null;

  constructor(world: World, canvas: HTMLCanvasElement) {
    this.world = world;
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas unsupported");
    this.ctx = ctx;

    this.terrainCanvas = document.createElement("canvas");
    this.terrainCanvas.width = world.grid.width * 4;
    this.terrainCanvas.height = world.grid.height * 4;
    const terrainCtx = this.terrainCanvas.getContext("2d");
    if (!terrainCtx) throw new Error("2D canvas unsupported");
    this.terrainCtx = terrainCtx;

    this.ownershipCanvas = document.createElement("canvas");
    this.ownershipCanvas.width = world.grid.width;
    this.ownershipCanvas.height = world.grid.height;
    const ownershipCtx = this.ownershipCanvas.getContext("2d");
    if (!ownershipCtx) throw new Error("2D canvas unsupported");
    this.ownershipCtx = ownershipCtx;

    this.buildTerrainImage();
  }

  setSelectedTile(tile: number | null): void {
    this.selectedTile = tile;
  }

  /** Bake detailed landscape pixels at four visual pixels per simulation tile. */
  private buildTerrainImage(): void {
    const { grid } = this.world;
    const scale = 4;
    const width = grid.width * scale;
    const height = grid.height * scale;
    const image = this.terrainCtx.createImageData(width, height);
    const pixels = image.data;
    for (let py = 0; py < height; py++) {
      const ty = Math.floor(py / scale);
      for (let px = 0; px < width; px++) {
        const tx = Math.floor(px / scale);
        const i = ty * grid.width + tx;
        const tile = grid.terrain[i];
        const broad = valueNoise(px, py, 47, 0x51f15e);
        const medium = valueNoise(px, py, 17, 0x2c9277);
        const fine = hash(px, py, 0x4e71a9);
        const grain = (broad - 0.5) * 19 + (medium - 0.5) * 13 + (fine - 0.5) * 7;
        let base: readonly number[];
        if (tile === Terrain.Ocean) {
          const depth = valueNoise(px, py, 75, 0x7a31d5);
          base = depth > 0.58 ? [17, 48, 70] : [38, 82, 103];
        } else {
          const coast = (tx > 0 && grid.terrain[i - 1] === Terrain.Ocean)
            || (tx < grid.width - 1 && grid.terrain[i + 1] === Terrain.Ocean)
            || (ty > 0 && grid.terrain[i - grid.width] === Terrain.Ocean)
            || (ty < grid.height - 1 && grid.terrain[i + grid.width] === Terrain.Ocean);
          if (coast) {
            base = [190, 174, 126];
          } else if (tile === Terrain.Mountain) {
            const ridge = valueNoise(px, py, 23, 0x6a09e667);
            const facet = (ridge - 0.5) * 66 + (valueNoise(px + 9, py - 7, 11, 0xbb67ae85) - 0.5) * 28;
            base = [139 + facet, 135 + facet, 119 + facet];
          } else if (tile === Terrain.Forest) {
            const canopy = valueNoise(px, py, 10, 0x3c6ef372);
            const shade = canopy > 0.56 ? -22 : canopy < 0.38 ? 12 : 0;
            base = [76 + shade, 111 + shade, 72 + shade * 0.55];
          } else {
            const field = valueNoise(px, py, 34, 0x510e527f);
            base = field > 0.62 ? [151, 151, 105] : field < 0.34 ? [127, 145, 105] : [145, 153, 116];
          }
        }
        const [r, g, b] = colorAt(base, grain);
        const p = (py * width + px) * 4;
        pixels[p] = r; pixels[p + 1] = g; pixels[p + 2] = b; pixels[p + 3] = 255;
      }
    }
    this.terrainCtx.putImageData(image, 0, 0);
  }

  /** Rebuild the separate ownership image; transparent neutral tiles reveal terrain below. */
  private buildOwnershipImage(): void {
    const { grid } = this.world;
    const width = grid.width;
    const height = grid.height;
    if (!this.ownerImageData) this.ownerImageData = this.ownershipCtx.createImageData(width, height);
    const pixels = this.ownerImageData.data;
    const colors = new Map<number, [number, number, number]>();

    for (let i = 0; i < grid.owner.length; i++) {
      const owner = grid.owner[i];
      const p = i * 4;
      if (owner < 0) {
        pixels[p] = 0;
        pixels[p + 1] = 0;
        pixels[p + 2] = 0;
        pixels[p + 3] = 0;
        continue;
      }
      let color = colors.get(owner);
      if (!color) {
        color = parseColor(this.world.players[owner].color);
        colors.set(owner, color);
      }
      const density = Math.min(grid.density[i], 1023) / 1023;
      const brightness = 0.76 + density * 0.24;
      pixels[p] = color[0] * brightness;
      pixels[p + 1] = color[1] * brightness;
      pixels[p + 2] = color[2] * brightness;
      pixels[p + 3] = 218;
    }

    // Emphasize national boundaries and coastlines with a dark one-tile outline.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const owner = grid.owner[i];
        if (owner < 0) continue;
        const border = (x > 0 && grid.owner[i - 1] !== owner)
          || (x < width - 1 && grid.owner[i + 1] !== owner)
          || (y > 0 && grid.owner[i - width] !== owner)
          || (y < height - 1 && grid.owner[i + width] !== owner);
        if (!border) continue;
        const p = i * 4;
        pixels[p] *= 0.78;
        pixels[p + 1] *= 0.78;
        pixels[p + 2] *= 0.78;
      }
    }
    this.ownershipCtx.putImageData(this.ownerImageData, 0, 0);
  }

  render(camera: Camera): void {
    this.buildOwnershipImage();
    const { ctx, canvas, world } = this;
    const x = Math.round(-camera.x * camera.scale);
    const y = Math.round(-camera.y * camera.scale);
    const width = world.grid.width * camera.scale;
    const height = world.grid.height * camera.scale;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#102d43";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.terrainCanvas, x, y, width, height);
    ctx.drawImage(this.ownershipCanvas, x, y, width, height);

    if (this.selectedTile !== null && this.selectedTile >= 0 && this.selectedTile < world.grid.owner.length) {
      const sx = x + (this.selectedTile % world.grid.width) * camera.scale;
      const sy = y + Math.floor(this.selectedTile / world.grid.width) * camera.scale;
      ctx.strokeStyle = "#ffe08a";
      ctx.lineWidth = Math.max(1, Math.min(3, camera.scale * 0.12));
      ctx.strokeRect(sx + 0.5, sy + 0.5, Math.max(1, camera.scale - 1), Math.max(1, camera.scale - 1));
    }
  }

  screenToTile(camera: Camera, sx: number, sy: number): { x: number; y: number } {
    return { x: camera.x + sx / camera.scale, y: camera.y + sy / camera.scale };
  }
}

