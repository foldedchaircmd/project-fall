/** Smooth outlines of administrative areas, traced around cells and rounded. Cached until the map changes. */
import type { World } from "../sim/world";

export interface Outline { key: number; path: Path2D }

export function outlines(cols: number, size: number, map: Int32Array, keyOf: (id: number) => number): Outline[] {
  const edges = new Map<number, Map<number, number[]>>(), v = cols + 1;
  const at = (i: number) => (i >= 0 && i < map.length && map[i] ? keyOf(map[i]) : 0);
  for (let i = 0; i < map.length; i++) {
    const k = at(i);
    if (!k) continue;
    const x = i % cols, y = Math.floor(i / cols), a = y * v + x, b = a + 1, c = b + v, d = a + v;
    let m = edges.get(k);
    if (!m) edges.set(k, (m = new Map()));
    const add = (p: number, q: number) => { const l = m!.get(p); if (l) l.push(q); else m!.set(p, [q]); };
    if (at(i - cols) !== k) add(a, b);
    if (x === cols - 1 || at(i + 1) !== k) add(b, c);
    if (at(i + cols) !== k) add(c, d);
    if (x === 0 || at(i - 1) !== k) add(d, a);
  }
  return [...edges].map(([key, m]) => {
    const path = new Path2D();
    for (const start of m.keys()) while (m.get(start)?.length) {
      const loop: number[] = [start];
      for (let n = m.get(start)!.pop()!; n !== start && m.get(n)?.length; n = m.get(n)!.pop()!) loop.push(n);
      // Edge midpoints turn staircases into diagonals; the curves then round what is left.
      const mid = loop.map((p, i) => {
        const q = loop[(i + 1) % loop.length];
        return [(((p % v) + (q % v)) / 2) * size, ((Math.floor(p / v) + Math.floor(q / v)) / 2) * size];
      });
      const between = (i: number) => [(mid[i][0] + mid[(i + 1) % mid.length][0]) / 2, (mid[i][1] + mid[(i + 1) % mid.length][1]) / 2] as const;
      path.moveTo(...between(mid.length - 1));
      mid.forEach((p, i) => path.quadraticCurveTo(p[0], p[1], ...between(i)));
      path.closePath();
    }
    return { key, path };
  });
}

/** A district around the capital that widens as the town grows, kept inside the country. */
export function capitalArea(w: World, tile: number, country: number, people: number): Path2D {
  const { width, height } = w.grid, cx = (tile % width) + 0.5, cy = Math.floor(tile / width) + 0.5;
  const reach = 9 + Math.sqrt(people) * 1.6, n = 40;
  const radii = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    let r = 1;
    for (; r < reach; r++) {
      const x = Math.floor(cx + Math.cos(a) * (r + 1)), y = Math.floor(cy + Math.sin(a) * (r + 1));
      if (x < 0 || y < 0 || x >= width || y >= height || w.grid.owner.get(y * width + x) !== country) break;
    }
    return r;
  });
  const pts = radii.map((r, i) => {
    const soft = (radii[(i + n - 1) % n] + r * 2 + radii[(i + 1) % n]) / 4, a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * soft, cy + Math.sin(a) * soft];
  });
  const between = (i: number) => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2] as const;
  const path = new Path2D();
  path.moveTo(...between(n - 1));
  pts.forEach((p, i) => path.quadraticCurveTo(p[0], p[1], ...between(i)));
  path.closePath();
  return path;
}
