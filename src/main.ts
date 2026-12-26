/** Entry point: setup -> selected start -> territorial match. */

import "./styles.css";
import { createWorld, findReachableTargetTile, playerAttack, playerExpandTo, tickWorld } from "./sim/world";
import type { World } from "./sim/world";
import type { Attack } from "./sim/expansion";
import { Terrain } from "./sim/grid";
import { Renderer } from "./render/renderer.ts";
import type { Camera } from "./render/renderer.ts";
import { setupInput, clampCameraToView } from "./input/input.ts";
import { Hud } from "./ui/hud.ts";
import { showStartScreen } from "./ui/start.ts";
import type { StartOptions } from "./ui/start.ts";

const TICK_MS = 100;

const EXPAND_REJECTIONS = {
  ocean: "That is open water. Armies can only advance over land.",
  owned: "This territory is already yours.",
  "no-land-route": "No land route reaches that destination.",
  "enemy-blocked": "Another nation's territory blocks every route there.",
  troops: "Not enough available troops to begin this advance.",
  invalid: "That destination cannot be selected.",
} as const;

function startMatch(options: StartOptions): void {
  const world: World = createWorld({
    seed: options.seed,
    playerName: options.playerName,
    opponents: options.opponents,
    startTile: options.startTile,
  });

  const canvas = document.createElement("canvas");
  canvas.id = "game-canvas";
  document.body.appendChild(canvas);

  const camera: Camera = { x: 0, y: 0, scale: 3 };
  const renderer = new Renderer(world, canvas);

  function resize(): void {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    camera.scale = Math.max(1, Math.min(6, window.innerWidth / world.grid.width));
    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
  }

  window.addEventListener("resize", resize);
  resize();
  centerOnPlayer(world, camera, canvas);

  let attackRatio = 0.5;
  let march: Attack | undefined;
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

  const controls = setupInput(canvas, camera, world.grid, {
    onTileClick: (_x, _y, ownerId, tileIndex) => {
      renderer.setSelectedTile(tileIndex);
      if (ownerId === 0) {
        hud.setMessage("This territory is already yours.");
        return;
      }
      if (ownerId < 0 || world.grid.terrain[tileIndex] === Terrain.Ocean) {
        const result = playerExpandTo(world, attackRatio, tileIndex);
        if (result.ok) {
          march = result.attack;
          hud.setMessage(`Advancing to destination: ${march.route!.length} tiles.`);
        } else {
          hud.setMessage(EXPAND_REJECTIONS[result.reason]);
        }
        return;
      }
      if (playerAttack(world, attackRatio, ownerId, tileIndex)) {
        hud.setMessage(`Offensive launched against ${world.players[ownerId]?.name ?? "the rival nation"}.`);
      } else {
        hud.setMessage("You can attack a nation only when your land shares a border with it.");
      }
    },
  });

  hud.setPlayAgainHandler(() => {
    hud.dispose();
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
    const delta = Math.min(now - last, 100);
    last = now;
    accumulator = Math.min(accumulator + delta, 500);
    controls.update(delta);

    while (accumulator >= TICK_MS) {
      tickWorld(world);
      accumulator -= TICK_MS;
    }
    if (march?.stopReason) {
      const remaining = march.route!.length - march.progress!;
      hud.setMessage(march.stopReason === "arrived" ? "Destination reached."
        : march.stopReason === "blocked" ? `Advance halted: the route is blocked, ${remaining} tiles short.`
        : `Advance halted: committed troops spent, ${remaining} tiles short.`);
      march = undefined;
    }

    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
    renderer.render(camera);
    hud.update();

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
  const owned = world.grid.owner;
  for (let i = 0; i < owned.length; i++) {
    if (owned[i] !== 0) continue;
    const x = i % world.grid.width;
    const y = (i / world.grid.width) | 0;
    camera.x = x - canvas.width / camera.scale / 2;
    camera.y = y - canvas.height / camera.scale / 2;
    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
    return;
  }
}

showStartScreen(startMatch);

