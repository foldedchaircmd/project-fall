import { populationLabel } from "../sim/admin";
/** Recruitment and army panel for the human player. */
import * as mil from "../sim/military";
import { CLASSES, UNITS } from "../sim/units";
import type { PopClass, UnitType } from "../sim/units";
import { allied } from "../sim/pacts";
import { armyMarks } from "../render/armyArt";
import type { Camera } from "../render/renderer";
import { warsOf } from "../sim/war";
import type { World } from "../sim/world";
import { button, link, type Page, type SideWindow } from "./window";

const STANCES: [mil.Stance, string][] = [["march", "March"], ["forced", "Force march"], ["camp", "Fortify camp"], ["ambush", "Ambush"]];

/** Men missing from the regiments' full strength. */
const losses = (a: mil.Army) => a.regiments.reduce((n, r) => n + r.maxMen - r.men, 0);

export class ArmyPanel {
  private readonly world: World;
  private readonly side: SideWindow;
  private readonly tip = document.createElement("div");
  /** Armies under the last ambiguous click. */
  private stack: number[] = [];

  constructor(world: World, side: SideWindow) {
    this.world = world;
    this.side = side;
    side.provide("recruit", (id) => this.recruitPage(id));
    side.provide("army", (id) => this.armyPage(id));
    side.provide("armies", () => this.armiesPage());
    side.provide("stack", () => this.stackPage());
    this.tip.className = "ui win";
    this.tip.style.cssText = "position:fixed;z-index:var(--z-notice);padding:4px 8px;white-space:pre;pointer-events:none";
    this.tip.hidden = true;
    document.body.append(this.tip);
    const town = () => side.nav.has("town", "recruit")?.id;
    side.on("train", (id) => { const t = town(); if (t !== undefined) mil.recruit(world, t, id as UnitType); });
    side.on("cancel", (id) => mil.cancelRecruit(world, Number(id)));
    side.on("disband", (id) => { const t = town(); if (t !== undefined) mil.disband(world, t, Number(id)); });
    side.on("raise", () => { const t = town(), a = t === undefined ? null : mil.raiseArmy(world, t); if (a) side.nav.open("army", a.id); });
    side.on("stance", (id) => { const a = this.current(), error = a && mil.setStance(world, a, id as mil.Stance); if (error) world.admin.notices.push(error); });
    side.on("halt", () => { const a = this.current(); if (a) { a.path = []; a.goal = null; } });
    side.on("reinforce", () => { const a = this.current(); if (a) mil.reinforce(world, a); });
    side.on("detach", (id) => { const a = this.current(); if (a) mil.detach(world, a, Number(id)); });
    side.on("transfer", (id, el) => {
      const a = this.current(), other = world.military.armies.find((x) => x.id === Number(el.dataset.to));
      if (a && other) mil.transfer(world, a, other, Number(id));
    });
  }

  /** The army whose page is open: it takes map orders. */
  get army(): number | null { const top = this.side.nav.top; return top?.kind === "army" ? top.id : null; }
  /** The open army, if it is yours to command. */
  private current(): mil.Army | undefined { return this.world.military.armies.find((a) => a.id === this.army && a.country === 0); }

  /** Every army whose marker lies under a screen point. */
  private under(x: number, y: number, cam: Camera, width: number, height: number): mil.Army[] {
    return armyMarks(this.world, cam, width, height, this.army).filter((m) => Math.hypot(m.x - x, m.y - y) <= m.r).flatMap((m) => m.armies);
  }

  /** Tooltip for the marker under the pointer; returns the armies to highlight. */
  hover(x: number, y: number, cam: Camera, width: number, height: number): number[] {
    const w = this.world, hits = this.under(x, y, cam, width, height);
    this.tip.hidden = !hits.length;
    if (hits.length) {
      const lines = hits.slice(0, 6).map((a) => `General ${a.general.name} · ${w.players[a.country].name} · ${mil.menOf(a.regiments).toLocaleString("en-US")} men${a.engaged !== null ? " · fighting" : ""}`);
      this.tip.textContent = lines.join("\n") + (hits.length > 6 ? `\n+${hits.length - 6} more` : "");
      this.tip.style.left = `${Math.max(4, Math.min(x + 14, width - this.tip.offsetWidth - 4))}px`;
      this.tip.style.top = `${Math.max(4, Math.min(y + 14, height - this.tip.offsetHeight - 4))}px`;
    }
    return hits.map((a) => a.id);
  }

  dispose(): void { this.tip.remove(); }

  /** Returns true when the click selected an army or gave the selected one an order. */
  mapClick(tile: number, x: number, y: number, cam: Camera, width: number, height: number): boolean {
    const w = this.world, hits = this.under(x, y, cam, width, height), army = this.current();
    const others = hits.filter((a) => a.id !== this.army);
    // With an army in hand, clicking a foreign one is a march on it, not an inspection.
    if (others.length && (!army || others.some((a) => a.country === 0))) {
      if (others.length === 1) this.side.nav.open("army", others[0].id);
      else { this.stack = others.map((a) => a.id); this.side.nav.open("stack"); }
      this.side.update(true);
      return true;
    }
    if (!army) return false;
    // A click on the selected army itself reaches the town beneath it, if any.
    if (hits.includes(army) && !others.length) return !mil.townAt(w, army);
    // The town's mark is a bigger target than the two cells an army must reach.
    const W = w.grid.width, gap = (t: number) => Math.hypot((t % W) - (tile % W), Math.floor(t / W) - Math.floor(tile / W));
    const town = w.admin.settlements.find((s) => !s.razed && s.country >= 0 && gap(s.tile) <= Math.max(3 * w.admin.cell, 16 / cam.scale));
    if (!mil.orderMove(w, army, town?.tile ?? tile)) w.admin.notices.push("No lawful land route there (mountains, unbridged rivers or a closed border)");
    return true;
  }

  private stackPage(): Page | null {
    const w = this.world, here = w.military.armies.filter((a) => this.stack.includes(a.id) && mil.visibleTo(w, 0, a));
    if (!here.length) return null;
    return {
      title: "Armies here",
      body: `<div style="--cols:minmax(0,1fr) auto">${here.map((a) => link("army", a.id, `<span>⚑ General ${a.general.name}${a.engaged !== null ? " ⚔" : ""}<small>${w.players[a.country].name}</small></span><span>${mil.menOf(a.regiments).toLocaleString("en-US")} men</span>`, `class="row"`)).join("")}</div>`,
    };
  }

  /** What can be seen of another nation's army: no orders. */
  private foreignPage(army: mil.Army): Page {
    const w = this.world;
    const rows = army.regiments.map((r) => `<div class="row"><span>${mil.unitName(w, r.country, r.type)}</span><span>${r.men}/${r.maxMen}</span></div>`).join("");
    return {
      title: `General ${army.general.name}`,
      body: `<p class="muted">${w.players[army.country].name}. Skill ${army.general.skill}.${army.engaged !== null ? " Fighting." : ""}</p>
        <dl class="facts"><div><dt>Men</dt><dd>${mil.menOf(army.regiments).toLocaleString("en-US")}</dd></div><div><dt>Losses</dt><dd>${losses(army).toLocaleString("en-US")}</dd></div></dl>
        <h4>Regiments</h4><div style="--cols:minmax(0,1fr) 70px">${rows}</div>`,
    };
  }

  private regiment(r: mil.Regiment): string {
    return `<span>${r.name}<small>morale ${Math.round(r.morale)}, xp ${r.experience}, gear ${r.equipment.toFixed(2)}</small></span><span>${r.men}/${r.maxMen}</span>`;
  }

  private recruitPage(id: number): Page | null {
    const w = this.world, m = w.military, town = w.admin.settlements[id];
    if (!town || town.country !== 0) return null;
    const queue = m.queue.filter((q) => q.town === town.id), garrison = m.garrisons[town.id] ?? [];
    const pool = mil.classPool(w, town.id);
    const classes = (Object.keys(CLASSES) as PopClass[]).map((c) => `<div><dt>${CLASSES[c].name}</dt><dd>${Math.floor(pool[c]).toLocaleString("en-US")}</dd></div>`).join("");
    const names = (ids: number[]) => ids.map((i) => link("nation", i, w.players[i].name, `class="text"`)).join(", ");
    const foes = warsOf(w, 0).map((x) => (x.by === 0 ? x.on : x.by));
    const allies = w.players.filter((p) => p.id && p.alive && allied(w, 0, p.id)).map((p) => p.id);
    const standing = [foes.length ? `<span class="war">At war</span> with ${names(foes)}.` : "At peace.", allies.length ? `<span class="ally">Allied</span> with ${names(allies)}.` : "No allies."].join(" ");
    const units = mil.roster(w, 0).map((t) => {
      const u = UNITS[t], why = mil.recruitBlock(w, town.id, t), name = mil.unitName(w, 0, t);
      const extra = [u.timber ? `${u.timber} timber` : "", u.iron ? `${u.iron} iron` : ""].filter(Boolean).join(", ");
      return `<div class="row"><span>${name}<small>${CLASSES[u.cls].name}</small></span><span>${u.men}</span><span>${u.gold} gold, ${u.seconds}s${extra ? `<small>${extra}</small>` : ""}</span>${button("train", t, "Recruit", `aria-label="Recruit ${name}" ${why ? "disabled" : ""}`)}${why ? `<small class="blocked wide">${why}</small>` : ""}</div>`;
    }).join("");
    const training = queue.map((q, i) => `<div class="row"><span>${mil.unitName(w, 0, q.type)}</span><span>${i ? "Waiting" : `${Math.round((q.done / q.need) * 100)}%`}</span>${button("cancel", q.id, "Cancel")}</div>`).join("");
    const held = garrison.map((r) => `<div class="row">${this.regiment(r)}${button("disband", r.id, "Disband")}</div>`).join("");
    return {
      title: `${w.admin.countries[0].capital === town.id ? "★ " : ""}${town.name}`,
      body: `<p>${standing} ${link("diplomacy", 0, "Diplomacy", `class="text"`)}</p>
        <dl class="facts"><div><dt>Town civilians</dt><dd>${populationLabel(town)}</dd></div><div><dt>Under arms</dt><dd>${mil.serving(w, town.province).toLocaleString("en-US")}</dd></div><div><dt>Garrison</dt><dd>${mil.menOf(garrison).toLocaleString("en-US")}</dd></div></dl>
        <h4>Available to serve</h4><dl class="facts">${classes}</dl>
        <div style="--cols:minmax(0,1fr) 34px 82px 66px"><div class="row head"><span>Unit</span><span>Men</span><span>Cost</span><span></span></div>${units}</div>
        ${training ? `<h4>In training</h4><div style="--cols:minmax(0,1fr) 60px 66px">${training}</div>` : ""}
        ${held ? `<h4>Garrison</h4><div style="--cols:minmax(0,1fr) 60px 66px">${held}</div>` : ""}`,
      actions: garrison.length ? button("raise", 0, "Raise army with a general", `class="main"`) : "",
    };
  }

  private armyPage(id: number): Page | null {
    const w = this.world, m = w.military, army = m.armies.find((a) => a.id === id);
    if (!army || !mil.visibleTo(w, 0, army)) return null;
    if (army.country !== 0) return this.foreignPage(army);
    const at = mil.townAt(w, army), near = mil.neighbourArmies(w, army), foe = m.armies.find((a) => a.id === army.engaged);
    const state = foe ? `${army.ambushed ? "Ambushed by" : "Facing"} ${w.players[foe.country].name} (${mil.menOf(foe.regiments)} men). Click the map to retreat.`
      : army.siege ? `Assaulting ${w.admin.settlements[army.siege.town].name}` : army.path.length ? "Marching" : army.stance === "camp" ? (army.setup < 1 ? `Building camp ${Math.round(army.setup * 100)}%` : "Fortified")
      : army.stance === "ambush" ? (!mil.coverAt(w, army) ? "No cover here: enemies can see you" : army.setup < 1 ? "Hiding…" : "Hidden") : "Click the map to march";
    const garrison = at ? m.garrisons[at.id]?.length ?? 0 : 0;
    const rows = army.regiments.map((r) => `<div class="row">${this.regiment(r)}<span class="choices">${at ? button("detach", r.id, "Leave here", foe ? "disabled" : "") : ""}${near.map((o) => button("transfer", r.id, `To ${o.general.name}`, `data-to="${o.id}"`)).join("")}</span></div>`).join("");
    return {
      title: `General ${army.general.name}`,
      body: `<p class="muted">Skill ${army.general.skill}. ${state}</p>
        <dl class="facts"><div><dt>Men</dt><dd>${mil.menOf(army.regiments).toLocaleString("en-US")}</dd></div><div><dt>Losses</dt><dd>${losses(army).toLocaleString("en-US")}</dd></div><div><dt>Morale</dt><dd>${Math.round(mil.moraleOf(army))}</dd></div><div><dt>Supplies</dt><dd>${Math.round(army.supplies)}</dd></div><div><dt>Fatigue</dt><dd>${Math.round(army.fatigue)}</dd></div></dl>
        <div class="choices">${STANCES.map(([k, label]) => button("stance", k, label, `aria-pressed="${army.stance === k}" ${foe ? "disabled" : ""}`)).join("")}</div>
        <h4>Regiments</h4><div style="--cols:minmax(0,1fr) 60px auto">${rows}</div>`,
      actions: button("halt", 0, "Halt", army.path.length ? "" : "disabled")
        + (at ? (garrison ? button("reinforce", 0, `Add garrison (${garrison})`, foe ? "disabled" : "") : "") + link("recruit", at.id, `Recruit at ${at.name}`, `class="main"`) : ""),
    };
  }

  private armiesPage(): Page | null {
    const mine = this.world.military.armies.filter((a) => a.country === 0);
    if (!mine.length) return null;
    return {
      title: "Armies",
      body: `<div style="--cols:minmax(0,1fr) auto">${mine.map((a) => link("army", a.id, `<span>⚑ ${a.general.name}${a.engaged !== null ? " ⚔" : ""}</span><span>${mil.menOf(a.regiments).toLocaleString("en-US")} men</span>`, `class="row"`)).join("")}</div>`,
    };
  }
}
