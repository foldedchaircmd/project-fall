import { populationLabel } from "../sim/admin";
import { fieldedMen, menOf } from "../sim/military";
import { MILITARY } from "../sim/units";
import { hireMercenaries, MERC_PRICE, MERC_TROOPS } from "../sim/gold";
/** Dock buttons, town card, national priority and short notices for the human player. */
import "./admin.css";
import { canSplit, cityCost, invest, mergeProvince, mergeTarget, splitProvince } from "../sim/admin";
import type { Focus } from "../sim/economy";
import { SCAFFOLD, TIERS } from "../sim/towns";
import { BUILDING_CATALOGUE, buildingCount, canStartConstruction, startConstruction } from "../sim/settlementBuildings";
import type { BuildingId } from "../sim/settlementBuildings";
import type { World } from "../sim/world";

const JOBS = [["farms", "Farming", "#d8b34a"], ["forestry", "Wood", "#5f8f4a"], ["mines", "Mining", "#9a9a9a"], ["industry", "Crafts", "#c4663c"], ["services", "Trade", "#5b8fc9"]] as const;
const PRIORITY: [Focus, string][] = [["balanced", "Balanced"], ["farms", "Food"], ["mines", "Mines"], ["industry", "Crafts"]];

export class AdminPanel {
  placing = false;
  private readonly card = document.createElement("section");
  private readonly notices = document.createElement("div");
  private selected: number | null = null;
  private more = false;
  private priority = false;
  private held = false;
  private readonly drawn = new Map<Element, string>();
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.card.id = "town-card";
    this.card.className = "ui";
    this.notices.id = "notices";
    document.body.append(this.card, this.notices);
    for (const root of [this.card, this.actions()]) {
      root.addEventListener("pointerdown", () => { this.held = true; });
      root.addEventListener("click", this.click);
    }
    this.card.addEventListener("input", (e) => {
      const p = this.world.admin.provinces[this.selectedProvince()];
      if (p) p.autonomy = Number((e.target as HTMLInputElement).value) / 100;
    });
    window.addEventListener("pointerup", this.release);
    window.addEventListener("pointercancel", this.release);
    this.update();
  }
  private actions = () => document.getElementById("dock-actions")!;
  private release = () => { this.held = false; };
  select(town: number | null): void { this.selected = town; this.more = false; this.update(); }
  selectedProvince(): number { return this.selected === null ? -1 : this.world.admin.settlements[this.selected].province; }

  private click = (e: Event): void => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    this.held = false;
    const { act, id } = b.dataset;
    if (act === "found") { this.placing = !this.placing; this.selected = null; }
    if (act === "priority") this.priority = !this.priority;
    if (act === "focus") { this.world.admin.countries[0].eco.focus = id as Focus; this.priority = false; }
    if (act === "merc") hireMercenaries(this.world, 0);
    if (act === "close") this.selected = null;
    if (act === "build" && this.selected !== null) {
      const error = startConstruction(this.world, this.selected, id as BuildingId);
      if (error) this.notice(error);
    }
    if (act === "more") this.more = !this.more;
    if (act === "invest") invest(this.world, 0, [Number(id)], 25);
    if (act === "split") splitProvince(this.world, 0, Number(id));
    if (act === "merge") mergeProvince(this.world, 0, Number(id));
    this.update();
  };

  private paint(el: Element, html: string): void {
    if (this.drawn.get(el) !== html) { this.drawn.set(el, html); el.innerHTML = html; }
  }

  private notice(text: string): void {
    const n = document.createElement("div");
    n.textContent = text;
    this.notices.append(n);
    while (this.notices.children.length > 3) this.notices.firstChild!.remove();
    setTimeout(() => n.remove(), 4500);
  }

  update(): void {
    const w = this.world, a = w.admin, state = a.countries[0], eco = state.eco;
    for (const text of a.notices.splice(0)) this.notice(text);
    const set = (id: string, text: string) => { const el = document.getElementById(id); if (el && el.textContent !== text) el.textContent = text; };
    const rents = state.capital === null ? 2 : 0.5;
    const wages = w.military.armies.reduce((n, x) => n + (x.country === 0 ? menOf(x.regiments) * MILITARY.pay : 0), 0);
    const net = state.income + rents - state.upkeep - wages;
    set("stat-gold", `${Math.floor(state.treasury)} ${net >= 0 ? "+" : ""}${net.toFixed(1)}/s`);
    const civilians = Math.round(a.provinces.reduce((n, p) => n + (p.country === 0 ? p.population : 0), 0) * MILITARY.peoplePerPop);
    const you = w.players[0], fielded = fieldedMen(w, 0), soldiers = Math.round(you.troops + you.committed) + fielded;
    set("stat-people", `${((civilians + soldiers) / 1000).toFixed(1)}k`);
    const tip = (id: string, text: string) => { const box = document.getElementById(id)?.closest<HTMLElement>(".stat"); if (box && box.title !== text) box.title = text; };
    tip("stat-gold", `Per second\nTax +${state.income.toFixed(1)}\n${state.capital === null ? "Settling stipend" : "Crown rents"} +${rents}\nUpkeep -${state.upkeep.toFixed(1)}\nArmy wages -${wages.toFixed(1)}\n\nSo far\n` + Object.entries(state.ledger ?? {}).map(([k, v]) => `${k}: ${v >= 0 ? "+" : ""}${Math.round(v)}`).join("\n"));
    tip("stat-people", `Civilians: ${civilians.toLocaleString("en-US")}\nSoldiers: ${soldiers.toLocaleString("en-US")}\nUp to ${MILITARY.serveShare * 100}% can be under arms`);
    tip("stat-troops", `Ready: ${Math.floor(you.troops)}\nAttacking: ${Math.floor(you.committed)}\nIn regiments and training: ${fielded}\nNew troops are drawn from civilians`);
    set("stat-food", eco.stock.food <= 0 ? "None left!" : eco.flow.food < 0 ? (eco.stock.food < 20 ? "Running low" : "Dropping") : "Plenty");
    if (this.held) return; // do not replace controls mid-click or mid-drag

    const founded = state.capital !== null;
    this.paint(this.actions(), `<button data-act="merc" ${this.world.admin.countries[0].treasury < MERC_PRICE ? "disabled" : ""}>Mercenaries: ${MERC_TROOPS} troops (${MERC_PRICE} gold)</button><button data-act="found" class="main">${this.placing ? "Cancel" : founded ? `Found town (${cityCost(w, 0)} gold)` : `Found capital (${Math.floor(this.world.admin.countries[0].treasury)}/${cityCost(this.world, 0)} gold)`}</button>`
      + `<button data-act="priority" aria-expanded="${this.priority}">Priority</button>`
      + (this.priority ? `<div class="popover">${PRIORITY.map(([id, label]) => `<button data-act="focus" data-id="${id}" aria-pressed="${eco.focus === id}">${label}</button>`).join("")}</div>` : ""));

    const s = this.selected === null ? undefined : a.settlements[this.selected];
    const p = s && s.country === 0 ? a.provinces[s.province] : undefined;
    this.card.hidden = !p;
    if (!s || !p) return;
    const town = a.towns[s.id];
    const share = a.settlements.filter((o) => o.province === p.id && o.country === 0).length || 1;
    const last = town?.buildings[town.buildings.length - 1];
    const building = last && w.tick - last.at < SCAFFOLD ? `Building a ${last.kind === "hall" ? "great hall" : last.kind}`
      : !town || town.buildings.length < town.target ? "Next building starting soon" : "Waiting for more people";
    const roads = a.roads.filter((r) => r && (r.from === s.id || r.to === s.id));
    const road = roads.some((r) => r!.finished && r!.open) ? "Road open: less is lost on the way" : roads.some((r) => r!.open) ? "Road being laid" : "No road yet";
    const jobs = p.eco?.jobs, total = jobs ? Object.values(jobs).reduce((n, x) => n + x, 0) || 1 : 1;
    const work = JOBS.filter(([k]) => jobs && jobs[k] > 0.05);
    const into = mergeTarget(w, p);
    const splits = a.settlements.filter((o) => o.province === p.id && canSplit(w, 0, o.id));
    const construction = town?.construction;
    const currentBuild = construction
      ? `${BUILDING_CATALOGUE.find((b) => b.id === construction.id)?.name ?? construction.id} — ${Math.floor(100 * (w.tick - construction.started) / Math.max(1, construction.finishes - construction.started))}%`
      : "No construction in progress";
    const buildings = town ? BUILDING_CATALOGUE.map((def) => {
      const count = buildingCount(w, s.id, def.id), blocked = canStartConstruction(w, s.id, def.id);
      const materials = `${def.cost.timber} timber, ${def.cost.iron} iron, ${def.cost.goods} goods`;
      const built = def.id === "walls" ? (town.walled ? "Built" : "") : count ? `Built: ${count}` : "";
      return `<article class="build-option" title="${def.effect} Needs ${Math.round(def.minPopulation * MILITARY.peoplePerPop).toLocaleString("en-US")} inhabitants, ${TIERS[def.minTier]}. Also costs ${materials}."><div><strong>${def.name}</strong><small${blocked ? ` class="blocked"` : ""}>${blocked ?? materials}${built ? ` (${built.toLowerCase()})` : ""}</small></div><button data-act="build" data-id="${def.id}" ${blocked ? "disabled" : ""} aria-label="Build ${def.name}">${def.cost.gold.toLocaleString()}g</button></article>`;
    }).join("") : "";
    this.paint(this.card, `<button data-act="close" class="close" aria-label="Close">×</button>
      <h3>${state.capital === s.id ? "★ " : ""}${s.name}</h3>
      <p class="sub">${state.capital === s.id ? "Capital " : ""}${TIERS[town?.tier ?? 0]}</p>
      <dl class="facts"><div><dt>Civilians</dt><dd>${populationLabel(s)}</dd></div><div><dt>Prosperity</dt><dd>${Math.round(s.prosperity ?? 0)}%</dd></div><div><dt>Gold / s</dt><dd>${((p.income * (1 - p.autonomy)) / share).toFixed(1)}</dd></div></dl>
      <div class="bar">${work.map(([k, , color]) => `<i style="background:${color};width:${(jobs![k] / total) * 100}%"></i>`).join("")}</div>
      <p class="legend">${work.map(([, label, color]) => `<span><i style="background:${color}"></i>${label}</span>`).join("")}</p>
      <p>${building}<br>${road}</p>
      <button data-act="invest" data-id="${p.id}" class="main" ${state.treasury < 25 ? "disabled" : ""}>Invest 25 gold</button>
      <button data-act="more" aria-expanded="${this.more}">More</button>
      ${this.more ? `<label>Province keeps ${Math.round(p.autonomy * 100)}%<input type="range" min="0" max="80" step="10" value="${Math.round(p.autonomy * 100)}"></label>
        ${splits.map((o) => `<button data-act="split" data-id="${o.id}" ${state.treasury < 40 ? "disabled" : ""}>Give ${o.name} its own province (40 gold)</button>`).join("")}
        ${into ? `<button data-act="merge" data-id="${p.id}">Join ${into.name}</button>` : ""}` : ""}
      <p class="build-current">${currentBuild}</p><h4>Construct buildings</h4><div class="build-catalogue">${buildings}</div>`);
  }

  dispose(): void {
    window.removeEventListener("pointerup", this.release);
    window.removeEventListener("pointercancel", this.release);
    this.card.remove();
    this.notices.remove();
  }
}
