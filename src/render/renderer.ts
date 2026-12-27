/** Canvas renderer: textured geography, transparent ownership overlay and borders. */

import type { MapId } from "../geo/regions";
import { TerrainArt } from "./terrainArt";
import type { World } from "../sim/world";

export interface Camera {
  x: number;
  y: number;
  /** Pixels per world tile. */
  scale: number;
}

function parseColor(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export class Renderer {
  private readonly world: World;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly art: TerrainArt;
  private readonly ownershipCanvas: HTMLCanvasElement;
  private readonly ownershipCtx: CanvasRenderingContext2D;
  private ownerImageData: ImageData | null = null;
  private selectedTile: number | null = null;

  constructor(world: World, canvas: HTMLCanvasElement, region: MapId = "procedural", seed = 1) {
    this.world = world;
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas unsupported");
    this.ctx = ctx;

    this.ownershipCanvas = document.createElement("canvas");
    this.ownershipCanvas.width = world.grid.width;
    this.ownershipCanvas.height = world.grid.height;
    const ownershipCtx = this.ownershipCanvas.getContext("2d");
    if (!ownershipCtx) throw new Error("2D canvas unsupported");
    this.ownershipCtx = ownershipCtx;

    this.art = new TerrainArt(world.grid, region, seed);
  }

  setSelectedTile(tile: number | null): void {
    this.selectedTile = tile;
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
      pixels[p + 3] = 92;
    }

    // Frontiers: the nation's own colour at near-full strength, no black outline.
    const { owner } = grid;
    for (let i = 0; i < owner.length; i++) {
      if (owner[i] < 0) continue;
      const x = i % width;
      if ((x > 0 && owner[i - 1] !== owner[i]) || (x < width - 1 && owner[i + 1] !== owner[i])
        || (i >= width && owner[i - width] !== owner[i]) || (i < width * (height - 1) && owner[i + width] !== owner[i])) pixels[i * 4 + 3] = 235;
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
    this.art.draw(ctx, camera, canvas.width, canvas.height);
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
