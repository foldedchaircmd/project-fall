import { reserveCap, troopCap } from "../sim/player";
/** HUD: leaderboard, attack ratio slider, troop counts, end screen. */

import type { World } from "../sim/world";

export interface HudCallbacks {
  /** Fired when the user changes the attack ratio (0..1). */
  onRatioChange(ratio: number): void;
  /** Fired when the user clicks a nation row to attack it (or neutral). */
  onTargetPicked(targetId: number): void;
}

function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + "M";
  if (n >= 10_000) return Math.round(n / 1000) + "k";
  if (n >= 1000) return (n / 1000).toFixed(1) + "k";
  return Math.round(n).toString();
}

export class Hud {
  private world: World;
  private ratio = 0.8;
  private callbacks: HudCallbacks;
  private leaderboard: HTMLElement;
  private statTroops: HTMLElement;
  private message: HTMLElement;
  private statLand: HTMLElement;
  private ratioLabel: HTMLElement;
  private ratioSlider: HTMLInputElement;
  private endScreen: HTMLElement;
  private endTitle: HTMLElement;
  private endDetail: HTMLElement;
  private againBtn: HTMLButtonElement;
  private again: () => void = () => {};
  private leaderboardRefreshTick = -1;

  constructor(world: World, callbacks: HudCallbacks) {
    this.world = world;
    this.callbacks = callbacks;

    const root = document.createElement("div");
    root.id = "hud";
    root.innerHTML = `
      <div class="panel dock">
        <div class="stat"><span class="label">Gold</span><span id="stat-gold">0</span></div>
        <div class="stat"><span class="label">People</span><span id="stat-people">0</span></div>
        <div class="stat"><span class="label">Food</span><span id="stat-food">-</span></div>
        <div class="stat"><span class="label">Settlers</span><span id="stat-troops">0</span></div>
        <div class="stat land"><span class="label">Land</span><span id="stat-land">0%</span></div>
        <div class="ratio-panel"><span class="label">Attack</span><input id="ratio-slider" type="range" min="5" max="100" value="80" /><span id="ratio-label">80%</span></div>
        <div id="dock-actions"></div>
      </div>
      <div class="panel leaderboard-panel">
        <div class="leaderboard-title">Nations</div>
        <div id="leaderboard"></div>
      </div>
      <div class="panel message-panel" id="game-message" aria-live="polite">Click neutral land to direct a broad expansion front.</div>
      <div class="panel tips-panel">
        <div class="tip">Move: WASD / Arrow keys · Drag: pan · Wheel: zoom</div>
        <div class="tip">Neutral: 8/tile · Mountains: 16 · Enemy: 15–45/tile</div>
      </div>
      <div id="end-screen" class="hidden">
        <div class="end-card">
          <h1 id="end-title"></h1>
          <p id="end-detail"></p>
          <button id="btn-again">Play Again</button>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    this.leaderboard = root.querySelector("#leaderboard")!;
    this.statTroops = root.querySelector("#stat-troops")!;
    this.message = root.querySelector("#game-message")!;
    this.statLand = root.querySelector("#stat-land")!;
    this.ratioLabel = root.querySelector("#ratio-label")!;
    this.ratioSlider = root.querySelector("#ratio-slider") as HTMLInputElement;
    this.endScreen = root.querySelector("#end-screen")!;
    this.endTitle = root.querySelector("#end-title")!;
    this.endDetail = root.querySelector("#end-detail")!;
    this.againBtn = root.querySelector("#btn-again") as HTMLButtonElement;

    this.ratioSlider.addEventListener("input", () => {
      this.ratio = Number(this.ratioSlider.value) / 100;
      this.ratioLabel.textContent = `${this.ratioSlider.value}%`;
      this.callbacks.onRatioChange(this.ratio);
    });

    this.againBtn.addEventListener("click", () => this.again());
  }

  setPlayAgainHandler(fn: () => void): void {
    this.again = fn;
  }

  setMessage(message: string): void {
    this.message.textContent = message;
  }

  /** Refresh dynamic values; call once per animation frame (cheap DOM writes). */
  update(): void {
    const human = this.world.players[0];
    const cap = reserveCap(human, this.world.config, troopCap(human, this.world.grid.unit));
    this.ratioLabel.textContent = `${Math.round(this.ratio * 100)}% · ${fmt(human.troops * this.ratio)}`;
    this.statTroops.textContent = `${fmt(human.troops)} / ${fmt(cap)}`;
    const landPct = (human.tiles / this.world.landTiles) * 100;
    this.statLand.textContent = landPct.toFixed(1) + "%";

    const leaderboardTick = Math.floor(this.world.tick / 5);
    if (leaderboardTick !== this.leaderboardRefreshTick) {
      this.leaderboardRefreshTick = leaderboardTick;
      this.renderLeaderboard();
    }
  }

  private renderLeaderboard(): void {
    const players = [...this.world.players].sort((a, b) => b.tiles - a.tiles);
    let html = "";
    for (const p of players) {
      // Strength: troops per unit of land. Low means a weak target.
      const pct = `${((p.tiles / this.world.landTiles) * 100).toFixed(1)}% · ⚔${Math.round(((p.troops + p.committed) * this.world.grid.unit) / Math.max(1, p.tiles))}`;
      const dead = !p.alive;
      html += `
        <div class="nation-row ${dead ? "dead" : ""} ${p.id === 0 ? "self" : ""}" data-id="${p.id}">
          <span class="swatch" style="background:${p.color}"></span>
          <span class="nation-name">${p.name}</span>
          <span class="nation-land">${pct}</span>
          <span class="nation-troops">${fmt(p.troops + p.committed)}</span>
        </div>`;
    }
    this.leaderboard.innerHTML = html;
    for (const row of Array.from(this.leaderboard.children)) {
      const el = row as HTMLElement;
      const id = Number(el.dataset.id);
      if (id === 0) continue;
      el.addEventListener("click", () => {
        if (!this.world.players[id]?.alive) return;
        this.callbacks.onTargetPicked(id);
      });
      el.style.cursor = "pointer";
    }
  }

  showEnd(phase: "won" | "lost", detail: string): void {
    this.endScreen.classList.remove("hidden");
    this.endTitle.textContent = phase === "won" ? "Victory" : "Defeat";
    this.endTitle.style.color = phase === "won" ? "#7ce38b" : "#ff6b6b";
    this.endDetail.textContent = detail;
  }

  dispose(): void {
    document.getElementById("hud")?.remove();
  }
}
