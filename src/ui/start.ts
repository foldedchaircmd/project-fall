/** Match setup and an actual map-based starting-location picker. */

import { countLandInRadius, createGrid, Terrain } from "../sim/grid";
import type { Grid } from "../sim/grid";
import { REGIONS, SIZES, buildMap } from "../geo/regions";
import type { MapId, SizeId } from "../geo/regions";

export interface StartOptions {
  playerName: string;
  opponents: number;
  seed: number;
  startTile: number;
  region: MapId;
  width: number;
  height: number;
}

function paintPreview(canvas: HTMLCanvasElement, grid: Grid, playable: Uint8Array, selectedTile: number | null): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  canvas.width = grid.width;
  canvas.height = grid.height;
  const image = context.createImageData(grid.width, grid.height);
  const colors: Record<number, [number, number, number]> = {
    [Terrain.Ocean]: [31, 67, 89],
    [Terrain.Land]: [143, 153, 113],
    [Terrain.Mountain]: [143, 137, 121],
    [Terrain.Forest]: [77, 111, 73],
  };
  for (let i = 0; i < grid.terrain.length; i++) {
    const type = grid.terrain[i];
    const color = colors[type] ?? colors[Terrain.Land];
    const factor = playable[i] || type === Terrain.Ocean ? 1 : 0.48;
    const noise = ((i * 19 + (i / grid.width | 0) * 7) % 11) - 5;
    const p = i * 4;
    image.data[p] = Math.max(0, Math.min(255, color[0] * factor + noise));
    image.data[p + 1] = Math.max(0, Math.min(255, color[1] * factor + noise));
    image.data[p + 2] = Math.max(0, Math.min(255, color[2] * factor + noise));
    image.data[p + 3] = 255;
  }
  context.putImageData(image, 0, 0);

  // Coast outlines and the chosen landing point make the selection legible.
  context.strokeStyle = "rgba(224, 210, 158, .75)";
  context.lineWidth = 1;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const i = y * grid.width + x;
      if (grid.terrain[i] === Terrain.Ocean) continue;
      const coast = (x > 0 && grid.terrain[i - 1] === Terrain.Ocean)
        || (x < grid.width - 1 && grid.terrain[i + 1] === Terrain.Ocean)
        || (y > 0 && grid.terrain[i - grid.width] === Terrain.Ocean)
        || (y < grid.height - 1 && grid.terrain[i + grid.width] === Terrain.Ocean);
      if (coast) context.fillStyle = "rgba(218, 199, 144, .26)", context.fillRect(x, y, 1, 1);
    }
  }

  if (selectedTile !== null) {
    const x = selectedTile % grid.width;
    const y = (selectedTile / grid.width) | 0;
    context.strokeStyle = "#fff1a8";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x + 0.5, y + 0.5, 5.5, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#fff1a8";
    context.fillRect(x - 1, y - 1, 3, 3);
  }
}

export function showStartScreen(onStart: (opts: StartOptions) => void): void {
  const overlay = document.createElement("div");
  overlay.id = "start-screen";
  overlay.innerHTML = `
    <div class="start-card setup-card">
      <section id="settings-stage">
        <div class="eyebrow">REAL-TIME TERRITORIAL STRATEGY</div>
        <h1>PROJECT FRONTLINE</h1>
        <p class="subtitle">Choose your nation. Claim your place in the world.</p>
        <label>Nation name
          <input id="in-name" type="text" maxlength="16" value="Commander" />
        </label>
        <label>Theatre
          <select id="in-region">
            ${Object.entries(REGIONS).map(([id, r]) => `<option value="${id}"${id === "europe" ? " selected" : ""}>${r.name}</option>`).join("")}
            <option value="procedural">Procedural (fictional)</option>
          </select>
        </label>
        <label>Map size
          <select id="in-size">
            ${Object.entries(SIZES).map(([id, [w, h]]) => `<option value="${id}"${id === "medium" ? " selected" : ""}>${id[0].toUpperCase() + id.slice(1)} · ${w}×${h}</option>`).join("")}
          </select>
        </label>
        <label>Opponents
          <select id="in-opponents">
            <option value="3">3 · Skirmish</option>
            <option value="5" selected>5 · Standard</option>
            <option value="7">7 · Crowded</option>
            <option value="11">11 · Chaos</option>
          </select>
        </label>
        <label>World seed
          <input id="in-seed" type="number" min="0" max="999999999" value="${Math.floor(Math.random() * 999999999)}" />
        </label>
        <button id="btn-location">Choose starting location</button>
        <p class="start-help">Next, click a valid mainland location. Your rivals will be placed around you.</p>
      </section>
      <section id="location-stage" class="location-stage" hidden>
        <div class="eyebrow">DEPLOYMENT</div>
        <h2>Choose your starting territory</h2>
        <p class="subtitle">Select a land position on the main continent. Water and distant islands are unavailable until naval travel exists.</p>
        <canvas id="start-map" class="start-map" aria-label="Choose a starting location on the map"></canvas>
        <div class="map-legend"><span><i class="legend-land"></i> Available land</span><span><i class="legend-water"></i> Ocean</span><span><i class="legend-selected"></i> Your starting point</span></div>
        <p id="start-status" class="start-status">Click any bright land tile to choose your starting location.</p>
        <div class="location-actions">
          <button id="btn-back" class="button-secondary">Back</button>
          <button id="btn-confirm" disabled>Deploy nation</button>
        </div>
      </section>
    </div>
  `;
  document.body.appendChild(overlay);

  const settingsStage = overlay.querySelector<HTMLElement>("#settings-stage")!;
  const locationStage = overlay.querySelector<HTMLElement>("#location-stage")!;
  const mapCanvas = overlay.querySelector<HTMLCanvasElement>("#start-map")!;
  const status = overlay.querySelector<HTMLElement>("#start-status")!;
  const confirmButton = overlay.querySelector<HTMLButtonElement>("#btn-confirm")!;
  let map: Grid | null = null;
  let playable: Uint8Array | null = null;
  let chosenTile: number | null = null;
  let options: Omit<StartOptions, "startTile"> | null = null;

  const openLocationPicker = (): void => {
    const playerName = (overlay.querySelector<HTMLInputElement>("#in-name")!.value.trim() || "Commander");
    const opponents = Number(overlay.querySelector<HTMLSelectElement>("#in-opponents")!.value);
    const seedInput = Number(overlay.querySelector<HTMLInputElement>("#in-seed")!.value);
    const seed = Number.isFinite(seedInput) ? Math.max(1, Math.min(999999999, Math.floor(seedInput))) : 1;
    const region = overlay.querySelector<HTMLSelectElement>("#in-region")!.value as MapId;
    const [width, height] = SIZES[overlay.querySelector<HTMLSelectElement>("#in-size")!.value as SizeId];
    options = { playerName, opponents, seed, region, width, height };
    map = createGrid(width, height);
    playable = buildMap(map, region, seed);
    chosenTile = null;
    confirmButton.disabled = true;
    status.textContent = "Click any bright land tile on the main continent to choose your starting point.";
    paintPreview(mapCanvas, map, playable, chosenTile);
    settingsStage.hidden = true;
    locationStage.hidden = false;
  };

  overlay.querySelector<HTMLButtonElement>("#btn-location")!.addEventListener("click", openLocationPicker);
  overlay.querySelector<HTMLButtonElement>("#btn-back")!.addEventListener("click", () => {
    locationStage.hidden = true;
    settingsStage.hidden = false;
  });

  mapCanvas.addEventListener("click", (event) => {
    if (!map || !playable) return;
    const rect = mapCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(map.width - 1, Math.floor(((event.clientX - rect.left) / rect.width) * map.width)));
    const y = Math.max(0, Math.min(map.height - 1, Math.floor(((event.clientY - rect.top) / rect.height) * map.height)));
    const tile = y * map.width + x;
    if (!playable[tile] || map.terrain[tile] === Terrain.Mountain || map.terrain[tile] === Terrain.Ocean) {
      status.textContent = "That location is not a valid starting site. Choose lowland or forest on the main continent.";
      return;
    }
    if (countLandInRadius(map, tile, 4) < 30) {
      status.textContent = "That site is too close to the coast. Choose a location with more connected land around it.";
      return;
    }
    chosenTile = tile;
    confirmButton.disabled = false;
    status.textContent = `Starting site selected · ${x + 1}, ${y + 1}. Your capital territory will be established here.`;
    paintPreview(mapCanvas, map, playable, chosenTile);
  });

  confirmButton.addEventListener("click", () => {
    if (!options || chosenTile === null) return;
    overlay.remove();
    onStart({ ...options, startTile: chosenTile });
  });
}
