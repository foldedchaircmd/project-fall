import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/libre-caslon-text/400.css";
import "./menu.css";
import { TerrainArt } from "../render/terrainArt";
import { groundTransform, isoX, isoY, toScreen, toWorld } from "../render/iso";
/** Match setup and an actual map-based starting-location picker. */

import { PLAYER_COLORS } from "../sim/world";
import { countLandInRadius, createGrid, Terrain } from "../sim/grid";
import type { Grid } from "../sim/grid";
import { BASE_MAX, REGIONS, SIZES, buildMap, projection } from "../geo/regions";
import type { MapId, RegionId, SizeId } from "../geo/regions";

export interface StartOptions {
  playerName: string;
  opponents: number;
  minors?: number;
  difficulty?: "relaxed" | "standard" | "brutal";
  seed: number;
  startTile: number;
  region: MapId;
  width: number;
  height: number;
}

const PREVIEW = { width: 1600, height: 800 };

/** A camera that frames the whole isometric map (a diamond) with a small margin. */
function previewView(width: number, height: number) {
  const pad = (width + height) / 100, wide = width + height + 4 * pad;
  return { x: -height - 2 * pad, y: -pad, scale: PREVIEW.width / wide, wide };
}

function paintPreview(canvas: HTMLCanvasElement, art: TerrainArt, grid: Grid, playable: Uint8Array | null, chosen: number | null): void {
  const context = canvas.getContext("2d")!;
  const { width, height } = grid;
  canvas.width = PREVIEW.width; canvas.height = PREVIEW.height;
  const view = previewView(width, height);
  art.draw(context, view, canvas.width, canvas.height);
  if (playable) {
    const terrain = grid.terrain.toArray();
    const shade = document.createElement("canvas");
    shade.width = width; shade.height = height;
    const s = shade.getContext("2d")!, image = s.createImageData(width, height);
    for (let i = 0; i < terrain.length; i++) if (terrain[i] !== Terrain.Ocean && !playable[i]) image.data.set([16, 18, 22, 150], i * 4);
    s.putImageData(image, 0, 0);
    context.save();
    groundTransform(context, view);
    context.drawImage(shade, 0, 0);
    context.restore();
  }
  if (chosen === null) return;
  const [x, y] = toScreen(view, (chosen % width) + 0.5, Math.floor(chosen / width) + 0.5);
  context.strokeStyle = "#f4e3b5";
  context.lineWidth = 8;
  const mark = () => {
    context.beginPath();
    context.ellipse(x, y, 24, 12, 0, 0, Math.PI * 2);
    context.moveTo(x, y);
    context.lineTo(x, y - 36);
    context.stroke();
  };
  mark();
  context.strokeStyle = "#7d1f24";
  context.lineWidth = 4;
  mark();
}

const degrees = (value: number, positive: string, negative: string): string => {
  const v = ((((value + 180) % 360) + 360) % 360) - 180;
  return `${Math.abs(v)}°${v === 0 || Math.abs(v) === 180 ? "" : v > 0 ? positive : negative}`;
};

/** Latitude and longitude lines from the same projection that rasterizes the map. */
function graticule(id: MapId, width: number, height: number): string {
  if (id === "procedural") return "";
  const [west, , east] = REGIONS[id].bounds;
  const step = [5, 10, 20, 30, 60].find((s) => (east - west) / s <= 7) ?? 60;
  const project = projection(id as RegionId, width, height);
  let out = "";
  for (let lon = -360; lon <= 360; lon += step) {
    const x = project(lon, 0)[0];
    if (x < width * 0.04 || x > width * 0.96) continue;
    out += `<path transform="matrix(1 .5 -1 .5 0 0)" d="M${x} 0V${height}"/><text x="${isoX(x, height)}" y="${isoY(x, height)}">${degrees(lon, "E", "W")}</text>`;
  }
  for (let lat = -60; lat <= 80; lat += step) {
    const y = project(0, lat)[1];
    if (y < height * 0.06 || y > height * 0.9) continue;
    out += `<path transform="matrix(1 .5 -1 .5 0 0)" d="M0 ${y}H${width}"/><text x="${isoX(0, y)}" y="${isoY(0, y)}">${degrees(lat, "N", "S")}</text>`;
  }
  return out;
}

const optionList = (entries: [string, string][], selected: string) =>
  entries.map(([value, label]) => `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`).join("");

export function showStartScreen(onStart: (opts: StartOptions) => void): void {
  const overlay = document.createElement("div");
  overlay.id = "start-screen";
  overlay.className = "warroom";
  const theatres: [string, string][] = [...Object.entries(REGIONS).map(([id, r]): [string, string] => [id, r.name]), ["procedural", "Fictional ground"]];
  
  const cards = (target: string, entries: [string, string][]) =>
    `<div class="cards" data-for="${target}">${entries.map(([value, label]) => `<button type="button" data-value="${value}">${label}</button>`).join("")}</div>`;
  const sizeCards = Object.entries(SIZES).map(([id, [w]]): [string, string] =>
    [id, `<b>${id.split("-").map((p) => p[0].toUpperCase() + p.slice(1)).join(" ")}</b><i>${w.toLocaleString("en")}²</i>`]);
  overlay.innerHTML = `
    <header><h1>Project Frontline</h1><p>Operations room</p></header>
    <nav>
      <label for="in-region">Theatre of war</label>
      <select id="in-region" class="sr" tabindex="-1">${optionList(theatres, "europe")}</select>
      ${cards("in-region", theatres)}
    </nav>
    <main>
      <div class="sheet">
        <h2 id="map-title"></h2>
        <div class="chart">
          <canvas id="start-map" aria-label="Theatre map"></canvas>
          <svg id="graticule" preserveAspectRatio="none" aria-hidden="true"></svg>
        </div>
        <dl id="map-facts"></dl>
      </div>
    </main>
    <aside>
      <label>Nation name <input id="in-name" maxlength="16" value="Commander" /></label>
      <label>Difficulty <select id="in-level">${optionList([["relaxed", "Relaxed"], ["standard", "Standard"], ["brutal", "Brutal"]], "standard")}</select></label>
<label>Minor nations <select id="in-minors">${optionList([["0", "none"], ["10", "10, few"], ["20", "20, many"], ["35", "35, crowded"]], "20")}</select></label>
<label>Major nations <select id="in-opponents">${optionList([["3", "3, skirmish"], ["5", "5, standard"], ["7", "7, crowded"], ["11", "11, chaos"], ["15", "15, war world"], ["20", "20, everyone"]], "5")}</select></label>
      <div id="banners" aria-hidden="true"></div>
      <label>World seed <input id="in-seed" type="number" min="1" max="999999999" value="${1 + Math.floor(Math.random() * 999999998)}" /></label>
      <p id="start-status" role="status"></p>
      <button id="btn-location">Choose starting location</button>
      <button id="btn-back" hidden>Cancel selection</button>
      <button id="btn-confirm" disabled>Deploy</button>
    </aside>
    <footer>
      <label for="in-size">Map size</label>
      <select id="in-size" class="sr" tabindex="-1">${optionList(Object.keys(SIZES).map((id) => [id, id]), "medium")}</select>
      ${cards("in-size", sizeCards)}
    </footer>`;
  document.body.appendChild(overlay);

  const el = <T extends Element = HTMLElement>(selector: string) => overlay.querySelector<T & HTMLElement>(selector)!;
  const canvas = el<HTMLCanvasElement>("#start-map");
  const sync = (): void => {
    overlay.querySelectorAll<HTMLElement>(".cards").forEach((group) => {
      const value = el<HTMLSelectElement>(`#${group.dataset.for}`).value;
      group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === value)));
    });
    const count = Number(el<HTMLSelectElement>("#in-opponents").value);
    el("#banners").innerHTML = PLAYER_COLORS.slice(1, count + 1).map((c) => `<span style="--c:${c}"></span>`).join("");
  };
  const status = el("#start-status");
  const confirm = el<HTMLButtonElement>("#btn-confirm");
  let map!: Grid;
  let playable!: Uint8Array;
  let art!: TerrainArt;
  let chosen: number | null = null;
  let placing = false;
  let options!: Omit<StartOptions, "startTile">;

  const setPlacing = (next: boolean): void => {
    placing = next;
    chosen = null;
    confirm.disabled = true;
    el("#btn-location").hidden = next;
    el("#btn-back").hidden = !next;
    canvas.classList.toggle("placing", next);
    status.textContent = next ? "Click bright land on the map to mark your starting site." : "Set the theatre and map size, then choose where to begin.";
    paintPreview(canvas, art, map, next ? playable : null, null);
  };

  const rebuild = (): void => {
    const region = el<HTMLSelectElement>("#in-region").value as MapId;
    const size = el<HTMLSelectElement>("#in-size").value as SizeId;
    const [worldWidth, worldHeight] = SIZES[size];
    const width = Math.min(BASE_MAX, worldWidth), height = Math.round(worldHeight * (width / worldWidth));
    const seed = Math.max(1, Math.min(999999999, Math.floor(Number(el<HTMLInputElement>("#in-seed").value)) || 1));
    options = { playerName: "", opponents: 0, seed, region, width: worldWidth, height: worldHeight };
    map = createGrid(width, height);
    playable = buildMap(map, region, seed);
    art = new TerrainArt(map, region, seed);
    const name = theatres.find(([id]) => id === region)![1];
    el("#map-title").textContent = name;
    const view = previewView(width, height);
    el("#graticule").setAttribute("viewBox", `${view.x} ${view.y} ${view.wide} ${view.wide / 2}`);
    el("#graticule").style.fontSize = `${width / 70}px`;
    el("#graticule").innerHTML = graticule(region, width, height);
    const land = map.terrain.toArray().reduce((n, t) => n + (t === Terrain.Ocean ? 0 : 1), 0);
    let coverage = "Generated from the seed";
    if (region !== "procedural") {
      const [w, s, e, n] = REGIONS[region].bounds;
      coverage = `${degrees(s, "N", "S")} to ${degrees(n, "N", "S")}, ${w === -180 ? "all longitudes" : `${degrees(w, "E", "W")} to ${degrees(e, "E", "W")}`}`;
    }
    el("#map-facts").innerHTML = [["Grid", `${worldWidth} × ${worldHeight}`], ["Land", `${Math.round((land / map.terrain.length) * 100)}%`], ["Core area", coverage]]
      .map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join("");
    sync();
    setPlacing(false);
  };

  overlay.querySelectorAll<HTMLButtonElement>(".cards button").forEach((button) => button.addEventListener("click", () => {
    const select = el<HTMLSelectElement>(`#${button.parentElement!.dataset.for}`);
    select.value = button.dataset.value!;
    select.dispatchEvent(new Event("input"));
  }));
  el("#in-opponents").addEventListener("input", sync);
  for (const selector of ["#in-region", "#in-size", "#in-seed"]) el(selector).addEventListener("input", rebuild);
  el("#btn-location").addEventListener("click", () => setPlacing(true));
  el("#btn-back").addEventListener("click", () => setPlacing(false));

  canvas.addEventListener("click", (event) => {
    if (!placing) return;
    const rect = canvas.getBoundingClientRect();
    const at = toWorld(previewView(map.width, map.height), ((event.clientX - rect.left) / rect.width) * PREVIEW.width, ((event.clientY - rect.top) / rect.height) * PREVIEW.height);
    const x = Math.floor(at.x), y = Math.floor(at.y);
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
    const tile = y * map.width + x;
    if (!playable[tile] || map.terrain.get(tile) === Terrain.Mountain || map.terrain.get(tile) === Terrain.Ocean) {
      status.textContent = "You cannot start there. Choose bright lowland or forest.";
      return;
    }
    if (countLandInRadius(map, tile, 4) < 30) {
      status.textContent = "Too close to the coast. Choose a site further inland.";
      return;
    }
    chosen = tile;
    confirm.disabled = false;
    status.textContent = "Starting site marked. Deploy when ready.";
    paintPreview(canvas, art, map, playable, chosen);
  });

  confirm.addEventListener("click", () => {
    if (chosen === null) return;
    const playerName = el<HTMLInputElement>("#in-name").value.trim() || "Commander";
    const opponents = Number(el<HTMLSelectElement>("#in-opponents").value);
    overlay.remove();
    const f = options.width / map.width;
    const startTile = Math.floor((Math.floor(chosen / map.width) + 0.5) * f) * options.width + Math.floor(((chosen % map.width) + 0.5) * f);
    onStart({ ...options, difficulty: el<HTMLSelectElement>("#in-level").value as "standard", minors: Number(el<HTMLSelectElement>("#in-minors").value), playerName, opponents, startTile });
  });

  rebuild();
}
