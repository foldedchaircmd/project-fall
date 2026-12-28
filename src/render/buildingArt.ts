/** Original pixel buildings in a 2:1 dimetric view, lit from the upper left.
 *  u runs down-right, v runs down-left, z is height; all in sprite pixels. */
export type Art = "house" | "market" | "workshop" | "barn" | "hall" | "hut" | "mine";
type G = CanvasRenderingContext2D;
type Mat = readonly [left: string, right: string, line: string];

const PLASTER: Mat = ["#eadfc0", "#b7a887", "#8c7d60"], STONE: Mat = ["#c9b994", "#988967", "#746647"], TIMBER: Mat = ["#a37a48", "#745230", "#503720"];
const TILE: Mat = ["#d68a4f", "#a9582f", "#7a3a22"], RED: Mat = ["#c85a42", "#96382c", "#6c231f"], THATCH: Mat = ["#d6b76a", "#a98a42", "#7c612c"];
const OCHRE: Mat = ["#dda15a", "#a96c33", "#7a4a22"], BROWN: Mat = ["#b9684a", "#874230", "#602c20"];
const DARK = "#3a2a1c";
/** House footprints: cottage, narrow tall house, long house, house with side wing. */
const HOUSES: [number, number][] = [[34, 28], [25, 27], [40, 23], [37, 26]];

export function paintBuilding(g: G, kind: Art, stage: number, W: number, H: number, look = 0, turn = false): void {
  const size: Record<Art, [number, number]> = { house: [34, 28], market: [35, 31], workshop: [34, 29], barn: [36, 27], hall: [52, 44], hut: [18, 15], mine: [18, 15] };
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
    if (m === TIMBER) {
      for (let u = u0 + 4; u < u1; u += 4) line(m[2], at(u, v1), at(u, v1, h));
      for (let v = v0 + 4; v < v1; v += 4) line(m[2], at(u1, v), at(u1, v, h));
    } else {
      if (m === STONE) for (let z = 7; z < h; z += 4) { line(m[2], at(u0, v1, z), at(u1, v1, z), 0.6); line(m[2], at(u1, v0, z), at(u1, v1, z), 0.6); }
      box(u0, v0, u1 + 1, v1 + 1, 0, 3, STONE);
      for (let u = u0 + 3; u < u1; u += 5) line(STONE[2], at(u, v1 + 1), at(u, v1 + 1, 3));
    }
    for (const [u, v] of [[u0, v1], [u1, v1], [u1, v0]]) line(m === PLASTER ? "#6d4c2c" : m[2], at(u, v, 3), at(u, v, h));
  };
  /** Gable roof with overhang and tile rows. The ridge runs along u or along v. */
  const roof = (u0: number, v0: number, u1: number, v1: number, z: number, rise: number, t: Mat, alongV = false, wall: Mat = PLASTER) => {
    const P = (s: number, c: number, h: number) => (alongV ? at(c, s, h) : at(s, c, h));
    const [s0, s1, c0, c1] = alongV ? [v0, v1, u0, u1] : [u0, u1, v0, v1], mid = (c0 + c1) / 2, o = 2.5, top = z + rise;
    const front = lit(t, alongV ? 1 : 0), back = lit(t, alongV ? 0 : 1);
    shape(back, [P(s0 - o, c0 - o, z), P(s1 + o, c0 - o, z), P(s1 + o, mid, top), P(s0 - o, mid, top)]);
    shape(lit(wall, alongV ? 0 : 1), [P(s1, c0, z), P(s1, c1, z), P(s1, mid, top - 1)]);
    shape(front, [P(s0 - o, c1 + o, z - 1), P(s1 + o, c1 + o, z - 1), P(s1 + o, mid, top), P(s0 - o, mid, top)]);
    const n = Math.max(3, Math.round(rise / 3)), row = (s: number, k: number) => P(s, c1 + o + ((mid - c1 - o) * k) / n, z - 1 + ((top - z + 1) * k) / n);
    for (let k = 0; k < n; k++) {
      line(t[2], row(s0 - o, k), row(s1 + o, k), k ? 0.8 : 1.6);
      if (t !== THATCH) for (let s = s0 - o + 2 + (k % 2) * 2; s < s1 + o; s += 4) line(t[2], row(s, k), row(s, k + 1), 0.6);
    }
    line("#f0b47a", P(s0 - o, mid, top), P(s1 + o, mid, top), 1.5);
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
  const rich = stage === 2, mat = stage === 0 ? TIMBER : PLASTER, tile = stage === 0 ? THATCH : TILE;

  const chimney = (u: number, v: number, z: number) => box(u, v, u + 4, v + 4, z, z + 11, STONE, "#2a2018");
  /** The three other house families; the same materials per stage keep them related. */
  const house = () => {
    const h = stage === 0 ? 10 : rich ? 24 : 14, t = stage === 0 ? THATCH : look === 2 ? OCHRE : look === 3 ? BROWN : TILE;
    const lower = rich && look === 2 ? STONE : mat;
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

  if (kind === "hut") { walls(3, 2, 15, 12, 8, TIMBER); hole("l", 12, 7, 4, 0, 6); roof(3, 2, 15, 12, 8, 8, THATCH, false, TIMBER); }
  else if (kind === "mine") {
    shadow(1, 1, 16, 13, 12);
    const [x, y] = at(8, 6); oval("#8c887d", x, y, 15, 13, Math.PI, 0); oval("#a9a598", x - 4, y - 2, 8, 8, Math.PI, 0); oval("#8c887d", x, y, 15, 6);
    box(6, 9, 15, 13, 0, 9, TIMBER); hole("l", 13, 8, 5, 0, 6, "#171008"); barrel(3, 14);
  } else if (kind === "house" && look) house();
  else if (kind === "house") {
    if (!rich) {
      const h = stage === 0 ? 10 : 14;
      walls(2, 2, 32, 25, h, mat);
      hole("l", 25, 9, 6, 0, 8); win("l", 25, 22, 6); win("r", 32, 12, 6);
      roof(2, 2, 32, 25, h, stage === 0 ? 13 : 11, tile, false, mat);
      if (stage === 0) barrel(34, 22); else { jar(6, 29); jar(11, 30); }
    } else { // two storeys, a street awning and a roof terrace on the side wing
      walls(3, 3, 22, 24, 25, PLASTER);
      line("#6d4c2c", at(3, 24, 13), at(22, 24, 13), 2); line("#6d4c2c", at(22, 3, 13), at(22, 24, 13), 2);
      for (const u of [6, 14]) win("l", 24, u, 17);
      win("r", 22, 9, 17);
      roof(3, 3, 22, 24, 25, 10, TILE, true);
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
      roof(4, 1, 31, 12, h, 8 + look % 2 * 3, look % 2 ? OCHRE : TILE);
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
      roof(6, 5, 42, 31, 20, 12, rich ? RED : TILE);
      if (rich) {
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
}
