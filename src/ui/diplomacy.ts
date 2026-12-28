/** War list, pacts and the offer popup. */
import { allied, answer, breakPact, propose, truced } from "../sim/pacts";
import { declare, warsOf } from "../sim/war";
import type { World } from "../sim/world";

let unmount = () => {};

export function mountDiplomacy(world: World): () => void {
  unmount();
  const listeners = new AbortController(), made: HTMLElement[] = [];
  const box = (css: string) => {
    const el = document.body.appendChild(document.createElement("div"));
    el.style.cssText = `position:fixed;font:13px/1.5 system-ui;color:#f3ead2;z-index:20;${css}`;
    made.push(el);
    return el;
  };
  unmount = () => { listeners.abort(); made.forEach((el) => el.remove()); };
  const card = "max-width:360px;background:#1d1812ee;padding:6px 12px;border-radius:6px";
  const panel = box(`left:12px;bottom:110px;${card}`), popup = box(`left:50%;top:60px;transform:translateX(-50%);${card}`);
  const menu = box("width:280px;height:280px;transform:translate(-50%,-50%);pointer-events:none;z-index:30");
  menu.hidden = true;
  const name = (i: number) => world.players[i].name; // AI names come from fixed lists
  const close = () => { menu.hidden = true; };

  popup.addEventListener("click", (e) => {
    const { act, id } = (e.target as HTMLElement).dataset;
    if (act) answer(world, Number(id), act === "yes");
  });

  function open(id: number, x: number, y: number): void {
    const p = world.players[id];
    if (id <= 0 || !p?.alive) return close();
    const foes = warsOf(world, 0).map((w) => (w.by === 0 ? w.on : w.by));
    const war = foes.includes(id), ally = allied(world, 0, id), truce = truced(world, 0, id);
    const alliance: [string, () => void] = ["Propose alliance", () => propose(world, id, "alliance")];
    const options: [string, () => void][] = war ? [["Request truce", () => propose(world, id, "truce")]]
      : ally ? [["Break alliance", () => breakPact(world, 0, id)]]
      : truce ? [alliance, ["Break truce", () => breakPact(world, 0, id)]]
      : [alliance, ["Non-aggression pact", () => propose(world, id, "truce")], ["Declare war", () => { if (declare(world, 0, id, "you declared it")) world.admin.notices.push(`You declare war on ${p.name}`); }]];
    if (ally && foes.length) options.push(["Call for help", () => {
      const joined = foes.filter((f) => declare(world, id, f, "an ally asked for help"));
      world.admin.notices.push(`${p.name} ${joined.length ? "joins your war" : "cannot help right now"}`);
    }]);
    const state = war ? "At war" : ally ? "Ally" : truce ? "Truce" : "Neutral";
    menu.innerHTML = `<div style="position:absolute;inset:25px;border-radius:50%;background:radial-gradient(#1d1812 45%,#1d1812b0 100%);border:2px solid #c9a227"></div>
      <div style="position:absolute;inset:90px;display:flex;flex-direction:column;justify-content:center;text-align:center"><b style="color:#f2c94c">${p.name}</b><span>${state}</span><span>⚔ ${Math.round(p.troops + p.committed).toLocaleString()}</span><span>${((p.tiles / world.landTiles) * 100).toFixed(1)}% land</span></div>`;
    options.forEach(([label, run], i) => {
      const angle = (i / options.length) * 2 * Math.PI - Math.PI / 2, b = menu.appendChild(document.createElement("button"));
      b.textContent = label;
      b.style.cssText = `position:absolute;pointer-events:auto;cursor:pointer;width:86px;height:46px;left:${97 + 96 * Math.cos(angle)}px;top:${117 + 96 * Math.sin(angle)}px;border-radius:23px;border:1px solid #c9a227;background:${label === "Declare war" || label.startsWith("Break") ? "#6e241c" : "#3a2f1f"};color:#f3ead2;font:600 12px/1.2 system-ui`;
      b.onclick = () => { run(); close(); };
    });
    const clamp = (v: number, size: number) => Math.max(140, Math.min(size - 140, v));
    menu.style.left = `${clamp(x, innerWidth)}px`; menu.style.top = `${clamp(y, innerHeight)}px`;
    menu.hidden = false;
  }

  const on = { signal: listeners.signal };
  document.addEventListener("nationmenu", (e) => { const d = (e as CustomEvent).detail; open(d.id, d.x, d.y); }, on);
  document.addEventListener("pointerdown", (e) => { if (!menu.contains(e.target as Node)) close(); }, { ...on, capture: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); }, on);
  document.addEventListener("wheel", close, on);
  const button = (act: string, id: number, label: string) => ` <button data-act="${act}" data-id="${id}">${label}</button>`;
  const show = (el: HTMLElement, html: string) => { el.hidden = !html; if (el.dataset.html !== html) el.innerHTML = el.dataset.html = html; };

  return () => {
    const lines = warsOf(world, 0).map((x) => {
      const foe = x.by === 0 ? x.on : x.by, wait = Math.ceil((x.from - world.tick) / 10);
      return (x.by === 0 ? `⚔ You are at war with ${name(foe)}` : `⚔ ${name(foe)} is at war with you: ${x.reason}${wait > 0 ? ` (${wait}s)` : ""}`);
    });
    for (const a of world.attacks) if (a.targetId >= 0 && (a.attackerId === 0 || a.targetId === 0)) lines.push(`${a.attackerId === 0 ? "You" : name(a.attackerId)} → ${a.targetId === 0 ? "you" : name(a.targetId)}: ${Math.round(a.troops)}`);
    for (const p of world.players.slice(1)) {
      if (!p.alive) continue;
      if (allied(world, 0, p.id)) lines.push(`<span style="color:#6fd37f">Ally: ${p.name}</span>`);
      else if (truced(world, 0, p.id)) lines.push(`<span style="color:#f2c94c">Truce: ${p.name}</span>`);
    }
    show(panel, lines.join("<br>"));
    show(popup, world.offers.map((o) => `<b>${name(o.from)}</b> offers ${o.kind === "truce" ? "a truce" : "an alliance"}: ${o.reason}${button("yes", o.from, "Accept")}${button("no", o.from, "Refuse")}`).join("<br>"));
  };
}
