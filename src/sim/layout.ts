/** Six street plans and the building plots along them. Town-local tiles; pure and deterministic. */
export const LAYOUTS = ["grid", "radial", "linear", "organic", "superblock", "hybrid"] as const;
export type Layout = (typeof LAYOUTS)[number];
export type Line = [number, number][];
export interface Plot { x: number; y: number; door: [number, number] }
export const PLOT = { w: 2.3, h: 1.9 }; // largest ordinary sprite plus a gap
export const CENTRE = { w: 4.6, h: 3.6 }; // hall compound or square
export const ROAD = 0.2; // half width of a street

const seg = (a: number, b: number, c: number, d: number): Line => [[a, b], [c, d]];
const ring = (r: number): Line => Array.from({ length: 33 }, (_, i) => [Math.cos((i / 16) * Math.PI) * r * 1.3, Math.sin((i / 16) * Math.PI) * r]);

/** Evenly spaced points along a street. */
export function along(line: Line, step = 0.25): Line {
  return line.slice(1).flatMap(([x, y], i) => {
    const [px, py] = line[i], n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / step));
    return Array.from({ length: n + 1 }, (_, k): [number, number] => [px + ((x - px) * k) / n, py + ((y - py) * k) / n]);
  });
}

export function streets(kind: Layout, seed: number, vertical = false): Line[] {
  // Every plan is turned onto the 2:1 isometric axes the buildings are drawn on.
  return plan(kind, seed, vertical).map((line) => line.map(([x, y]): [number, number] => [x - y, (x + y) / 2]));
}

function plan(kind: Layout, seed: number, vertical: boolean): Line[] {
  let h = seed >>> 0;
  const rnd = () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296;
  if (kind === "grid") return [...[-7, -2.6, 2.6, 7].map((x) => seg(x, -6.6, x, 6.6)), ...[-6.6, -2.2, 2.2, 6.6].map((y) => seg(-9.5, y, 9.5, y))];
  if (kind === "radial") return [...Array.from({ length: 8 }, (_, i) => {
    const c = Math.cos((i / 8) * Math.PI * 2), s = Math.sin((i / 8) * Math.PI * 2);
    return seg(c * 2.8 * 1.3, s * 2.8, c * 8.5 * 1.3, s * 8.5);
  }), ring(5)];
  if (kind === "linear") {
    const lines = [seg(-12, 2.1, 12, 2.1), ...[-8, -3, 3, 8].map((x) => seg(x, -2.5, x, 5.5))];
    return vertical ? lines.map((l) => l.map(([x, y]): [number, number] => [y, x])) : lines;
  }
  if (kind === "organic") return Array.from({ length: 6 }, (_, i) => {
    let a = ((i + rnd() * 0.5) / 6) * Math.PI * 2, x = Math.cos(a) * 3.4, y = Math.sin(a) * 2.8;
    const line: Line = [[x, y]];
    for (let k = 0; k < 4; k++) { a += rnd() * 1.2 - 0.6; x += Math.cos(a) * 2; y += Math.sin(a) * 1.6; line.push([x, y]); }
    return line;
  }).concat([ring(3)]);
  const box = (w: number, t: number) => [seg(-w, -t, w, -t), seg(-w, t, w, t), seg(-w, -t, -w, t), seg(w, -t, w, t)];
  // Superblock: two wide arterials and an outer road, leaving large blocks with open courtyards.
  if (kind === "superblock") return [...box(10.5, 7), seg(-10.5, -2.4, 10.5, -2.4), seg(-10.5, 2.4, 10.5, 2.4)];
  // Hybrid: a ringed old core joined by four roads to a squared outer quarter.
  return [ring(3), ...box(9, 6.4), seg(3.9, 0, 9, 0), seg(-9, 0, -3.9, 0), seg(0, 3, 0, 6.4), seg(0, -6.4, 0, -3)];
}

const clash = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) < PLOT.w && Math.abs(a.y - b.y) < PLOT.h;

/** Plots beside the streets: none overlap, none cover a street or the centre, all have a door on a street. */
export function plots(lines: Line[]): Plot[] {
  const road = lines.flatMap((l) => along(l, 0.1)), out: Plot[] = [];
  const covers = (p: { x: number; y: number }) => road.some(([x, y]) => Math.abs(x - p.x) < PLOT.w / 2 + ROAD - 0.01 && Math.abs(y - p.y) < PLOT.h / 2 + ROAD - 0.01);
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], len = Math.hypot(bx - ax, by - ay), nx = (ay - by) / len, ny = (bx - ax) / len;
    for (const door of along([line[i - 1], line[i]], 0.4)) for (const side of [1, -1]) {
      const d = side * (Math.abs(nx) * (PLOT.w / 2 + ROAD) + Math.abs(ny) * (PLOT.h / 2 + ROAD) + 0.02);
      const p = { x: door[0] + nx * d, y: door[1] + ny * d, door };
      if (Math.abs(p.x) < (CENTRE.w + PLOT.w) / 2 && Math.abs(p.y) < (CENTRE.h + PLOT.h) / 2) continue;
      if (!out.some((o) => clash(o, p)) && !covers(p)) out.push(p);
    }
  }
  return out;
}

export const LOOKS = 4;
/** Fixed once, when a building is placed: face the street's side, and differ from the neighbours. */
export function appearance(plot: { x: number; y: number }, door: [number, number] | undefined, near: { x: number; y: number; look?: number }[], seed: number): { look: number; turn: boolean } {
  const dx = door ? door[0] - plot.x : 0;
  // A street above or below can be met by either front.
  const turn = Math.abs(dx) > 0.3 ? dx > 0 : (seed & 1) === 1;
  const used = Array.from({ length: LOOKS }, () => 0);
  for (const b of near) {
    const d = Math.hypot(b.x - plot.x, b.y - plot.y);
    if (d < 6) used[b.look ?? 0] += 1 / (d * d);
  }
  const first = (seed >>> 8) % LOOKS;
  const order = used.map((_, i) => (first + i) % LOOKS);
  return { look: order.reduce((a, b) => (used[b] < used[a] ? b : a)), turn };
}

/** Room for one great monument. */
export const GREAT = { w: 4.2, h: 3.8 };
/** Nearest clear ground for a monument: off every street and the centre. */
export function greatSite(lines: Line[], fits: (x: number, y: number) => boolean = () => true): { x: number; y: number } | undefined {
  const road = lines.flatMap((l) => along(l)), all: { x: number; y: number }[] = [];
  for (let y = -10; y <= 10; y += 0.5) for (let x = -14; x <= 14; x += 0.5) all.push({ x, y });
  return all.sort((a, b) => Math.hypot(a.x * 0.8, a.y) - Math.hypot(b.x * 0.8, b.y)).find(({ x, y }) =>
    (Math.abs(x) >= (CENTRE.w + GREAT.w) / 2 || Math.abs(y) >= (CENTRE.h + GREAT.h) / 2)
    && !road.some(([u, v]) => Math.abs(u - x) < GREAT.w / 2 + ROAD && Math.abs(v - y) < GREAT.h / 2 + ROAD) && fits(x, y));
}

export type District = "civic" | "commercial" | "industrial" | "military" | "residential";
/** Stable neighbourhood assignment tied to the town's actual street plan. */
export function district(p: { x: number; y: number }, seed: number, layout: Layout = "hybrid"): District {
  const x = p.x, y = p.y, r = Math.hypot(x / 1.3, y), side = seed & 1 ? 1 : -1;
  if (r < 4.7) return "civic";
  const angle = ((Math.atan2(y, x / 1.3) / (Math.PI * 2) + 1 + (seed % 8) / 8) % 1);
  if (layout === "linear") {
    if (Math.abs(y) < 2.8 && Math.abs(x) > 3.5) return "commercial";
    if (y * side > 3.2) return "industrial";
    if (y * side < -3.2) return "military";
    return "residential";
  }
  if (layout === "grid") {
    if (Math.abs(y) < 1.7 || (Math.abs(x) < 1.8 && r < 9)) return "commercial";
    if (x * side > 3.5 && y > 2.8) return "industrial";
    if (x * side < -3.5 && y < -2.8) return "military";
    return "residential";
  }
  if (layout === "superblock") {
    if (x * side < -3.5 && y < -2.5) return "commercial";
    if (x * side > 3.5 && y > 2.5) return "industrial";
    if (x * side > 3.5 && y < -2.5) return "military";
    return "residential";
  }
  if (layout === "radial") {
    if (r < 7.8) return "commercial";
    if (angle < 0.22 || angle > 0.82) return "industrial";
    if (angle > 0.42 && angle < 0.68) return "military";
    return "residential";
  }
  if (layout === "organic") {
    if (angle < 0.18 || (angle > 0.48 && angle < 0.62)) return "commercial";
    if (angle > 0.2 && angle < 0.38) return "industrial";
    if (angle > 0.68 && angle < 0.82) return "military";
    return "residential";
  }
  if (r < 7.4) return "commercial";
  if (x * side > 4 && y > 0) return "industrial";
  if (x * side > 4 && y < 0) return "military";
  return "residential";
}
