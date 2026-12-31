import { allied, breakPact, offer, truced } from "./pacts";
import { TUNING } from "./tuning";
/** Declared wars: each has a reason, a warning, a limit and an end. */
import type { World } from "./world";

export interface War { by: number; on: number; reason: string; since: number; from: number; wave: number }
export const DIFFICULTY = TUNING.difficulty;
export type Difficulty = keyof typeof DIFFICULTY;

export const pair = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const warBetween = (w: World, a: number, b: number) => w.wars.find((x) => (x.by === a && x.on === b) || (x.by === b && x.on === a));
export const warsOf = (w: World, i: number) => w.wars.filter((x) => x.by === i || x.on === i);
/** The defender may strike back at once; the aggressor must wait out the warning. */
export const mayAttack = (w: World, a: number, b: number) => { const x = warBetween(w, a, b); return !!x && (x.by !== a || (w.tick >= x.from && w.tick >= x.wave && !(w.shaken[b] > w.tick))); };

export function declare(w: World, by: number, on: number, reason: string): boolean {
  if (warBetween(w, by, on)) return false;
  const d = DIFFICULTY[w.difficulty], human = by === 0;
  if (allied(w, by, on) || truced(w, by, on)) {
    if (!human) return false;
    breakPact(w, by, on);
  }
  if (!human && (w.shaken[on] > w.tick || w.wars.filter((x) => x.on === on).length >= d.limit)) return false;
  w.wars.push({ by, on, reason, since: w.tick, from: w.tick + (human ? 0 : d.warning), wave: 0 });
  if (on === 0) w.admin.notices.push(`${w.players[by].name} declares war on you: ${reason}`);
  // Allies answer the call. The player chooses for themselves.
  if (reason !== "an ally asked for help") for (const p of w.players) if (p.id && p.alive && p.id !== by && allied(w, p.id, on)) declare(w, p.id, by, "an ally asked for help");
  return true;
}

export function tickWars(w: World): void {
  if (w.tick % 10) return;
  // Shock absorber: compare with 30 seconds ago.
  if (w.tick % 100 === 0) w.players.forEach((p, i) => {
    const past = (w.before[i] ??= []);
    if (past.length && p.tiles < past[0] * (1 - TUNING.shockLoss)) { w.shaken[i] = w.tick + TUNING.shockTicks; past.length = 0; }
    past.push(p.tiles);
    if (past.length > 3) past.shift();
  });
  w.wars = w.wars.filter((x) => {
    const by = w.players[x.by], on = w.players[x.on], age = w.tick - x.since;
    if (!by.alive || !on.alive) return false;
    // Losing or worn out after about 90 seconds, or three minutes at most: a truce.
    const tired = x.by !== 0 && (age > 3000);
    // The player gets a truce offer first; unanswered, the attacker withdraws 30s later.
    if (x.on === 0 && x.by !== 0 && age > 3000 && age <= 3010) offer(w, x.by, "truce", "they are worn out");
    if (!tired || (x.on === 0 && age <= 3300)) return true;
    w.truces.set(pair(x.by, x.on), w.tick + 1500);
    return false;
  });
  for (const [i, p] of w.players.entries()) p.shield = w.shaken[i] > w.tick;
  for (const p of w.players) p.besieged = w.wars.filter((x) => x.on === p.id).length;
}
