import { populationLabel } from "../sim/admin";
/** Recruitment and army panel for the human player. */
import * as mil from "../sim/military";
import { MILITARY, UNITS } from "../sim/units";
import type { UnitType } from "../sim/units";
import type { World } from "../sim/world";

const STANCES: [mil.Stance, string][] = [["march", "March"], ["forced", "Force march"], ["camp", "Fortify camp"], ["ambush", "Ambush"]];

export class ArmyPanel {
  army: number | null = null;
  private town: number | null = null;
  private readonly box = document.body.appendChild(document.createElement("section"));
  private readonly keys = new AbortController();
  private html = "";
  private held = false;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.box.id = "army-panel";
    this.box.className = "ui";
    const on = { signal: this.keys.signal };
    this.box.addEventListener("pointerdown", () => { this.held = true; }, on);
    this.box.addEventListener("click", (e) => this.click(e), on);
    window.addEventListener("pointerup", () => { this.held = false; }, on);
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") { this.army = this.town = null; } }, on);
  }

  openTown(id: number | null): void { this.town = id; this.army = null; }

  /** Returns true when the click selected an army or gave the selected one an order. */
  mapClick(tile: number, scale: number): boolean {
    const w = this.world, p = { x: (tile % w.grid.width) + 0.5, y: Math.floor(tile / w.grid.width) + 0.5 };
    const reach = Math.max(2, 22 / scale);
    const hit = w.military.armies.find((a) => a.country === 0 && a.id !== this.army && Math.hypot(a.x - p.x, a.y - p.y) <= reach);
    if (hit) { this.army = hit.id; this.town = null; return true; }
    const army = w.military.armies.find((a) => a.id === this.army);
    if (!army) return false;
    if (!mil.orderMove(w, army, tile)) w.admin.notices.push("No lawful land route there (declare war to cross a border)");
    return true;
  }

  private click(e: Event): void {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    this.held = false;
    const w = this.world, { act, id = "", to } = b.dataset;
    const army = w.military.armies.find((a) => a.id === this.army);
    if (act === "close") this.army = this.town = null;
    if (act === "select") { this.army = Number(id); this.town = null; }
    if (act === "town") this.openTown(Number(id));
    if (act === "train" && this.town !== null) mil.recruit(w, this.town, id as UnitType);
    if (act === "cancel") mil.cancelRecruit(w, Number(id));
    if (act === "disband" && this.town !== null) mil.disband(w, this.town, Number(id));
    if (act === "raise" && this.town !== null) { const a = mil.raiseArmy(w, this.town); if (a) { this.army = a.id; this.town = null; } }
    if (act === "stance" && army) { const error = mil.setStance(w, army, id as mil.Stance); if (error) w.admin.notices.push(error); }
    if (act === "halt" && army) { army.path = []; army.goal = null; }
    if (act === "reinforce" && army) mil.reinforce(w, army);
    if (act === "detach" && army) mil.detach(w, army, Number(id));
    const other = w.military.armies.find((a) => a.id === Number(to));
    if (act === "transfer" && army && other) mil.transfer(w, army, other, Number(id));
    this.update();
  }

  update(): void {
    if (this.held) return;
    const w = this.world, m = w.military;
    const btn = (act: string, id: number | string, label: string, off = false, extra = "") => `<button data-act="${act}" data-id="${id}" ${extra} ${off ? "disabled" : ""}>${label}</button>`;
    const line = (r: mil.Regiment) => `<b>${r.name}</b><br>${r.men}/${r.maxMen} men · morale ${Math.round(r.morale)} · xp ${r.experience} · gear ${r.equipment.toFixed(2)}`;
    const mine = m.armies.filter((a) => a.country === 0);
    const army = mine.find((a) => a.id === this.army);
    const town = this.town === null ? undefined : w.admin.settlements[this.town];
    let html = "";
    if (army) {
      const at = mil.townAt(w, army), near = mil.neighbourArmies(w, army), foe = m.armies.find((a) => a.id === army.engaged);
      const state = foe ? `${army.ambushed ? "Ambushed by" : "Facing"} ${w.players[foe.country].name} (${mil.menOf(foe.regiments)} men). Click the map to retreat.`
        : army.path.length ? "Marching" : army.stance === "camp" ? (army.setup < 1 ? `Building camp ${Math.round(army.setup * 100)}%` : "Fortified")
        : army.stance === "ambush" ? (!mil.coverAt(w, army) ? "No cover here: enemies can see you" : army.setup < 1 ? "Hiding…" : "Hidden") : "Click the map to march";
      html = `<b>General ${army.general.name}</b> (skill ${army.general.skill}) ${btn("close", 0, "×")}<br>
        ${mil.menOf(army.regiments)} men · morale ${Math.round(mil.moraleOf(army))} · supplies ${Math.round(army.supplies)} · fatigue ${Math.round(army.fatigue)}<br><i>${state}</i><br>
        ${STANCES.map(([k, label]) => btn("stance", k, army.stance === k ? `● ${label}` : label, !!foe)).join("")}${btn("halt", 0, "Halt", !army.path.length)}
        ${at ? btn("town", at.id, `Recruit at ${at.name}`) : ""}
        ${at ? btn("reinforce", 0, `Add garrison of ${at.name} (${m.garrisons[at.id]?.length ?? 0})`, !m.garrisons[at.id]?.length || !!foe) : ""}
        ${army.regiments.map((r) => `<p>${line(r)}<br>${at ? btn("detach", r.id, `Leave at ${at.name}`, !!foe) : ""}${near.map((o) => btn("transfer", r.id, `To ${o.general.name}`, false, `data-to="${o.id}"`)).join("")}</p>`).join("")}`;
    } else if (town && town.country === 0) {
      const queue = m.queue.filter((q) => q.town === town.id), garrison = m.garrisons[town.id] ?? [];
      const civilians = w.admin.provinces[town.province]?.population ?? 0;
      html = `<b>Recruit at ${town.name}</b> ${btn("close", 0, "×")}<br>${town.name}: ${populationLabel(town)} civilians · ${mil.menOf(garrison)} in garrison<br>Province: ${Math.round(civilians * MILITARY.peoplePerPop).toLocaleString("en-US")} civilians · ${mil.serving(w, town.province).toLocaleString("en-US")} military<br>
        ${mil.roster(w, 0).map((t) => { const u = UNITS[t], why = mil.recruitBlock(w, town.id, t); return `${btn("train", t, `${mil.unitName(w, 0, t)} (${u.men})`, !!why)} <small>${u.gold}g${u.timber ? ` ${u.timber} timber` : ""}${u.iron ? ` ${u.iron} iron` : ""} ${u.seconds}s${why ? ` · ${why}` : ""}</small><br>`; }).join("")}
        ${queue.map((q, i) => `<div>${mil.unitName(w, 0, q.type)} ${i ? "waiting" : `${Math.round((q.done / q.need) * 100)}%`} ${btn("cancel", q.id, "Cancel")}</div>`).join("")}
        ${garrison.map((r) => `<p>${line(r)}<br>${btn("disband", r.id, "Disband")}</p>`).join("")}
        ${garrison.length ? btn("raise", 0, "Raise army with a general") : ""}`;
    }
    if (!army && mine.length) html += `<div>${mine.map((a) => btn("select", a.id, `⚑ ${a.general.name}: ${mil.menOf(a.regiments)}${a.engaged !== null ? " ⚔" : ""}`)).join("")}</div>`;
    this.box.hidden = !html;
    if (html !== this.html) this.box.innerHTML = this.html = html;
  }

  dispose(): void {
    this.keys.abort();
    this.box.remove();
  }
}
