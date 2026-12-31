import type { World } from "../sim/world";
import type { Army } from "../sim/military";

export interface ArmyView {
  id: number;
  owner: number;
  men: number;
  morale: number;
  moralePct: number;
  engaged: boolean;
  engagedWith: number | null;
  ambushed: boolean;
  experience: number;
  name: string;
  generalSkill: number;
  stance: string;
  x: number;
  y: number;
  tile: number | null;
}

function view(world: World, a: Army): ArmyView {
  const w = world.grid.width;
  let men = 0, moraleSum = 0, xpSum = 0;
  for (const r of a.regiments) {
    men += r.men;
    moraleSum += r.morale * r.men;
    xpSum += r.experience * r.men;
  }
  const avgMorale = men > 0 ? moraleSum / men : 0;
  const avgXp = men > 0 ? xpSum / men : 0;
  const tile = Number.isFinite(a.x) && Number.isFinite(a.y)
    ? Math.floor(a.y) * w + Math.floor(a.x)
    : null;
  return {
    id: a.id,
    owner: a.country,
    men,
    morale: Math.max(0, Math.min(1, avgMorale / 100)),
    moralePct: Math.round(avgMorale),
    engaged: a.engaged !== null,
    engagedWith: a.engaged,
    ambushed: a.ambushed,
    experience: avgXp,
    name: a.general.name,
    generalSkill: a.general.skill,
    stance: a.stance,
    x: a.x,
    y: a.y,
    tile,
  };
}

export function armiesOf(world: World): ArmyView[] {
  return world.military.armies.map((a) => view(world, a));
}

export function ownEngaged(world: World): ArmyView[] {
  return world.military.armies
    .filter((a) => a.country === 0 && a.engaged !== null)
    .map((a) => view(world, a));
}

export function rivalEngaged(world: World): ArmyView[] {
  return world.military.armies
    .filter((a) => a.country !== 0 && a.engaged !== null)
    .map((a) => view(world, a));
}