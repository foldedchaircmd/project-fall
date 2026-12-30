/** Where rivers and their banks run, rasterized once in world tiles so scenery can keep off them. Visual only. */
export const RIVER_WIDTH = 1.2; // water, in tiles; the same at every detail level
export const BANK = 0.8; // clearance either side of the water
const RES = 2; // mask cells per tile

export class RiverMask {
  private readonly w: number;
  private readonly h: number;
  private readonly cells: Uint8Array;

  constructor(width: number, height: number) {
    this.w = width * RES;
    this.h = height * RES;
    this.cells = new Uint8Array(this.w * this.h);
  }

  add(line: [number, number][]): void {
    const reach = RIVER_WIDTH / 2 + BANK;
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1], [x1, y1] = line[i], dx = x1 - x0, dy = y1 - y0, len = dx * dx + dy * dy || 1;
      const lo = (a: number) => Math.max(0, Math.floor((a - reach) * RES));
      const hi = (a: number, max: number) => Math.min(max - 1, Math.ceil((a + reach) * RES));
      for (let cy = lo(Math.min(y0, y1)); cy <= hi(Math.max(y0, y1), this.h); cy++) {
        for (let cx = lo(Math.min(x0, x1)); cx <= hi(Math.max(x0, x1), this.w); cx++) {
          const px = (cx + 0.5) / RES - x0, py = (cy + 0.5) / RES - y0;
          const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len));
          if (Math.hypot(px - t * dx, py - t * dy) <= reach) this.cells[cy * this.w + cx] = 1;
        }
      }
    }
  }

  at(u: number, v: number): boolean {
    const x = Math.floor(u * RES), y = Math.floor(v * RES);
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.cells[y * this.w + x] === 1;
  }

  /** Would an upright sprite standing at (u, v) touch a river anywhere, canopy and shadow included?
   *  The extents are in art pixels (4 to a projected unit) around the ground anchor. */
  covers(u: number, v: number, left: number, right: number, up: number, down: number): boolean {
    for (let y = -up; ; y = Math.min(down, y + 2)) {
      for (let x = -left; ; x = Math.min(right, x + 2)) {
        if (this.at(u + y / 4 + x / 8, v + y / 4 - x / 8)) return true;
        if (x === right) break;
      }
      if (y === down) return false;
    }
  }
}
