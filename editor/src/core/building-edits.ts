import {addRoom} from './plan.ts';
import {clampCeiling, setCeiling} from './ceiling.ts';
import {buildingHeight, buildingsOf, type Building} from './buildings.ts';
import {ceilingOf, pointIn, validate} from './geometry.ts';
import {
  addStorey,
  MOST_STOREYS,
  shownStorey,
  storeyAsPlan,
  storeyOutline,
  storeysOf,
  withStoreyShown,
} from './storeys.ts';
import type {BuildingSettings, Plan, RoofPlan} from './types.ts';

/** The main roof is also the old plan's roof. A secondary roof never owns a second set of solar readings. */
export function setBuildingRoof(
  plan: Plan,
  building: Building | undefined,
  roof: RoofPlan | null | undefined,
): void {
  if (!building || building.main) {
    // A former outbuilding may be the last one standing.
    if (building?.settings.roof !== undefined) setBuilding(plan, building, {roof: undefined});
    if (roof) plan.roof = roof;
    else delete plan.roof;
    return;
  }
  const own = roof && {...roof};
  if (own) delete own.solar;
  setBuilding(plan, building, {roof: own});
}

export function setBuilding(plan: Plan, building: Building, patch: Partial<BuildingSettings>): void {
  const list = buildingsOf(plan);
  const settings: BuildingSettings[] = [];
  for (const current of list) {
    const entry = {...current.settings, ...(current.key === building.key ? patch : {})};
    if (current.main) entry.main = true;
    if (entry.main || entry.name || entry.height || entry.facade || entry.roof !== undefined)
      settings.push(entry);
  }
  plan.buildings = settings;
}

function moveCeiling(plan: Plan, building: Building, before: number, after: number): void {
  if (before === after) return;
  const id = building.floors[0].id;
  const floor = storeyAsPlan(plan, id);
  const rooms = building.rooms.get(id)!;
  const contains = (roomId: string | null | undefined): boolean => rooms.some(room => room.id === roomId);
  setCeiling(
    {
      wall: {height: before},
      furniture: floor.furniture.filter(item => rooms.some(room => pointIn([item.x, item.y], room.polygon))),
      lights: floor.lights.filter(light => contains(light.room)),
      openings: floor.openings.filter(opening => contains(opening.at.room)),
    },
    after,
  );
}

export function setBuildingHeight(plan: Plan, building: Building, height: number | undefined): void {
  const before = buildingsOf(plan);
  setBuilding(plan, building, {height: height === undefined ? undefined : clampCeiling(height)});
  for (const next of buildingsOf(plan)) {
    const original = before.find(b => b.key === next.key);
    const floor = storeyAsPlan(plan, next.floors[0].id);
    if (original) moveCeiling(plan, next, buildingHeight(original, floor), buildingHeight(next, floor));
  }
}

/** One more actual room on the next level, sharing the level with the house when it already exists. */
export function floorAboveBuilding(
  plan: Plan,
  building: Building,
  name: string,
  groundName?: string,
): Plan | null {
  const top = building.floors[0];
  const levels = storeysOf(plan);
  const above = levels[levels.findIndex(f => f.id === top.id) - 1];
  if (!above && levels.length >= MOST_STOREYS) return null;
  const outline = storeyOutline(building.rooms.get(top.id)!);
  if (!outline || validate([{id: top.id, name, polygon: outline}]).length) return null;
  const next = structuredClone(plan);
  let changed: Plan;
  if (above) {
    const target = withStoreyShown(next, above.id);
    addRoom(target, outline);
    if (validate(target.rooms).length) return null;
    changed = withStoreyShown(target, levels[0].id);
  } else {
    const first = groundName ? {level: 0, name: groundName} : null;
    const added = addStorey(next, {level: top.level + 1, name}, {outline, first});
    changed = withStoreyShown(added.plan, added.id);
  }
  const updated = buildingsOf(changed);
  if (updated.length !== buildingsOf(plan).length) return null;
  const oldFloor = storeyAsPlan(plan, top.id);
  moveCeiling(changed, building, buildingHeight(building, oldFloor), ceilingOf(oldFloor));
  return changed;
}

/** The level's ceiling setting leaves a top floor with an explicit height and its fittings alone. */
export function setFloorCeiling(plan: Plan, height: number): void {
  const fixed = plan.buildings?.some(b => b.height)
    ? buildingsOf(plan).filter(b => b.height && b.floors[0].id === shownStorey(plan).id)
    : [];
  if (!fixed.length) {
    setCeiling(plan, height);
    return;
  }
  const rooms = fixed.flatMap(building => building.rooms.get(shownStorey(plan).id) ?? []);
  const moving = {
    wall: plan.wall,
    furniture: plan.furniture.filter(item => !rooms.some(room => pointIn([item.x, item.y], room.polygon))),
    openings: plan.openings.filter(op => !rooms.some(room => room.id === op.at.room)),
    lights: plan.lights.filter(light => !rooms.some(room => room.id === light.room)),
  };
  setCeiling(moving, height);
  plan.wall = moving.wall;
}
