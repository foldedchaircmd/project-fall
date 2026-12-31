import "./tactical.css";
import type { World } from "../sim/world";
import type { Camera } from "../render/renderer";
import { armiesOf, ownEngaged, type ArmyView } from "./armyAdapter";

type FormationKind = "line" | "wedge" | "column" | "square";
const FORMATIONS: readonly FormationKind[] = ["line", "wedge", "column", "square"];

const LS_TACTICAL = "frontline.tactical.enabled";
const LS_FOCUS = "frontline.tactical.focusCamera";
const FOCUS_DEBOUNCE_MS = 3000;

function readBool(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw !== "0";
  } catch { return fallback; }
}
function writeBool(key: string, v: boolean): void {
  try { window.localStorage.setItem(key, v ? "1" : "0"); } catch { /* ignore */ }
}
function isEditable(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return true;
  return t.isContentEditable;
}
function isCameraKey(e: KeyboardEvent): boolean {
  if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") return true;
  return e.key.length === 1 && "wasdWASD".includes(e.key);
}

export interface TacticalOptions {
  getSelectedArmyId?: () => number | null;
  getBattleSelectedArmyId?: () => number | null;
}

export class TacticalOverlay {
  private readonly world: World;
  private readonly camera: Camera;
  private readonly mainCanvas: HTMLCanvasElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly options: TacticalOptions;

  private readonly hud: HTMLDivElement;
  private readonly statusEl: HTMLSpanElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly focusBtn: HTMLButtonElement;
  private readonly groupHud: HTMLDivElement;

  private readonly formations = new Map<number, FormationKind>();
  private readonly groups = new Map<number, Set<number>>();

  private tacticalEnabled = readBool(LS_TACTICAL, true);
  private focusEnabled = readBool(LS_FOCUS, true);

  private focusWorld: { x: number; y: number } | null = null;
  private engagedIds: Set<number> = new Set();
  private lastFocusTime = -Infinity;
  private disposed = false;

  constructor(world: World, camera: Camera, mainCanvas: HTMLCanvasElement, options: TacticalOptions = {}) {
    this.world = world;
    this.camera = camera;
    this.mainCanvas = mainCanvas;
    this.options = options;

    this.canvas = document.createElement("canvas");
    this.canvas.id = "tactical-canvas";
    this.canvas.className = "tactical-canvas";
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Tactical overlay needs a 2D context.");
    this.ctx = ctx;
    document.body.appendChild(this.canvas);

    this.hud = document.createElement("div");
    this.hud.className = "tactical-hud";
    this.hud.innerHTML = `
      <div class="tactical-row">
        <span class="tactical-status">No engagement in progress</span>
        <div class="tactical-toggles">
          <button type="button" class="tactical-toggle" data-kind="tactical"></button>
          <button type="button" class="tactical-toggle" data-kind="focus"></button>
        </div>
      </div>
      <div class="tactical-groups"></div>
    `;
    document.body.appendChild(this.hud);

    const statusEl = this.hud.querySelector<HTMLSpanElement>(".tactical-status");
    const toggleBtn = this.hud.querySelector<HTMLButtonElement>('[data-kind="tactical"]');
    const focusBtn = this.hud.querySelector<HTMLButtonElement>('[data-kind="focus"]');
    const groupHud = this.hud.querySelector<HTMLDivElement>(".tactical-groups");
    if (!statusEl || !toggleBtn || !focusBtn || !groupHud) {
      throw new Error("Tactical HUD markup incomplete.");
    }
    this.statusEl = statusEl;
    this.toggleBtn = toggleBtn;
    this.focusBtn = focusBtn;
    this.groupHud = groupHud;

    this.toggleBtn.addEventListener("click", this.onToggleTactical);
    this.focusBtn.addEventListener("click", this.onToggleFocus);
    this.groupHud.addEventListener("click", this.onGroupClick);
    window.addEventListener("keydown", this.onKeyDown);
    this.mainCanvas.addEventListener("pointerdown", this.onUserInteract);
    this.mainCanvas.addEventListener("wheel", this.onUserInteract);

    this.renderToggles();
    this.renderGroupHud();
  }

  update(): void {
    if (this.disposed) return;
    this.syncCanvasSize();
    const snapshot = armiesOf(this.world);
    this.pruneStateFrom(snapshot);
    const mine = snapshot.filter((a) => a.owner === 0 && a.engaged);
    const rivals = snapshot.filter((a) => a.owner !== 0 && a.engaged);
    this.trackEngagement(mine, rivals);
    this.applyFocus();
    this.draw(mine, rivals);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("keydown", this.onKeyDown);
    this.mainCanvas.removeEventListener("pointerdown", this.onUserInteract);
    this.mainCanvas.removeEventListener("wheel", this.onUserInteract);
    this.toggleBtn.removeEventListener("click", this.onToggleTactical);
    this.focusBtn.removeEventListener("click", this.onToggleFocus);
    this.groupHud.removeEventListener("click", this.onGroupClick);
    this.canvas.remove();
    this.hud.remove();
  }

  private pruneStateFrom(armies: ArmyView[]): void {
    const alive = new Set(armies.map((a) => a.id));
    for (const id of [...this.formations.keys()]) if (!alive.has(id)) this.formations.delete(id);
    for (const [n, set] of [...this.groups]) {
      for (const id of [...set]) if (!alive.has(id)) set.delete(id);
      if (set.size === 0) this.groups.delete(n);
    }
  }

  private syncCanvasSize(): void {
    if (this.canvas.width !== this.mainCanvas.width) this.canvas.width = this.mainCanvas.width;
    if (this.canvas.height !== this.mainCanvas.height) this.canvas.height = this.mainCanvas.height;
  }

  private trackEngagement(mine: ArmyView[], rivals: ArmyView[]): void {
    const currentIds = new Set(mine.map((a) => a.id));
    let changed = currentIds.size !== this.engagedIds.size;
    if (!changed) {
      for (const id of currentIds) {
        if (!this.engagedIds.has(id)) { changed = true; break; }
      }
    }
    this.engagedIds = currentIds;

    if (changed && mine.length > 0 && this.focusEnabled) {
      const now = performance.now();
      if (now - this.lastFocusTime > FOCUS_DEBOUNCE_MS) {
        const mid = this.centroidOf(mine);
        if (mid) {
          this.focusWorld = { x: mid.x - mid.y, y: (mid.x + mid.y) / 2 };
          this.lastFocusTime = now;
        }
      }
    }

    this.hud.hidden = mine.length === 0; // only on screen while you are fighting
    this.statusEl.textContent = mine.length > 0
      ? `Engaged · ${mine.length} of yours · ${rivals.length} rival${rivals.length === 1 ? "" : "s"}`
      : "No engagement in progress";
  }

  private centroidOf(armies: ArmyView[]): { x: number; y: number } | null {
    let sx = 0, sy = 0, n = 0;
    for (const a of armies) {
      if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
      sx += a.x;
      sy += a.y;
      n++;
    }
    if (!n) return null;
    return { x: sx / n, y: sy / n };
  }

  private applyFocus(): void {
    if (!this.focusWorld) return;
    const vw = this.mainCanvas.width / this.camera.scale;
    const vh = this.mainCanvas.height / this.camera.scale;
    const tx = this.focusWorld.x - vw / 2;
    const ty = this.focusWorld.y - vh / 2;
    const ease = 0.1;
    this.camera.x += (tx - this.camera.x) * ease;
    this.camera.y += (ty - this.camera.y) * ease;
    if (Math.hypot(tx - this.camera.x, ty - this.camera.y) < 0.5) this.focusWorld = null;
  }

  private draw(mine: ArmyView[], rivals: ArmyView[]): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.tacticalEnabled) return;

    const k = Math.max(0.8, Math.min(1.6, this.camera.scale / 8));
    const selectedId = this.safeSelectedId();

    for (const a of rivals) {
      const pos = this.project(a);
      if (pos) this.drawCross(ctx, pos.x, pos.y, "#b64b3c", k);
    }

    for (const a of mine) {
      const pos = this.project(a);
      if (!pos) continue;
      const formation = this.initFormation(a.id);
      const selected = a.id === selectedId;
      this.drawFormation(ctx, pos.x, pos.y + 13 * k, formation, selected, k);
      const g = this.groupOf(a.id);
      if (g !== null) this.drawBadge(ctx, pos.x + 15 * k, pos.y - 4 * k, g, selected, k);
    }
  }

  private project(army: ArmyView): { x: number; y: number } | null {
    if (!Number.isFinite(army.x) || !Number.isFinite(army.y)) return null;
    return {
      x: (army.x - army.y - this.camera.x) * this.camera.scale,
      y: ((army.x + army.y) / 2 - this.camera.y) * this.camera.scale,
    };
  }

  private drawFormation(
    ctx: CanvasRenderingContext2D, cx: number, cy: number,
    kind: FormationKind, selected: boolean, k: number,
  ): void {
    const color = selected ? "#f0d98c" : "#c9a55c";
    const s = 6 * k;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 * k;
    ctx.lineCap = "round";
    switch (kind) {
      case "line":
        ctx.beginPath(); ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy); ctx.stroke();
        break;
      case "wedge":
        ctx.beginPath(); ctx.moveTo(cx - s, cy + s); ctx.lineTo(cx, cy - s); ctx.lineTo(cx + s, cy + s); ctx.stroke();
        break;
      case "column":
        ctx.beginPath(); ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s); ctx.stroke();
        break;
      case "square":
        ctx.strokeRect(cx - s, cy - s, s * 2, s * 2);
        break;
    }
    ctx.restore();
  }

  private drawBadge(
    ctx: CanvasRenderingContext2D, cx: number, cy: number,
    n: number, selected: boolean, k: number,
  ): void {
    const r = 9 * k;
    ctx.save();
    ctx.fillStyle = selected ? "#f0d98c" : "rgba(16, 22, 28, 0.9)";
    ctx.strokeStyle = selected ? "#3a2d10" : "#c9a55c";
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = selected ? "#3a2d10" : "#f4ecd8";
    ctx.font = `700 ${Math.round(11 * k)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(n), cx, cy + 0.5);
    ctx.restore();
  }

  private drawCross(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string, k: number): void {
    const s = 5 * k;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s);
    ctx.moveTo(cx - s, cy + s); ctx.lineTo(cx + s, cy - s);
    ctx.stroke();
    ctx.restore();
  }

  private safeSelectedId(): number | null {
    try {
      const battleId = this.options.getBattleSelectedArmyId?.();
      if (typeof battleId === "number") return battleId;
      const id = this.options.getSelectedArmyId?.();
      return typeof id === "number" ? id : null;
    } catch { return null; }
  }

  private readonly onToggleTactical = (): void => {
    this.tacticalEnabled = !this.tacticalEnabled;
    writeBool(LS_TACTICAL, this.tacticalEnabled);
    this.renderToggles();
  };

  private readonly onToggleFocus = (): void => {
    this.focusEnabled = !this.focusEnabled;
    writeBool(LS_FOCUS, this.focusEnabled);
    if (!this.focusEnabled) this.focusWorld = null;
    this.renderToggles();
  };

  private readonly onUserInteract = (): void => { this.focusWorld = null; };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    if (isEditable(e.target)) return;
    if (isCameraKey(e)) { this.focusWorld = null; return; }

    if (e.key === "f" || e.key === "F") {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this.cycleFormation();
      e.preventDefault();
      return;
    }

    const digit = this.digitOf(e);
    if (digit === null) return;
    if (e.ctrlKey || e.metaKey) { this.assignGroup(digit); e.preventDefault(); return; }
    if (!e.shiftKey && !e.altKey) { this.focusGroup(digit); e.preventDefault(); }
  };

  private digitOf(e: KeyboardEvent): number | null {
    const code = e.code;
    if (code.startsWith("Digit")) {
      const n = parseInt(code.slice(5), 10);
      return n >= 1 && n <= 5 ? n : null;
    }
    if (code.startsWith("Numpad")) {
      const n = parseInt(code.slice(6), 10);
      return n >= 1 && n <= 5 ? n : null;
    }
    return null;
  }

  private selectionTargets(): ArmyView[] {
    const engaged = ownEngaged(this.world);
    const selectedId = this.safeSelectedId();
    if (selectedId !== null) {
      const sel = engaged.find((a) => a.id === selectedId);
      if (sel) return [sel];
    }
    return engaged;
  }

  private cycleFormation(): void {
    for (const a of this.selectionTargets()) {
      const cur = this.initFormation(a.id);
      const next = FORMATIONS[(FORMATIONS.indexOf(cur) + 1) % FORMATIONS.length];
      this.formations.set(a.id, next);
      const army = this.world.military.armies.find((x) => x.id === a.id);
      if (army) army.formation = next;
    }
  }

  /** Cached formation, seeded from the army's stored value. */
  private initFormation(armyId: number): FormationKind {
    const existing = this.formations.get(armyId);
    if (existing) return existing;
    const f = this.world.military.armies.find((a) => a.id === armyId)?.formation ?? "line";
    this.formations.set(armyId, f);
    return f;
  }

  private assignGroup(n: number): void {
    const targets = this.selectionTargets();
    if (!targets.length) return;
    const set = this.groups.get(n) ?? new Set<number>();
    for (const a of targets) {
      for (const [other, otherSet] of this.groups) if (other !== n) otherSet.delete(a.id);
      set.add(a.id);
    }
    this.groups.set(n, set);
    this.renderGroupHud();
  }

  private focusGroup(n: number): void {
    const set = this.groups.get(n);
    if (!set || !set.size) return;
    const members = armiesOf(this.world).filter((a) => set.has(a.id) && a.engaged);
    if (!members.length) return;
    const mid = this.centroidOf(members);
    if (!mid) return;
    this.focusWorld = { x: mid.x - mid.y, y: (mid.x + mid.y) / 2 };
  }

  private groupOf(id: number): number | null {
    for (const [n, set] of this.groups) if (set.has(id)) return n;
    return null;
  }

  private renderToggles(): void {
    this.toggleBtn.textContent = `Tactical ${this.tacticalEnabled ? "ON" : "OFF"}`;
    this.toggleBtn.classList.toggle("on", this.tacticalEnabled);
    this.focusBtn.textContent = `Auto-focus ${this.focusEnabled ? "ON" : "OFF"}`;
    this.focusBtn.classList.toggle("on", this.focusEnabled);
  }

  private renderGroupHud(): void {
    const slots: string[] = [];
    for (let n = 1; n <= 5; n++) {
      const count = this.groups.get(n)?.size ?? 0;
      slots.push(
        `<button type="button" class="tactical-group" data-group="${n}" ${count ? "" : "disabled"}>` +
          `<span class="tactical-group-num">${n}</span>` +
          `<span class="tactical-group-count">${count || "—"}</span>` +
        `</button>`,
      );
    }
    this.groupHud.innerHTML = slots.join("");
  }

  private readonly onGroupClick = (e: Event): void => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>(".tactical-group");
    if (!btn || btn.disabled) return;
    const n = parseInt(btn.dataset.group ?? "", 10);
    if (n >= 1 && n <= 5) this.focusGroup(n);
  };
}