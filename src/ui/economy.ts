import { GOODS, SECTORS, type Economy, type National } from "../sim/economy";

const k = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const signed = (n: number) => (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(1);

export function provinceEconomy(e: Economy): string {
  const parts = [...SECTORS.map((s) => [s, e.jobs[s]] as const), ["idle", e.unemployed] as const];
  return `<h5>Workforce <span>${k(e.workforce)}k</span></h5>
    <div class="bar">${parts.map(([s, v]) => `<i class="${s}" style="flex:${v}"></i>`).join("")}</div>
    <ul>${parts.map(([s, v]) => `<li><i class="${s}"></i>${s}<b>${k(v)}k</b></li>`).join("")}</ul>
    <p>Ore left in the ground <b>${k(e.reserve)}</b></p>`;
}

export function nationalEconomy(n: National, e?: Economy): string {
  return `<h5>Goods <span>per second</span></h5><table><tr><th></th><th>Stored</th><th>National</th><th>Here</th></tr>
    ${GOODS.map((g) => `<tr><td>${g}</td><td>${k(n.stock[g])}</td><td class="${n.flow[g] < -0.05 ? "short" : ""}">${signed(n.flow[g])}</td><td>${e ? signed(e.output[g] - e.used[g]) : ""}</td></tr>`).join("")}</table>
    <h5>National priority</h5><div class="seg">${(["balanced", "farms", "mines", "industry"] as const).map((f) => `<button data-act="focus" data-id="${f}" aria-pressed="${n.focus === f}">${f}</button>`).join("")}</div>`;
}
