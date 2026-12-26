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

function colorAt(base: readonly number[], variation: number): [number, number, number] {
  const shade = Math.round((variation - 0.5) * 22);
  return [
    Math.max(0, Math.min(255, base[0] + shade)),
    Math.max(0, Math.min(255, base[1] + shade)),
    Math.max(0, Math.min(255, base[2] + shade)),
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
    this.terrainCanvas.width = world.grid.width;
    this.terrainCanvas.height = world.grid.height;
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

  /** Bake terrain once. Ownership is drawn on a separate transparent canvas. */
  private buildTerrainImage(): void {
    const { grid } = this.world;
    const image = this.terrainCtx.createImageData(grid.width, grid.height);
    const pixels = image.data;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const i = y * grid.width + x;
        const tile = grid.terrain[i];
        const noise = hash(x, y, 0x51f15e);
        let base: readonly number[];
        if (tile === Terrain.Ocean) {
          base = noise > 0.82 ? COLORS.deepWater : COLORS.water;
        } else {
          const coastal = (x > 0 && grid.terrain[i - 1] === Terrain.Ocean)
            || (x < grid.width - 1 && grid.terrain[i + 1] === Terrain.Ocean)
            || (y > 0 && grid.terrain[i - grid.width] === Terrain.Ocean)
            || (y < grid.height - 1 && grid.terrain[i + grid.width] === Terrain.Ocean);
          if (coastal) base = COLORS.coast;
          else if (tile === Terrain.Mountain) base = COLORS.mountain;
          else if (tile === Terrain.Forest) base = COLORS.forest;
          else base = COLORS.lowland;
        }
        const [r, g, b] = colorAt(base, noise);
        const p = i * 4;
        pixels[p] = r;
        pixels[p + 1] = g;
        pixels[p + 2] = b;
        pixels[p + 3] = 255;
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
      const brightness = 0.62 + density * 0.38;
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
        pixels[p] *= 0.43;
        pixels[p + 1] *= 0.43;
        pixels[p + 2] *= 0.43;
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
    this.drawRoute(x, y, camera.scale);
  }

  /** Remaining march of the human player: dashed line to a ringed destination. */
  private drawRoute(originX: number, originY: number, scale: number): void {
    const { ctx, world } = this;
    const march = world.attacks.find((a) => a.attackerId === 0 && a.route);
    if (!march?.route) return;
    const point = (tile: number): [number, number] => [
      originX + ((tile % world.grid.width) + 0.5) * scale,
      originY + (Math.floor(tile / world.grid.width) + 0.5) * scale,
    ];
    ctx.save();
    ctx.strokeStyle = "#f1e3b5";
    ctx.lineWidth = Math.max(1.5, scale * 0.22);
    ctx.setLineDash([Math.max(3, scale * 0.8), Math.max(2, scale * 0.5)]);
    ctx.beginPath();
    for (const tile of march.route.slice(Math.max(0, (march.progress ?? 0) - 1))) ctx.lineTo(...point(tile));
    ctx.stroke();
    ctx.setLineDash([]);
    const [dx, dy] = point(march.route[march.route.length - 1]);
    const radius = Math.max(6, scale * 1.4);
    ctx.strokeStyle = "#d8432f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(dx, dy, radius, 0, Math.PI * 2);
    ctx.moveTo(dx - radius * 1.5, dy);
    ctx.lineTo(dx + radius * 1.5, dy);
    ctx.moveTo(dx, dy - radius * 1.5);
    ctx.lineTo(dx, dy + radius * 1.5);
    ctx.stroke();
    ctx.restore();
  }

  screenToTile(camera: Camera, sx: number, sy: number): { x: number; y: number } {
    return { x: camera.x + sx / camera.scale, y: camera.y + sy / camera.scale };
  }
}

