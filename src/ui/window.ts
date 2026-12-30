/** The one side window: header, tabs, scrolling body and action bar shared by every panel. */
import "./tokens.css";
import { Nav, type ViewKind } from "./nav";

export interface Page { title: string; body: string; actions?: string }
type Act = (id: string, el: HTMLElement) => void;
const TABS: [ViewKind, string][] = [["town", "Town"], ["recruit", "Recruit"]];

export const button = (act: string, id: number | string, label: string, more = "") => `<button data-act="${act}" data-id="${id}" ${more}>${label}</button>`;
/** A button that follows a link to another page. */
export const link = (view: ViewKind, id: number, label: string, more = "") => button("go", id, label, `data-view="${view}" ${more}`);

export class SideWindow {
  readonly nav = new Nav();
  /** Escape goes here first, for popovers that sit above the window. */
  onEscape: () => boolean = () => false;
  private readonly el = document.createElement("section");
  private readonly pages = new Map<ViewKind, (id: number) => Page | null>();
  private readonly acts = new Map<string, Act>();
  private readonly listeners = new AbortController();
  private readonly drawn = new Map<Element, string>();
  private shown = "";
  private drawnAt = 0;
  private held = false;

  constructor() {
    this.el.id = "side-window";
    this.el.className = "ui win";
    this.el.hidden = true;
    this.el.innerHTML = `<header></header><nav></nav><div class="body"></div><footer></footer>`;
    document.body.append(this.el);
    const on = { signal: this.listeners.signal };
    this.listen(this.el);
    window.addEventListener("pointerup", () => { this.held = false; }, on);
    window.addEventListener("pointercancel", () => { this.held = false; }, on);
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || this.onEscape()) return;
      this.nav.back();
      this.update(true);
    }, on);
    this.on("back", () => this.nav.back());
    this.on("close", () => this.nav.close());
    this.on("go", (id, el) => this.nav.push(el.dataset.view as ViewKind, Number(id)));
    this.on("root", (id, el) => this.nav.open(el.dataset.view as ViewKind, Number(id)));
    this.on("tab", (id, el) => this.nav.swap(el.dataset.view as ViewKind, Number(id)));
  }

  /** True while a control is pressed, so nothing is redrawn under the pointer. */
  get busy(): boolean { return this.held; }
  provide(kind: ViewKind, page: (id: number) => Page | null): void { this.pages.set(kind, page); }
  on(act: string, run: Act): void { this.acts.set(act, run); }

  /** Route the buttons inside root (window, dock, alert) to their actions. */
  listen(root: HTMLElement): void {
    const signal = this.listeners.signal;
    root.addEventListener("pointerdown", () => { this.held = true; }, { signal });
    root.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-act]");
      if (!b) return;
      this.held = false;
      this.acts.get(b.dataset.act!)?.(b.dataset.id ?? "", b);
      this.update(true);
    }, { signal });
  }

  private paint(el: Element, html: string): void {
    if (this.drawn.get(el) === html) return;
    // Keep keyboard focus on the same control across a redraw.
    const f = document.activeElement as HTMLElement | null;
    const key = f && el.contains(f) && f.dataset.act ? `[data-act="${f.dataset.act}"][data-id="${f.dataset.id}"]` : "";
    this.drawn.set(el, html);
    el.innerHTML = html;
    if (key) el.querySelector<HTMLElement>(key)?.focus();
  }

  /** Called every frame; live figures redraw twice a second so rows stay put under the pointer. */
  update(now = false): void {
    if (this.held) return;
    const top = this.nav.top;
    if (!now && top && `${top.kind}:${top.id}` === this.shown && performance.now() - this.drawnAt < 500) {
      top.scroll = this.el.children[2].scrollTop;
      return;
    }
    this.drawnAt = performance.now();
    let page: Page | null = null;
    // Drop pages whose town, army or nation is gone.
    while (this.nav.top && !(page = this.pages.get(this.nav.top.kind)?.(this.nav.top.id) ?? null)) this.nav.back();
    const view = this.nav.top;
    this.el.hidden = !view;
    const [header, tabs, body, footer] = this.el.children as unknown as HTMLElement[];
    if (!view || !page) { this.shown = ""; return; }
    this.paint(header, `${this.nav.depth > 1 ? button("back", 0, "Back") : ""}<h3>${page.title}</h3>${button("close", 0, "×", `aria-label="Close"`)}`);
    this.paint(tabs, TABS.some(([k]) => k === view.kind) ? TABS.map(([k, label]) => button("tab", view.id, label, `data-view="${k}" aria-pressed="${k === view.kind}"`)).join("") : "");
    const key = `${view.kind}:${view.id}`, moved = key !== this.shown;
    this.paint(body, page.body);
    this.paint(footer, page.actions ?? "");
    if (moved) { this.shown = key; body.scrollTop = view.scroll ?? 0; }
    view.scroll = body.scrollTop;
  }

  dispose(): void {
    this.listeners.abort();
    this.el.remove();
  }
}
