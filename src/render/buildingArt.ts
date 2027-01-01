/** Original pixel buildings in a 2:1 dimetric view, lit from the upper left.
 *  u runs down-right, v runs down-left, z is height; all in sprite pixels. */
import type { Style } from "../sim/culture";
export type Art = "granary" | "barracks" | "academy" | "monument" | "house" | "market" | "workshop" | "barn" | "hall" | "hut" | "mine";
type G = CanvasRenderingContext2D;
type Mat = readonly [left: string, right: string, line: string];

const PLASTER: Mat = ["#eadfc0", "#b7a887", "#8c7d60"], STONE: Mat = ["#c9b994", "#988967", "#746647"], TIMBER: Mat = ["#a37a48", "#745230", "#503720"];
const TILE: Mat = ["#d68a4f", "#a9582f", "#7a3a22"], RED: Mat = ["#c85a42", "#96382c", "#6c231f"], THATCH: Mat = ["#d6b76a", "#a98a42", "#7c612c"];
const OCHRE: Mat = ["#dda15a", "#a96c33", "#7a4a22"], BROWN: Mat = ["#b9684a", "#874230", "#602c20"];
const DARK = "#3a2a1c";
const DAUB: Mat = ["#c4a271", "#96774c", "#6b5232"], MUD: Mat = ["#d8ae72", "#a98050", "#7d5b34"], SAND: Mat = ["#e6c88f", "#b79760", "#8a6d40"];
const HALF: Mat = ["#e3d6b6", "#ab9c7c", "#4f3620"], MARBLE: Mat = ["#f2ede0", "#c3bba8", "#948b76"], SHINGLE: Mat = ["#9b7a58", "#6e533a", "#4a3624"], SLATE: Mat = ["#7d8794", "#56606d", "#39404a"], REED: Mat = ["#cbb27a", "#9c8450", "#75603a"];
/** Walls and roofs for the five stages of each family. */
const WALLS: Record<Style, Mat[]> = { classical: [DAUB, PLASTER, PLASTER, STONE, MARBLE], eastern: [DAUB, MUD, MUD, SAND, MARBLE], timber: [TIMBER, TIMBER, HALF, HALF, HALF] };
const ROOFS: Record<Style, Mat[]> = { classical: [THATCH, TILE, TILE, TILE, RED], eastern: [REED, MUD, MUD, SAND, SAND], timber: [THATCH, THATCH, SHINGLE, SHINGLE, SLATE] };
/** House footprints: cottage, narrow tall house, long house, house with side wing. */
const HOUSES: [number, number][] = [[34, 28], [25, 27], [40, 23], [37, 26]];

/** Where a flag's cloth hangs, in sprite pixels. It is drawn live, so it is not part of the painting. */
export interface Flag { x: number; y: number; color: string }

export function paintBuilding(g: G, kind: Art, stage: number, W: number, H: number, look = 0, turn = false, style: Style = "classical", _family: string = style): Flag[] {
  const flags: Flag[] = [];
  const size: Record<Art, [number, number]> = { house: [34, 28], market: [35, 31], workshop: [34, 29], barn: [36, 27], hall: [52, 44], hut: [18, 15], mine: [18, 15], granary: [34, 28], barracks: [36, 28], academy: [34, 30], monument: [56, 52] };
  const [A, B] = kind === "house" ? HOUSES[look] : size[kind], ox = W / 2 - ((turn ? B - A : A - B)) / 2, oy = H - 3 - (A + B) / 2;
  const screen = (u: number, v: number, z = 0): [number, number] => [Math.round(ox + u - v), Math.round(oy + (u + v) / 2 - z)];
  // Turning swaps the ground axes, so the door faces down-right; faces are then re-shaded for the same sun.
  const at = (u: number, v: number, z = 0) => (turn ? screen(v, u, z) : screen(u, v, z));
  const lit = (m: Mat, side: 0 | 1) => m[turn ? 1 - side : side];
  const shape = (c: string, p: [number, number][]) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); };
  const line = (c: string, a: [number, number], b: [number, number], w = 1) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
  const rect = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const oval = (c: string, x: number, y: number, rx: number, ry: number, from = 0, to = 7) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, from, to); g.fill(); };
  const flat = (c: string, u0: number, v0: number, u1: number, v1: number, z: number) => shape(c, [at(u0, v0, z), at(u1, v0, z), at(u1, v1, z), at(u0, v1, z)]);
  const box = (u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, m: Mat, top = m[0]) => {
    shape(lit(m, 0), [at(u0, v1, z0), at(u1, v1, z0), at(u1, v1, z1), at(u0, v1, z1)]);
    shape(lit(m, 1), [at(u1, v0, z0), at(u1, v1, z0), at(u1, v1, z1), at(u1, v0, z1)]);
    flat(top, u0, v0, u1, v1, z1);
    line(m[2], at(u1, v1, z0), at(u1, v1, z1));
  };
  const shadow = (u0: number, v0: number, u1: number, v1: number, h: number) => {
    const k = h * 0.35, [a, b, c, d] = turn ? [v0, u0, v1, u1] : [u0, v0, u1, v1]; // the sun does not turn
    shape("#1c140c48", [screen(a, d + 2), screen(c, d + 2), screen(c + k, d - k), screen(c + k, b - k), screen(c, b), screen(a, b)]);
  };
  /** Walls with a fieldstone footing; timber gets planks, masonry gets courses. */
  const walls = (u0: number, v0: number, u1: number, v1: number, h: number, m: Mat) => {
    shadow(u0, v0, u1, v1, h);
    box(u0, v0, u1, v1, 0, h, m);
    if (m === HALF) {
      for (let u = u0; u < u1 - 5; u += 8) { line(m[2], at(u, v1, 3), at(u + 8, v1, h), 1.4); line(m[2], at(u, v1), at(u, v1, h), 1.4); }
      for (let v = v0; v < v1 - 5; v += 8) line(m[2], at(u1, v), at(u1, v, h), 1.4);
      line(m[2], at(u0, v1, h / 2), at(u1, v1, h / 2), 1.4); line(m[2], at(u1, v0, h / 2), at(u1, v1, h / 2), 1.4);
      box(u0, v0, u1 + 1, v1 + 1, 0, 3, STONE);
    } else if (m === TIMBER) {
      for (let u = u0 + 4; u < u1; u += 4) line(m[2], at(u, v1), at(u, v1, h));
      for (let v = v0 + 4; v < v1; v += 4) line(m[2], at(u1, v), at(u1, v, h));
    } else {
      if (m === STONE || m === MUD || m === SAND) for (let z = 7; z < h; z += 4) { line(m[2], at(u0, v1, z), at(u1, v1, z), 0.6); line(m[2], at(u1, v0, z), at(u1, v1, z), 0.6); }
      box(u0, v0, u1 + 1, v1 + 1, 0, 3, STONE);
      for (let u = u0 + 3; u < u1; u += 5) line(STONE[2], at(u, v1 + 1), at(u, v1 + 1, 3));
    }
    for (const [u, v] of [[u0, v1], [u1, v1], [u1, v0]]) line(m === PLASTER ? "#6d4c2c" : m[2], at(u, v, 3), at(u, v, h));
  };
  /** Gable roof with overhang and tile rows. The ridge runs along u or along v. */
  const roof = (u0: number, v0: number, u1: number, v1: number, z: number, rise: number, t: Mat, alongV = false, wall: Mat = PLASTER) => {
    // Eaves shade the walls they cover, never the air beside them.
    g.globalCompositeOperation = "source-atop";
    shape("#1c140c45", [at(u0, v1, z - 4), at(u1, v1, z - 4), at(u1, v1, z), at(u0, v1, z)]);
    shape("#1c140c45", [at(u1, v0, z - 4), at(u1, v1, z - 4), at(u1, v1, z), at(u1, v0, z)]);
    g.globalCompositeOperation = "source-over";
    if (style === "eastern") { // flat roof behind a parapet
      box(u0 - 1, v0 - 1, u1 + 1, v1 + 1, z, z + 3, wall); flat(t[1], u0 + 1, v0 + 1, u1 - 1, v1 - 1, z + 3);
      for (let u = u0; u < u1; u += 5) box(u, v1 - 1, u + 2, v1 + 1, z + 3, z + 5, wall);
      if (rise > 9) box(u0 + 3, v0 + 3, u0 + 12, v0 + 12, z + 3, z + 10, wall, t[0]);
      return flags;
    }
    if (style === "timber") rise = Math.round(rise * 1.45);
    const P = (s: number, c: number, h: number) => (alongV ? at(c, s, h) : at(s, c, h));
    const [s0, s1, c0, c1] = alongV ? [v0, v1, u0, u1] : [u0, u1, v0, v1], mid = (c0 + c1) / 2, o = 2.5, top = z + rise;
    const front = lit(t, alongV ? 1 : 0), back = lit(t, alongV ? 0 : 1);
    shape(back, [P(s0 - o, c0 - o, z), P(s1 + o, c0 - o, z), P(s1 + o, mid, top), P(s0 - o, mid, top)]);
    shape(lit(wall, alongV ? 0 : 1), [P(s1, c0, z), P(s1, c1, z), P(s1, mid, top - 1)]);
    shape(front, [P(s0 - o, c1 + o, z - 1), P(s1 + o, c1 + o, z - 1), P(s1 + o, mid, top), P(s0 - o, mid, top)]);
    const n = Math.max(3, Math.round(rise / 3)), row = (s: number, k: number) => P(s, c1 + o + ((mid - c1 - o) * k) / n, z - 1 + ((top - z + 1) * k) / n);
    for (let k = 0; k < n; k++) {
      line(t[2], row(s0 - o, k), row(s1 + o, k), k ? 0.8 : 1.6);
      if (t !== THATCH) line("#ffd9a045", row(s0 - o, k + 0.45), row(s1 + o, k + 0.45), 0.8); // sunlit tile course
      if (t !== THATCH) for (let s = s0 - o + 2 + (k % 2) * 2; s < s1 + o; s += 4) line(t[2], row(s, k), row(s, k + 1), 0.6);
    }
    line("#f0b47a", P(s0 - o, mid, top), P(s1 + o, mid, top), 1.5);
    if (style === "timber") { line(DARK, P(s1 + o, mid - 4, top - 4), P(s1 + o, mid + 4, top + 5), 1.5); line(DARK, P(s1 + o, mid + 4, top - 4), P(s1 + o, mid - 4, top + 5), 1.5); }
    line(t[2], P(s1 + o, c0 - o, z), P(s1 + o, mid, top), 1.5); line(t[2], P(s1 + o, c1 + o, z - 1), P(s1 + o, mid, top), 1.5);
  };
  /** Arched opening on the left (plane v) or right (plane u) wall. */
  const hole = (side: "l" | "r", plane: number, p: number, w: number, z: number, h: number, c = "#4c311d") => {
    const P = (q: number, y: number) => (side === "l" ? at(q, plane, y) : at(plane, q, y));
    shape("#ded3b5", [P(p - 1, z), P(p + w + 1, z), P(p + w + 1, z + h), P(p + w / 2, z + h + 3), P(p - 1, z + h)]);
    shape(c, [P(p, z), P(p + w, z), P(p + w, z + h - 1), P(p + w / 2, z + h + 1), P(p, z + h - 1)]);
  };
  const win = (side: "l" | "r", plane: number, p: number, z: number) => hole(side, plane, p, 3, z, 4, "#2b3742");
  const column = (u: number, v: number, z0: number, z1: number) => { const [x, y] = at(u, v, z0), h = z1 - z0; rect("#f3ecd8", x - 1, y - h, 3, h); rect("#aca188", x + 1, y - h, 1, h); rect("#d8cfb4", x - 2, y - h, 5, 2); rect("#d8cfb4", x - 2, y - 1, 5, 2); };
  const awning = (v: number, u0: number, u1: number, z: number, c: string) => {
    for (const u of [u0, u1]) line(DARK, at(u, v + 6), at(u, v + 6, z - 4));
    for (let u = u0, i = 0; u < u1; u += 3, i++) shape(i % 2 ? "#eee3c4" : c, [at(u, v, z), at(Math.min(u1, u + 3), v, z), at(Math.min(u1, u + 3), v + 7, z - 4), at(u, v + 7, z - 4)]);
  };
  const barrel = (u: number, v: number) => { const [x, y] = at(u, v); rect("#8a5a2e", x - 2, y - 5, 5, 5); rect(DARK, x - 2, y - 4, 5, 1); rect(DARK, x - 2, y - 2, 5, 1); oval("#b98a52", x + 0.5, y - 5, 2.5, 1.2); };
  const jar = (u: number, v: number) => { const [x, y] = at(u, v); oval("#b5673a", x, y - 3, 2, 3); rect("#7d4226", x - 1, y - 7, 2, 2); };
  const stall = (u: number, v: number, c: string) => {
    shadow(u, v, u + 10, v + 8, 8);
    for (const [a, b] of [[u, v], [u + 10, v]]) line(DARK, at(a, b), at(a, b, 13));
    box(u + 1, v + 3, u + 9, v + 7, 0, 4, TIMBER, "#c49a62");
    for (let k = 0; k < 4; k++) { const [x, y] = at(u + 2 + k * 2, v + 5, 5); rect(["#e0a834", "#b8402e", "#7d9a3c"][k % 3], x, y - 1, 2, 2); }
    for (const [a, b] of [[u, v + 8], [u + 10, v + 8]]) line(DARK, at(a, b), at(a, b, 10));
    for (let k = 0; k < 10; k += 2.5) shape((k / 2.5) % 2 ? "#eee3c4" : c, [at(u + k, v - 1, 14), at(u + k + 2.5, v - 1, 14), at(u + k + 2.5, v + 9, 10), at(u + k, v + 9, 10)]);
  };
  const rich = stage >= 2, mat = WALLS[style][stage], tile = ROOFS[style][stage];

  const chimney = (u: number, v: number, z: number) => box(u, v, u + 4, v + 4, z, z + 11, STONE, "#2a2018");
  /** The three other house families; the same materials per stage keep them related. */
  const house = () => {
    const h = stage === 0 ? 10 : rich ? 24 : 14, t = style === "classical" && stage && stage < 4 && look > 1 ? (look === 2 ? OCHRE : BROWN) : tile;
    const lower = mat;
    if (look === 1) { // narrow and tall, gable to the front
      walls(2, 2, 23, 25, h + 3, mat); hole("l", 25, 6, 6, 0, 8); win("l", 25, 16, 5); win("r", 23, 11, 6);
      if (rich) { for (const u of [6, 14]) win("l", 25, u, 16); win("r", 23, 11, 17); box(4, 25, 20, 29, 12, 14, TIMBER); line(DARK, at(4, 29, 18), at(20, 29, 18)); for (let u = 4; u <= 20; u += 4) line(DARK, at(u, 29, 14), at(u, 29, 18)); }
      roof(2, 2, 23, 25, h + 3, 12, t, true, mat); chimney(4, 6, h + 7);
    } else if (look === 2) { // long and low
      walls(2, 2, 38, 21, h - 1, lower); hole("l", 21, 17, 6, 0, 8); for (const u of [6, 29]) win("l", 21, u, 5);
      if (rich) for (const u of [7, 18, 29]) win("l", 21, u, 15);
      win("r", 38, 9, 6); roof(2, 2, 38, 21, h - 1, 10, t, false, lower); chimney(29, 8, h + 3);
    } else { // main block with a lower side wing and porch
      walls(2, 2, 24, 25, h, mat); win("l", 25, 6, 6); hole("l", 25, 14, 6, 0, 8);
      if (rich) for (const u of [6, 16]) win("l", 25, u, 16);
      roof(2, 2, 24, 25, h, 11, t, true, mat);
      walls(24, 7, 36, 22, 10, stage === 0 ? TIMBER : STONE); win("l", 22, 28, 4); roof(24, 7, 36, 22, 10, 6, t, false, mat);
      for (const u of [11, 22]) line(DARK, at(u, 30), at(u, 30, 10));
      shape(lit(t, 0), [at(10, 25, 13), at(23, 25, 13), at(23, 31, 10), at(10, 31, 10)]);
    }
    if (stage === 0) barrel(4, B + 1); else jar(4, B + 2);
  };

  /** City blocks: three floors, then four with a colonnaded front. */
  const insula = () => {
    const h = stage === 3 ? 32 : 40, u1 = A - 3, v1 = look === 2 ? B - 7 : B - 3;
    walls(3, 3, u1, v1, h, mat);
    for (let z = 14; z < h - 4; z += 10) { for (let u = 6; u < u1 - 3; u += 7) win("l", v1, u, z); for (let v = 6; v < v1 - 3; v += 8) win("r", u1, v, z); line(tile[2], at(3, v1, z - 3), at(u1, v1, z - 3), 1.2); }
    for (let u = 6; u < u1 - 6; u += 9) hole("l", v1, u, 5, 0, 7);
    roof(3, 3, u1, v1, h, 9, tile, look % 2 === 1, mat);
    if (look === 3) { walls(3, 3, 13, 13, h + 13, mat); win("l", 13, 6, h + 6); roof(3, 3, 13, 13, h + 13, 6, tile, false, mat); }
    if (stage === 4) { for (let u = 5; u <= u1; u += 7) column(u, v1 + 4, 0, 11); shape(lit(tile, 0), [at(3, v1, 15), at(u1, v1, 15), at(u1, v1 + 5, 11), at(3, v1 + 5, 11)]); }
    else awning(v1, 6, 18, 12, look % 2 ? "#3f6ea5" : "#b8452f");
    jar(u1 - 3, B);
  };
  const flag = (u: number, v: number, z: number, c: string) => { line(DARK, at(u, v, z), at(u, v, z + 16), 1.5); const [x, y] = at(u, v, z + 16); flags.push({ x, y, color: c }); };

  if (kind === "granary") { // raised store with vents and sacks
    for (let u = 4; u <= 28; u += 8) box(u, 20, u + 3, 23, 0, 5, STONE);
    const h = 14 + stage * 3;
    box(3, 3, 31, 23, 4, 6, TIMBER); walls(3, 3, 31, 23, h, mat);
    for (let u = 7; u < 29; u += 5) line(DARK, at(u, 23, h - 8), at(u, 23, h - 3), 2);
    hole("l", 23, 14, 6, 6, 8); roof(3, 3, 31, 23, h, 11, tile, false, mat);
    for (const u of [6, 11, 24]) { const [x, y] = at(u, 28); oval("#cdb98a", x, y - 3, 3, 4); rect("#8a744a", x - 1, y - 7, 2, 2); }
  } else if (kind === "barracks") { // long quarters, drill yard, shields
    flat("#b39a6c", 1, 1, A - 1, B - 1, 0);
    const h = 11 + stage * 3;
    walls(3, 3, 33, 14, h, mat); for (const u of [7, 15, 23]) hole("l", 14, u, 4, 0, 7); roof(3, 3, 33, 14, h, 8, tile, false, mat);
    for (let u = 6; u < 24; u += 5) { const [x, y] = at(u, 25, 4); oval("#8f2f22", x, y, 3, 3.5); oval("#e5b84b", x, y, 1, 1); line(DARK, at(u + 2, 24), at(u + 2, 24, 14)); }
    flag(32, 24, 0, "#b8452f");
  } else if (kind === "academy") { // library on a stepped platform
    box(2, 2, 32, 30, 0, 3, STONE); box(4, 4, 30, 27, 3, 6, MARBLE);
    const h = 22 + (stage - 3) * 5;
    walls(6, 6, 28, 21, h, mat); for (const v of [9, 15]) win("r", 28, v, 12); hole("l", 21, 14, 6, 6, 10);
    for (let u = 7; u <= 27; u += 5) column(u, 25, 6, h - 2);
    box(5, 20, 29, 27, h - 2, h + 1, MARBLE); roof(5, 5, 29, 27, h + 1, 9, tile, true, mat);
  } else if (kind === "monument" && look === 4) { // Mesopotamian ziggurat: stepped platforms with a processional stair
    for (let k = 0; k < 4; k++) {
      const inset = k * 7, z = k * 11;
      box(2 + inset, 2 + inset, 54 - inset, 50 - inset, z, z + 11, SAND);
      for (let u = 7 + inset; u < 50 - inset; u += 8) line("#87653f", at(u, 50 - inset, z + 3), at(u, 50 - inset, z + 9), 1.5);
    }
    for (let k = 0; k < 8; k++) box(25, 34 + (7 - k) * 2, 31, 36 + (7 - k) * 2, 0, (k + 1) * 5.4, MUD);
    box(20, 20, 36, 32, 44, 55, MUD); box(19, 19, 37, 33, 55, 58, RED);
  } else if (kind === "monument" && look === 2) { // monumental temple gate and sanctuary
    box(3, 5, 23, 29, 0, 34, SAND); box(37, 5, 57, 29, 0, 34, SAND);
    for (const u of [7, 14, 42, 49]) line("#87653f", at(u, 29, 3), at(u, 29, 31), 2);
    box(23, 9, 37, 31, 0, 23, STONE); hole("l", 31, 26, 9, 0, 17);
    box(3, 4, 57, 30, 34, 38, SAND);
    for (const u of [8, 18, 42, 52]) column(u, 32, 0, 18);
    roof(5, 4, 55, 32, 38, 8, THATCH, false, SAND);
  } else if (kind === "monument" && (look === 3 || style === "timber")) { // great hall
    box(2, 2, 54, 50, 0, 3, STONE);
    walls(8, 10, 48, 40, 22, HALF); hole("l", 40, 24, 9, 3, 13); for (const u of [12, 39]) win("l", 40, u, 12);
    roof(8, 10, 48, 40, 22, 24, stage === 4 ? SLATE : SHINGLE, false, HALF);
    for (const u of [5, 51]) flag(u, 46, 3, "#3f6ea5");
  } else if (kind === "monument" && look === 1) { // open-air Hellenic theatre
    const [x, y] = at(28, 27), rx = 51, ry = 27;
    oval("#1c140c48", x + 6, y + 3, rx, ry);
    oval(STONE[1], x, y, rx, ry);
    for (let row = 0; row < 5; row++) {
      const inset = row * 6;
      oval(row % 2 ? "#b9a987" : "#c9bd9c", x, y - 2 - row * 2, rx - inset, ry - row * 3);
      oval("#71644d", x, y - 1 - row * 2, rx - inset - 5, Math.max(3, ry - row * 3 - 4));
    }
    box(18, 30, 38, 42, 0, 15, STONE); box(20, 31, 36, 38, 15, 18, MARBLE);
    for (const u of [22, 28, 34]) column(u, 37, 3, 13);
    roof(18, 30, 38, 42, 18, 5, TILE, true, STONE);
  } else if (kind === "monument") { // Roman amphitheatre
    const [x, y] = at(28, 26), rx = 56, ry = 29, tall = stage === 4 ? 34 : 26;
    oval("#1c140c48", x + 7, y + 3, rx, ry);
    oval(STONE[1], x, y, rx, ry); g.fillStyle = STONE[1]; g.fillRect(x - rx, y - tall, rx * 2, tall);
    for (let z = 2; z < tall - 6; z += 11) for (let k = 1; k < 16; k++) { const t = (k / 16) * Math.PI, px = x - Math.cos(t) * (rx - 2), py = y + Math.sin(t) * ry - z; rect("#4a3b2a", px - 2, py - 8, 4, 7); rect("#4a3b2a", px - 1, py - 9, 2, 1); }
    oval(MARBLE[0], x, y - tall, rx, ry); oval(STONE[0], x, y - tall + 2, rx - 6, ry - 3); oval(STONE[1], x, y - tall + 6, rx - 15, ry - 8); oval("#d9b877", x, y - tall + 10, rx - 27, ry - 15);
    if (stage === 4) for (let k = 0; k < 14; k++) { const t = (k / 14) * Math.PI * 2; line(k % 2 ? "#eee3c4" : "#b8452f", [x + Math.cos(t) * rx, y - tall + Math.sin(t) * ry], [x + Math.cos(t) * (rx - 14), y - tall + 4 + Math.sin(t) * (ry - 7)], 4); }
  } else if (kind === "hut") { walls(3, 2, 15, 12, 8, TIMBER); hole("l", 12, 7, 4, 0, 6); roof(3, 2, 15, 12, 8, 8, THATCH, false, TIMBER); }
  else if (kind === "mine") {
    shadow(1, 1, 16, 13, 12);
    const [x, y] = at(8, 6); oval("#8c887d", x, y, 15, 13, Math.PI, 0); oval("#a9a598", x - 4, y - 2, 8, 8, Math.PI, 0); oval("#8c887d", x, y, 15, 6);
    box(6, 9, 15, 13, 0, 9, TIMBER); hole("l", 13, 8, 5, 0, 6, "#171008"); barrel(3, 14);
  } else if (kind === "house" && stage > 2) insula();
  else if (kind === "house" && look) house();
  else if (kind === "house") {
    if (!rich) {
      const h = stage === 0 ? 10 : 14;
      walls(2, 2, 32, 25, h, mat);
      hole("l", 25, 9, 6, 0, 8); win("l", 25, 22, 6); win("r", 32, 12, 6);
      roof(2, 2, 32, 25, h, stage === 0 ? 13 : 11, tile, false, mat);
      if (stage === 0) barrel(34, 22); else { jar(6, 29); jar(11, 30); }
    } else { // two storeys, a street awning and a roof terrace on the side wing
      walls(3, 3, 22, 24, 25, mat);
      line("#6d4c2c", at(3, 24, 13), at(22, 24, 13), 2); line("#6d4c2c", at(22, 3, 13), at(22, 24, 13), 2);
      for (const u of [6, 14]) win("l", 24, u, 17);
      win("r", 22, 9, 17);
      roof(3, 3, 22, 24, 25, 10, tile, true, mat);
      walls(22, 8, 33, 24, 13, STONE);
      flat("#b9a57c", 23, 9, 32, 23, 13); box(22, 23, 33, 24, 13, 16, PLASTER); box(32, 8, 33, 24, 13, 16, PLASTER);
      jar(27, 18);
      hole("l", 24, 9, 5, 0, 8); win("l", 24, 27, 5); win("r", 33, 14, 5);
      awning(24, 5, 18, 12, "#3f6ea5"); barrel(31, 27);
    }
  } else if (kind === "market") {
    flat("#8f8264", 0, 0, A, B, 0); flat("#cbbd99", 1, 1, A - 1, B - 1, 0);
    for (let u = 6; u < A; u += 6) line("#b3a57f", at(u, 1), at(u, B - 1), 0.6);
    if (stage > 0) {
      const h = rich ? 22 : 13 + look % 2 * 3;
      walls(4, 1, 31, 12, h, rich ? STONE : PLASTER);
      for (const u of [7, 15, 23]) { hole("l", 12, u, 5, 0, 7); if (rich) win("l", 12, u + 1, 14); }
      win("r", 31, 5, 6);
      roof(4, 1, 31, 12, h, 8 + look % 2 * 3, look % 2 && style === "classical" ? OCHRE : tile);
    } else { barrel(8, 7); barrel(13, 6); jar(22, 7); }
    if (look % 2) { stall(11, 18, "#7d9a3c"); barrel(4, 24); jar(29, 24); }
    else { stall(3, 18, "#3f6ea5"); stall(20, 18, "#b8452f"); }
    if (stage > 0) { barrel(32, 17); jar(16, 27); }
    if (rich) { jar(31, 29); barrel(2, 29); }
  } else if (kind === "workshop") {
    const h = stage === 0 ? 10 : rich ? 18 : 14;
    box(2, 2, 9, 9, 0, h + 17, STONE, "#4a3f30"); box(1, 1, 10, 10, h + 17, h + 19, RED, "#2a2018");
    for (const [dx, dz, r] of [[1, 24, 3], [4, 29, 2.5]]) { const [x, y] = at(5, 5, h + dz); oval("#d8d4ccaa", x + dx, y, r, r - 0.5); }
    walls(3, 7, 25, 25, h, mat);
    hole("l", 25, 8, 9, 0, 9, "#2a1a10"); { const [x, y] = at(13, 25, 3); rect("#f0903a", x - 2, y - 2, 4, 3); }
    win("r", 25, 14, 6);
    roof(3, 7, 25, 25, h, 10, look % 2 && stage ? BROWN : tile, look % 2 === 1, mat);
    for (const [a, b] of [[34, 10], [34, 24]]) line(DARK, at(a, b), at(a, b, 9));
    shape(lit(tile, 1), [at(25, 9, 13), at(35, 9, 9), at(35, 26, 9), at(25, 26, 13)]); line(tile[2], at(35, 9, 9), at(35, 26, 9), 1.5);
    box(29, 20, 33, 23, 0, 4, ["#6f6c66", "#4c4a46", "#33312e"]);
    barrel(20, 29); if (stage > 0) box(27, 26, 32, 30, 0, 4, TIMBER, "#c49a62");
    if (rich) { jar(14, 29); barrel(34, 15); }
  } else if (kind === "barn") {
    const h = stage === 0 ? 11 : rich ? 19 : 15, m = rich || (stage && look % 2) ? STONE : TIMBER;
    walls(3, 3, 33, 21, h, m);
    hole("l", 21, 9, 10, 0, 10); line(DARK, at(14, 21), at(14, 21, 11));
    if (rich) { for (const u of [23, 28]) win("l", 21, u, 9); }
    hole("r", 33, 9, 5, rich ? 9 : 5, 4, "#2b1d10");
    roof(3, 3, 33, 21, h, look % 2 ? 14 : 12, tile, look % 2 === 1, m);
    for (const [u, v] of [[24, 24], [29, 24], [26, 26]]) { const [x, y] = at(u, v); oval("#d8b65a", x, y - 3, 4, 3); rect("#9c7c30", x - 4, y - 3, 8, 1); }
    barrel(5, 26); if (stage > 0) { barrel(10, 26); box(34, 14, 36, 19, 0, 5, TIMBER, "#c49a62"); }
  } else { // hall: longhouse, then columned temple, then domed civic building
    box(1, 1, A - 1, B - 1, 0, 3, STONE, "#d6c9a6");
    if (stage === 0) {
      walls(8, 7, 42, 33, 16, TIMBER); hole("l", 33, 21, 8, 3, 10);
      roof(8, 7, 42, 33, 16, 18, THATCH, false, TIMBER);
    } else {
      walls(6, 5, 42, 31, 20, PLASTER);
      for (const v of [10, 19]) win("r", 42, v, 9);
      hole("l", 31, 21, 7, 3, 11);
      roof(6, 5, 42, 31, 20, 12, rich && style === "classical" ? RED : tile);
      if (stage > 2) for (const u of [6, 33]) { walls(u, 5, u + 9, 14, stage === 3 ? 34 : 42, mat); roof(u, 5, u + 9, 14, stage === 3 ? 34 : 42, 7, tile, false, mat); }
      if (rich && style !== "timber") {
        const [x, y] = at(24, 18, 32);
        rect("#e6dcc0", x - 14, y - 8, 14, 10); rect("#b5a786", x, y - 8, 14, 10); oval("#b5a786", x, y + 2, 14, 4, 0, Math.PI);
        for (let k = -11; k < 12; k += 5) rect("#3a4650", x + k, y - 5, 2, 5);
        oval(RED[1], x, y - 8, 17, 18, Math.PI, 0); oval(RED[0], x - 3, y - 9, 12, 15, Math.PI, 0); oval(RED[1], x, y - 8, 17, 4);
        for (const k of [-11, -4, 4, 11]) line(RED[2], [x + k, y - 7], [x, y - 26], 0.8);
        rect("#e9c44f", x - 2, y - 30, 4, 4); rect("#e9c44f", x, y - 34, 1, 4);
      }
      for (let u = 8; u <= 40; u += 8) column(u, 36, 3, 17);
      shape(rich ? RED[0] : TILE[0], [at(5, 31, 21), at(43, 31, 21), at(43, 39, 16), at(5, 39, 16)]);
      line(TILE[2], at(5, 39, 16), at(43, 39, 16), 1.5);
      for (const u of [3, 45]) { line(DARK, at(u, 40), at(u, 40, 18)); const [x, y] = at(u, 40, 18); rect("#3f6ea5", x + 1, y, 5, 8); }
      box(19, B - 4, 31, B, 0, 2, STONE, "#e3d8b8");
    }
  }
  return flags;
}
