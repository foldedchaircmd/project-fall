/** Which page the side window shows, and how Back steps out of it. No DOM, so it can be tested. */
export type ViewKind = "town" | "recruit" | "army" | "armies" | "stack" | "diplomacy" | "nation";
export interface View { kind: ViewKind; id: number; scroll?: number }

const same = (a: View | undefined, b: View) => a?.kind === b.kind && a.id === b.id;

export class Nav {
  private stack: View[] = [];
  get top(): View | undefined { return this.stack[this.stack.length - 1]; }
  get depth(): number { return this.stack.length; }
  /** Start again from the map or the dock. */
  open(kind: ViewKind, id = 0): void { this.stack = [{ kind, id }]; }
  /** Follow a link: Back returns to the page it was on. */
  push(kind: ViewKind, id = 0): void {
    const at = this.stack.findIndex((v) => same(v, { kind, id }));
    if (at >= 0) this.stack.length = at + 1; // already on the way here: step back, do not loop
    else this.stack.push({ kind, id });
  }
  /** Change tab: same place in the history. */
  swap(kind: ViewKind, id = 0): void { this.stack[Math.max(0, this.stack.length - 1)] = { kind, id }; }
  back(): void { this.stack.pop(); }
  close(): void { this.stack = []; }
  has(...kinds: ViewKind[]): View | undefined { return [...this.stack].reverse().find((v) => kinds.includes(v.kind)); }
}
