import "./battle.css";
import type { World } from "../sim/world";
import { ownEngaged, rivalEngaged, type ArmyView } from "./armyAdapter";

export interface BattlePanelOptions {
  /** Returns true if the call transitioned from unpaused to paused. */
  requestPause: () => boolean;
  releasePause: () => void;
  withdraw?: (armyId: number) => void;
  reinforce?: (armyId: number) => boolean | number;
  roundLog?: (armyId: number) => string[] | undefined;
}

const STORAGE_KEY = "frontline.battleAutoPause";

function readAutoPause(): boolean {
  try { return window.localStorage.getItem(STORAGE_KEY) === "1"; }
  catch { return false; }
}

function isEditable(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return true;
  return t.isContentEditable;
}

function rowKey(army: ArmyView): string {
  return `${army.id}:${Math.round(army.men)}:${army.moralePct}:${army.ambushed ? 1 : 0}`;
}

export class BattlePanel {
  private readonly world: World;
  private readonly options: BattlePanelOptions;
  private readonly root: HTMLElement;
  private readonly list: HTMLDivElement;
  private readonly autoInput: HTMLInputElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly reinforceButton: HTMLButtonElement;
  private readonly reinforceLabel: HTMLSpanElement;
  private readonly reopenPill: HTMLButtonElement;

  private open = false;
  private wasEngaged = false;
  private didWePause = false;
  private signature = "";
  private autoPause = readAutoPause();
  private disposed = false;
  private selectedArmyId: number | null = null;
  private readonly logExpanded = new Set<number>();

  constructor(world: World, options: BattlePanelOptions) {
    this.world = world;
    this.options = options;
    this.root = document.createElement("section");
    this.root.className = "battle-panel";
    this.root.setAttribute("aria-label", "Battle report");
    this.root.innerHTML = `
      <header class="battle-head">
        <div>
          <div class="battle-kicker">Engagement</div>
          <div class="battle-title">Battle joined</div>
        </div>
        <label class="battle-auto">
          <input type="checkbox" />
          <span>Auto-pause</span>
        </label>
      </header>
      <div class="battle-list"></div>
      <footer class="battle-foot">
        <button type="button" class="battle-resume">Resume</button>
        <button type="button" class="battle-reinforce">
          <span class="battle-reinforce-label">Commit reserves</span>
        </button>
        <span class="battle-hint">P pauses at any time</span>
      </footer>
    `;
    const list = this.root.querySelector<HTMLDivElement>(".battle-list");
    const auto = this.root.querySelector<HTMLInputElement>(".battle-auto input");
    const resume = this.root.querySelector<HTMLButtonElement>(".battle-resume");
    const reinforce = this.root.querySelector<HTMLButtonElement>(".battle-reinforce");
    const reinforceLabel = this.root.querySelector<HTMLSpanElement>(".battle-reinforce-label");
    if (!list || !auto || !resume || !reinforce || !reinforceLabel) {
      throw new Error("Battle panel markup incomplete.");
    }
    this.list = list;
    this.autoInput = auto;
    this.resumeButton = resume;
    this.reinforceButton = reinforce;
    reinforce.hidden = !options.reinforce; // replacements only happen at a friendly town
    this.reinforceLabel = reinforceLabel;
    this.autoInput.checked = this.autoPause;
    this.autoInput.addEventListener("change", this.onAutoChange);
    this.resumeButton.addEventListener("click", this.onResume);
    this.reinforceButton.addEventListener("click", this.onReinforce);
    document.body.appendChild(this.root);

    this.reopenPill = document.createElement("button");
    this.reopenPill.type = "button";
    this.reopenPill.className = "battle-reopen-pill";
    this.reopenPill.hidden = true;
    this.reopenPill.addEventListener("click", () => this.toggle());
    document.body.appendChild(this.reopenPill);

    window.addEventListener("keydown", this.onKeyDown);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== "b" && e.key !== "B") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditable(e.target)) return;
    e.preventDefault();
    this.toggle();
  };

  private readonly onAutoChange = (): void => {
    this.autoPause = this.autoInput.checked;
    try { window.localStorage.setItem(STORAGE_KEY, this.autoPause ? "1" : "0"); }
    catch { /* ignore */ }
  };

  private readonly onResume = (): void => {
    this.closePanel(true);
  };

  private readonly onReinforce = (): void => {
    if (!this.options.reinforce) return;
    const target = this.selectedArmyId ?? ownEngaged(this.world)[0]?.id ?? null;
    if (target === null) return;
    this.options.reinforce(target);
  };

  toggle(): void {
    if (this.open) {
      this.closePanel(true);
    } else if (ownEngaged(this.world).length > 0) {
      this.openPanel();
    }
  }

  private openPanel(): void {
    if (this.open) return;
    this.open = true;
    this.didWePause = this.options.requestPause();
    this.signature = "";
    this.root.classList.add("open");
    document.body.classList.add("battle-open");
  }

  private closePanel(releaseOwnPause: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.signature = "";
    this.root.classList.remove("open");
    document.body.classList.remove("battle-open");
    if (releaseOwnPause && this.didWePause) {
      this.options.releasePause();
    }
    this.didWePause = false;
  }

  dismiss(): void {
    this.closePanel(false);
  }

  update(): void {
    if (this.disposed) return;
    const mine = ownEngaged(this.world);
    const rivals = rivalEngaged(this.world);
    const engaged = mine.length > 0;

    if (engaged && !this.wasEngaged && !this.open && this.autoPause) this.openPanel();
    if (!engaged && this.open) this.closePanel(true);
    this.wasEngaged = engaged;

    if (this.selectedArmyId !== null && !mine.some((a) => a.id === this.selectedArmyId)) {
      this.selectedArmyId = null;
    }

    const showPill = !this.open && mine.length > 0;
    this.reopenPill.hidden = !showPill;
    if (showPill) {
      this.reopenPill.textContent = `Battles (${mine.length})`;
    }

    const pool = Math.max(0, Math.floor(this.world.players[0]?.troops ?? 0));
    const canReinforce = Boolean(this.options.reinforce) && mine.length > 0 && pool > 0;
    this.reinforceButton.disabled = !canReinforce;
    this.reinforceButton.title = !this.options.reinforce
      ? "Reinforcement wiring pending sim support."
      : pool <= 0
        ? "No reserves in the pool."
        : "Move men from the pool into the selected engaged army.";
    this.reinforceLabel.textContent = this.options.reinforce
      ? `Commit reserves (${pool.toLocaleString()} in pool)`
      : "Commit reserves";

    if (this.open) this.render(mine, rivals);
  }

  private render(mine: ArmyView[], rivals: ArmyView[]): void {
    const signature = `${mine.map(rowKey).join(";")}|${rivals.map(rowKey).join(";")}|${this.selectedArmyId ?? ""}|${[...this.logExpanded].sort().join(",")}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.list.replaceChildren();

    this.list.appendChild(this.groupTitle("Your engaged armies"));
    for (const army of mine) this.list.appendChild(this.ownRow(army));

    if (rivals.length) {
      this.list.appendChild(this.groupTitle("Rival forces in contact"));
      for (const army of rivals.slice(0, 8)) this.list.appendChild(this.rivalRow(army));
      if (rivals.length > 8) {
        const more = document.createElement("div");
        more.className = "battle-more";
        more.textContent = `+${rivals.length - 8} more rival regiments engaged`;
        this.list.appendChild(more);
      }
    }
  }

  private groupTitle(text: string): HTMLDivElement {
    const el = document.createElement("div");
    el.className = "battle-group-title";
    el.textContent = text;
    return el;
  }

  private ownRow(army: ArmyView): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "battle-entry";

    const row = document.createElement("div");
    row.className = "battle-row" + (this.selectedArmyId === army.id ? " selected" : "");
    row.addEventListener("click", () => {
      this.selectedArmyId = this.selectedArmyId === army.id ? null : army.id;
      this.signature = "";
      this.update();
    });

    const left = document.createElement("div");
    const name = document.createElement("div");
    name.className = "battle-name";
    name.textContent = army.name;
    const meta = document.createElement("div");
    meta.className = "battle-meta";
    const parts = [
      `${Math.max(0, Math.round(army.men)).toLocaleString()} men`,
      `morale ${army.moralePct}%`,
    ];
    if (army.experience > 0) parts.push(`exp ${Math.round(army.experience)}`);
    if (army.ambushed) parts.push("ambushed");
    meta.textContent = parts.join(" · ");
    left.append(name, meta);
    row.appendChild(left);

    const actions = document.createElement("div");
    actions.className = "battle-actions";

    if (this.options.roundLog) {
      const lines = this.options.roundLog(army.id);
      if (lines && lines.length) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "battle-action battle-log-toggle";
        toggle.textContent = this.logExpanded.has(army.id) ? "Hide log" : "Log";
        toggle.addEventListener("click", (e) => {
          e.stopPropagation();
          if (this.logExpanded.has(army.id)) this.logExpanded.delete(army.id);
          else this.logExpanded.add(army.id);
          this.signature = "";
          this.update();
        });
        actions.appendChild(toggle);
      }
    }

    const withdraw = document.createElement("button");
    withdraw.type = "button";
    withdraw.className = "battle-action";
    withdraw.textContent = "Withdraw";
    withdraw.disabled = !this.options.withdraw;
    withdraw.title = this.options.withdraw ? "Break contact and march away." : "Withdraw wiring pending sim support.";
    withdraw.addEventListener("click", (e) => {
      e.stopPropagation();
      this.options.withdraw?.(army.id);
    });
    actions.appendChild(withdraw);

    row.appendChild(actions);
    wrap.appendChild(row);

    if (this.options.roundLog && this.logExpanded.has(army.id)) {
      const lines = this.options.roundLog(army.id) ?? [];
      if (lines.length) {
        const log = document.createElement("div");
        log.className = "battle-log";
        for (const line of lines.slice(-10)) {
          const el = document.createElement("div");
          el.textContent = line;
          log.appendChild(el);
        }
        wrap.appendChild(log);
      }
    }
    return wrap;
  }

  private rivalRow(army: ArmyView): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "battle-row rival";
    const left = document.createElement("div");
    const name = document.createElement("div");
    name.className = "battle-name";
    name.textContent = this.world.players[army.owner]?.name ?? `Nation ${army.owner}`;
    const meta = document.createElement("div");
    meta.className = "battle-meta";
    const parts = [
      `${Math.max(0, Math.round(army.men)).toLocaleString()} men`,
      `morale ${army.moralePct}%`,
    ];
    if (army.ambushed) parts.push("ambushed");
    meta.textContent = parts.join(" · ");
    left.append(name, meta);
    row.appendChild(left);
    const tag = document.createElement("span");
    tag.className = "battle-tag";
    tag.textContent = "rival";
    row.appendChild(tag);
    return row;
  }

  getSelectedArmyId(): number | null {
    return this.selectedArmyId;
  }
  isOpen(): boolean {
    return this.open;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("keydown", this.onKeyDown);
    this.autoInput.removeEventListener("change", this.onAutoChange);
    this.resumeButton.removeEventListener("click", this.onResume);
    this.reinforceButton.removeEventListener("click", this.onReinforce);
    this.root.remove();
    this.reopenPill.remove();
    document.body.classList.remove("battle-open");
  }
}