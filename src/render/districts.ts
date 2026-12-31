/** The game's regions, inked like the provinces of an atlas; contested ones are picked out in red. */
import type { World } from "../sim/world";
import { Terrain } from "../sim/grid";
import { regionInfo, regionMap } from "../sim/regions";
import { outlines } from "./borders";

export class Districts {
  private path = new Path2D();
  contested = new Path2D();
  private stamp = -1;
  private at = 0;

  /** All land regions; retraced at most every 2s as ownership changes. */
  lines(w: World): Path2D {
    let changes = 0;
    for (const v of Object.values(w.grid.owner.versions)) changes += v ?? 0;
    if (changes === this.stamp || (this.stamp >= 0 && performance.now() - this.at < 2000)) return this.path;
    this.stamp = changes; this.at = performance.now();
    const { grid, admin } = w, { cols, cell } = admin;
    const land = regionMap(w).map((id, c) => (grid.terrain.get(Math.min(grid.height - 1, Math.floor(c / cols) * cell + (cell >> 1)) * grid.width + Math.min(grid.width - 1, (c % cols) * cell + (cell >> 1))) === Terrain.Ocean ? 0 : id));
    const hot = new Map<number, boolean>();
    this.path = new Path2D();
    this.contested = new Path2D();
    // One path for all, so a border shared by two regions is not inked twice as dark.
    for (const { key, path } of outlines(cols, cell, land, (id) => id)) {
      this.path.addPath(path);
      if (!hot.has(key)) hot.set(key, regionInfo(w, key).contested);
      if (hot.get(key)) this.contested.addPath(path);
    }
    return this.path;
  }
}
