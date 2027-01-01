import { populationLabel } from "../sim/admin";
import { fieldedMen, menOf } from "../sim/military";
import { MILITARY } from "../sim/units";
import { TUNING } from "../sim/tuning";
import { besiegerText, regionText } from "./occupation";
import { hireMercenaries, MERC_PRICE, MERC_TROOPS } from "../sim/gold";
/** Dock buttons, town page, national priority and short notices for the human player. */
import "./admin.css";
import { button, type Page, type SideWindow } from "./window";
import { warsOf } from "../sim/war";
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
  private readonly notices = document.createElement("div");
  private more: number | null = null;
  private priority = false;
  private readonly drawn = new Map<Element, string>();
  private readonly world: World;
  private readonly side: SideWindow;

  constructor(world: World, side: SideWindow) {
    this.world = world;
    this.side = side;
    this.notices.id = "notices";
    document.body.append(this.notices);
    side.listen(this.actions());
    side.provide("town", (id) => this.townPage(id));
    side.onEscape = () => {
      if (!this.priority) return false;
      this.priority = false;
      this.update();
      return true;
    };
    document.getElementById("side-window")!.addEventListener("input", (e) => {
      const p = this.world.admin.provinces[this.selectedProvince()];
      if (p) p.autonomy = Number((e.target as HTMLInputElement).value) / 100;
    });
    const town = () => side.nav.has("town", "recruit")?.id;
    side.on("found", () => { this.placing = !this.placing; side.nav.close(); });
    side.on("priority", () => { this.priority = !this.priority; });
    side.on("focus", (id) => { world.admin.countries[0].eco.focus = id as Focus; this.priority = false; });
    side.on("merc", () => hireMercenaries(world, 0));
    side.on("build", (id) => {
      const t = town(), error = t === undefined ? null : startConstruction(world, t, id as BuildingId);
      if (error) this.notice(error);
    });
    side.on("more", (id) => { this.more = this.more === Number(id) ? null : Number(id); });
    side.on("invest", (id) => invest(world, 0, [Number(id)], 25));
    side.on("split", (id) => splitProvince(world, 0, Number(id)));
    side.on("merge", (id) => mergeProvince(world, 0, Number(id)));
    this.update();
  }
  private actions = () => document.getElementById("dock-actions")!;
  selectedProvince(): number {
    const view = this.side.nav.has("town", "recruit");
    return view ? this.world.admin.settlements[view.id]?.province ?? -1 : -1;
  }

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
    const rents = state.capital === null ? 2 : TUNING.crownRents;
    const wages = w.military.armies.reduce((n, x) => n + (x.country === 0 ? menOf(x.regiments) * MILITARY.pay : 0), 0);
    const net = state.income + rents - state.upkeep - wages;
    set("stat-gold", `${Math.floor(state.treasury)} ${net >= 0 ? "+" : ""}${net.toFixed(1)}/s`);
    const civilians = Math.round(a.provinces.reduce((n, p) => n + (p.country === 0 ? p.population : 0), 0) * MILITARY.peoplePerPop);
    const you = w.players[0], fielded = fieldedMen(w, 0), soldiers = Math.round(you.troops + you.committed) + fielded;
    set("stat-people", `${((civilians + soldiers) / 1000).toFixed(1)}k`);
    const tip = (id: string, text: string) => { const box = document.getElementById(id)?.closest<HTMLElement>(".stat"); if (box && box.title !== text) box.title = text; };
    tip("stat-gold", `Per second\nTax +${state.income.toFixed(1)}\n${state.capital === null ? "Settling stipend" : "Crown rents"} +${rents}\nUpkeep -${state.upkeep.toFixed(1)}\nArmy wages -${wages.toFixed(1)}\n\nSo far\n` + Object.entries(state.ledger ?? {}).map(([k, v]) => `${k}: ${v >= 0 ? "+" : ""}${Math.round(v)}`).join("\n"));
    tip("stat-people", `Civilians: ${civilians.toLocaleString("en-US")}\nSoldiers: ${soldiers.toLocaleString("en-US")}\nUp to ${MILITARY.serveShare * 100}% can be under arms`);
    tip("stat-troops", `Ready: ${Math.floor(you.troops)}\nAttacking: ${Math.floor(you.committed)}\nIn regiments and training: ${fielded}\nSettlers and recruits are drawn from civilians`);
    set("stat-food", eco.stock.food <= 0 ? "None left!" : eco.flow.food < 0 ? (eco.stock.food < 20 ? "Running low" : "Dropping") : "Plenty");
    if (this.side.busy) return; // do not replace controls mid-click or mid-drag

    const founded = state.capital !== null;
    const wars = warsOf(w, 0).length, offers = w.offers.length;
    const armies = w.military.armies.filter((x) => x.country === 0).length;
    this.paint(this.actions(), `<button data-act="merc" ${this.world.admin.countries[0].treasury < MERC_PRICE ? "disabled" : ""}>Sponsor colonists: ${MERC_TROOPS} settlers (${MERC_PRICE} gold)</button><button data-act="found" class="main">${this.placing ? "Cancel" : founded ? `Found town (${cityCost(w, 0)} gold)` : `Found capital (${Math.floor(this.world.admin.countries[0].treasury)}/${cityCost(this.world, 0)} gold)`}</button>`
      + `<button data-act="priority" aria-expanded="${this.priority}">Priority</button>`
      + button("root", 0, `Diplomacy${wars ? ` ⚔${wars}` : ""}${offers ? ` (${offers} ${offers === 1 ? "offer" : "offers"})` : ""}`, `data-view="diplomacy"`)
      + (armies ? button("root", 0, `⚑ Armies (${armies})`, `data-view="armies"`) : "")
      + (this.priority ? `<div class="popover">${PRIORITY.map(([id, label]) => `<button data-act="focus" data-id="${id}" aria-pressed="${eco.focus === id}">${label}</button>`).join("")}</div>` : ""));

  }

  private townPage(id: number): Page | null {
    const w = this.world, a = w.admin, state = a.countries[0];
    const s = a.settlements[id];
    if (!s || s.razed || s.country < 0) return null;
    if (s.country !== 0) return this.foreignTown(id);
    const p = a.provinces[s.province];
    if (!p) return null;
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
      return `<div class="row" title="${def.effect} Needs ${Math.round(def.minPopulation * MILITARY.peoplePerPop).toLocaleString("en-US")} inhabitants, ${TIERS[def.minTier]}. Also costs ${materials}."><span><strong>${def.name}</strong><small${blocked ? ` class="blocked"` : ""}>${blocked ?? materials}${built ? ` (${built.toLowerCase()})` : ""}</small></span><button data-act="build" data-id="${def.id}" ${blocked ? "disabled" : ""} aria-label="Build ${def.name}">${def.cost.gold.toLocaleString()}g</button></div>`;
    }).join("") : "";
    const open = this.more === s.id;
    return {
      title: `${state.capital === s.id ? "★ " : ""}${s.name}`,
      body: `<p class="muted">${state.capital === s.id ? "Capital " : ""}${TIERS[town?.tier ?? 0]}${(s.unrestUntil ?? 0) > w.tick ? ` · unrest ${Math.ceil((s.unrestUntil! - w.tick) / 10)}s` : ""}</p>
      <p>${regionText(w, s.tile)}${besiegerText(w, s.id)}</p>
      <dl class="facts"><div><dt>Civilians</dt><dd>${populationLabel(s)}</dd></div><div><dt>Prosperity</dt><dd>${Math.round(s.prosperity ?? 0)}%</dd></div><div><dt>Gold / s</dt><dd>${((p.income * (1 - p.autonomy)) / share).toFixed(1)}</dd></div></dl>
      <div class="jobs">${work.map(([k, , color]) => `<i style="background:${color};width:${(jobs![k] / total) * 100}%"></i>`).join("")}</div>
      <p class="legend">${work.map(([, label, color]) => `<span><i class="swatch-s" style="background:${color}"></i>${label}</span>`).join("")}</p>
      <p>${building}<br>${road}</p>
      ${open ? `<label>Province keeps ${Math.round(p.autonomy * 100)}%<input type="range" min="0" max="80" step="10" value="${Math.round(p.autonomy * 100)}"></label>
        <div class="choices">${splits.map((o) => button("split", o.id, `Give ${o.name} its own province (40 gold)`, state.treasury < 40 ? "disabled" : "")).join("")}
        ${into ? button("merge", p.id, `Join ${into.name}`) : ""}</div>` : ""}
      <p class="build-current">${currentBuild}</p><h4>Construct buildings</h4><div>${buildings}</div>`,
      actions: button("more", s.id, "More", `aria-expanded="${open}"`) + button("invest", p.id, "Invest 25 gold", `class="main" ${state.treasury < 25 ? "disabled" : ""}`),
    };
  }

  /** What can be seen of another nation's town. */
  private foreignTown(id: number): Page {
    const w = this.world, s = w.admin.settlements[id], town = w.admin.towns[id], garrison = w.military.garrisons[id] ?? [];
    return {
      title: s.name,
      body: `<p class="muted">${w.players[s.country].name} · ${TIERS[town?.tier ?? 0]}${town?.walled ? " · walled" : ""}</p>
        <dl class="facts"><div><dt>Civilians</dt><dd>${populationLabel(s)}</dd></div><div><dt>Garrison</dt><dd>${menOf(garrison).toLocaleString("en-US")}</dd></div></dl>
        <p>${regionText(w, s.tile)}${besiegerText(w, id)}</p>
        <p class="muted">Declare war, then march an army here to take it.</p>`,
    };
  }

  dispose(): void {
    this.notices.remove();
  }
}
