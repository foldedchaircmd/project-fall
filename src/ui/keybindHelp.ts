import "./keybindHelp.css";

const KEYS: Array<{ key: string; label: string }> = [
  { key: "WASD / Arrows", label: "Move camera" },
  { key: "Mouse drag", label: "Pan camera" },
  { key: "Wheel", label: "Zoom around cursor" },
  { key: "Left click", label: "Select tile, town or army" },
  { key: "Right click nation", label: "Open diplomacy" },
  { key: "F", label: "Cycle formation (selected or all engaged)" },
  { key: "Ctrl+1..5", label: "Assign control group" },
  { key: "1..5", label: "Focus control group" },
  { key: "P", label: "Pause / resume match" },
  { key: "B", label: "Open / close battle report" },
  { key: "?", label: "Toggle this panel" },
  { key: "Escape", label: "Close panel / cancel placement" },
];

export class KeybindHelp {
  private readonly root: HTMLDivElement;
  private open = false;
  private disposed = false;

  constructor() {
    this.root = document.createElement("div");
    this.root.className = "keybind-help";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-label", "Keybinds");
    const rows = KEYS.map((k) =>
      `<div class="keybind-row"><kbd class="keybind-key">${k.key}</kbd><span class="keybind-label">${k.label}</span></div>`,
    ).join("");
    this.root.innerHTML = `
      <div class="keybind-card">
        <header class="keybind-head">
          <span>Controls</span>
          <button type="button" class="keybind-close" aria-label="Close">×</button>
        </header>
        <div class="keybind-body">${rows}</div>
      </div>
    `;
    document.body.appendChild(this.root);
    const close = this.root.querySelector<HTMLButtonElement>(".keybind-close");
    close?.addEventListener("click", () => this.hide());
    this.root.addEventListener("click", (e) => {
      if (e.target === this.root) this.hide();
    });
    window.addEventListener("keydown", this.onKey);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "?" || (e.shiftKey && e.key === "/")) {
      e.preventDefault();
      this.toggle();
    } else if (e.key === "Escape" && this.open) {
      e.preventDefault();
      this.hide();
    }
  };

  toggle(): void { this.open ? this.hide() : this.show(); }
  show(): void { this.open = true; this.root.classList.add("open"); }
  hide(): void { this.open = false; this.root.classList.remove("open"); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("keydown", this.onKey);
    this.root.remove();
  }
}