/** Canvas renderer: textured geography, transparent ownership overlay and borders. */

import type { MapId } from "../geo/regions";
import { capitalArea, outlines, type Outline } from "./borders";
import { detailAlpha, drawTowns } from "./townArt";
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
  private adminVersion = -1;
  private mapSum = 0;
  private provinceLines: Outline[] = [];
  private regionLines: Outline[] = [];
  /** Province ids under the pointer and in the open card. */
  hover = -1;
  selected = -1;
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
            image.data.set([r * bright, g * bright, b * bright, edge ? 170 : 70], p * 4);
          }
          c.putImageData(image, 0, 0);
          layer.version = version;
        }
        this.ctx.drawImage(layer.canvas, sx(cx * CHUNK), sy(cy * CHUNK), sx((cx + 1) * CHUNK) - sx(cx * CHUNK), sy((cy + 1) * CHUNK) - sy(cy * CHUNK));
      }
    }
  }

  /** Areas first, then the living map, then names on top. */
  private drawAdmin(camera: Camera): void {
    const { admin, grid, players } = this.world;
    const s = camera.scale, ctx = this.ctx, own = admin.provinces;
    if (this.adminVersion !== admin.version) {
      this.adminVersion = admin.version;
      let sum = 0;
      for (let i = 0; i < admin.map.length; i++) if (admin.map[i]) sum = (Math.imul(sum, 31) + i * 7 + admin.map[i]) | 0;
      if (sum !== this.mapSum) {
        this.mapSum = sum;
        this.provinceLines = outlines(admin.cols, admin.cell, admin.map, (id) => id);
        this.regionLines = outlines(admin.cols, admin.cell, admin.map, (id) => own[id - 1].country * 100 + own[id - 1].region + 1);
      }
    }
    ctx.save();
    ctx.setTransform(s, 0, 0, s, -camera.x * s, -camera.y * s);
    ctx.lineJoin = "round";
    const far = s < 2.5;
    for (const { key, path } of far ? this.regionLines : this.provinceLines) {
      const p = own[key - 1], country = far ? Math.floor(key / 100) : p.country;
      if (country < 0) continue;
      ctx.strokeStyle = ctx.fillStyle = players[country].color;
      if (!far && (key - 1 === this.hover || key - 1 === this.selected)) { ctx.globalAlpha = 0.09; ctx.fill(path); }
      ctx.globalAlpha = 0.35; ctx.lineWidth = 1 / s; ctx.stroke(path);
    }
    ctx.globalAlpha = 1;
    const capital = admin.countries[0].capital;
    if (capital !== null) {
      const town = admin.settlements[capital];
      const area = capitalArea(this.world, town.tile, 0, own[town.province]?.population ?? 10);
      ctx.fillStyle = "rgba(245,200,80,0.10)"; ctx.fill(area);
      ctx.strokeStyle = "rgba(255,224,138,0.7)"; ctx.lineWidth = 1 / s; ctx.setLineDash([5 / s, 4 / s]); ctx.stroke(area);
    }
    ctx.restore();
    drawTowns(ctx, this.world, camera, this.canvas.width, this.canvas.height);

    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    const near = detailAlpha(s) > 0.5;
    for (const town of admin.settlements) {
      if (town.country < 0) continue;
      const x = ((town.tile % grid.width) + 0.5 - camera.x) * s, y = (Math.floor(town.tile / grid.width) + 0.5 - camera.y) * s;
      if (x < -100 || y < -100 || x > this.canvas.width + 100 || y > this.canvas.height + 200) continue;
      const isCapital = admin.countries[town.country].capital === town.id;
      const share = admin.settlements.filter((o) => o.province === town.province).length || 1;
      const people = Math.round((own[town.province]?.population ?? 0) / share);
      if (!near) {
        ctx.fillStyle = "#fff4d6"; ctx.strokeStyle = "#20170c"; ctx.lineWidth = 2;
        ctx.font = "16px sans-serif";
        if (isCapital) { ctx.strokeText("★", x, y + 6); ctx.fillText("★", x, y + 6); }
        else { ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      }
      const top = near ? y - 5.8 * s : y - 20;
      ctx.strokeStyle = "rgba(20,14,8,0.85)"; ctx.lineWidth = 3; ctx.fillStyle = "#fff4d6";
      const line = (text: string, font: string, at: number) => { ctx.font = font; ctx.strokeText(text, x, at); ctx.fillText(text, x, at); };
      line((isCapital ? "★ " : "") + town.name, "700 15px 'Barlow Condensed', sans-serif", top);
      line(`${people}k`, "600 11px 'Barlow Condensed', sans-serif", near ? top + 12 : y + 18);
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
