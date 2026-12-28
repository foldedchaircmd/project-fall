import { warsOf } from "./sim/war";
/** Entry point: setup -> selected start -> territorial match. */

import "./styles.css";
import { createWorld, findReachableTargetTile, playerAttack, tickWorld } from "./sim/world";
import type { World } from "./sim/world";
import { crowded } from "./sim/towns";
import { foundSettlement } from "./sim/admin";
import { AdminPanel } from "./ui/admin.ts";
import { Terrain } from "./sim/grid";
import { Renderer } from "./render/renderer.ts";
import type { Camera } from "./render/renderer.ts";
import { setupInput, clampCameraToView } from "./input/input.ts";
import { Hud } from "./ui/hud.ts";
import { showStartScreen } from "./ui/start.ts";
import type { StartOptions } from "./ui/start.ts";

const TICK_MS = 100;

function startMatch(options: StartOptions): void {
  const warList = document.body.appendChild(document.createElement("div"));
  warList.style.cssText = "position:fixed;left:12px;bottom:110px;max-width:340px;white-space:pre-line;font:13px/1.5 system-ui;color:#f3ead2;background:#1d1812e0;padding:8px 12px;border-radius:6px;pointer-events:none;z-index:20";
  warList.hidden = true;
  let countdown = 3000;
  const banner = document.body.appendChild(document.createElement("div"));
  banner.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;font:bold 96px serif;color:#fff;text-shadow:0 3px 12px #000;pointer-events:none;z-index:50";
  const world: World = createWorld({
    seed: options.seed,
    playerName: options.playerName,
    opponents: options.opponents,
    minors: options.minors,
    goldRush: true,
    difficulty: options.difficulty,
    startTile: options.startTile,
    region: options.region,
    width: options.width,
    height: options.height,
  });

  const canvas = document.createElement("canvas");
  canvas.id = "game-canvas";
  document.body.appendChild(canvas);

  const camera: Camera = { x: 0, y: 0, scale: 3 };
  const renderer = new Renderer(world, canvas, options.region, options.seed);

  let sized: { w: number; h: number } | null = null;
  function resize(): void {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    // Keep the same spot centred when the window or phone orientation changes.
    camera.scale = sized ? camera.scale : Math.min(6, window.innerWidth / Math.min(world.grid.width, 320 * Math.sqrt(world.grid.unit)));
    if (sized) { camera.x += (sized.w - canvas.width) / camera.scale / 2; camera.y += (sized.h - canvas.height) / camera.scale / 2; }
    sized = { w: canvas.width, h: canvas.height };
    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
  }

  window.addEventListener("resize", resize);
  resize();
  centerOnPlayer(world, camera, canvas);

  let attackRatio = 0.5;
  let hud: Hud;
  hud = new Hud(world, {
    onRatioChange: (ratio) => { attackRatio = ratio; },
    onTargetPicked: (targetId) => {
      const tile = findReachableTargetTile(world, targetId);
      if (tile === null) {
        hud.setMessage(targetId === -1 ? "No neutral land borders your territory." : "That nation does not share a land border with you.");
        return;
      }
      renderer.setSelectedTile(tile);
      if (playerAttack(world, attackRatio, targetId, tile)) {
        hud.setMessage(`Offensive launched toward ${world.players[targetId]?.name ?? "neutral land"}.`);
      } else {
        hud.setMessage("Not enough available troops to launch this offensive.");
      }
    },
  });

  if (new URLSearchParams(window.location.search).has("e2e")) {
    // Read-only handle for the browser test (npm run test:browser); only exposed with ?e2e.
    (window as unknown as Record<string, unknown>).__frontline = { world, camera, canvas };
  }

  // Glide in on a newly founded town so it can be watched; any touch cancels.
  let focus: { x: number; y: number } | null = null;
  const cancelFocus = (): void => { focus = null; };
  canvas.addEventListener("pointerdown", cancelFocus);
  canvas.addEventListener("wheel", cancelFocus);
  canvas.addEventListener("pointermove", (e) => {
    const x = Math.floor(camera.x + e.clientX / camera.scale), y = Math.floor(camera.y + e.clientY / camera.scale);
    const cell = Math.floor(y / world.admin.cell) * world.admin.cols + Math.floor(x / world.admin.cell);
    renderer.hover = (world.admin.map[cell] ?? 0) - 1;
  });

  const panel = new AdminPanel(world);

  const controls = setupInput(canvas, camera, world.grid, {
    onTileClick: (_x, _y, ownerId, tileIndex) => {
      if (panel.placing) {
        const error = crowded(world, tileIndex) ? "Too close to another settlement." : foundSettlement(world, 0, tileIndex);
        const town = world.admin.settlements[world.admin.settlements.length - 1];
        hud.setMessage(error ?? `${town.name} founded.`);
        panel.placing = error !== null;
        if (!error) {
          panel.select(town.id);
          focus = { x: (town.tile % world.grid.width) + 0.5, y: Math.floor(town.tile / world.grid.width) + 0.5 };
        }
        panel.update();
        return;
      }
      // A click on or near one of your towns opens its card.
      const reach = camera.scale > 6 ? 6 : 16 / camera.scale;
      const gap = (t: number) => Math.hypot((t % world.grid.width) - (tileIndex % world.grid.width), Math.floor(t / world.grid.width) - Math.floor(tileIndex / world.grid.width));
      const town = world.admin.settlements.filter((s) => s.country === 0 && gap(s.tile) <= reach).sort((p, q) => gap(p.tile) - gap(q.tile))[0];
      panel.select(town?.id ?? null);
      if (town) return;
      if (world.grid.terrain.get(tileIndex) === Terrain.Ocean) {
        hud.setMessage("Open water blocks land expansion. Select a land sector.");
        return;
      }
      renderer.setSelectedTile(tileIndex);
      if (ownerId === 0) {
        hud.setMessage("This territory is already yours.");
        return;
      }
      if (playerAttack(world, attackRatio, ownerId, tileIndex)) {
        hud.setMessage(ownerId < 0
          ? "Frontier push ordered toward this sector."
          : "Offensive launched against " + (world.players[ownerId]?.name ?? "the rival nation") + ".");
      } else {
        hud.setMessage(ownerId < 0
          ? "Not enough available troops to launch a frontier push."
          : "You can attack a nation only when your land shares a border with it.");
      }
    },
  });

  hud.setPlayAgainHandler(() => {
    hud.dispose();
    panel.dispose();
    controls.dispose();
    canvas.remove();
    window.removeEventListener("resize", resize);
    running = false;
    showStartScreen(startMatch);
  });

  let running = true;
  let last = performance.now();
  let accumulator = 0;
  let endShown = false;

  function frame(now: number): void {
    if (!running) return;
    const delta = Math.max(0, Math.min(now - last, 100));
    last = now;
    accumulator = Math.min(accumulator + delta, 500);
    controls.update(delta);

    // Opening countdown, so everyone starts together.
    if (countdown > 0) {
      countdown -= delta;
      accumulator = 0;
      banner.textContent = countdown > 0 ? String(Math.ceil(countdown / 1000)) : "";
      if (countdown <= 0) banner.remove();
    }
    // Who is at war with me, why, and the attacks under way.
    const lines = warsOf(world, 0).map((x) => x.by === 0 ? `You are at war with ${world.players[x.on].name}` : `${world.players[x.by].name} is at war with you: ${x.reason}${world.tick < x.from ? ` (attacks in ${Math.ceil((x.from - world.tick) / 10)}s)` : ""}`);
    for (const a of world.attacks) if (a.targetId >= 0 && (a.attackerId === 0 || a.targetId === 0)) lines.push(`${world.players[a.attackerId].name} → ${world.players[a.targetId].name}: ${Math.round(a.troops)}`);
    const text = lines.join("\n");
    if (warList.textContent !== text) { warList.textContent = text; warList.hidden = !text; }
    while (accumulator >= TICK_MS) {
      tickWorld(world);
      accumulator -= TICK_MS;
    }
    if (focus) {
      const ease = Math.min(1, delta / 220), goal = 15;
      const cx = camera.x + canvas.width / camera.scale / 2, cy = camera.y + canvas.height / camera.scale / 2;
      camera.scale += (goal - camera.scale) * ease;
      camera.x = cx + (focus.x - cx) * ease - canvas.width / camera.scale / 2;
      // On a phone the town card covers the lower half, so aim the town higher.
      const lift = canvas.width < 700 ? (canvas.height * 0.2) / camera.scale : 0;
      camera.y = cy + (focus.y + lift - cy) * ease - canvas.height / camera.scale / 2;
      if (Math.abs(goal - camera.scale) < 0.05) focus = null;
    }
    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
    renderer.selected = panel.selectedProvince();
    renderer.render(camera);
    hud.update();
    panel.update();

    if (!endShown && world.phase !== "running") {
      endShown = true;
      const human = world.players[0];
      hud.showEnd(
        world.phase,
        world.phase === "won"
          ? `You conquered the known world in ${(world.tick / 10 / 60).toFixed(1)} minutes.`
          : `${world.players[world.winnerId ?? 1]?.name ?? "A rival nation"} dominated the map. Better luck next time, ${human.name}.`,
      );
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function centerOnPlayer(world: World, camera: Camera, canvas: HTMLCanvasElement): void {
  const tiles = [...(world.grid.owner.borders[0] ?? [])];
  if (!tiles.length) return;
  const mean = (f: (t: number) => number) => tiles.reduce((n, t) => n + f(t), 0) / tiles.length;
  camera.x = mean((t) => t % world.grid.width) - canvas.width / camera.scale / 2;
  camera.y = mean((t) => Math.floor(t / world.grid.width)) - canvas.height / camera.scale / 2;
  clampCameraToView(camera, world.grid, canvas.width, canvas.height);
}

showStartScreen(startMatch);
