/** The choice offered when your army takes a town, and the region/siege lines on town pages. */
import { decide, lootValue, OUTCOMES, siegeSeconds, type Outcome } from "../sim/conquest";
import { menOf } from "../sim/military";
import { regionInfo, regionOfTile } from "../sim/regions";
import type { World } from "../sim/world";

export function regionText(w: World, tile: number): string {
  const r = regionInfo(w, regionOfTile(w, tile));
  const holder = r.holder < 0 ? "no one" : r.holder === 0 ? "you" : w.players[r.holder].name;
  return `${r.name}: held by ${holder}${r.contested ? " (contested)" : ""}. Towns: ${r.towns.map((t) => `${t.name} (${t.country === 0 ? "you" : w.players[t.country]?.name ?? "none"})`).join(", ")}`;
}

export function besiegerText(w: World, town: number): string {
  const a = w.military.armies.find((x) => x.siege?.town === town);
  if (!a) return "";
  const defended = menOf(w.military.garrisons[town] ?? []) > 0;
  return `<br><span class="war">Under assault by ${w.players[a.country].name}: ${defended ? "the garrison is fighting" : `${a.siege!.held}/${siegeSeconds(w, town)}s`}</span>`;
}

export class Occupation {
  private readonly el = document.createElement("div");
  private readonly world: World;
  private shown = -1;

  constructor(world: World) {
    this.world = world;
    this.el.className = "ui win";
    this.el.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,92vw);padding:14px;z-index:60;display:none;flex-direction:column;gap:8px";
    this.el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-outcome]");
      if (b) { decide(world, b.dataset.outcome as Outcome); this.shown = -1; this.update(); }
    });
    document.body.append(this.el);
  }

  /** True while a decision is waiting; the match holds still. */
  update(): boolean {
    const p = this.world.military.pending[0];
    if (!p) { this.el.style.display = "none"; this.shown = -1; return false; }
    if (this.shown !== p.town) {
      this.shown = p.town;
      this.el.style.display = "flex";
      this.el.innerHTML = `<h3>${this.world.admin.settlements[p.town].name} has fallen</h3><p>Plunder available: about ${lootValue(this.world, p.town)} gold.</p>`
        + OUTCOMES.map(([id, label, text]) => `<button data-outcome="${id}"><strong>${label}</strong><br><small>${text}</small></button>`).join("");
    }
    return true;
  }

  dispose(): void { this.el.remove(); }
}
