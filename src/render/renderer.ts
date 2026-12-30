import { populationLabel } from "../sim/admin";
import { allied, truced } from "../sim/pacts";
import { drawLabels, farness } from "./parchment";
/** Canvas renderer: textured geography, transparent ownership overlay and borders. */

import type { MapId } from "../geo/regions";
import { outlines, type Outline } from "./borders";
import { settlementDetailAlpha, drawTowns } from "./townArt";
import { drawArmies } from "./armyArt";
import { TerrainArt } from "./terrainArt";
import { Districts } from "./districts";
import { CHUNK } from "../sim/grid";
import type { World } from "../sim/world";
import { groundTransform, toScreen, toWorld, visibleWorld } from "./iso";

export interface Camera {
  x: number;
  y: number;
  /** Pixels per projected unit. A tile is a diamond 2 wide and 1 high. */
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
  private riversMasked = false;
  private readonly districts = new Districts();
  private readonly layers = new Map<number, { canvas: HTMLCanvasElement; version: number; step: number }>();
  private adminVersion = -1;
  private mapSum = 0;
  private provinceLines: Outline[] = [];
  /** Province ids under the pointer and in the open card. */
  hover = -1;
  private countryLines: Outline[] = [];
  private viewStamp = "";
  private viewChanges = -1;
  private viewAt = 0;
  selected = -1;
  selectedArmy: number | null = null;
  private selectedTile: number | null = null;

  constructor(world: World, canvas: HTMLCanvasElement, region: MapId = "procedural", seed = 1) {
    this.world = world;
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas unsupported");
    this.ctx = ctx;

    this.art = new TerrainArt(world.base, region, seed);
    setTimeout(() => this.art.warm(), 0);
  }

  setSelectedTile(tile: number | null): void {
    this.selectedTile = tile;
  }

  /** Draw ownership for visible claimed chunks, repainting at most a few dirty ones per frame. */
  private drawOwnership(camera: Camera): void {
    const { grid, players } = this.world;
    const { owner, width, height } = grid;
    const step = camera.scale < 0.6 ? 4 : 1, size = CHUNK / step;
    const look = step;
    const colors = players.map((p) => parseColor(p.color));
    const view = visibleWorld(camera, this.canvas.width, this.canvas.height, grid);
    let budget = 12;
    this.ctx.save();
    groundTransform(this.ctx, camera);
    for (let cy = Math.max(0, Math.floor(view.y0 / CHUNK)); cy * CHUNK < view.y1; cy++) {
      for (let cx = Math.max(0, Math.floor(view.x0 / CHUNK)); cx * CHUNK < view.x1; cx++) {
        const k = cy * owner.cols + cx;
        if (!owner.chunks[k]) continue;
        let layer = this.layers.get(k);
        if (layer && layer.step !== look && layer.canvas.width === size) { layer.step = look; layer.version = Math.max(0, layer.version) + 0.5; } // stale: repaint within budget
        if (!layer || layer.step !== look) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          this.layers.set(k, (layer = { canvas, version: -1, step: look }));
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
            const bright = 0.89 + (Math.min(grid.density.get(i), 1023) / 1023) * 0.11;
            const [r, g, b] = colors[id];
            // A deterministic, very small tile-level variation gives the ownership
            // tint a printed/pixel surface without competing with the terrain.
            const grain = ((Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)) >>> 29) - 3.5;
            image.data.set([
              r * bright + grain,
              g * bright + grain,
              b * bright + grain,
              255, // blended at draw time, by zoom
            ], p * 4);
          }
          c.putImageData(image, 0, 0);
          layer.version = version;
        }
        // Two passes, like dye on a relief map: "color" keeps the terrain's light and shade,
        // then a thin wash keeps nations of similar hue apart. A flat, muted wash far out; a light tint up close.
        const far = farness(camera.scale);
        this.ctx.globalCompositeOperation = "color";
        this.ctx.globalAlpha = 0.34 + 0.06 * far;
        this.ctx.drawImage(layer.canvas, cx * CHUNK, cy * CHUNK, CHUNK, CHUNK);
        this.ctx.globalCompositeOperation = "source-over";
        this.ctx.globalAlpha = 0.14 + 0.34 * far;
        this.ctx.drawImage(layer.canvas, cx * CHUNK, cy * CHUNK, CHUNK, CHUNK);
      }
    }
    this.ctx.globalAlpha = 1;
    this.ctx.restore();
  }

  /** Pixel-clean national outlines, sampled to a fixed viewport budget at every useful zoom. */
  private drawCountryLines(camera: Camera): void {
    const { owner, width, height } = this.world.grid, s = camera.scale;
    if (s < 0.28) return;

    // Keep outline work bounded on very large maps and at world view. Each sampled
    // cell still covers roughly one to a few screen pixels, so the silhouette stays crisp.
    const view = visibleWorld(camera, this.canvas.width, this.canvas.height, this.world.grid);
    const vw = view.x1 - view.x0, vh = view.y1 - view.y0;
    const sampleStep = Math.max(1, Math.ceil(Math.sqrt((vw * vh) / 400_000)), Math.ceil(1.25 / s));
    const had = this.viewStamp.split(",").map(Number);
    const pad = 64 * sampleStep;
    const inside = had.length === 5 && had[4] === sampleStep
      && view.x0 >= had[0] && view.y0 >= had[1]
      && view.x1 <= had[0] + had[2]
      && view.y1 <= had[1] + had[3]
      && had[2] <= vw * 3 + pad * 2;
    const x0 = inside ? had[0] : Math.max(0, Math.floor(view.x0 / pad) * pad - pad);
    const y0 = inside ? had[1] : Math.max(0, Math.floor(view.y0 / pad) * pad - pad);
    const cols = inside ? had[2] : Math.min(width - x0, Math.ceil(vw) + pad * 2);
    const rows = inside ? had[3] : Math.min(height - y0, Math.ceil(vh) + pad * 2);
    const stamp = `${x0},${y0},${cols},${rows},${sampleStep}`;

    let changes = 0;
    for (const v of Object.values(owner.versions)) changes += v ?? 0;
    const now = performance.now();
    if (stamp !== this.viewStamp || (changes !== this.viewChanges && now - this.viewAt > 400)) {
      this.viewStamp = stamp; this.viewChanges = changes; this.viewAt = now;
      const sampleCols = Math.ceil(cols / sampleStep), sampleRows = Math.ceil(rows / sampleStep);
      const ids = new Int32Array(sampleCols * sampleRows);
      for (let y = 0; y < sampleRows; y++) {
        const gy = Math.min(height - 1, y0 + y * sampleStep);
        for (let x = 0; x < sampleCols; x++) {
          const gx = Math.min(width - 1, x0 + x * sampleStep);
          ids[y * sampleCols + x] = owner.get(gy * width + gx) + 1;
        }
      }
      this.countryLines = outlines(sampleCols, sampleStep, ids, (id) => id, true);
    }

    const ctx = this.ctx;
    ctx.save();
    groundTransform(ctx, camera);
    ctx.translate(x0, y0);
    ctx.lineJoin = "miter";
    // Each nation inks only its own side, so two dyes meet at every frontier:
    // a fine line in a deeper shade of the dye, and a faint narrow shading inside it.
    const line = s < 1.1 ? 0.9 : s < 5 ? 1.25 : 1.75, band = s < 1.1 ? 2 : Math.min(4.5, 2 + s * 0.4);
    for (const { key, path } of this.countryLines) {
      const player = this.world.players[key - 1];
      if (!player) continue;
      const rgb = parseColor(player.color), mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
      const ink = rgb.map((c) => Math.round(Math.max(0, mean + (c - mean) * 1.2) * 0.58)).join(",");
      ctx.save();
      ctx.clip(path, "evenodd");
      ctx.strokeStyle = `rgba(${ink},${0.28 - 0.16 * farness(s)})`; ctx.lineWidth = (band * 2) / s; ctx.stroke(path);
      ctx.strokeStyle = `rgb(${ink})`; ctx.lineWidth = (line * 2) / s; ctx.stroke(path);
      // Diplomatic status is a fine dashed accent inside the border.
      const tie = farness(s) === 0 || key === 1 ? "" : allied(this.world, 0, key - 1) ? "#7f9f58" : truced(this.world, 0, key - 1) ? "#d3b25c" : "";
      if (tie) { ctx.strokeStyle = tie; ctx.lineWidth = ((line + 1.6) * 2) / s; ctx.setLineDash([5 / s, 4 / s]); ctx.stroke(path); }
      ctx.restore();
    }
    ctx.restore();
  }

  /** For drawing only: land beyond a seat's reach joins its nearest province, so lines mark splits, not reach. */
  private provinceMap(): Int32Array {
    const { admin, grid } = this.world, { cols, cell } = admin, map = admin.map.slice();
    const ownerAt = (c: number) => grid.owner.get(Math.min(grid.height - 1, Math.floor(c / cols) * cell + (cell >> 1)) * grid.width + Math.min(grid.width - 1, (c % cols) * cell + (cell >> 1)));
    const queue: number[] = [];
    map.forEach((id, c) => { if (id) queue.push(c); });
    for (let head = 0; head < queue.length; head++) {
      const c = queue[head], x = c % cols, id = map[c], country = admin.provinces[id - 1].country;
      for (const n of [x > 0 ? c - 1 : -1, x < cols - 1 ? c + 1 : -1, c - cols, c + cols])
        if (n >= 0 && n < map.length && !map[n] && ownerAt(n) === country) { map[n] = id; queue.push(n); }
    }
    return map;
  }

  /** Areas first, then the living map, then names on top. */
  private drawAdmin(camera: Camera): void {
    const { admin, grid, players } = this.world;
    const s = camera.scale, ctx = this.ctx, own = admin.provinces;
    if (this.adminVersion !== admin.version) {
      this.adminVersion = admin.version;
      const map = this.provinceMap();
      let sum = 0;
      for (let i = 0; i < map.length; i++) if (map[i]) sum = (Math.imul(sum, 31) + i * 7 + map[i]) | 0;
      if (sum !== this.mapSum) {
        this.mapSum = sum;
        this.provinceLines = outlines(admin.cols, admin.cell, map, (id) => id);
      }
    }
    ctx.save();
    groundTransform(ctx, camera);
    ctx.lineJoin = ctx.lineCap = "round";
    // Province splits show at every zoom, a little firmer far out, and always stay under the national borders.
    const far = farness(s);
    if (far > 0) {
      ctx.globalAlpha = 0.34 * far;
      ctx.strokeStyle = "rgb(43,36,29)";
      ctx.lineWidth = 0.9 / s;
      ctx.stroke(this.districts.lines(this.world));
    }
    for (const { key, path } of this.provinceLines) {
      const country = own[key - 1]?.country;
      if (country === undefined || country < 0 || !players[country]) continue;
      if (key - 1 === this.hover || key - 1 === this.selected) {
        // Outline only: this path is loose border segments, and filling it draws a checkerboard.
        ctx.globalAlpha = 0.6; ctx.strokeStyle = players[country].color; ctx.lineWidth = 2 / s; ctx.stroke(path);
      }
      ctx.globalAlpha = 0.14 + 0.36 * far;
      ctx.strokeStyle = "rgb(43,36,29)";
      ctx.lineWidth = (0.65 + 0.35 * far) / s;
      ctx.stroke(path);
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.restore();
    const k = this.world.grid.width / this.world.base.width;
    drawTowns(ctx, this.world, camera, this.canvas.width, this.canvas.height, (u, v) => this.art.riverAt(u / k, v / k));
    drawLabels(ctx, this.world, camera); // nation names lie under town names

    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    const near = settlementDetailAlpha(s) > 0.5;
    const taken: [number, number][] = [];
    const isSeat = (t: { id: number; country: number }) => admin.countries[t.country]?.capital === t.id;
    for (const town of [...admin.settlements].sort((p, q) => Number(q.country === 0) - Number(p.country === 0) || Number(isSeat(q)) - Number(isSeat(p)))) {
      if (town.country < 0) continue;
      const tx = (town.tile % grid.width) + 0.5, ty = Math.floor(town.tile / grid.width) + 0.5;
      const [x, yRaw] = toScreen(camera, tx, ty);
      const y = yRaw;
      if (x < -100 || y < -100 || x > this.canvas.width + 100 || y > this.canvas.height + 200) continue;
      const isCapital = admin.countries[town.country].capital === town.id;
      if (!near) {
        ctx.fillStyle = "#fff4d6"; ctx.strokeStyle = "#20170c"; ctx.lineWidth = 2;
        ctx.font = "16px sans-serif";
        if (isCapital) { ctx.strokeText("★", x, y + 6); ctx.fillText("★", x, y + 6); }
        else { ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      }
      const top = near ? y - 5.8 * s : y - 20;
      if (taken.some(([tx, ty]) => Math.abs(tx - x) < 80 && Math.abs(ty - top) < 30)) continue;
      taken.push([x, top]);
      ctx.strokeStyle = "rgba(20,14,8,0.85)"; ctx.lineWidth = 3; ctx.fillStyle = "#fff4d6";
      const line = (text: string, font: string, at: number) => { ctx.font = font; ctx.strokeText(text, x, at); ctx.fillText(text, x, at); };
      if (isCapital) { // a gilded nameplate marks the seat of power
        ctx.font = "700 15px 'Palatino Linotype', 'Book Antiqua', Georgia, serif";
        const wide = ctx.measureText("★ " + town.name).width + 18, high = near ? 32 : 18;
        ctx.save();
        ctx.fillStyle = "rgba(27,23,21,0.9)"; ctx.fillRect(x - wide / 2, top - 14, wide, high);
        ctx.strokeStyle = "#b8953e"; ctx.lineWidth = 1.5; ctx.strokeRect(x - wide / 2, top - 14, wide, high);
        ctx.restore();
        ctx.fillStyle = "#f0d88c";
      }
      line((isCapital ? "★ " : "") + town.name, "700 15px 'Palatino Linotype', 'Book Antiqua', Georgia, serif", top);
      ctx.fillStyle = "#fff4d6";
      line(populationLabel(town), "600 11px 'Barlow Condensed', sans-serif", near ? top + 12 : y + 18);
    }
  }

  render(camera: Camera): void {
    const { ctx, canvas, world } = this;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#102d43";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const f = world.grid.width / world.base.width;
    const view = { x: camera.x / f, y: camera.y / f, scale: camera.scale * f }, far = farness(camera.scale);
    const { rivers } = this.world.admin;
    if (rivers && !this.riversMasked) {
      const w = this.world.grid.width;
      this.art.addRivers(rivers.map((line) => line.map((t): [number, number] => [((t % w) + 0.5) / f, (Math.floor(t / w) + 0.5) / f])));
      this.riversMasked = true;
    }
    if (far < 1) this.art.draw(ctx, view, canvas.width, canvas.height);
    this.art.drawAtlas(ctx, view, far);
    this.drawOwnership(camera);
    this.drawCountryLines(camera);
    this.drawAdmin(camera);
    drawArmies(ctx, world, camera, canvas.width, canvas.height, this.selectedArmy);

    if (this.selectedTile !== null && this.selectedTile >= 0 && this.selectedTile < world.grid.owner.length) {
      const [sx, sy] = toScreen(camera, this.selectedTile % world.grid.width, Math.floor(this.selectedTile / world.grid.width));
      ctx.strokeStyle = "#ffe08a";
      ctx.lineWidth = Math.max(1, Math.min(3, camera.scale * 0.12));
      // The tile itself is a diamond under the isometric projection.
      ctx.beginPath();
      ctx.moveTo(sx, sy - camera.scale / 2);
      ctx.lineTo(sx + camera.scale, sy);
      ctx.lineTo(sx, sy + camera.scale / 2);
      ctx.lineTo(sx - camera.scale, sy);
      ctx.closePath();
      ctx.stroke();
    }
  }

  screenToTile(camera: Camera, sx: number, sy: number): { x: number; y: number } {
    return toWorld(camera, sx, sy);
  }
}
