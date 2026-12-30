/** Truce offers, alliances, betrayal and the trust it costs. */
import type { World } from "./world";
import { declare, pair, warBetween } from "./war";

export interface Offer { from: number; kind: "truce" | "alliance"; reason: string; until: number }

const army = (w: World, i: number) => w.players[i].troops + w.players[i].committed;
export const allied = (w: World, a: number, b: number) => w.allies.has(pair(a, b));
export const truced = (w: World, a: number, b: number) => (w.truces.get(pair(a, b)) ?? 0) > w.tick;

export function makePeace(w: World, a: number, b: number): void {
  w.wars = w.wars.filter((x) => x !== warBetween(w, a, b));
  w.truces.set(pair(a, b), w.tick + 1500);
}

export function breakPact(w: World, by: number, other: number): void {
  w.allies.delete(pair(by, other));
  w.truces.delete(pair(by, other));
  w.distrust[by] = w.tick + 3000;
  if (by === 0 || other === 0) w.admin.notices.push(`${w.players[by].name} broke a pact. Others are warier of them.`);
}

export function offer(w: World, from: number, kind: Offer["kind"], reason: string): void {
  if (!w.offers.some((o) => o.from === from)) w.offers.push({ from, kind, reason, until: w.tick + 300 });
}

export function answer(w: World, from: number, yes: boolean): void {
  const o = w.offers.find((x) => x.from === from);
  w.offers = w.offers.filter((x) => x !== o);
  if (!o || !yes) return;
  if (o.kind === "alliance") w.allies.add(pair(0, from));
  else makePeace(w, 0, from);
}

/** The player asks; the AI may refuse. */
export function propose(w: World, to: number, kind: Offer["kind"]): void {
  const war = warBetween(w, 0, to);
  const yes = !(w.distrust[0] > w.tick) && (kind === "truce" ? army(w, to) < army(w, 0) * 1.3 || (!!war && w.tick - war.since > 600) : !war && army(w, to) < army(w, 0) * 1.5);
  if (yes && kind === "truce") makePeace(w, 0, to);
  else if (yes) w.allies.add(pair(0, to));
  w.admin.notices.push(`${w.players[to].name} ${yes ? "accepts" : "refuses"} your ${kind} offer`);
}

export function tickPacts(w: World): void {
  // Only the offer on screen counts down; the ones queued behind it wait their turn.
  for (const o of w.offers.slice(1)) o.until++;
  w.offers = w.offers.filter((o) => o.until > w.tick && w.players[o.from].alive
    // A queued alliance offer is void once you are at war or already allied.
    && !(o.kind === "alliance" && (warBetween(w, 0, o.from) || allied(w, 0, o.from))));
  if (w.tick % 600) return;
  const majors = w.players.filter((p) => p.alive && p.isAI && !p.minor);
  const leader = w.players.reduce((m, p) => (p.tiles > m.tiles ? p : m));
  // Smaller realms band together against the largest.
  for (const p of majors) {
    const j = Math.floor(w.rng() * w.players.length), q = w.players[j];
    if (p === q || !q.alive || q.minor || p === leader || q === leader || warBetween(w, p.id, j) || w.rng() > 0.3) continue;
    if (j === 0) offer(w, p.id, "alliance", `${leader.name} is growing too strong`);
    else w.allies.add(pair(p.id, j));
  }
  // A much stronger ally is tempted to betray.
  for (const p of majors) for (const q of w.players) if (q.alive && allied(w, p.id, q.id) && army(w, p.id) > army(w, q.id) * 2.5 && w.rng() < 0.15) {
    breakPact(w, p.id, q.id);
    declare(w, p.id, q.id, "they see that you are weak");
  }
}
