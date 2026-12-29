/** Smooth outlines of administrative areas, traced around cells and rounded. Cached until the map changes. */

export interface Outline { key: number; path: Path2D }

export function outlines(cols: number, size: number, map: Int32Array, keyOf: (id: number) => number, crisp = false): Outline[] {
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
      // Crisp follows the cell edges exactly, matching the pixel art; otherwise corners are rounded.
      if (crisp) loop.forEach((p, i) => path[i ? "lineTo" : "moveTo"]((p % v) * size, Math.floor(p / v) * size));
      else {
        path.moveTo(...between(mid.length - 1));
        mid.forEach((p, i) => path.quadraticCurveTo(p[0], p[1], ...between(i)));
      }
      path.closePath();
    }
    return { key, path };
  });
}
