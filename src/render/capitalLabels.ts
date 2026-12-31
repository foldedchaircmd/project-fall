import type { World } from "../sim/world";

export interface CameraLike { x: number; y: number; scale: number; }

interface SettlementLike { id: number; name?: string; tile: number; population?: number; }
interface CountryLike { capital: number | null; }
interface AdminLike { countries: CountryLike[]; settlements: Array<SettlementLike | undefined>; }
interface PlayerLike { alive?: boolean; color?: string; }

const NAME_FONT = '"Libre Caslon Text", Georgia, "Times New Roman", serif';
const POP_FONT = '"Barlow Condensed", "Segoe UI", system-ui, sans-serif';
const IVORY = "#f4ecd8";
const IVORY_DIM = "#ddd2b4";
const SHADOW = "rgba(12, 15, 13, 0.85)";

const MIN_NAME = 8.5;
const MAX_NAME = 14;
const FADE_START = 15;
const FADE_END = 22;
const MARGIN = 120;

function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }

function formatPop(thousands: number): string {
  if (!Number.isFinite(thousands) || thousands <= 0) return "";
  if (thousands >= 100) return `${Math.round(thousands)}k`;
  if (thousands >= 1) return `${thousands.toFixed(1)}k`;
  return `${Math.max(1, Math.round(thousands * 1000))}`;
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number): void {
  const inner = outer * 0.44;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

interface Entry {
  name: string;
  pop: string;
  sx: number;
  sy: number;
  priority: number;
  country: number;
}

export function drawCapitalLabels(
  ctx: CanvasRenderingContext2D,
  world: World,
  camera: CameraLike,
  viewW: number,
  viewH: number,
): void {
  const admin = (world as unknown as { admin?: AdminLike }).admin;
  if (!admin || !Array.isArray(admin.countries) || !Array.isArray(admin.settlements)) return;
  const z = camera.scale;
  if (!(z > 0)) return;
  const alpha = z <= FADE_START ? 1 : clamp(1 - (z - FADE_START) / (FADE_END - FADE_START), 0, 1);
  if (alpha <= 0.02) return;

  const gridW = world.grid.width;
  const players = (world as unknown as { players?: PlayerLike[] }).players ?? [];
  const entries: Entry[] = [];

  for (let ci = 0; ci < admin.countries.length; ci++) {
    const capId = admin.countries[ci]?.capital;
    if (capId === null || capId === undefined) continue;
    const s = admin.settlements[capId];
    if (!s || typeof s.tile !== "number") continue;
    const p = players[ci];
    if (p && p.alive === false) continue;

    const tx = s.tile % gridW;
    const ty = Math.floor(s.tile / gridW);
    const sx = (tx - ty + 0.5 - camera.x) * z;
    const sy = ((tx + ty) / 2 + 0.5 - camera.y) * z;
    if (sx < -MARGIN || sy < -MARGIN || sx > viewW + MARGIN || sy > viewH + MARGIN) continue;

    const popVal = typeof s.population === "number" ? s.population : 0;
    entries.push({
      name: s.name ?? `Capital ${ci + 1}`,
      pop: formatPop(popVal),
      sx, sy,
      priority: (ci === 0 ? 1e9 : 0) + popVal,
      country: ci,
    });
  }
  entries.sort((a, b) => b.priority - a.priority);

  const namePx = clamp(7.4 + z * 0.36, MIN_NAME, MAX_NAME);
  const popPx = namePx * 0.82;
  const starR = clamp(2.0 + z * 0.15, 2.6, 5.0);
  const gap = Math.max(1.5, z * 0.1);
  const nameFont = `600 ${namePx}px ${NAME_FONT}`;
  const popFont = `600 ${popPx}px ${POP_FONT}`;
  const strokeW = Math.max(1.1, namePx * 0.17);

  const rects: { l: number; t: number; r: number; b: number }[] = [];

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.lineJoin = "round";
  ctx.textAlign = "center";

  for (const e of entries) {
    ctx.font = nameFont;
    const nameW = ctx.measureText(e.name).width;
    ctx.font = popFont;
    const popW = e.pop ? ctx.measureText(e.pop).width : 0;
    const boxW = Math.max(nameW, popW, starR * 2 + 2) + 4;
    const nameBase = e.sy - starR - gap;
    const popTop = e.sy + starR + gap;
    const top = nameBase - namePx;
    const bottom = e.pop ? popTop + popPx : popTop;
    const l = e.sx - boxW / 2;
    const r = e.sx + boxW / 2;

    let blocked = false;
    for (const q of rects) {
      if (l < q.r && r > q.l && top < q.b && bottom > q.t) { blocked = true; break; }
    }
    if (blocked) continue;
    rects.push({ l, t: top, r, b: bottom });

    ctx.fillStyle = IVORY;
    ctx.strokeStyle = SHADOW;
    ctx.lineWidth = Math.max(1, starR * 0.38);
    starPath(ctx, e.sx, e.sy, starR);
    ctx.stroke();
    ctx.fill();

    const nationColor = players[e.country]?.color;
    if (typeof nationColor === "string" && nationColor.startsWith("#") && starR >= 3) {
      ctx.beginPath();
      ctx.arc(e.sx, e.sy, Math.max(1, starR * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = nationColor;
      ctx.fill();
    }

    ctx.font = nameFont;
    ctx.textBaseline = "bottom";
    ctx.strokeStyle = SHADOW;
    ctx.lineWidth = strokeW;
    ctx.strokeText(e.name, e.sx, nameBase);
    ctx.fillStyle = IVORY;
    ctx.fillText(e.name, e.sx, nameBase);

    if (e.pop) {
      ctx.font = popFont;
      ctx.textBaseline = "top";
      ctx.strokeStyle = SHADOW;
      ctx.lineWidth = Math.max(1, strokeW * 0.85);
      ctx.strokeText(e.pop, e.sx, popTop);
      ctx.fillStyle = IVORY_DIM;
      ctx.fillText(e.pop, e.sx, popTop);
    }
  }
  ctx.restore();
}

/** Hook for future CSS; adds a body class so any legacy DOM labels can be hidden by CSS. */
export function initCapitalLabels(): void {
  document.body.classList.add("capital-labels-v2");
}