/** Entry point: setup -> selected start -> territorial match. */

import "./styles.css";
import { mountDiplomacy } from "./ui/diplomacy";
import { SideWindow } from "./ui/window";
import { BattlePanel } from "./ui/battlePanel";
import { TacticalOverlay } from "./ui/tactical";
import { KeybindHelp } from "./ui/keybindHelp";
import { createWorld, findReachableTargetTile, hasTowns, playerAttack, tickWorld } from "./sim/world";
import type { World } from "./sim/world";
import { crowded, ensureRivers } from "./sim/towns";
import { REGIONS, SIZES } from "./geo/regions";
import { LoadingScreen, nextPaint } from "./ui/loading";
import { foundSettlement } from "./sim/admin";
import { orderMove } from "./sim/military";
import { Occupation } from "./ui/occupation";
import { AdminPanel } from "./ui/admin.ts";
import { ArmyPanel } from "./ui/army.ts";
import { Terrain } from "./sim/grid";
import { Renderer } from "./render/renderer.ts";
import type { Camera } from "./render/renderer.ts";
import { setupInput, clampCameraToView } from "./input/input.ts";
import { isoX, isoY, toWorld } from "./render/iso.ts";
import { Hud } from "./ui/hud.ts";
import { showStartScreen } from "./ui/start.ts";
import type { StartOptions } from "./ui/start.ts";

const TICK_MS = 100;

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

async function startMatch(options: StartOptions, map?: HTMLCanvasElement): Promise<void> {
  const theatre = options.region === "procedural" ? "Fictional ground" : REGIONS[options.region].name;
  const size = Object.entries(SIZES).find(([, [width]]) => width === options.width)?.[0] ?? "custom";
  const loading = new LoadingScreen(options.playerName, [`${theatre}, ${size.replace("-", " ")} map`, `Difficulty: ${capital(options.difficulty ?? "standard")}`], map);
  await loading.setStage("Raising the land", 0.03);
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
  // Left to the first tick, this froze the match just as it began.
  await loading.setStage("Charting rivers and mountain passes", 0.1);
  ensureRivers(world);
  await loading.setStage("Painting the map", 0.85);
  const canvas = document.createElement("canvas");
  canvas.id = "game-canvas";
  document.body.appendChild(canvas);

  const camera: Camera = { x: 0, y: 0, scale: 3 };
  const renderer = new Renderer(world, canvas, options.region, options.seed);

  let sized: { w: number; h: number } | null = null;
  function resize(): void {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    camera.scale = sized ? camera.scale : Math.min(6, window.innerWidth / (Math.min(world.grid.width, 320 * Math.sqrt(world.grid.unit)) + world.grid.height));
    if (sized) { camera.x += (sized.w - canvas.width) / camera.scale / 2; camera.y += (sized.h - canvas.height) / camera.scale / 2; }
    sized = { w: canvas.width, h: canvas.height };
    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
  }

  window.addEventListener("resize", resize);
  resize();
  centerOnPlayer(world, camera, canvas);

  let attackRatio = 0.8;
  let paused = false;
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
        hud.setMessage(targetId >= 0 && hasTowns(world, targetId) ? "Their towns can only be taken by an army." : "Not enough settlers for this push.");
      }
    },
  });

  if (new URLSearchParams(window.location.search).has("e2e")) {
    (window as unknown as Record<string, unknown>).__frontline = { world, camera, canvas };
  }

  let focus: { x: number; y: number } | null = null;
  const cancelFocus = (): void => { focus = null; };
  canvas.addEventListener("pointerdown", cancelFocus);
  canvas.addEventListener("wheel", cancelFocus);
  canvas.addEventListener("pointermove", (e) => {
    const world2 = toWorld(camera, e.clientX, e.clientY);
    const x = Math.floor(world2.x), y = Math.floor(world2.y);
    const cell = Math.floor(y / world.admin.cell) * world.admin.cols + Math.floor(x / world.admin.cell);
    renderer.hover = (world.admin.map[cell] ?? 0) - 1;
  });

  const side = new SideWindow();
  const panel = new AdminPanel(world, side);
  const armies = new ArmyPanel(world, side);
  const diplomacy = mountDiplomacy(world, side);
  const battle = new BattlePanel(world, {
    requestPause: () => {
      if (paused) return false;
      paused = true;
      return true;
    },
    releasePause: () => { paused = false; },
    withdraw: (armyId) => {
      const army = world.military.armies.find((a) => a.id === armyId);
      if (!army) return;
      const gap = (tile: number) => Math.hypot((tile % world.grid.width) - army.x, Math.floor(tile / world.grid.width) - army.y);
      const towns = world.admin.settlements.filter((s) => s.country === army.country).sort((p, q) => gap(p.tile) - gap(q.tile));
      // Nearest town that can actually be reached over land.
      towns.some((t) => orderMove(world, army, t.tile));
    },
    roundLog: (armyId) => world.military.armies.find((a) => a.id === armyId)?.recentRounds?.slice(-10).map((r) => {
      const tag = r.result === "victory" ? "[VICTORY] " : r.result === "defeat" ? "[DEFEAT] " : "";
      return `${tag}−${Math.round(r.lossesSelf)} you · −${Math.round(r.lossesEnemy)} enemy · ${Math.round(r.menSelf)} remain`;
    }),
  });
  const tactical = new TacticalOverlay(world, camera, canvas, {
    getBattleSelectedArmyId: () => (battle.isOpen() ? battle.getSelectedArmyId() : null),
    getSelectedArmyId: () => {
      const a = armies.army as unknown;
      if (typeof a === "number") return a;
      if (a && typeof (a as { id?: unknown }).id === "number") return (a as { id: number }).id;
      return null;
    },
  });
  const keybindHelp = new KeybindHelp();
  const occupation = new Occupation(world);

  const pauseBadge = document.createElement("div");
  pauseBadge.className = "pause-badge";
  pauseBadge.textContent = "Paused — press P to resume";
  pauseBadge.hidden = true;
  document.body.appendChild(pauseBadge);
  const onPauseKey = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() !== "p" || event.repeat) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
    event.preventDefault();
    paused = !paused;
    if (!paused) battle.dismiss();
  };
  window.addEventListener("keydown", onPauseKey);

  // Hovering an army marker highlights and names it; dragging, zooming and leaving clear it.
  const unhover = (): void => { renderer.hoverArmies = armies.hover(-1e6, -1e6, camera, canvas.width, canvas.height); };
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons || e.pointerType === "touch") unhover();
    else renderer.hoverArmies = armies.hover(e.clientX, e.clientY, camera, canvas.width, canvas.height);
  });
  for (const type of ["pointerleave", "pointerdown", "wheel"]) canvas.addEventListener(type, unhover);

  const controls = setupInput(canvas, camera, world.grid, {
    onTileClick: (_x, _y, ownerId, tileIndex, sx, sy) => {
      if (panel.placing) {
        const error = crowded(world, tileIndex) ? "Too close to another settlement." : foundSettlement(world, 0, tileIndex);
        const town = world.admin.settlements[world.admin.settlements.length - 1];
        hud.setMessage(error ?? `${town.name} founded.`);
        panel.placing = error !== null;
        if (!error) {
          side.nav.open("town", town.id);
          side.update();
          const tx = (town.tile % world.grid.width) + 0.5, ty = Math.floor(town.tile / world.grid.width) + 0.5;
          focus = { x: isoX(tx, ty), y: isoY(tx, ty) };
        }
        panel.update();
        return;
      }
      if (armies.mapClick(tileIndex, sx, sy, camera, canvas.width, canvas.height)) return;
      const reach = camera.scale > 6 ? 6 : 16 / camera.scale;
      const gap = (t: number) => Math.hypot((t % world.grid.width) - (tileIndex % world.grid.width), Math.floor(t / world.grid.width) - Math.floor(tileIndex / world.grid.width));
      const town = world.admin.settlements.filter((s) => !s.razed && s.country >= 0 && gap(s.tile) <= reach).sort((p, q) => gap(p.tile) - gap(q.tile))[0];
      if (town) side.nav.open("town", town.id); else side.nav.close();
      side.update();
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
          : (hasTowns(world, ownerId) ? "Their towns can only be taken by an army. Recruit one and march on them." : "Right-click a nation to declare war first. You also need a shared border."));
      }
    },
  });

  hud.setPlayAgainHandler(() => {
    hud.dispose();
    panel.dispose();
    diplomacy.dispose();
    battle.dispose();
    tactical.dispose();
    keybindHelp.dispose();
    occupation.dispose();
    pauseBadge.remove();
    window.removeEventListener("keydown", onPauseKey);
    side.dispose();
    armies.dispose();
    controls.dispose();
    canvas.remove();
    window.removeEventListener("resize", resize);
    running = false;
    showStartScreen(startMatch);
  });

  // Paint the opening view behind the cover; terrain is drawn a few milliseconds per frame.
  const painting = performance.now();
  do { renderer.render(camera); await nextPaint(); } while (renderer.painting && performance.now() - painting < 3000);
  loading.finish();

  let countdown = 3000;
  const banner = document.body.appendChild(document.createElement("div"));
  banner.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;font:bold 96px serif;color:#fff;text-shadow:0 3px 12px #000;pointer-events:none;z-index:50";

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

    if (countdown > 0) {
      countdown -= delta;
      accumulator = 0;
      banner.textContent = countdown > 0 ? String(Math.ceil(countdown / 1000)) : "";
      if (countdown <= 0) banner.remove();
    }
    const deciding = occupation.update();
    if (paused || deciding) {
      accumulator = 0;
    } else {
      while (accumulator >= TICK_MS) {
        tickWorld(world);
        accumulator -= TICK_MS;
      }
    }
    battle.update();
    pauseBadge.hidden = !paused;
    if (focus) {
      const ease = Math.min(1, delta / 220), goal = 15;
      const cx = camera.x + canvas.width / camera.scale / 2, cy = camera.y + canvas.height / camera.scale / 2;
      camera.scale += (goal - camera.scale) * ease;
      camera.x = cx + (focus.x - cx) * ease - canvas.width / camera.scale / 2;
      const lift = canvas.width < 700 ? (canvas.height * 0.2) / camera.scale : 0;
      camera.y = cy + (focus.y + lift - cy) * ease - canvas.height / camera.scale / 2;
      if (Math.abs(goal - camera.scale) < 0.05) focus = null;
    }
    tactical.update();
    clampCameraToView(camera, world.grid, canvas.width, canvas.height);
    renderer.selected = panel.selectedProvince();
    renderer.selectedArmy = armies.army;
    renderer.render(camera);
    hud.update();
    panel.update();
    side.update();
    diplomacy.update();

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
  camera.x = isoX(mean((t) => t % world.grid.width), mean((t) => Math.floor(t / world.grid.width))) - canvas.width / camera.scale / 2;
  camera.y = isoY(mean((t) => t % world.grid.width), mean((t) => Math.floor(t / world.grid.width))) - canvas.height / camera.scale / 2;
  clampCameraToView(camera, world.grid, canvas.width, canvas.height);
}

showStartScreen(startMatch);