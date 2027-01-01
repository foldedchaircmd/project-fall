/** Small outdoor props in the same 2:1 dimetric view as the buildings: road plots, draught teams and silos. */
type G = CanvasRenderingContext2D;
export type Prop = "roadPlot" | "silo";
/** Canvas size and the art pixel that sits on the map point. 24 art pixels span a tile. */
export const PROP: Record<Prop, [w: number, h: number, ax: number, ay: number]> = {
  roadPlot: [28, 22, 14, 14], silo: [22, 34, 11, 28],
};

/** A dark rim keeps silhouettes clear against any terrain. */
export function outline(g: G, w: number, h: number): void {
  const image = g.getImageData(0, 0, w, h), d = image.data, solid: boolean[] = [];
  for (let i = 0; i < w * h; i++) solid[i] = d[i * 4 + 3] > 200;
  for (let i = 0; i < w * h; i++) if (!solid[i] && ((i % w > 0 && solid[i - 1]) || (i % w < w - 1 && solid[i + 1]) || solid[i - w] || solid[i + w])) d.set([42, 29, 18, 215], i * 4);
  g.putImageData(image, 0, 0);
}

export function paintProp(g: G, kind: Prop): void {
  const [, , ox, oy] = PROP[kind];
  const shape = (c: string, p: [number, number][]) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); };
  const line = (c: string, a: [number, number], b: [number, number], w = 1) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
  const rect = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };

  if (kind === "roadPlot") {
    // Cleared earth, pegged out with cord: a road surveyed but not yet laid.
    const c: [number, number][] = [[ox - 11, oy], [ox, oy - 5.5], [ox + 11, oy], [ox, oy + 5.5]];
    shape("#9c7d4f99", c);
    for (const [dx, dy] of [[-4, 0], [2, -2], [3, 2], [-1, 1]]) rect("#6d5331", ox + dx, oy + dy, 2, 1);
    // Short pegs only, so it reads as marked ground and not as a fenced pen.
    for (const [x, y] of c) { rect("#5a3b22", x - 0.5, y - 3, 1, 4); rect("#c0402c", x - 1, y - 4, 2, 1); }
    return;
  }
  if (kind === "silo") {
    // Plastered drum on a stone footing, under a thatch cone.
    const drum = (c: string, y: number, rx: number, h: number) => {
      g.fillStyle = c; g.beginPath(); g.ellipse(ox, y, rx, rx / 2, 0, 0, Math.PI); g.lineTo(ox - rx, y - h); g.lineTo(ox + rx, y - h); g.fill();
    };
    drum("#8d8676", oy, 8, 3); drum("#d9c79c", oy - 3, 7.5, 13);
    shape("#a8956a", [[ox + 1, oy + 0.5], [ox + 1, oy - 16], [ox + 7.5, oy - 16], [ox + 7.5, oy - 3]]);
    for (const z of [7, 12]) line("#6d4c2c", [ox - 7.5, oy - z], [ox, oy - z + 3.5]), line("#6d4c2c", [ox, oy - z + 3.5], [ox + 7.5, oy - z]);
    rect("#3a2a1c", ox - 5, oy - 6, 4, 6);
    shape("#d6b76a", [[ox - 10, oy - 15], [ox, oy - 27], [ox, oy - 10]]);
    shape("#a98a42", [[ox + 10, oy - 15], [ox, oy - 27], [ox, oy - 10]]);
    rect("#5a3b22", ox - 1, oy - 29, 2, 3);
    return;
  }
}

const cache = new Map<Prop, HTMLCanvasElement>();
export function prop(kind: Prop): HTMLCanvasElement {
  let c = cache.get(kind);
  if (c) return c;
  c = document.createElement("canvas");
  [c.width, c.height] = PROP[kind];
  const g = c.getContext("2d")!;
  paintProp(g, kind);
  outline(g, c.width, c.height);
  cache.set(kind, c);
  return c;
}

/** Draw a prop standing on map point (x, y), with s screen pixels per tile. */
export function drawProp(ctx: G, kind: Prop, x: number, y: number, s: number, mirror = false): void {
  const [w, h, ax, ay] = PROP[kind], k = s / 24;
  ctx.save();
  ctx.translate(x, y); ctx.scale(mirror ? -1 : 1, 1);
  ctx.drawImage(prop(kind), -ax * k, -ay * k, w * k, h * k);
  ctx.restore();
}

/** Draught teams seen from above, heading right. Rows 0-5 of each; the rest mirrors them. */
export type Team = "ox" | "horse" | "plough";
const OX = ["............", "............", "..k...k.....", ".BbbbbB..c..", ".bhhhhbBbbc.", "BbBBBBBbbbrR"];
const TEAM: Record<Team, string[]> = {
  // open plank cart
  ox: ["..kkkk....", ".kkkkkk...", "BBBBBBBB..", "BttttttcB.", "BttttttcBB", "ryyyyyyyBy"].map((load, i) => load + OX[i]),
  // covered wagon
  horse: ["...kkk....", ".ccccckk..", "cccccccC..", "crrrrrrC..", "crrrrrrCBB", "crrrrrrCyy"].map((load, i) => load + OX[i].replace("c..", "...").replace("c.", "..")),
  plough: ["..........", "..........", "..........", "BB........", ".BB.......", "ssBBBBBBBB"].map((load, i) => load + OX[i]),
};
const INK: Record<string, string> = { k: "#33241a", B: "#5a3b22", b: "#9a7148", h: "#bd9566", c: "#eadfc0", C: "#bfae88", r: "#c4705a", R: "#c0402c", t: "#a57a43", y: "#d9b870", s: "#9a968e" };
export const TEAM_SIZE = [24, 13] as const;

/** step is the walk frame: the hooves at each side (rows 2 and 8) reach opposite ways. Left out, they stand square. */
export function paintTeam(g: G, kind: Team, step?: number): void {
  const reach = step === undefined ? 0 : step ? -1 : 1;
  const half = TEAM[kind];
  [...half, ...half.slice(0, 5).reverse()].forEach((row, y) => [...row].forEach((ch, x) => {
    if (!INK[ch]) return;
    g.fillStyle = kind === "horse" && ch === "b" ? "#7a4a30" : INK[ch];
    const swing = ch === "k" && (y === 2 || y === 8) ? (y === 2 ? reach : -reach) : 0;
    g.fillRect(x + 1 + swing, y + 1, 1, 1);
  }));
}

const teams = new Map<string, HTMLCanvasElement[]>();
/** The sprite and its dark silhouette, which gives it height. */
function team(kind: Team, step?: number): HTMLCanvasElement[] {
  const key = `${kind}${step ?? ""}`;
  let pair = teams.get(key);
  if (pair) return pair;
  pair = [0, 1].map((shade) => {
    const c = document.createElement("canvas");
    [c.width, c.height] = TEAM_SIZE;
    const g = c.getContext("2d")!;
    paintTeam(g, kind, step);
    outline(g, c.width, c.height);
    if (shade) { g.globalCompositeOperation = "source-in"; g.fillStyle = "#2a1a10a0"; g.fillRect(0, 0, c.width, c.height); }
    return c;
  });
  teams.set(key, pair);
  return pair;
}

/** Draw a team centred on (x, y), turned to its heading. The shadow always falls down-screen. */
export function drawTeam(ctx: G, kind: Team, x: number, y: number, s: number, angle: number, step?: number): void {
  const [w, h] = TEAM_SIZE, k = s / 18, [sprite, shade] = team(kind, step);
  for (const [img, drop] of [[shade, 2], [sprite, 0]] as const) {
    ctx.save();
    ctx.translate(x, y + drop * k); ctx.rotate(angle);
    ctx.drawImage(img, (-w / 2) * k, (-h / 2) * k, w * k, h * k);
    ctx.restore();
  }
}

let dirt: HTMLCanvasElement | undefined;
/** Seamless trodden earth with a few pebbles, in the colours of a young town's streets. */
export function dirtTile(): HTMLCanvasElement {
  if (dirt) return dirt;
  dirt = document.createElement("canvas");
  dirt.width = dirt.height = 32;
  const g = dirt.getContext("2d")!;
  g.fillStyle = "#a58a5c"; g.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 70; i++) {
    // Separate scrambles for x and y, or the pebbles fall into diagonal rows.
    const mix = (n: number) => { let h = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
    const x = mix(i * 3 + 1), y = mix(i * 3 + 2), tone = mix(i * 3 + 3);
    g.fillStyle = ["#977d52", "#b29766", "#8a7048", "#c3ac7e"][tone % 4];
    g.fillRect(x % 31, y % 31, 2, 1 + ((tone >>> 3) & 1));
  }
  return dirt;
}
