/** Villagers at work, drawn when zoomed in. Visual only; numbers follow the town's jobs.
 *  All positions arrive as projected 2:1 deltas from the town's ground point:
 *  building plot offsets already are; world-tile offsets are converted here. */
import { drawTeam } from "./propArt";
import type { Settlement } from "../sim/admin";
import { SCAFFOLD } from "../sim/towns";
import type { Spot, Town } from "../sim/towns";
import type { World } from "../sim/world";

type Map2 = (u: number, v: number) => number;

/** The 2:1 projection for world-tile deltas (the same one as in iso.ts). */
const iso = (u: number, v: number): Spot => ({ x: u - v, y: (u + v) / 2 });

export function drawPeople(ctx: CanvasRenderingContext2D, w: World, town: Town, at: Settlement, X: Map2, Y: Map2, s: number): void {
  const homes = town.buildings, t = w.tick;
  if (!homes.length) return;
  const jobs = w.admin.provinces[at.province]?.eco?.jobs, people = at.population;
  const count = (share = 0) => Math.min(5, Math.ceil((share * people) / 2));
  const box = (color: string, x: number, y: number, bw: number, bh: number) => { ctx.fillStyle = color; ctx.fillRect(X(x, y), Y(x, y), bw * s, bh * s); };
  const person = (x: number, y: number, shirt: string, step: number) => {
    const dot = (color: string, px: number, py: number, rx: number, ry: number) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(X(px, py), Y(px, py), rx * s, ry * s, 0, 0, 7); ctx.fill(); };
    dot("#1c140c55", x + 0.06, y, 0.16, 0.08);
    for (const side of [-1, 1]) box("#3b2c1d", x + side * (step & 1 ? 0.07 : 0.04) - 0.025, y - 0.18 - (side > 0 ? 0.03 : 0), 0.05, 0.18);
    dot(shirt, x, y - 0.28, 0.1, 0.13);
    dot("#1c140c40", x + 0.04, y - 0.27, 0.05, 0.11); // shaded side, same sun as the buildings
    dot("#e5b98c", x, y - 0.45, 0.075, 0.075);
    dot("#4a3320", x, y - 0.5, 0.075, 0.045);
  };
  /** There and back again, carrying something on the way home. */
  const walk = (from: Spot, to: Spot, i: number, shirt: string, load?: string) => {
    const f = (t / 130 + i * 0.37) % 1, back = f > 0.5, k = back ? 2 - f * 2 : f * 2;
    const x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k + 0.45;
    person(x, y, shirt, t >> 2);
    if (load && back) box(load, x - 0.17, y - 0.62, 0.34, 0.11);
  };

  // Builders hammer at the house going up.
  const site = homes.find((b) => t - b.at < SCAFFOLD);
  if (site) for (const side of [-0.6, 0.6]) {
    const x = site.x + side, y = site.y + 0.5;
    person(x, y, "#c8643c", 0);
    box("#555", x - side * 0.3 - 0.06, y - 0.48 + (((t >> 2) + (side > 0 ? 1 : 0)) & 1) * 0.16, 0.14, 0.09);
  }

  // Farmers plough with oxen, then sow, then harvest, strip by strip.
  town.fields.slice(0, count(jobs?.farms) || 1).forEach((f) => {
    const phase = ((t + f.at * 3) / 160) % 3, stage = Math.floor(phase), done = (phase - stage) * 4, row = Math.floor(done), along = done - row;
    // Walk the furrows of the 2:1 plot (townArt paints the field itself).
    const u = 0.15 + along * 1.2, v = 0.15 + row * 0.22;
    const at2 = iso(f.x + 1.1 + u - v, f.y + 0.15 + (u + v) / 2);
    if (stage === 0) {
      const team = iso(f.x + 1.1 + u - v + 0.45, f.y + 0.15 + (u + v) / 2 - 0.15);
      drawTeam(ctx, "plough", X(team.x, team.y), Y(team.x, team.y), s, Math.atan2(1, 2)); // ox and plough, heading down the furrow
    }
    person(at2.x, at2.y, "#4f7a9c", t >> 2);
  });

  // Woodcutters and miners haul loads home.
  town.works.forEach((work, j) => {
    const wood = work.kind === "hut", n = count(wood ? jobs?.forestry : jobs?.mines) || 1;
    // Someone stays at the face, chopping or breaking stone.
    const spot = iso(work.x - 0.6, work.y + 0.5), up = (t >> 2) & 1;
    person(spot.x, spot.y, wood ? "#5d7a3e" : "#77706a", 0);
    box("#7a5530", spot.x + 0.08, spot.y - 0.34 - up * 0.18, 0.3, 0.05);
    box("#c4c8cc", spot.x + 0.34, spot.y - 0.42 - up * 0.18, 0.1, 0.14);
    for (let i = 0; i < Math.ceil(n / 2); i++) walk(homes[(i + j) % homes.length], spot, i + j * 0.5, wood ? "#5d7a3e" : "#77706a", wood ? "#8a5a2b" : "#c4bfb4");
  });

  // Nearby resource sites send workers out; marble needs quarrymen.
  (w.admin.sites ?? []).forEach((site, i) => {
    const dx = (site.tile % w.grid.width) + 0.5 - at.tile % w.grid.width, dy = Math.floor(site.tile / w.grid.width) + 0.5 - Math.floor(at.tile / w.grid.width);
    if (site.owner !== at.country || Math.hypot(dx, dy) > 18) return;
    const spot = iso(dx, dy);
    for (let n = 0; n < 2; n++) walk(homes[(i + n) % homes.length], spot, n * 0.5, site.kind === "marble" ? "#77706a" : "#b5773a", site.kind === "marble" ? "#f2efe8" : site.kind === "gold" ? "#ffd23f" : "#e3edf0");
  });

  // Traders walk the market.
  const market = homes.find((b) => b.kind === "market");
  if (market) for (let i = 0; i < Math.min(4, Math.ceil(people / 8)); i++) walk(market, homes[(i * 3 + 1) % homes.length], i, "#8d4f8f", "#d9b64e");
}
