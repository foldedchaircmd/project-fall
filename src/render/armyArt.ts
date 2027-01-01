/** Campaign armies as small pixel sprites: mounted general, one block per unit type, camps. Visible ones only. */
import { fortified, menOf, visibleTo } from "../sim/military";
import type { Army } from "../sim/military";
import type { UnitType } from "../sim/units";
import type { World } from "../sim/world";
import type { Camera } from "./renderer";
import { isoX, isoY } from "./iso";
import { markerZoom, ramp } from "./zoom";
import { drawFlag } from "./flag";

type Px = (x: number, y: number, w: number, h: number, color: string) => void;
const SKIN = "#d9a877", DARK = "#2a2118", STEEL = "#c8ccd2", WOOD = "#8a5a2b", HORSE = "#6b4326";

/** step is the walk frame; leave it out for a horse standing still. */
function horse(r: Px, x: number, y: number, coat: string, step?: number): void {
  r(x, y, 7, 3, coat); r(x + 6, y - 2, 2, 3, coat); r(x - 1, y, 1, 2, DARK);
  for (let leg = 0; leg < 4; leg++) {
    const swing = step === undefined ? 0 : (leg + step) & 1 ? 1 : -1;
    r(x + leg * 2, y + 3, 1, 1, DARK); r(x + leg * 2 + swing, y + 4, 1, 1, DARK);
  }
}

function soldier(r: Px, x: number, y: number, type: UnitType, color: string, step?: number): void {
  if (type === "lightCav" || type === "heavyCav") {
    horse(r, x - 2, y + 2, type === "heavyCav" ? "#8d9096" : HORSE, step);
    r(x + 1, y, 2, 2, color); r(x + 1, y - 1, 2, 1, type === "heavyCav" ? STEEL : SKIN);
    r(x + 4, y - 3, 1, 6, type === "heavyCav" ? STEEL : WOOD);
    return;
  }
  r(x + 1, y, 2, 2, SKIN); r(x, y + 2, 4, 3, color); r(x + 1, y + 5, 1, 2, DARK); r(x + 2, y + 5, 1, 2, DARK);
  if (type === "spear") { r(x + 4, y - 3, 1, 9, WOOD); r(x + 4, y - 4, 1, 1, STEEL); r(x - 1, y + 2, 2, 3, STEEL); }
  if (type === "archer") { r(x + 5, y, 1, 6, WOOD); r(x + 4, y, 1, 1, WOOD); r(x + 4, y + 5, 1, 1, WOOD); }
  if (type === "sword") { r(x + 1, y - 1, 2, 1, STEEL); r(x + 4, y, 1, 4, STEEL); r(x - 1, y + 2, 2, 4, "#a33a2a"); }
  if (type === "levy") r(x + 4, y + 1, 1, 4, WOOD);
}

/** Pixel size of one sprite unit: 2 at camera scale 10, proportional to zoom, capped at 2.5x. */
export const spriteUnit = (scale: number) => Math.min(3.5, Math.max(1.6, scale / 5));
/** Below the first, armies are not drawn; below the second, only a pennant. */
export const ARMY_HIDDEN_SCALE = 0.6, ARMY_PENNANT_SCALE = 7.5;

function camp(r: Px, built: number): void {
  const posts = Math.floor(built * 40);
  for (let i = 0; i < posts; i++) {
    const side = i % 4, k = Math.floor(i / 4);
    if (side === 0) r(-20 + k * 4, -15, 2, 4, WOOD);
    if (side === 1 && Math.abs(-20 + k * 4) > 5) r(-20 + k * 4, 12, 2, 4, WOOD); // gate gap
    if (side === 2) r(-21, -13 + k * 3, 2, 3, WOOD);
    if (side === 3) r(19, -13 + k * 3, 2, 3, WOOD);
  }
  if (built < 1) return;
  for (const x of [-16, 9]) { r(x + 3, -11, 1, 1, "#e9ddba"); r(x + 2, -10, 3, 1, "#e9ddba"); r(x + 1, -9, 5, 1, "#e9ddba"); r(x, -8, 7, 2, "#e9ddba"); r(x + 3, -8, 1, 2, DARK); }
  r(-24, -18, 6, 6, WOOD); r(18, -18, 6, 6, WOOD);
}

export interface ArmyMark { x: number; y: number; r: number; armies: Army[] }
/** 0 = a small standard, 1 = the full column of troops. */
const closeness = (scale: number) => ramp(scale, 6, 9);

/**
 * One marker per huddle of a nation's visible armies. Drawing and clicking share this, so they always agree.
 * The selected army leads its huddle, then your own, then the largest.
 */
export function armyMarks(w: World, cam: Camera, width: number, height: number, selected: number | null): ArmyMark[] {
  const s = cam.scale, zoom = markerZoom(s, w.grid, width, height), close = closeness(s) >= 0.5;
  const r = close ? 12 * spriteUnit(s) : 13 * zoom.size, marks: ArmyMark[] = [];
  if (s < ARMY_HIDDEN_SCALE) return marks;
  const order = w.military.armies.filter((a) => visibleTo(w, 0, a))
    .sort((p, q) => Number(q.id === selected) - Number(p.id === selected) || p.country - q.country || menOf(q.regiments) - menOf(p.regiments));
  for (const army of order) {
    const x = (isoX(army.x, army.y) - cam.x) * s, y = (isoY(army.x, army.y) - cam.y) * s - (close ? 0 : 8 * zoom.size);
    if (x < -120 || y < -120 || x > width + 120 || y > height + 120) continue;
    const near = marks.find((m) => m.armies[0].country === army.country && Math.hypot(m.x - x, m.y - y) < r * 1.5);
    if (near) near.armies.push(army); else marks.push({ x, y, r, armies: [army] });
  }
  return marks;
}

export function drawArmies(ctx: CanvasRenderingContext2D, w: World, cam: Camera, width: number, height: number, selected: number | null, hovered: number[] = []): void {
  const s = cam.scale, u = spriteUnit(s), zoom = markerZoom(s, w.grid, width, height), detail = closeness(s);
  const X = (x: number, y: number) => (isoX(x, y) - cam.x) * s, Y = (x: number, y: number) => (isoY(x, y) - cam.y) * s;
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  for (const mark of armyMarks(w, cam, width, height, selected)) {
    const army = mark.armies[0], x = X(army.x, army.y), y = Y(army.x, army.y), k = zoom.size;
    const color = w.players[army.country].color;
    const r: Px = (px, py, pw, ph, fill) => { ctx.fillStyle = fill; ctx.fillRect(Math.round(x + px * u), Math.round(y + py * u), Math.ceil(pw * u), Math.ceil(ph * u)); };
    const chosen = army.id === selected, lit = mark.armies.some((a) => hovered.includes(a.id));
    ctx.globalAlpha = 1;
    if (chosen && army.country === 0 && army.path.length) {
      ctx.strokeStyle = "#ffe08a"; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(x, y);
      for (const t of army.path) ctx.lineTo(X((t % w.grid.width) + 0.5, Math.floor(t / w.grid.width) + 0.5), Y((t % w.grid.width) + 0.5, Math.floor(t / w.grid.width) + 0.5));
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (chosen || lit) {
      ctx.strokeStyle = chosen ? "#ffe08a" : "#ffffff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, detail >= 0.5 ? y + 5 * u : y, mark.r, mark.r * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    }
    const fade = army.stance === "ambush" ? 0.55 : 1;
    if (detail < 1) { // far off: a small standard
      ctx.globalAlpha = fade * (1 - detail) * (0.65 + 0.35 * zoom.symbol);
      ctx.fillStyle = DARK; ctx.fillRect(x - k, y - 17 * k, 2 * k, 18 * k);
      drawFlag(ctx, x + k, y - 17 * k, 11, 8, k, army.id, { color, edge: army.country === 0 ? "#f0d88c" : DARK });
    }
    if (detail > 0) {
      ctx.globalAlpha = fade * detail;
      if (army.stance === "camp") {
        // Trampled earth, round so it sits on the map instead of reading as a UI box.
        ctx.fillStyle = "rgba(150,120,70,0.3)"; ctx.beginPath(); ctx.ellipse(x, y, 22 * u, 13 * u, 0, 0, Math.PI * 2); ctx.fill();
        camp(r, army.setup);
        if (army.setup >= 1) [-23, 19].forEach((px, i) => drawFlag(ctx, x + px * u, y - 21 * u, 4, 3, u, army.id + i * 3, { color }));
      }
      // Regiment representatives (up to six), then the general in front with the banner.
      const types = [...new Set(army.regiments.map((g) => g.type))].slice(0, 6);
      // Hooves step with the game clock while marching, out of time with each other.
      const step = army.path.length && army.engaged === null ? (n: number) => (w.tick + army.id + n) & 1 : () => undefined;
      types.forEach((type, i) => soldier(r, -14 + (i % 3) * 10 - (i > 2 ? 4 : 0), i > 2 ? 4 : -4, type, color, step(i)));
      horse(r, -3, 6, "#e8e2d4", step(0));
      r(-1, 2, 3, 4, color); r(-1, 0, 3, 2, SKIN); r(-1, -1, 3, 1, "#e0b33a"); r(3, -10, 1, 15, WOOD);
      drawFlag(ctx, x + 4 * u, y - 10 * u, 7, 5, u, army.id, { color, trim: "#e0b33a" });
    }
    ctx.globalAlpha = 1;
    ctx.font = "700 13px 'Barlow Condensed', sans-serif"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,14,8,0.85)"; ctx.fillStyle = "#fff4d6";
    const text = (label: string, tx: number, ty: number) => { ctx.strokeText(label, tx, ty); ctx.fillText(label, tx, ty); };
    const fighting = mark.armies.some((a) => a.engaged !== null);
    // Head count only up close; names are left to the tooltip.
    if (detail >= 0.5) {
      const state = fighting ? " ⚔" : army.stance === "forced" ? " »" : army.stance === "ambush" ? " (ambush)" : fortified(army) ? " ⛺" : "";
      text(`${mark.armies.reduce((n, a) => n + menOf(a.regiments), 0)}${state}`, x, y + 16 * u + 6);
    } else if (fighting) text("⚔", x - 7 * k, y - 14 * k);
    if (mark.armies.length > 1) { // how many stand here
      const bx = x + (detail >= 0.5 ? 12 * u : 13 * k), by = y - (detail >= 0.5 ? 10 * u : 18 * k);
      ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.fillStyle = DARK; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#f0d88c"; ctx.stroke();
      ctx.fillStyle = "#fff4d6"; ctx.fillText(String(mark.armies.length), bx, by + 1);
    }
  }
  ctx.restore();
}
