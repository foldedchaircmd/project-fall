/** The draggable, closable tactical window. Map chevrons and group logic stay in tactical.ts. */
const LS_POS = "frontline.tacticalHud.pos";
const LS_OPEN = "frontline.tacticalHud.open";

function read(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
  try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
}

export class TacticalHud {
  readonly root = document.createElement("div");
  private readonly pill = document.createElement("button");
  private grab: { dx: number; dy: number } | null = null;
  private pos: { x: number; y: number } | null = null;

  private open = true;
  private fighting = false;

  constructor() {
    this.root.className = "tactical-hud";
    this.root.innerHTML = `
      <div class="tactical-head">
        <span>⚔ Tactical</span>
        <button type="button" class="tactical-close" aria-label="Hide tactical window">×</button>
      </div>
      <div class="tactical-row">
        <span class="tactical-status">No engagement in progress</span>
        <div class="tactical-toggles">
          <button type="button" class="tactical-toggle" data-kind="tactical"></button>
          <button type="button" class="tactical-toggle" data-kind="focus"></button>
        </div>
      </div>
      <div class="tactical-groups" title="Ctrl+1..5 to assign, 1..5 to focus."></div>
    `;
    this.pill.type = "button";
    this.pill.className = "tactical-pill";
    this.pill.textContent = "⚔ Tactical";
    this.pill.addEventListener("click", () => this.setOpen(true));
    document.body.append(this.root, this.pill);

    const head = this.root.querySelector<HTMLDivElement>(".tactical-head")!;
    const close = this.root.querySelector<HTMLButtonElement>(".tactical-close")!;
    close.addEventListener("click", () => this.setOpen(false));
    head.addEventListener("pointerdown", (e) => {
      if (e.target === close) return;
      const box = this.root.getBoundingClientRect();
      this.grab = { dx: e.clientX - box.left, dy: e.clientY - box.top };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener("pointermove", (e) => {
      if (this.grab) this.place(e.clientX - this.grab.dx, e.clientY - this.grab.dy);
    });
    const drop = (): void => {
      if (this.grab && this.pos) write(LS_POS, JSON.stringify(this.pos));
      this.grab = null;
    };
    head.addEventListener("pointerup", drop);
    head.addEventListener("pointercancel", drop);
    window.addEventListener("resize", this.onResize);

    this.setOpen(read(LS_OPEN) !== "0");
    try {
      const saved = JSON.parse(read(LS_POS) ?? "null");
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) this.place(saved.x, saved.y);
    } catch { /* bad saved value: keep the stylesheet position */ }
  }

  dispose(): void {
    window.removeEventListener("resize", this.onResize);
    this.root.remove();
    this.pill.remove();
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.sync();
    write(LS_OPEN, open ? "1" : "0");
    if (open) this.onResize();
  }

  /** The window and its reopen pill are only on screen during a fight; closing it still sticks. */
  setFighting(fighting: boolean): void {
    if (fighting === this.fighting) return;
    this.fighting = fighting;
    this.sync();
    if (fighting) this.onResize();
  }

  private sync(): void {
    this.root.hidden = !(this.open && this.fighting);
    this.pill.hidden = this.open || !this.fighting;
  }

  /** Keeps the header reachable whatever the screen size. */
  private place(x: number, y: number): void {
    const width = this.root.offsetWidth || 340;
    this.pos = {
      x: Math.max(0, Math.min(window.innerWidth - width, x)),
      y: Math.max(0, Math.min(window.innerHeight - 40, y)),
    };
    Object.assign(this.root.style, { left: `${this.pos.x}px`, top: `${this.pos.y}px`, right: "auto" });
  }

  private readonly onResize = (): void => { if (this.pos) this.place(this.pos.x, this.pos.y); };
}
