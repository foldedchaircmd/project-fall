/** A small symbol and a short name per settlement; both shrink and fade away as the map zooms out. */
import { populationLabel } from "../sim/admin";
import type { World } from "../sim/world";
import { isoX, isoY } from "./iso";
import { markerZoom } from "./zoom";

const INK = "#1d150c", GILT = "#f0d88c", CREAM = "#fff4d6";
const SERIF = "Cinzel, 'Palatino Linotype', 'Book Antiqua', Georgia, serif";

/** Temple front for a capital. */
function temple(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, color: string): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.beginPath();
  ctx.moveTo(-9, -3); ctx.lineTo(0, -9); ctx.lineTo(9, -3); ctx.closePath();
  for (const at of [-7, -1.25, 4.5]) ctx.rect(at, -3, 2.5, 7);
  ctx.rect(-9, 4, 18, 3.5);
  ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();
  ctx.fillStyle = GILT; ctx.fill();
  ctx.fillStyle = color; ctx.fillRect(-8, 4.8, 16, 2);
  ctx.restore();
}

/** Round seal in the nation's colour for any other town. */
function seal(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, color: string): void {
  ctx.beginPath(); ctx.arc(x, y, 4.5 * k, 0, Math.PI * 2);
  ctx.strokeStyle = INK; ctx.lineWidth = 3.5 * k; ctx.stroke();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = CREAM; ctx.lineWidth = 1.5 * k; ctx.stroke();
}

export function drawSettlementMarks(ctx: CanvasRenderingContext2D, w: World, cam: { x: number; y: number; scale: number }, width: number, height: number): void {
  const s = cam.scale, zoom = markerZoom(s, w.grid, width, height);
  if (!zoom.symbol) return;
  const { countries, settlements } = w.admin, capital = (t: { id: number; country: number }) => countries[t.country]?.capital === t.id;
  const taken: { x: number; y: number; half: number }[] = [];
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  // Your own towns, then capitals, claim label space first.
  for (const town of [...settlements].sort((p, q) => Number(q.country === 0) - Number(p.country === 0) || Number(capital(q)) - Number(capital(p)))) {
    if (town.country < 0 && !town.razed) continue;
    const u = (town.tile % w.grid.width) + 0.5, v = Math.floor(town.tile / w.grid.width) + 0.5;
    const x = (isoX(u, v) - cam.x) * s, y = (isoY(u, v) - cam.y) * s;
    if (x < -100 || y < -100 || x > width + 100 || y > height + 200) continue;
    const seat = capital(town), k = zoom.size;
    if (town.razed) { // ruins: a plain cross
      ctx.globalAlpha = zoom.symbol; ctx.strokeStyle = "#4a3b2a"; ctx.lineWidth = 2.5 * k;
      ctx.beginPath(); ctx.moveTo(x - 4 * k, y - 4 * k); ctx.lineTo(x + 4 * k, y + 4 * k); ctx.moveTo(x + 4 * k, y - 4 * k); ctx.lineTo(x - 4 * k, y + 4 * k); ctx.stroke();
      continue;
    }
    // Up close the buildings are the picture, so the mark rises above them.
    const at = s >= 5 ? y - 5.8 * s - 14 : y;
    ctx.globalAlpha = zoom.symbol;
    (seat ? temple : seal)(ctx, x, at, k, w.players[town.country].color);
    const alpha = seat ? zoom.capital : zoom.town;
    if (!alpha) continue;
    const text = seat ? town.name.toUpperCase() : town.name, top = at + (seat ? 17 : 13) * k;
    ctx.font = `600 ${Math.round((seat ? 13 : 12) * k)}px ${SERIF}`;
    const half = ctx.measureText(text).width / 2 + 4;
    if (taken.some((b) => Math.abs(b.x - x) < b.half + half && Math.abs(b.y - top) < 14)) continue;
    taken.push({ x, y: top, half });
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "rgba(20,14,8,0.85)"; ctx.lineWidth = 3; ctx.strokeText(text, x, top);
    ctx.fillStyle = seat ? GILT : CREAM; ctx.fillText(text, x, top);
    if (s >= 6) { // close inspection adds the head count
      ctx.font = "600 11px 'Barlow Condensed', sans-serif";
      ctx.strokeText(populationLabel(town), x, top + 13); ctx.fillText(populationLabel(town), x, top + 13);
    }
  }
  ctx.restore();
}
