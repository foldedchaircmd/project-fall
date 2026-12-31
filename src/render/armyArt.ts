/** Campaign armies as small pixel sprites: mounted general, one block per unit type, camps. Visible ones only. */
import { fortified, menOf, visibleTo } from "../sim/military";
import type { Army } from "../sim/military";
import type { UnitType } from "../sim/units";
import type { World } from "../sim/world";
import type { Camera } from "./renderer";
import { isoX, isoY } from "./iso";

type Px = (x: number, y: number, w: number, h: number, color: string) => void;
const SKIN = "#d9a877", DARK = "#2a2118", STEEL = "#c8ccd2", WOOD = "#8a5a2b", HORSE = "#6b4326";

function horse(r: Px, x: number, y: number, coat: string): void {
  r(x, y, 7, 3, coat); r(x + 6, y - 2, 2, 3, coat); r(x, y + 3, 1, 2, DARK); r(x + 2, y + 3, 1, 2, DARK); r(x + 4, y + 3, 1, 2, DARK); r(x + 6, y + 3, 1, 2, DARK); r(x - 1, y, 1, 2, DARK);
}

function soldier(r: Px, x: number, y: number, type: UnitType, color: string): void {
  if (type === "lightCav" || type === "heavyCav") {
    horse(r, x - 2, y + 2, type === "heavyCav" ? "#8d9096" : HORSE);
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
export const spriteUnit = (scale: number) => 2 * Math.min(2.5, scale / 10);
/** Below the first, armies are not drawn; below the second, only a pennant. */
export const ARMY_HIDDEN_SCALE = 0.6, ARMY_PENNANT_SCALE = 1.5;

function camp(r: Px, color: string, built: number): void {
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
  r(-24, -18, 6, 6, WOOD); r(-23, -21, 4, 3, color); r(18, -18, 6, 6, WOOD); r(19, -21, 4, 3, color);
}

export function drawArmies(ctx: CanvasRenderingContext2D, w: World, cam: Camera, width: number, height: number, selected: number | null): void {
  const s = cam.scale, u = spriteUnit(s);
  const X = (x: number, y: number) => (isoX(x, y) - cam.x) * s, Y = (x: number, y: number) => (isoY(x, y) - cam.y) * s;
  if (s < ARMY_HIDDEN_SCALE) return;
  ctx.save();
  for (const army of w.military.armies as Army[]) {
    const x = X(army.x, army.y), y = Y(army.x, army.y);
    if (x < -120 || y < -120 || x > width + 120 || y > height + 120 || !visibleTo(w, 0, army)) continue;
    const color = w.players[army.country].color;
    const r: Px = (px, py, pw, ph, fill) => { ctx.fillStyle = fill; ctx.fillRect(Math.round(x + px * u), Math.round(y + py * u), Math.ceil(pw * u), Math.ceil(ph * u)); };
    if (army.id === selected) {
      ctx.strokeStyle = "#ffe08a"; ctx.lineWidth = 2;
      if (army.path.length) {
        ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(x, y);
        for (const t of army.path) ctx.lineTo(X((t % w.grid.width) + 0.5, Math.floor(t / w.grid.width) + 0.5), Y((t % w.grid.width) + 0.5, Math.floor(t / w.grid.width) + 0.5));
        ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.beginPath(); ctx.ellipse(x, y + 5 * u, Math.max(7, 20 * u), Math.max(4, 9 * u), 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = army.stance === "ambush" ? 0.55 : 1;
    if (s < ARMY_PENNANT_SCALE) {
      ctx.fillStyle = DARK; ctx.fillRect(x - 1, y - 10, 2, 10);
      ctx.fillStyle = color; ctx.fillRect(x + 1, y - 10, 7, 5);
      ctx.globalAlpha = 1;
      continue;
    }
    if (army.stance === "camp") {
      // Trampled earth, round so it sits on the map instead of reading as a UI box.
      ctx.fillStyle = "rgba(150,120,70,0.3)"; ctx.beginPath(); ctx.ellipse(x, y, 22 * u, 13 * u, 0, 0, Math.PI * 2); ctx.fill();
      camp(r, color, army.setup);
    }
    // Regiment representatives (up to six), then the general in front with the banner.
    const types = [...new Set(army.regiments.map((g) => g.type))].slice(0, 6);
    types.forEach((type, i) => soldier(r, -14 + (i % 3) * 10 - (i > 2 ? 4 : 0), i > 2 ? 4 : -4, type, color));
    horse(r, -3, 6, "#e8e2d4");
    r(-1, 2, 3, 4, color); r(-1, 0, 3, 2, SKIN); r(-1, -1, 3, 1, "#e0b33a"); r(3, -10, 1, 15, WOOD); r(4, -10, 7, 5, color); r(4, -10, 7, 1, "#e0b33a");
    ctx.globalAlpha = 1;
    ctx.font = "700 13px 'Barlow Condensed', sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,14,8,0.85)";
    const mark = army.engaged !== null ? " ⚔" : army.stance === "forced" ? " »" : army.stance === "ambush" ? " (ambush)" : fortified(army) ? " ⛺" : "";
    const label = `${menOf(army.regiments)}${mark}`;
    ctx.strokeText(label, x, y + 16 * u + 6); ctx.fillStyle = "#fff4d6"; ctx.fillText(label, x, y + 16 * u + 6);
  }
  ctx.restore();
}
