/** The one world/screen projection: 2:1 isometric, area preserving, so zoom thresholds keep their meaning.
 *  A tile is a diamond 2*scale wide and scale high. Camera x/y are the screen's top left in projected units. */
export interface View {
  x: number;
  y: number;
  scale: number;
}

export const isoX = (u: number, v: number): number => u - v;
export const isoY = (u: number, v: number): number => (u + v) / 2;
/** Inverse of isoX/isoY. */
export const fromIso = (x: number, y: number): { x: number; y: number } => ({ x: y + x / 2, y: y - x / 2 });
export const toScreen = (cam: View, u: number, v: number): [number, number] => [(isoX(u, v) - cam.x) * cam.scale, (isoY(u, v) - cam.y) * cam.scale];
export const toWorld = (cam: View, sx: number, sy: number): { x: number; y: number } => fromIso(sx / cam.scale + cam.x, sy / cam.scale + cam.y);

/** Lets flat ground (textures, lines, borders) be drawn straight in world coordinates. */
export function groundTransform(ctx: CanvasRenderingContext2D, cam: View): void {
  const s = cam.scale;
  ctx.setTransform(s, s / 2, -s, s / 2, -cam.x * s, -cam.y * s);
}

/** World-aligned box covering the screen, clamped to the map. */
export function visibleWorld(cam: View, w: number, h: number, map: { width: number; height: number }) {
  const c = [toWorld(cam, 0, 0), toWorld(cam, w, 0), toWorld(cam, 0, h), toWorld(cam, w, h)];
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  return {
    x0: Math.max(0, Math.min(...xs)), y0: Math.max(0, Math.min(...ys)),
    x1: Math.min(map.width, Math.max(...xs)), y1: Math.min(map.height, Math.max(...ys)),
  };
}

/** Whether a world rectangle (a diamond on screen) can touch the screen. */
export function rectVisible(cam: View, w: number, h: number, u: number, v: number, wide: number, high: number): boolean {
  const s = cam.scale;
  return (u + wide - v - cam.x) * s > 0 && (u - v - high - cam.x) * s < w
    && ((u + v + wide + high) / 2 - cam.y) * s > 0 && ((u + v) / 2 - cam.y) * s < h;
}
