/** War list, pacts and the offer popup. */
import { allied, answer, propose, truced } from "../sim/pacts";
import { warsOf } from "../sim/war";
import type { World } from "../sim/world";

export function mountDiplomacy(world: World): () => void {
  const box = (place: string) => {
    const el = document.body.appendChild(document.createElement("div"));
    el.style.cssText = `position:fixed;${place};max-width:360px;font:13px/1.9 system-ui;color:#f3ead2;background:#1d1812ee;padding:6px 12px;border-radius:6px;z-index:20`;
    el.onpointerdown = (e) => {
      const { act, id } = (e.target as HTMLElement).dataset;
      if (act === "yes" || act === "no") answer(world, Number(id), act === "yes");
      else if (act === "truce" || act === "alliance") propose(world, Number(id), act);
    };
    return el;
  };
  const panel = box("left:12px;bottom:110px"), popup = box("left:50%;top:60px;transform:translateX(-50%)");
  const name = (i: number) => world.players[i].name; // AI names come from fixed lists
  const button = (act: string, id: number, label: string) => ` <button data-act="${act}" data-id="${id}">${label}</button>`;
  const show = (el: HTMLElement, html: string) => { el.hidden = !html; if (el.dataset.html !== html) el.innerHTML = el.dataset.html = html; };

  return () => {
    const lines = warsOf(world, 0).map((x) => {
      const foe = x.by === 0 ? x.on : x.by, wait = Math.ceil((x.from - world.tick) / 10);
      return (x.by === 0 ? `⚔ You are at war with ${name(foe)}` : `⚔ ${name(foe)} is at war with you: ${x.reason}${wait > 0 ? ` (${wait}s)` : ""}`) + button("truce", foe, "Offer truce");
    });
    for (const a of world.attacks) if (a.targetId >= 0 && (a.attackerId === 0 || a.targetId === 0)) lines.push(`${a.attackerId === 0 ? "You" : name(a.attackerId)} → ${a.targetId === 0 ? "you" : name(a.targetId)}: ${Math.round(a.troops)}`);
    for (const p of world.players.slice(1)) {
      if (!p.alive) continue;
      if (allied(world, 0, p.id)) lines.push(`<span style="color:#6fd37f">Ally: ${p.name}</span>`);
      else if (truced(world, 0, p.id)) lines.push(`<span style="color:#f2c94c">Truce: ${p.name}</span>`);
    }
    const friends = world.players.filter((p) => p.id && p.alive && !p.minor && !allied(world, 0, p.id) && !warsOf(world, 0).some((x) => x.by === p.id || x.on === p.id)).sort((a, b) => b.tiles - a.tiles).slice(0, 3);
    if (world.tick > 600) for (const p of friends) lines.push(p.name + button("alliance", p.id, "Propose alliance"));
    show(panel, lines.join("<br>"));
    show(popup, world.offers.map((o) => `<b>${name(o.from)}</b> offers ${o.kind === "truce" ? "a truce" : "an alliance"}: ${o.reason}${button("yes", o.from, "Accept")}${button("no", o.from, "Refuse")}`).join("<br>"));
  };
}
