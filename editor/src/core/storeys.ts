// A home of more than one floor (D-145). The plan's own lists (rooms, openings, furniture, lights…) are one floor, the one
// shown: `plan.storey` says which. Every other floor keeps lists of its own in `plan.storeys`. The editor works on the floor
// shown as it always worked on the whole plan, so every step, tool and check works floor by floor unchanged; showing
// another floor swaps its lists with the plan's (withStoreyShown). A plan with no `storeys` is a home of one floor, as every
// plan before (no new format version: an older editor shows the floor on top and keeps the others as they are).

import {dropLegacyUnits} from './plan-format.ts';
import {WALL, area, joinGrown, offset} from './geometry.ts';
import type {Dwelling, HaFloor, Outline, Plan, Storey, StoreyFacts, StoreyPart} from './types.ts';

/** The parts each floor has its own of (types.ts StoreyPart), swapped together when another floor is shown. */
export const STOREY_PARTS: readonly StoreyPart[] = [
  'wall',
  'view',
  'rooms',
  'openings',
  'furniture',
  'lights',
  'sensors',
  'sensorSkip',
  'devices',
  'switches',
  'onboarding',
  'docArea',
  'docBalcony',
  'scaleBy',
  'source',
];

/** The most floors a home has: the switcher stays short and a plan stays small. */
export const MOST_STOREYS = 6;

/** The floor of a home of one floor, as the switcher would name it once a second is added. */
export const ONE_STOREY: StoreyFacts = {id: 'main', name: 'Ground floor', level: 0};

/** Whether the home has a room on any floor (the floor shown may be an empty one, the next to set up). */
export function anyRooms(plan: Pick<Plan, 'rooms' | 'storeys'>): boolean {
  return plan.rooms.length > 0 || (plan.storeys ?? []).some(storey => storey.rooms.length > 0);
}

/** Every room of the home, the floor shown's first. */
export function allRooms(plan: Pick<Plan, 'rooms' | 'storeys'>): Plan['rooms'] {
  return [...plan.rooms, ...(plan.storeys ?? []).flatMap(storey => storey.rooms)];
}

/** Whether the home has more than one floor. */
export function hasStoreys(plan: Pick<Plan, 'storeys'>): boolean {
  return (plan.storeys?.length ?? 0) > 0;
}

/**
 * Whether the home is a flat or a house: as the plan says, and for a plan from before it was asked, a house when it has a
 * roof or more than one floor (a basement counts), else a flat, as most homes drawn are.
 */
export function dwellingOf(plan: Pick<Plan, 'dwelling' | 'roof' | 'storeys'>): Dwelling {
  // a value this editor does not know (a newer one's) reads as not said
  if (plan.dwelling === 'flat' || plan.dwelling === 'house') return plan.dwelling;
  return plan.roof || hasStoreys(plan) ? 'house' : 'flat';
}

/** The floor the plan's own lists are. */
export function shownStorey(plan: Pick<Plan, 'storey'>): StoreyFacts {
  return plan.storey ?? ONE_STOREY;
}

/** Only a floor's facts, without its lists. */
function factsOf(storey: StoreyFacts): StoreyFacts {
  return {
    id: storey.id,
    name: storey.name,
    level: storey.level,
    ...(storey.haFloor ? {haFloor: storey.haFloor} : {}),
  };
}

/** Every floor of the home, the top one first (the order a switcher lists them in). */
export function storeysOf(plan: Pick<Plan, 'storey' | 'storeys'>): StoreyFacts[] {
  const all = [shownStorey(plan), ...(plan.storeys ?? []).map(factsOf)];
  return all.sort((a, b) => b.level - a.level);
}

/** Where a floor stands in the home, as its small drawing shows it (icons.ts floorGlyph). */
export interface FloorPlace {
  /** How many floors the home has. */
  count: number;
  /** The floor's place from the top, 0 for the top floor. */
  at: number;
  /** How many of the floors are under the ground (basements). */
  belowGround: number;
}

/** Where floor `id` stands in the home: its place from the top among all its floors. */
export function floorPlace(plan: Pick<Plan, 'storey' | 'storeys'>, id: string): FloorPlace {
  const all = storeysOf(plan);
  return {
    count: all.length,
    at: Math.max(
      0,
      all.findIndex(floor => floor.id === id),
    ),
    belowGround: all.filter(floor => floor.level < 0).length,
  };
}

/** A floor's lists as the plan keeps them (the parts it does not have are left out). */
function partsOf(source: Partial<Pick<Plan, StoreyPart>>): Pick<Plan, StoreyPart> {
  const parts: Record<string, unknown> = {};
  for (const part of STOREY_PARTS) {
    if (source[part] !== undefined) parts[part] = source[part];
  }
  return parts as Pick<Plan, StoreyPart>;
}

/** Empty lists for a new floor. */
function emptyParts(): Pick<Plan, StoreyPart> {
  return {rooms: [], openings: [], furniture: [], lights: [], sensors: [], sensorSkip: [], devices: []};
}

/** The plan without a floor's lists: the parts it does not have are taken off, so the next floor's are not mixed in. */
function withoutParts(plan: Plan): Plan {
  const rest: Record<string, unknown> = {...plan};
  for (const part of STOREY_PARTS) delete rest[part];
  return rest as unknown as Plan;
}

/**
 * The plan with floor `id` shown: its lists become the plan's own, and the floor shown before keeps its lists in
 * `storeys`. The same plan when that floor is shown already or there is none such.
 */
export function withStoreyShown(plan: Plan, id: string): Plan {
  const shown = shownStorey(plan);
  if (shown.id === id) return plan;
  const target = plan.storeys?.find(storey => storey.id === id);
  if (!target) return plan;
  const before: Storey = {...factsOf(shown), ...partsOf(plan)};
  const others = (plan.storeys ?? []).map(storey => (storey.id === id ? before : storey));
  return {
    ...withoutParts(plan),
    ...emptyParts(),
    ...partsOf(target),
    storey: factsOf(target),
    storeys: others,
  };
}

/** A floor's facts with its lists; an empty list says the same as none (a floor just shown gets empty ones). */
function floorContent(facts: StoreyFacts, parts: Partial<Pick<Plan, StoreyPart>>): Record<string, unknown> {
  const floor: Record<string, unknown> = {...factsOf(facts)};
  for (const part of STOREY_PARTS) {
    const list = parts[part];
    if (Array.isArray(list) ? list.length : list !== undefined) floor[part] = list;
  }
  return floor;
}

/** A value as JSON with each object's keys in order: the same content gives the same text. */
function orderedJson(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, each: unknown) =>
    each && typeof each === 'object' && !Array.isArray(each)
      ? Object.fromEntries(Object.entries(each).sort(([a], [b]) => (a < b ? -1 : 1)))
      : each,
  );
}

/**
 * Whether two plans hold the same home, whichever floor each of them shows: the floor shown is saved with the plan, and
 * only looking at another floor changes nothing in the home. The plans come from outside too (Home Assistant's answer).
 */
export function sameHome(a: unknown, b: unknown): boolean {
  const content = (value: unknown): string => {
    const plan = value as Plan | null;
    if (!Array.isArray(plan?.rooms)) return orderedJson(value);
    const shared: Partial<Plan> = withoutParts(plan);
    dropLegacyUnits(shared);
    delete shared.storey;
    delete shared.storeys;
    const floors = [
      floorContent(shownStorey(plan), plan),
      ...(plan.storeys ?? []).map(storey => floorContent(storey, storey)),
    ].sort((one, other) => (String(one.id) < String(other.id) ? -1 : 1));
    return orderedJson({shared, floors});
  };
  return content(a) === content(b);
}

/**
 * A floor of the plan as a plan of its own (the dashboard card shows one floor, whichever its owner picked): the plan's
 * shared parts (walls, scenes, panel), that floor's lists. The plan itself for the floor shown.
 */
export function storeyAsPlan(plan: Plan, id: string): Plan {
  if (shownStorey(plan).id === id) return plan;
  const target = plan.storeys?.find(storey => storey.id === id);
  if (!target) return plan;
  return {...withoutParts(plan), ...emptyParts(), ...partsOf(target), storey: factsOf(target), storeys: []};
}

/** A new floor's id: 's' and a few random letters, never one the plan has. */
function newStoreyId(plan: Pick<Plan, 'storey' | 'storeys'>): string {
  const taken = new Set(storeysOf(plan).map(storey => storey.id));
  for (;;) {
    const id = 's' + Math.random().toString(36).slice(2, 7);
    if (!taken.has(id)) return id;
  }
}

/** The level a new floor gets: one above the top floor, or one below the lowest for a basement. */
export function nextLevel(plan: Pick<Plan, 'storey' | 'storeys'>, below = false): number {
  const levels = storeysOf(plan).map(storey => storey.level);
  return below ? Math.min(...levels) - 1 : Math.max(...levels) + 1;
}

/**
 * The plan with a new floor added (not shown: withStoreyShown shows it), empty or with the outline of the floor under it as
 * its first room (`outline`, the setup's outline step done by it). A home of one floor gets its floor's facts first
 * (`first`: the name and Home Assistant floor of the floor it is). → the plan and the new floor's id.
 */
export function addStorey(
  plan: Plan,
  facts: Omit<StoreyFacts, 'id'>,
  {outline = null, first = null}: {outline?: Outline | null; first?: Omit<StoreyFacts, 'id'> | null} = {},
): {plan: Plan; id: string} {
  const id = newStoreyId(plan);
  const rooms = outline ? [{id: 'r1', name: '', polygon: outline}] : [];
  const added: Storey = {
    id,
    ...facts,
    ...emptyParts(),
    // its walls as the floor shown has them (a floor of another ceiling height sets its own)
    ...(plan.wall ? {wall: {...plan.wall}} : {}),
    rooms,
    ...(outline ? {onboarding: {steps: {rect: 'confirmed' as const}}} : {}),
  };
  const storey = plan.storey ?? (first ? {id: ONE_STOREY.id, ...first} : ONE_STOREY);
  return {plan: {...plan, storey, storeys: [...(plan.storeys ?? []), added]}, id};
}

/**
 * The plan without floor `id`: when it is the one shown, the floor nearest to it is shown instead. The last floor is never
 * taken away; with one floor left the plan is a home of one floor again, that floor keeping its facts (`storey`).
 */
export function removeStorey(plan: Plan, id: string): Plan {
  if (!hasStoreys(plan)) return plan;
  let from = plan;
  if (shownStorey(plan).id === id) {
    const level = shownStorey(plan).level;
    const others = (plan.storeys ?? [])
      .slice()
      .sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level));
    from = withStoreyShown(plan, others[0].id);
  }
  const storeys = (from.storeys ?? []).filter(storey => storey.id !== id);
  if (storeys.length) return {...from, storeys};
  // the floor left keeps its facts: its id names its plan photo and its setup's steps, so they stay its own
  const rest: Plan = {...from};
  delete rest.storeys;
  return rest;
}

/** The plan with a floor renamed or linked to another Home Assistant floor. */
export function withStoreyFacts(plan: Plan, id: string, facts: Partial<Omit<StoreyFacts, 'id'>>): Plan {
  const change = <S extends StoreyFacts>(storey: S): S => {
    const changed = {...storey, ...facts};
    if (!changed.haFloor) delete changed.haFloor;
    return changed;
  };
  if (shownStorey(plan).id === id) return {...plan, storey: change(shownStorey(plan))};
  return {...plan, storeys: (plan.storeys ?? []).map(storey => (storey.id === id ? change(storey) : storey))};
}

/** The floor right under floor `id` (the next lower level), or null for the lowest. */
export function storeyBelow(plan: Pick<Plan, 'storey' | 'storeys'>, id: string): StoreyFacts | null {
  const all = storeysOf(plan);
  const at = all.findIndex(storey => storey.id === id);
  return at >= 0 && at < all.length - 1 ? all[at + 1] : null;
}

/** A floor's furniture, whichever floor is shown. */
export function storeyFurniture(plan: Plan, id: string): Plan['furniture'] {
  if (shownStorey(plan).id === id) return plan.furniture;
  return plan.storeys?.find(storey => storey.id === id)?.furniture ?? [];
}

/**
 * The floor a floor is drawn over and lined up with: the one right under it, or, for the lowest (a basement), the one right
 * over it; null for a home of one floor.
 */
export function storeyNext(plan: Pick<Plan, 'storey' | 'storeys'>, id: string): StoreyFacts | null {
  const below = storeyBelow(plan, id);
  if (below) return below;
  const all = storeysOf(plan);
  const at = all.findIndex(storey => storey.id === id);
  return at > 0 ? all[at - 1] : null;
}

/** A floor's rooms, whichever floor is shown. */
export function storeyRooms(plan: Plan, id: string): Plan['rooms'] {
  if (shownStorey(plan).id === id) return plan.rooms;
  return plan.storeys?.find(storey => storey.id === id)?.rooms ?? [];
}

/**
 * The outline a floor's rooms make together, inside its outer walls: the rooms joined across the partitions between them.
 * A new floor above starts from it (the same outline as the floor below). Null when the floor has no rooms; the largest
 * piece when they make several.
 */
export function storeyOutline(rooms: Plan['rooms']): Outline | null {
  const drawn = rooms.filter(room => !room.solid && room.polygon.length >= 3);
  if (!drawn.length) return null;
  const joined = joinGrown(
    drawn.map(room => room.polygon),
    WALL.inner,
  );
  let best: Outline | null = null;
  for (const piece of joined) {
    const ring = piece[0].slice(0, -1).map(([x, y]): [number, number] => [x, y]);
    if (!best || Math.abs(area(ring)) > Math.abs(area(best))) best = ring;
  }
  if (!best) return null;
  const inside = tidyOutline(offset(best, -WALL.inner));
  // counterclockwise, as a room's outline is
  return area(inside) < 0 ? inside.reverse() : inside;
}

/** An outline without corners that lie on a straight line between their neighbours, rounded to the millimetre. */
function tidyOutline(outline: Outline): Outline {
  const rounded = outline.map(([x, y]): [number, number] => [
    Math.round(x * 1000) / 1000,
    Math.round(y * 1000) / 1000,
  ]);
  return rounded.filter((point, i) => {
    const before = rounded[(i - 1 + rounded.length) % rounded.length];
    const after = rounded[(i + 1) % rounded.length];
    const cross =
      (point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0]);
    return Math.abs(cross) > 1e-6;
  });
}

/**
 * The Home Assistant areas offered for the rooms of the floor shown (the names step): not those already linked to a room on
 * another floor, and, for a floor linked to a Home Assistant floor, only that floor's areas and the areas on no floor. A home
 * of one floor: all of them.
 */
export function storeyAreas<Area extends {area_id: string; floor_id?: string | null}>(
  plan: Plan,
  areas: Area[],
): Area[] {
  if (!hasStoreys(plan)) return areas;
  const elsewhere = new Set(
    (plan.storeys ?? []).flatMap(storey => storey.rooms.flatMap(room => [room.area, room.zone?.area])),
  );
  const floor = shownStorey(plan).haFloor;
  return areas.filter(
    area => !elsewhere.has(area.area_id) && (!floor || !area.floor_id || area.floor_id === floor),
  );
}

/** A Home Assistant area's floor (floor_id), where Home Assistant knows it. */
export type AreaFloor = (area: string) => string | null | undefined;

/**
 * Whether what is in a Home Assistant area belongs to the floor shown (the lists of lights, devices and sensors): a home of
 * one floor, all of it. A home of several: no area, on every floor; an area of this floor's rooms, here; of another floor's
 * rooms, there. An area no room has yet: on the floor its Home Assistant floor is (areaFloor), and where that says nothing,
 * here only once every other floor is drawn (until then it may be upstairs). The walks of 12.12: every floor listed the
 * other floors' areas as "not on the plan", inviting their things to be placed twice.
 */
export function areaOnStorey(plan: Plan, area: string | null | undefined, areaFloor?: AreaFloor): boolean {
  if (!hasStoreys(plan) || !area) return true;
  const others = plan.storeys ?? [];
  const areasOf = (rooms: Plan['rooms']): string[] =>
    rooms.flatMap(room => [room.area, room.zone?.area]).filter((each): each is string => !!each);
  if (areasOf(plan.rooms).includes(area)) return true;
  if (others.some(storey => areasOf(storey.rooms).includes(area))) return false;
  const floor = areaFloor?.(area);
  const here = shownStorey(plan).haFloor;
  if (floor && here) return floor === here;
  if (floor && others.some(storey => storey.haFloor === floor)) return false;
  return others.every(storey => storey.rooms.length > 0);
}

/**
 * Whether a Home Assistant light is offered on the floor shown (the lights step, the lights list): a home of one floor, every
 * light. A home of several: not one placed on another floor; otherwise as its area is (areaOnStorey).
 */
export function lightOnStorey(
  plan: Plan,
  light: {id: string; area?: string | null},
  areaFloor?: AreaFloor,
): boolean {
  if (!hasStoreys(plan)) return true;
  const others = plan.storeys ?? [];
  if (others.some(storey => storey.lights.some(lamp => lamp.placed && lamp.id === light.id))) return false;
  return areaOnStorey(plan, light.area, areaFloor);
}

/**
 * The floor a view of the whole home opens on (the dashboard card): a floor whose view was saved ("Save view": the home opens
 * like this, and the card shows it; the walk of 12.12 saved it upstairs and the card opened downstairs), else any floor with
 * rooms; of those the entrance floor (level 0), or the one nearest to it.
 */
export function cardFloor(plan: Plan): string {
  const floors = storeysOf(plan).filter(floor => storeyRooms(plan, floor.id).length > 0);
  if (!floors.length) return shownStorey(plan).id;
  const withView = floors.filter(floor => storeyAsPlan(plan, floor.id).view);
  const pool = withView.length ? withView : floors;
  return pool.sort((a, b) => Math.abs(a.level) - Math.abs(b.level) || b.level - a.level)[0].id;
}

/**
 * Home Assistant's floors in the order of a home: those from the ground up, those under the ground (the nearest first), and
 * those it gives no level, whose place in the home is not known.
 */
export interface HaFloorOrder {
  above: HaFloor[];
  below: HaFloor[];
  unplaced: HaFloor[];
}

/**
 * Home Assistant's floors put in order (D-145). Its level only sorts them: some count the ground floor as 0 and some as 1,
 * so a floor is found by its place in the order, never by the number itself; a level under zero is a basement. A floor
 * with no level has no place: it is counted as a floor of the home, and the owner says which one it is (the floor's menu).
 */
export function haFloorOrder(floors: HaFloor[]): HaFloorOrder {
  const levelled = floors.filter(floor => floor.level !== null && floor.level !== undefined);
  const unplaced = floors.filter(floor => floor.level === null || floor.level === undefined);
  const byLevel = [...levelled].sort((one, other) => (one.level as number) - (other.level as number));
  const above = byLevel.filter(floor => (floor.level as number) >= 0);
  const below = byLevel.filter(floor => (floor.level as number) < 0).reverse();
  return {above, below, unplaced};
}

/** Home Assistant's floor that stands at this level of the plan (0 the entrance floor, -1 the first basement), or none. */
export function haFloorAt(floors: HaFloor[], level: number): HaFloor | null {
  const order = haFloorOrder(floors);
  if (level >= 0) return order.above[level] ?? null;
  return order.below[-level - 1] ?? null;
}

/** The box round some rooms: its sides along the plan's axes. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The box round these rooms, or none for no rooms. */
export function boxOf(rooms: Plan['rooms']): Box | null {
  const points = rooms.flatMap(room => room.polygon);
  if (!points.length) return null;
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  return {x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys)};
}

/** How far a floor's proportions may be from the floor next to it and still be the same outline (a rectangle drawn by hand). */
const SAME_SHAPE = 0.1;

/** A floor's first rectangle put over the floor next to it: grown `scale` times round its own middle, then moved by `move`. */
export interface FloorFit {
  scale: number;
  move: [number, number];
}

/**
 * A floor traced over a photo has no size yet; when its first rectangle has the proportions of the floor next to it, the
 * two are one outline and the floor takes that one's size and place (D-145). None when the proportions differ: the floor
 * has a shape of its own, and its size is asked as the first floor's was.
 */
export function fitOver(own: Box, next: Box): FloorFit | null {
  const ownWide = own.x1 - own.x0;
  const ownDeep = own.y1 - own.y0;
  const nextWide = next.x1 - next.x0;
  const nextDeep = next.y1 - next.y0;
  if (ownWide <= 0 || ownDeep <= 0 || nextWide <= 0 || nextDeep <= 0) return null;
  const proportion = ownWide / ownDeep / (nextWide / nextDeep);
  if (Math.abs(proportion - 1) > SAME_SHAPE) return null;
  const scale = Math.sqrt((nextWide * nextDeep) / (ownWide * ownDeep));
  const move: [number, number] = [
    (next.x0 + next.x1) / 2 - (own.x0 + own.x1) / 2,
    (next.y0 + next.y1) / 2 - (own.y0 + own.y1) / 2,
  ];
  return {scale, move};
}

/** The lamps of one floor, whichever floor is shown. */
export function storeyLights(plan: Plan, id: string): Plan['lights'] {
  if (shownStorey(plan).id === id) return plan.lights;
  return plan.storeys?.find(storey => storey.id === id)?.lights ?? [];
}

/**
 * The floor a dashboard card is set to show (its `floor` setting): by the floor's name, its Home Assistant floor or its id,
 * letter case aside. None when the home has no such floor, or just one floor.
 */
export function floorNamed(
  plan: Pick<Plan, 'storey' | 'storeys'>,
  wanted: string | undefined,
): string | null {
  if (!wanted || !hasStoreys(plan)) return null;
  const sought = wanted.trim().toLowerCase();
  const found = storeysOf(plan).find(floor =>
    [floor.name, floor.haFloor, floor.id].some(known => known?.toLowerCase() === sought),
  );
  return found?.id ?? null;
}
