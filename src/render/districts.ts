/** Visual only: fixed geographic districts, inked inside each nation like the provinces of an atlas.
 *  They are not the game's provinces and nothing in the simulation reads them. */
import type { World } from "../sim/world";
import { outlines } from "./borders";
import { hash, noise } from "./terrainArt";

/** District spacing in administrative cells. */
const SPACING = 24;

export class Districts {
  private ids: Int32Array | undefined;
  private path = new Path2D();
  private stamp = -1;
  private at = 0;

  /** Jittered seeds, with the lookup point bent by noise so borders wander. */
  private layout(w: World): Int32Array {
    const { cols, map } = w.admin, ids = new Int32Array(map.length);
    for (let c = 0; c < ids.length; c++) {
      const x = c % cols, y = Math.floor(c / cols);
      const u = (x + (noise(x, y, 9, 1) - 0.5) * 14 + (noise(x, y, 4, 2) - 0.5) * 3) / SPACING;
      const v = (y + (noise(x, y, 9, 3) - 0.5) * 14 + (noise(x, y, 4, 4) - 0.5) * 3) / SPACING;
      let best = Infinity;
      for (let gy = Math.floor(v) - 1; gy <= Math.floor(v) + 1; gy++) for (let gx = Math.floor(u) - 1; gx <= Math.floor(u) + 1; gx++) {
        const gap = Math.hypot(gx + hash(gx, gy, 5) - u, gy + hash(gx, gy, 6) - v);
        if (gap < best) { best = gap; ids[c] = (gy + 2) * 4096 + gx + 2; }
      }
    }
    return ids;
  }

  /** Borders across the land nations hold, retraced at most every 5s as frontiers move. */
  lines(w: World): Path2D {
    let changes = 0;
    for (const v of Object.values(w.grid.owner.versions)) changes += v ?? 0;
    if (changes === this.stamp || (this.stamp >= 0 && performance.now() - this.at < 5000)) return this.path;
    this.stamp = changes; this.at = performance.now();
    const { grid, admin } = w, { cols, cell } = admin, ids = (this.ids ??= this.layout(w));
    const held = ids.map((id, c) => (grid.owner.get(Math.min(grid.height - 1, Math.floor(c / cols) * cell + (cell >> 1)) * grid.width + Math.min(grid.width - 1, (c % cols) * cell + (cell >> 1))) >= 0 ? id : 0));
    // One path for all, so a border shared by two districts is not inked twice as dark.
    this.path = new Path2D();
    for (const { path } of outlines(cols, cell, held, (id) => id)) this.path.addPath(path);
    return this.path;
  }
}
