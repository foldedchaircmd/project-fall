/**
 * Headless battle simulation: no renderer and no randomness. One round is one game second.
 * A later tactical view draws this same state; it does not replace it.
 */
import { Terrain } from "./grid";
import { UNITS } from "./units";
import type { Regiment } from "./military";

export interface Side { regiments: Regiment[]; skill: number; readiness: number; defence: number }

const BROKEN = 20; // morale at which a regiment stops fighting
const LETHALITY = 0.012;
const frontage = (t: Terrain) => (t === Terrain.Mountain ? 2 : t === Terrain.Forest ? 3 : 4);
const charge = (t: Terrain) => (t === Terrain.Mountain ? 0.5 : t === Terrain.Forest ? 0.6 : 1.25);
const men = (list: Regiment[]) => list.reduce((n, r) => n + r.men, 0);

export const standing = (s: Side) => s.regiments.filter((r) => r.men > 0 && r.morale > BROKEN);

/** Infantry hold a front (the rest wait in reserve), archers shoot from behind, cavalry ride the wings. */
function deploy(s: Side, terrain: Terrain) {
  const up = standing(s);
  const line = up.filter((r) => r.type !== "archer" && !UNITS[r.type].mounted).slice(0, frontage(terrain));
  const ranged = up.filter((r) => r.type === "archer"), cavalry = up.filter((r) => UNITS[r.type].mounted);
  return { up, line, ranged, cavalry };
}

/** What one side does to the other this round, worked out before anything is applied. */
function blow(from: Side, to: Side, terrain: Terrain) {
  const us = deploy(from, terrain), them = deploy(to, terrain);
  const value = (r: Regiment) => r.men * UNITS[r.type].quality * r.equipment * (1 + r.experience / 200) * (r.morale / 100);
  const sum = (list: Regiment[], k: number) => list.reduce((n, r) => n + value(r) * k, 0);
  const braced = them.line.some((r) => r.type === "spear") ? 0.7 : 1;
  const power = (sum(us.line, 1) + sum(us.ranged, us.line.length ? 0.8 : 0.4) + sum(us.cavalry, charge(terrain) * braced))
    * from.readiness * (1 + from.skill * 0.05);
  const targets = them.line.length ? them.line : them.up;
  // More horse than the enemy gets round his line and shakes it.
  const spare = men(us.cavalry) - men(them.cavalry);
  const flank = them.line.length && spare > 0 ? 1.5 * Math.min(1, spare / men(them.line)) * charge(terrain) : 0;
  return { targets, killed: (power * LETHALITY) / to.defence, flank };
}

function apply({ targets, killed, flank }: ReturnType<typeof blow>): void {
  const total = men(targets);
  for (const r of targets) {
    const lost = Math.min(r.men, (killed * r.men) / total);
    r.morale = Math.max(0, r.morale - (lost / r.men) * 150 - flank - 0.3);
    r.men = Math.floor(r.men - lost);
  }
}

/** Per-round outcome, exposed so the UI can show casualties and the break. */
export interface RoundEvent {
  casualtiesA: number;
  casualtiesB: number;
  /** Flank morale pressure applied this round (0 if no flanking). */
  flank: number;
  /** "a" means A won, "b" means B won, null means the fight continues. */
  broken: "a" | "b" | null;
  menA: number;
  menB: number;
}

/** Fight one round. Returns the winner once a side has nothing left standing; "b" is the defender. */
export function battleRound(a: Side, b: Side, terrain: Terrain, onRound?: (e: RoundEvent) => void): "a" | "b" | null {
  const beforeA = men(a.regiments), beforeB = men(b.regiments);
  const onB = blow(a, b, terrain), onA = blow(b, a, terrain);
  apply(onB); apply(onA);
  const up = [standing(a).length, standing(b).length];
  const broken = up[0] && up[1] ? null : (up[0] ? "a" : up[1] ? "b" : (men(a.regiments) > men(b.regiments) ? "a" : "b"));
  onRound?.({
    casualtiesA: beforeA - men(a.regiments),
    casualtiesB: beforeB - men(b.regiments),
    flank: Math.max(onB.flank, onA.flank),
    broken,
    menA: men(a.regiments),
    menB: men(b.regiments),
  });
  return broken;
}

export function pursue(winner: Side, loser: Side, terrain: Terrain): void {
  const horse = men(standing(winner).filter((r) => UNITS[r.type].mounted)) / Math.max(1, men(winner.regiments));
  const share = 0.04 + 0.16 * horse * charge(terrain);
  for (const r of loser.regiments) r.men *= 1 - share;
  for (const r of [...winner.regiments, ...loser.regiments]) r.men = Math.floor(r.men);
}
