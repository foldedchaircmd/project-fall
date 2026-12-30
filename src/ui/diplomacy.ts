/** Diplomacy list, nation page and the incoming-offer alert. */
import { allied, answer, breakPact, propose, truced, type Offer } from "../sim/pacts";
import { declare, warBetween, warsOf } from "../sim/war";
import type { World } from "../sim/world";
import { button, link, type Page, type SideWindow } from "./window";

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const offerName = (o: Offer) => (o.kind === "truce" ? "a truce" : "an alliance");

export function mountDiplomacy(world: World, side: SideWindow): { update(): void; dispose(): void } {
  const alert = document.body.appendChild(document.createElement("section"));
  alert.id = "offer-alert";
  alert.className = "ui win";
  alert.hidden = true;
  side.listen(alert);

  const player = (i: number) => world.players[i]; // AI names come from fixed lists
  const men = (i: number) => player(i).troops + player(i).committed;
  const land = (i: number) => `${((player(i).tiles / world.landTiles) * 100).toFixed(1)}%`;
  const secs = (tick: number) => Math.max(0, Math.ceil((tick - world.tick) / 10));
  const offerFrom = (i: number) => world.offers.find((o) => o.from === i);
  const swatch = (i: number) => `<i class="swatch-s" style="background:${player(i).color}"></i>`;

  function standing(id: number): { label: string; tone: string; order: number } {
    if (warBetween(world, 0, id)) return { label: "At war", tone: "war", order: 0 };
    if (allied(world, 0, id)) return { label: "Ally", tone: "ally", order: 2 };
    if (truced(world, 0, id)) return { label: "Truce", tone: "truce", order: 3 };
    return { label: "Neutral", tone: "muted", order: 4 };
  }

  const fights = (id?: number) => world.attacks
    .filter((a) => a.targetId >= 0 && (a.attackerId === 0 || a.targetId === 0) && (id === undefined || a.attackerId === id || a.targetId === id))
    .map((a) => `<div class="row"><span>${a.attackerId === 0 ? "You attack " + player(a.targetId).name : player(a.attackerId).name + " attacks you"}</span><span>${num(a.troops)} troops</span></div>`)
    .join("");

  const buttonsFor = (o: Offer) => `${button("refuse", o.from, "Refuse")}${button("accept", o.from, "Accept", `class="main"`)}`;

  side.provide("diplomacy", (): Page => {
    const rank = (id: number) => (offerFrom(id) ? 1 : standing(id).order);
    const nations = world.players.slice(1).filter((p) => p.alive)
      .sort((a, b) => Math.min(rank(a.id), standing(a.id).order) - Math.min(rank(b.id), standing(b.id).order) || a.id - b.id);
    const rows = nations.map((p) => {
      const s = standing(p.id);
      return link("nation", p.id, `<span>${swatch(p.id)}${p.name}${offerFrom(p.id) ? "<small>Offer waiting</small>" : ""}</span><span class="${s.tone}">${s.label}</span><span>⚔ ${num(men(p.id))}</span>`, `class="row"`);
    }).join("");
    const active = fights();
    return {
      title: "Diplomacy",
      body: `<div style="--cols:minmax(0,1fr) 62px 76px"><div class="row head"><span>Nation</span><span>Standing</span><span>Strength</span></div>${rows}</div>${active ? `<h4>Fighting now</h4>${active}` : ""}`,
    };
  });

  side.provide("nation", (id): Page | null => {
    const p = player(id);
    if (id <= 0 || !p?.alive) return null;
    const s = standing(id), war = warBetween(world, 0, id), o = offerFrom(id);
    let note = "";
    if (war) note = war.by === 0 ? "You declared this war." : `They declared war: ${war.reason}.${war.from > world.tick ? ` Their attack can start in ${secs(war.from)}s.` : ""}`;
    else if (s.label === "Truce") note = `The truce holds for ${secs(world.truces.get(`${Math.min(0, id)}-${Math.max(0, id)}`)!)}s.`;
    const foes = warsOf(world, 0).some((w) => (w.by === 0 ? w.on : w.by) !== id);
    // Do not ask for what they are already offering.
    const peaceful = o?.kind === "alliance" ? "" : button("propose", id, "Propose alliance", `class="main"`);
    const actions = war ? (o?.kind === "truce" ? "" : button("propose", id, "Request truce", `data-kind="truce" class="main"`))
      : s.label === "Ally" ? button("break", id, "Break alliance") + (foes ? button("help", id, "Call for help", `class="main"`) : "")
      : s.label === "Truce" ? button("break", id, "Break truce") + peaceful
      : button("war", id, "Declare war") + button("propose", id, "Non-aggression pact", `data-kind="truce"`) + peaceful;
    const active = fights(id);
    return {
      title: `${swatch(id)}${p.name}`,
      body: `<p class="${s.tone}"><strong>${s.label}</strong></p>${note ? `<p>${note}</p>` : ""}
        <dl class="facts"><div><dt>Their troops</dt><dd>${num(men(id))}</dd></div><div><dt>Your troops</dt><dd>${num(men(0))}</dd></div><div><dt>Their land</dt><dd>${land(id)}</dd></div></dl>
        ${o ? `<h4>They offer ${offerName(o)}</h4><p>${o.reason}. <span class="muted">${secs(o.until)}s left</span></p><div class="choices">${buttonsFor(o)}</div>` : ""}
        ${active ? `<h4>Fighting now</h4>${active}` : ""}`,
      actions,
    };
  });

  side.on("accept", (id) => answer(world, Number(id), true));
  side.on("refuse", (id) => answer(world, Number(id), false));
  side.on("propose", (id, el) => propose(world, Number(id), el.dataset.kind === "truce" ? "truce" : "alliance"));
  side.on("break", (id) => breakPact(world, 0, Number(id)));
  side.on("war", (id) => { if (declare(world, 0, Number(id), "you declared it")) world.admin.notices.push(`You declare war on ${player(Number(id)).name}`); });
  side.on("help", (id) => {
    const ally = Number(id);
    const joined = warsOf(world, 0).map((w) => (w.by === 0 ? w.on : w.by)).filter((f) => f !== ally && declare(world, ally, f, "an ally asked for help"));
    world.admin.notices.push(`${player(ally).name} ${joined.length ? "joins your war" : "cannot help right now"}`);
  });

  const listeners = new AbortController();
  // Right-click on a nation on the map opens its page; Back returns to whatever was open.
  document.addEventListener("nationmenu", (e) => {
    const { id } = (e as CustomEvent).detail;
    if (id > 0 && player(id)?.alive) { side.nav.push("nation", id); side.update(); }
  }, { signal: listeners.signal });

  let drawn = "";
  return {
    update(): void {
      const o = world.offers[0];
      alert.hidden = !o;
      if (!o || side.busy) return;
      const waiting = world.offers.length - 1;
      const html = `<header><h3>${player(o.from).name} offers ${offerName(o)}</h3></header>
        <div class="body"><p>${o.reason}.</p><p class="muted"></p></div>
        <footer>${link("nation", o.from, "View nation")}<span class="choices" style="margin-left:auto">${buttonsFor(o)}</span></footer>`;
      if (html !== drawn) alert.innerHTML = drawn = html;
      const time = `${secs(o.until)}s left${waiting ? `, ${waiting} more waiting` : ""}`, el = alert.querySelector(".muted")!;
      if (el.textContent !== time) el.textContent = time;
    },
    dispose(): void {
      listeners.abort();
      alert.remove();
    },
  };
}
