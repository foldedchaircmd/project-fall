import { describe, expect, it } from "vitest";
import { fromIso, isoX, isoY, rectVisible, toScreen, toWorld, visibleWorld } from "../src/render/iso";

const cam = { x: 40, y: 20, scale: 3 };

describe("isometric projection", () => {
  it("round-trips world -> screen -> world exactly", () => {
    for (const [u, v] of [[0, 0], [1, 1], [37, 5], [5, 37], [300, 200], [0.5, 0.5]]) {
      const [sx, sy] = toScreen(cam, u, v);
      const back = toWorld(cam, sx, sy);
      expect(back.x, `u of (${u},${v})`).toBeCloseTo(u, 10);
      expect(back.y, `v of (${u},${v})`).toBeCloseTo(v, 10);
    }
  });

  it("round-trips through fromIso/isoX/isoY without a camera", () => {
    for (const [u, v] of [[-5, 3], [0, 0], [12, 7]]) {
      const back = fromIso(isoX(u, v), isoY(u, v));
      expect(back.x).toBeCloseTo(u, 12);
      expect(back.y).toBeCloseTo(v, 12);
    }
  });

  it("maps a tile to a 2:1 diamond centred on the tile centre", () => {
    // Tile (4, 2) -> diamond corners: left (4,3), right (5,2), top (4,2), bottom (5,3).
    const [cx, cy] = toScreen(cam, 4.5, 2.5);
    const [lx, ly] = toScreen(cam, 4, 3);
    const [rx, ry] = toScreen(cam, 5, 2);
    const [tx, ty] = toScreen(cam, 4, 2);
    const [bx, by] = toScreen(cam, 5, 3);
    expect(lx).toBeCloseTo(cx - cam.scale, 10);
    expect(rx).toBeCloseTo(cx + cam.scale, 10);
    expect(tx).toBeCloseTo(cx, 10);
    expect(bx).toBeCloseTo(cx, 10);
    expect(ty).toBeCloseTo(cy - cam.scale / 2, 10);
    expect(by).toBeCloseTo(cy + cam.scale / 2, 10);
  });

  it("picks the tile whose diamond contains the screen point", () => {
    // Clicking the centre of tile (3, 1) must yield floor 3, 1 — including after any camera move.
    for (const c of [{ x: 0, y: 0, scale: 2 }, { x: 17.5, y: 9.25, scale: 1.5 }, cam]) {
      const [sx, sy] = toScreen(c, 3.5, 1.5);
      const world = toWorld(c, sx, sy);
      expect(Math.floor(world.x)).toBe(3);
      expect(Math.floor(world.y)).toBe(1);
    }
  });

  it("keeps area: neighbouring tiles project to equal-area diamonds", () => {
    const [ax, ay] = toScreen(cam, 10, 10);
    const [bx, by] = toScreen(cam, 11, 10);
    const [cx2, cy2] = toScreen(cam, 10, 11);
    // Moving +u shifts by (+scale, +scale/2); moving +v shifts by (-scale, +scale/2).
    expect(bx - ax).toBeCloseTo(cam.scale, 10);
    expect(by - ay).toBeCloseTo(cam.scale / 2, 10);
    expect(cx2 - ax).toBeCloseTo(-cam.scale, 10);
    expect(cy2 - ay).toBeCloseTo(cam.scale / 2, 10);
  });

  it("culls rectangles by the diamond they project to", () => {
    // Camera placed so the tile's projected diamond (iso x 9..11, y 10..11) sits mid-screen.
    const centred = { x: isoX(10.5, 10.5) - 400 / cam.scale, y: isoY(10.5, 10.5) - 300 / cam.scale, scale: cam.scale };
    expect(rectVisible(centred, 800, 600, 10, 10, 1, 1)).toBe(true);
    // The tile's diamond spans isoX in [u - v - high, u + wide - v] = [-1, 1] and
    // isoY in [(u+v)/2, (u+v+wide+high)/2] = [10, 11]. Screen shows isoX [x, x + 800/scale]:
    // camera x = 3 puts the screen start at 3 > 1, so the whole diamond is left of it.
    expect(rectVisible({ ...centred, x: 3 }, 800, 600, 10, 10, 1, 1)).toBe(false);
    // Camera x = -3 with a 5 px screen: the diamond's rightmost isoX (1) maps to
    // (1 - (-3)) * 3 = 12 px, past the 5 px screen width — missed on the right.
    expect(rectVisible({ ...centred, x: -3 }, 5, 600, 10, 10, 1, 1)).toBe(false);
    // Tiles whose diamonds project far below (huge isoY) and far above (isoY < 0 with
    // this camera) the visible band.
    expect(rectVisible(centred, 800, 600, 1000, 1000, 1, 1)).toBe(false);
    expect(rectVisible(centred, 800, 600, 0, -200, 1, 1)).toBe(false);
  });

  it("bounds visibleWorld to the map and contains the screen centre", () => {
    const map = { width: 64, height: 64 };
    // Aim the camera at the map centre (32, 32) -> iso (0, 32), placed at the screen centre.
    const centred = { x: 0 - 400 / cam.scale, y: 32 - 300 / cam.scale, scale: cam.scale };
    const vis = visibleWorld(centred, 800, 600, map);
    expect(vis.x0).toBeGreaterThanOrEqual(0);
    expect(vis.y0).toBeGreaterThanOrEqual(0);
    expect(vis.x1).toBeLessThanOrEqual(map.width);
    expect(vis.y1).toBeLessThanOrEqual(map.height);
    const centre = toWorld(centred, 400, 300);
    expect(centre.x).toBeGreaterThanOrEqual(vis.x0);
    expect(centre.x).toBeLessThanOrEqual(vis.x1);
    expect(centre.y).toBeGreaterThanOrEqual(vis.y0);
    expect(centre.y).toBeLessThanOrEqual(vis.y1);
  });
});
