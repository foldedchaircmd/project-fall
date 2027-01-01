/** Mouse and keyboard input: pan, zoom, deliberate target selection. */

import type { Camera } from "../render/renderer";
import { toWorld } from "../render/iso";
import { type Grid, idx, inBounds } from "../sim/grid";

export interface InputActions {
  /** Called on a click (not a drag): tile coords, owner id, and linear tile index. */
  onTileClick(tileX: number, tileY: number, ownerId: number, tileIndex: number, screenX: number, screenY: number): void;
}

export interface InputController {
  update(deltaMs: number): void;
  dispose(): void;
}

const ZOOM_MIN = 1;
const ZOOM_MAX = 32;
const KEYBOARD_PAN_PIXELS_PER_SECOND = 680;
const PAN_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName);
}

export function setupInput(
  canvas: HTMLCanvasElement,
  camera: Camera,
  grid: Grid,
  actions: InputActions,
): InputController {
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;
  const pressedKeys = new Set<string>();

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    dragging = true;
    moved = false;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
    lastX = event.clientX;
    lastY = event.clientY;
    camera.x -= dx / camera.scale;
    camera.y -= dy / camera.scale;
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (event.button !== 0 || !dragging) return;
    dragging = false;
    if (moved) return;
    const rect = canvas.getBoundingClientRect();
    const world = toWorld(camera, event.clientX - rect.left, event.clientY - rect.top);
    const tileX = Math.floor(world.x), tileY = Math.floor(world.y);
    if (!inBounds(grid, tileX, tileY)) return;
    const tile = idx(grid, tileX, tileY);
    actions.onTileClick(tileX, tileY, grid.owner.get(tile), tile, event.clientX - rect.left, event.clientY - rect.top);
  };

  const onPointerCancel = (): void => {
    dragging = false;
  };

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    // Camera x/y are projected units, so the zoom anchor math is unchanged.
    const worldX = camera.x + mouseX / camera.scale;
    const worldY = camera.y + mouseY / camera.scale;
    const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
    camera.scale = Math.max(Math.min(ZOOM_MIN, canvas.width / grid.width, canvas.height / grid.height), Math.min(ZOOM_MAX, camera.scale * factor));
    // Keep the point under the cursor stationary while zooming.
    camera.x = worldX - mouseX / camera.scale;
    camera.y = worldY - mouseY / camera.scale;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (isTypingTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if (!PAN_KEYS.has(key)) return;
    event.preventDefault();
    pressedKeys.add(key);
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    pressedKeys.delete(event.key.toLowerCase());
  };

  const onWindowBlur = (): void => pressedKeys.clear();

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const world = toWorld(camera, event.clientX - rect.left, event.clientY - rect.top);
    const x = Math.floor(world.x), y = Math.floor(world.y);
    if (inBounds(grid, x, y)) canvas.dispatchEvent(new CustomEvent("nationmenu", { bubbles: true, detail: { id: grid.owner.get(idx(grid, x, y)), x: event.clientX, y: event.clientY } }));
  });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onWindowBlur);

  return {
    update(deltaMs: number): void {
      const horizontal = Number(pressedKeys.has("d") || pressedKeys.has("arrowright"))
        - Number(pressedKeys.has("a") || pressedKeys.has("arrowleft"));
      const vertical = Number(pressedKeys.has("s") || pressedKeys.has("arrowdown"))
        - Number(pressedKeys.has("w") || pressedKeys.has("arrowup"));
      if (horizontal === 0 && vertical === 0) return;
      const length = Math.hypot(horizontal, vertical) || 1;
      const tilesPerSecond = KEYBOARD_PAN_PIXELS_PER_SECOND / camera.scale;
      const distance = (Math.min(deltaMs, 50) / 1000) * tilesPerSecond;
      camera.x += (horizontal / length) * distance;
      camera.y += (vertical / length) * distance;
    },
    dispose(): void {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      pressedKeys.clear();
    },
  };
}

export function clampCameraToView(camera: Camera, grid: Grid, viewW: number, viewH: number): void {
  // The camera lives in projected units; the map is a diamond spanning
  // isoX in [-grid.height, grid.width] and isoY in [0, (grid.width + grid.height) / 2].
  const visibleWidth = viewW / camera.scale;
  const visibleHeight = viewH / camera.scale;
  const minX = -grid.height;
  const maxX = grid.width;
  const maxY = (grid.width + grid.height) / 2;
  camera.x = Math.max(minX, Math.min(Math.max(minX, maxX - visibleWidth), camera.x));
  camera.y = Math.max(0, Math.min(Math.max(0, maxY - visibleHeight), camera.y));
}

