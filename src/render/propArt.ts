/** Small outdoor props in the same 2:1 dimetric view as the buildings: road plots, draught teams and silos. */
type G = CanvasRenderingContext2D;
export type Prop = "roadPlot" | "silo" | `${"ox" | "horse" | "plough"}${"" | "Up"}`;
/** Canvas size and the art pixel that sits on the map point. 24 art pixels span a tile. */
export const PROP: Record<Prop, [w: number, h: number, ax: number, ay: number]> = {
  roadPlot: [28, 22, 14, 14], silo: [22, 34, 11, 28],
  ox: [46, 40, 23, 29], horse: [46, 40, 23, 29], plough: [46, 40, 23, 29],
  oxUp: [46, 40, 23, 29], horseUp: [46, 40, 23, 29], ploughUp: [46, 40, 23, 29],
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
    c.forEach((p, i) => line("#efe3c0", [p[0], p[1] - 4], [c[(i + 1) % 4][0], c[(i + 1) % 4][1] - 4], 0.8));
    for (const [x, y] of c) { rect("#5a3b22", x - 1, y - 6, 2, 7); rect("#c0402c", x - 1, y - 7, 2, 2); }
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

  const up = kind.endsWith("Up"), name = up ? kind.slice(0, -2) : kind;
  /** a runs forward along the direction of travel, c across it. Down faces down-right, up faces up-right. */
  const at = (a: number, c: number, z = 0): [number, number] => {
    const [u, v] = up ? [c, -a] : [a, c];
    return [ox + u - v, oy + (u + v) / 2 - z];
  };
  const box = (a0: number, a1: number, c0: number, c1: number, z0: number, z1: number, [top, side, end]: string[]) => {
    const e = up ? a0 : a1;
    shape(side, [at(a0, c1, z0), at(a1, c1, z0), at(a1, c1, z1), at(a0, c1, z1)]);
    shape(end, [at(e, c0, z0), at(e, c1, z0), at(e, c1, z1), at(e, c0, z1)]);
    shape(top, [at(a0, c0, z1), at(a1, c0, z1), at(a1, c1, z1), at(a0, c1, z1)]);
  };
  const WOOD = ["#c29358", "#8a6136", "#6b4a28"];
  const wheel = (a: number, c: number) => {
    const ring = (color: string, r: number) => shape(color, Array.from({ length: 12 }, (_, i) => at(a + r * Math.cos((i * Math.PI) / 6), c, 4.5 + r * Math.sin((i * Math.PI) / 6))));
    ring("#3a2a1c", 4.5); ring("#a57a43", 3); ring("#3a2a1c", 1);
  };
  const cart = () => {
    wheel(-9, -5);
    box(-14, -3, -4, 4, 4, 8, WOOD);
    if (name === "ox") { // sacks and a jar
      box(-13, -8, -3, 3, 8, 12, ["#e6d3a3", "#c3ac7e", "#a58a5c"]);
      box(-8, -4, -3, 1, 8, 11, ["#d8c090", "#b59462", "#97794b"]);
      box(-7, -5, 1, 3, 8, 13, ["#d68a4f", "#a9582f", "#7a3a22"]);
    } else { // canvas tilt
      box(-13, -4, -4, 4, 8, 13, ["#e3d6b6", "#c8b187", "#a8916a"]);
      box(-13, -4, -2, 2, 13, 16, ["#f4ebd2", "#ddcfab", "#bfae88"]);
    }
    wheel(-9, 5);
  };
  const plough = () => {
    line("#6b4a28", at(-12, 0, 8), at(-4, 0, 5), 2);
    line("#6b4a28", at(-10, 0, 7), at(-9, 0, 0), 2);
    shape("#8d8a83", [at(-11, 0, 0), at(-7, 0, 0), at(-9, 0, 3)]);
  };
  const beast = () => {
    const horse = name === "horse";
    const hide = horse ? ["#9c6b45", "#77492c", "#5c3721"] : ["#cdb08a", "#a98a66", "#8a6c4c"];
    const legs = [hide[2], hide[2], "#4a3424"], tall = horse ? 7 : 5;
    for (const c of [-2.5, 1]) for (const a of [1, 9]) box(a, a + 2, c, c + 1.5, 0, tall, legs);
    box(0, 12, -3, 3, tall, tall + 6, hide);
    const head = () => {
      if (horse) {
        box(10, 13, -1.5, 1.5, tall + 4, tall + 11, hide);
        box(11, 16, -1.5, 1.5, tall + 8, tall + 11, hide);
        box(10, 12, -0.5, 0.5, tall + 6, tall + 13, ["#3a2a1c", "#3a2a1c", "#3a2a1c"]);
      } else {
        box(12, 16, -2, 2, tall, tall + 6, hide);
        box(16, 17, -1.5, 1.5, tall, tall + 3, ["#6b5036", "#59412b", "#4a3424"]); // muzzle
        if (!up) rect("#2a1d12", ...at(15, 2, tall + 5), 2, 2); // eye
        line("#f4ebd2", at(13, -2, tall + 6), at(14, -5, tall + 11), 1.6);
        line("#f4ebd2", at(13, 2, tall + 6), at(14, 5, tall + 11), 1.6);
      }
    };
    head();
    line("#3a2a1c", at(0, 0, tall + 5), at(-2, 0, tall), 1.4); // tail
  };
  const load = name === "plough" ? plough : cart;
  if (name !== "plough") line("#6b4a28", at(-4, 3, 7), at(8, 3, 8), 1.5);
  // Whatever is farther from the viewer goes down first.
  for (const part of up ? [beast, load] : [load, beast]) part();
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
