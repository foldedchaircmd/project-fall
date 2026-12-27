/** Canvas renderer: textured geography, transparent ownership overlay and borders. */

import type { MapId } from "../geo/regions";
import { TerrainArt } from "./terrainArt";
import { CHUNK } from "../sim/grid";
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
  private readonly layers = new Map<number, { canvas: HTMLCanvasElement; version: number; step: number }>();
  private readonly adminCanvas = document.createElement("canvas");
  private adminVersion = -1;
  private selectedTile: number | null = null;

  constructor(world: World, canvas: HTMLCanvasElement, region: MapId = "procedural", seed = 1) {
    this.world = world;
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas unsupported");
    this.ctx = ctx;

    this.art = new TerrainArt(world.base, region, seed);
  }

  setSelectedTile(tile: number | null): void {
    this.selectedTile = tile;
  }

  /** Draw ownership for visible claimed chunks, repainting at most a few dirty ones per frame. */
  private drawOwnership(camera: Camera): void {
    const { grid, players } = this.world;
    const { owner, width, height } = grid;
    const step = camera.scale < 0.6 ? 4 : 1, size = CHUNK / step;
    const colors = players.map((p) => parseColor(p.color));
    const sx = (u: number) => Math.round((u - camera.x) * camera.scale);
    const sy = (v: number) => Math.round((v - camera.y) * camera.scale);
    let budget = 12;
    for (let cy = Math.max(0, Math.floor(camera.y / CHUNK)); cy * CHUNK < Math.min(height, camera.y + this.canvas.height / camera.scale); cy++) {
      for (let cx = Math.max(0, Math.floor(camera.x / CHUNK)); cx * CHUNK < Math.min(width, camera.x + this.canvas.width / camera.scale); cx++) {
        const k = cy * owner.cols + cx;
        if (!owner.chunks[k]) continue;
        let layer = this.layers.get(k);
        if (!layer || layer.step !== step) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          this.layers.set(k, (layer = { canvas, version: -1, step }));
        }
        const version = owner.versions[k] ?? 0;
        if (layer.version !== version && (layer.version < 0 || budget-- > 0)) {
          const c = layer.canvas.getContext("2d")!;
          const image = c.createImageData(size, size);
          for (let p = 0; p < size * size; p++) {
            const x = cx * CHUNK + (p % size) * step, y = cy * CHUNK + Math.floor(p / size) * step;
            if (x >= width || y >= height) continue;
            const i = y * width + x, id = owner.get(i);
            if (id < 0) continue;
            const edge = (x >= step && owner.get(i - step) !== id) || (x < width - step && owner.get(i + step) !== id)
              || (y >= step && owner.get(i - width * step) !== id) || (y < height - step && owner.get(i + width * step) !== id);
            const bright = 0.62 + (Math.min(grid.density.get(i), 1023) / 1023) * 0.38;
            const [r, g, b] = colors[id];
            image.data.set([r * bright, g * bright, b * bright, edge ? 235 : 92], p * 4);
          }
          c.putImageData(image, 0, 0);
          layer.version = version;
        }
        this.ctx.drawImage(layer.canvas, sx(cx * CHUNK), sy(cy * CHUNK), sx((cx + 1) * CHUNK) - sx(cx * CHUNK), sy((cy + 1) * CHUNK) - sy(cy * CHUNK));
      }
    }
  }

  /** Province borders (cached per reorganisation) and settlement markers. */
  private drawAdmin(camera: Camera): void {
    const { admin, grid, players } = this.world;
    const { cols, cell, map } = admin, rows = map.length / cols;
    if (this.adminVersion !== admin.version) {
      this.adminVersion = admin.version;
      this.adminCanvas.width = cols;
      this.adminCanvas.height = rows;
      const c = this.adminCanvas.getContext("2d")!, image = c.createImageData(cols, rows);
      for (let i = 0; i < map.length; i++) {
        const id = map[i];
        if (!id || admin.provinces[id - 1].country !== 0) continue;
        const edge = (i % cols < cols - 1 && map[i + 1] !== id) || (i % cols > 0 && map[i - 1] !== id) || map[i + cols] !== id || map[i - cols] !== id;
        image.data.set(edge ? [255, 232, 160, 220] : [255, 232, 160, (id % 3) * 22], i * 4);
      }
      c.putImageData(image, 0, 0);
    }
    const s = camera.scale, ctx = this.ctx;
    ctx.drawImage(this.adminCanvas, -camera.x * s, -camera.y * s, cols * cell * s, rows * cell * s);
    ctx.font = "700 14px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    for (const town of admin.settlements) {
      if (town.country < 0) continue;
      const x = ((town.tile % grid.width) + 0.5 - camera.x) * s, y = (Math.floor(town.tile / grid.width) + 0.5 - camera.y) * s;
      const capital = admin.countries[town.country].capital === town.id, r = capital ? 6 : 4;
      ctx.fillStyle = "#f6e8c4";
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = players[town.country].color;
      ctx.fillRect(x - r + 2, y - r + 2, r * 2 - 4, r * 2 - 4);
      ctx.strokeStyle = "#20170c";
      ctx.lineWidth = 3;
      const label = (capital ? "★ " : "") + town.name;
      ctx.strokeText(label, x, y - r - 4);
      ctx.fillStyle = "#fff4d6";
      ctx.fillText(label, x, y - r - 4);
    }
  }

  render(camera: Camera): void {
    const { ctx, canvas, world } = this;
    const x = Math.round(-camera.x * camera.scale);
    const y = Math.round(-camera.y * camera.scale);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#102d43";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const f = world.grid.width / world.base.width;
    this.art.draw(ctx, { x: camera.x / f, y: camera.y / f, scale: camera.scale * f }, canvas.width, canvas.height);
    this.drawOwnership(camera);
    this.drawAdmin(camera);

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
