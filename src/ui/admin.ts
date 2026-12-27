/** Administration panel for the human player. */
import "./admin.css";
import { nationalEconomy, provinceEconomy } from "./economy";
import type { Focus } from "../sim/economy";
import { canSplit, cityCost, focusOf, invest, levelCost, mergeProvince, mergeTarget, provinceTiles, splitProvince } from "../sim/admin";
import type { World } from "../sim/world";

export class AdminPanel {
  placing = false;
  private readonly root = document.createElement("section");
  private selected: number | null = null;
  private held = false;
  private drawn = "";
  private open = window.innerWidth > 700;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.root.id = "admin-panel";
    document.body.appendChild(this.root);
    this.root.addEventListener("pointerdown", () => { this.held = true; });
    window.addEventListener("pointerup", this.release);
    window.addEventListener("pointercancel", this.release);
    this.root.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      this.held = false;
      const { act, id } = b.dataset;
      const provinces = this.world.admin.provinces;
      if (act === "toggle") this.open = !this.open;
      if (act === "found") this.placing = !this.placing;
      if (act === "select") this.selected = Number(id);
      if (act === "invest") invest(this.world, 0, [Number(id)], 25);
      if (act === "region") invest(this.world, 0, provinces.filter((p) => p.country === 0 && p.region === Number(id)).map((p) => p.id), 50);
      if (act === "split") splitProvince(this.world, 0, Number(id));
      if (act === "merge") mergeProvince(this.world, 0, Number(id));
      if (act === "focus") this.world.admin.countries[0].eco.focus = id as Focus;
      this.update();
    });
    this.root.addEventListener("input", (e) => {
      if (this.selected !== null) this.world.admin.provinces[this.selected].autonomy = Number((e.target as HTMLInputElement).value) / 100;
    });
    this.update();
  }
  private release = () => { this.held = false; };

  update(): void {
    if (this.held) return; // do not replace controls mid-click or mid-drag
    const w = this.world, a = w.admin, state = a.countries[0];
    const own = a.provinces.filter((p) => p.country === 0).sort((p, q) => p.region - q.region || p.id - q.id);
    const capital = state.capital === null ? null : a.settlements[state.capital];
    const p = own.find((x) => x.id === this.selected) ?? own[0];
    this.selected = p?.id ?? null;
    let region = -1;
    const list = own.map((x) => {
      const head = x.region === region ? "" : `<h4>${x.region === 0 ? "Capital Region" : `Region ${x.region + 1}`}<button data-act="region" data-id="${(region = x.region)}" ${state.treasury < 50 ? "disabled" : ""}>Invest 50</button></h4>`;
      return `${head}<button class="row" data-act="select" data-id="${x.id}" aria-pressed="${x === p}">${x.name}<span>level ${x.development}</span></button>`;
    }).join("");
    const towns = p ? a.settlements.filter((s) => s.province === p.id && s.country === 0).map((s) => s.name + (s === capital ? " (capital)" : "")).join(", ") : "";
    const splits = p ? a.settlements.filter((s) => s.province === p.id && canSplit(w, 0, s.id)).map((s) => `<button data-act="split" data-id="${s.id}" ${state.treasury < 40 ? "disabled" : ""}>Give ${s.name} its own province (40)</button>`).join("") : "";
    const into = p ? mergeTarget(w, p) : undefined;
    const reorganise = splits + (into ? `<button data-act="merge" data-id="${p!.id}">Merge into ${into.name}</button>` : "");
    const html = `<button class="title" data-act="toggle" aria-expanded="${this.open}">Administration ${this.open ? "▾" : "▸"}</button>` + (!this.open ? "" : `
      <p>Treasury <b>${Math.floor(state.treasury)}</b> (${(state.income - state.upkeep >= 0 ? "+" : "") + (state.income - state.upkeep).toFixed(1)}/s)<br>Tax ${state.income.toFixed(1)}, upkeep ${state.upkeep.toFixed(1)}<br>${state.unorganised >= 1 ? `Unorganised land ${Math.round(state.unorganised * w.grid.unit).toLocaleString("en")} tiles<br>` : ""}Capital <b>${capital?.name ?? "none"}</b></p>
      <button data-act="found" class="found">${this.placing ? "Cancel: click your land to place" : capital ? `Found city (${cityCost(w, 0)})` : "Establish capital"}</button>
      ${nationalEconomy(state.eco, p?.eco)}
      ${list}
      ${p ? `<dl><dt>Settlements</dt><dd>${towns}</dd><dt>Land</dt><dd>${provinceTiles(w, p).toLocaleString("en")} tiles, ${focusOf(p)}</dd>
        <dt>Population</dt><dd>${Math.round(p.population)}k of ${Math.round(p.capacity)}k</dd><dt>Output</dt><dd>${p.income.toFixed(1)}/s, upkeep ${p.upkeep.toFixed(1)}/s</dd><dt>Development</dt><dd>level ${p.development}, ${Math.floor((p.progress / levelCost(p)) * 100)}% to next</dd>
        <dt>Local funds</dt><dd>${Math.floor(p.funds)}</dd><dt>Troop capacity</dt><dd>+${(Math.round(p.population) * 50).toLocaleString("en")}</dd></dl>
        ${p.eco ? provinceEconomy(p.eco) : ""}
        <label>Autonomy: ${Math.round(p.autonomy * 100)}% of output stays local<input type="range" min="0" max="80" step="10" value="${Math.round(p.autonomy * 100)}"></label>
        <button data-act="invest" data-id="${p.id}" ${state.treasury < 25 ? "disabled" : ""}>Invest 25 in province</button>${reorganise}` : ""}`);
    if (html !== this.drawn) this.root.innerHTML = this.drawn = html;
  }

  dispose(): void {
    window.removeEventListener("pointerup", this.release);
    window.removeEventListener("pointercancel", this.release);
    this.root.remove();
  }
}
