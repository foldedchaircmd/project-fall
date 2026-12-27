/** Villagers at work, drawn when zoomed in. Visual only; numbers follow the town's jobs. */
import type { Settlement } from "../sim/admin";
import { SCAFFOLD } from "../sim/towns";
import type { Spot, Town } from "../sim/towns";
import type { World } from "../sim/world";

type Map1 = (v: number) => number;

export function drawPeople(ctx: CanvasRenderingContext2D, w: World, town: Town, at: Settlement, cx: number, cy: number, X: Map1, Y: Map1, s: number): void {
  const homes = town.buildings, t = w.tick;
  if (!homes.length) return;
  const jobs = w.admin.provinces[at.province]?.eco?.jobs, people = at.people ?? 4;
  const count = (share = 0) => Math.min(5, Math.ceil((share * people) / 2));
  const box = (color: string, x: number, y: number, bw: number, bh: number) => { ctx.fillStyle = color; ctx.fillRect(X(x), Y(y), bw * s, bh * s); };
  const person = (x: number, y: number, shirt: string, step: number) => {
    box("#e5b98c", x - 0.06, y - 0.5, 0.12, 0.12);
    box(shirt, x - 0.09, y - 0.38, 0.18, 0.2);
    for (const side of [-1, 1]) box("#3b2c1d", x + side * (step & 1 ? 0.07 : 0.04) - 0.025, y - 0.18, 0.05, 0.18);
  };
  /** There and back again, carrying something on the way home. */
  const walk = (from: Spot, to: Spot, i: number, shirt: string, load?: string) => {
    const f = (t / 130 + i * 0.37) % 1, back = f > 0.5, k = back ? 2 - f * 2 : f * 2;
    const x = cx + from.x + (to.x - from.x) * k, y = cy + from.y + (to.y - from.y) * k + 0.45;
    person(x, y, shirt, t >> 2);
    if (load && back) box(load, x - 0.17, y - 0.62, 0.34, 0.11);
  };

  // Builders hammer at the house going up.
  const site = homes.find((b) => t - b.at < SCAFFOLD);
  if (site) for (const side of [-0.6, 0.6]) {
    const x = cx + site.x + side, y = cy + site.y + 0.5;
    person(x, y, "#c8643c", 0);
    box("#555", x - side * 0.3 - 0.06, y - 0.48 + (((t >> 2) + (side > 0 ? 1 : 0)) & 1) * 0.16, 0.14, 0.09);
  }

  // Farmers plough with oxen, then sow, then harvest, strip by strip.
  town.fields.slice(0, count(jobs?.farms) || 1).forEach((f) => {
    const phase = ((t + f.at * 3) / 160) % 3, stage = Math.floor(phase), done = (phase - stage) * 4, row = Math.floor(done), along = done - row;
    const before = ["#b59a62", "#7a5a34", "#d9b64e"][stage], after = ["#7a5a34", "#8aa044", "#b59a62"][stage];
    const fx = cx + f.x, fy = cy + f.y;
    for (let r = 0; r < 4; r++) box(r < row ? after : before, fx, fy + r * 0.43, 2.7, 0.36);
    box(after, fx, fy + row * 0.43, 2.7 * along, 0.36);
    const x = fx + along * 2.4, y = fy + row * 0.43 + 0.36;
    if (stage === 0) {
      box("#8b6a48", x + 0.25, y - 0.34, 0.42, 0.22); // ox
      box("#8b6a48", x + 0.62, y - 0.42, 0.16, 0.16);
      box("#efe6cf", x + 0.66, y - 0.48, 0.14, 0.05);
      for (const leg of [0.27, 0.6]) box("#4d3a24", x + leg, y - 0.12, 0.06, 0.12);
      box("#4d3a24", x + 0.06, y - 0.1, 0.22, 0.06); // plough
    }
    person(x, y, "#4f7a9c", t >> 2);
  });

  // Woodcutters and miners haul loads home.
  town.works.forEach((work, j) => {
    const wood = work.kind === "hut", n = count(wood ? jobs?.forestry : jobs?.mines) || 1;
    // Someone stays at the face, chopping or breaking stone.
    const x = cx + work.x - 0.6, y = cy + work.y + 0.5, up = (t >> 2) & 1;
    person(x, y, wood ? "#5d7a3e" : "#77706a", 0);
    box("#7a5530", x + 0.08, y - 0.34 - up * 0.18, 0.3, 0.05);
    box("#c4c8cc", x + 0.34, y - 0.42 - up * 0.18, 0.1, 0.14);
    for (let i = 0; i < Math.ceil(n / 2); i++) walk(homes[(i + j) % homes.length], work, i + j * 0.5, wood ? "#5d7a3e" : "#77706a", wood ? "#8a5a2b" : "#c4bfb4");
  });

  // Nearby resource sites send workers out; marble needs quarrymen.
  (w.admin.sites ?? []).forEach((site, i) => {
    const dx = (site.tile % w.grid.width) + 0.5 - cx, dy = Math.floor(site.tile / w.grid.width) + 0.5 - cy;
    if (site.owner !== at.country || Math.hypot(dx, dy) > 18) return;
    for (let n = 0; n < 2; n++) walk(homes[(i + n) % homes.length], { x: dx, y: dy }, n * 0.5, site.kind === "marble" ? "#77706a" : "#b5773a", site.kind === "marble" ? "#f2efe8" : site.kind === "gold" ? "#ffd23f" : "#e3edf0");
  });

  // Traders walk the market.
  const market = homes.find((b) => b.kind === "market");
  if (market) for (let i = 0; i < Math.min(4, Math.ceil(people / 8)); i++) walk(market, homes[(i * 3 + 1) % homes.length], i, "#8d4f8f", "#d9b64e");
}
