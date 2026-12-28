// The plan in the 3D view: the parts the editor (editor/app.ts) and the dashboard card (card-main.ts) both hand to it.
import {STOREY_SLAB, buildPlan2d, ceilingOf, openingCoords, pointIn, validate} from './geometry.ts';
import {mowerPass} from './mower.ts';
import {chargingSignal} from './vehicle.ts';
import {roomAt, wallDefaults} from './plan.ts';
import {buildingAt, buildingsOf, buildingHeight, type Building} from './buildings.ts';
import {shownStorey, storeyAsPlan, storeysOf, withStoreyShown} from './storeys.ts';
import type {LowerStorey, StoreyOpenings} from './scene.ts';
import {isRun, runGeo} from './runs.ts';
import {layoutSensors} from './sensors.ts';
import {sideWall, wallBase} from './surfaces.ts';
import {liveScene} from './devices.ts';
import type {LiveScene} from './devices.ts';
import type {SwitchPower} from './switches.ts';
import type {RunGeo} from './runs.ts';
import type {PlacedSensor, RoomView} from './sensors.ts';
import {axes, localXY, outline as itemOutline, stepsOverThings} from './layout.ts';
import {isStairs, zOf} from './catalog.ts';
import {stairSlices} from './stairs.ts';
import {doorLook} from './door-look.ts';
import type {ShownDoorLook} from './door-look.ts';
import {joined, notUnder, openToSky, overhang, roofedFootprint, wallsFacingTheSky} from './overhang.ts';
import type {
  FurnitureItem,
  Outline,
  Plan,
  PlacedOpening,
  PlanLight,
  MultiPolygon,
  Room,
  SensorContext,
  Vec3,
  Vector,
  WallPlan,
} from './types.ts';

/** The walls for the 3D view (planWalls): the 2D wall plan, the openings that fit a wall, how many do not. */
export interface PlanWalls {
  g: WallPlan;
  ops: PlacedOpening[];
  hidden: number;
  /** How each of `ops` looks as a door (door-look.ts); null: a window, a glazed or a garage door. */
  looks: Array<ShownDoorLook | null>;
}
/** An item as the 3D view takes it: a built-in run with its shape, a cover as open as HA says (0–1). */
export type SceneItem = FurnitureItem & {
  geo?: RunGeo | null;
  open?: number;
  heading?: 1 | -1;
  power?: SwitchPower;
  passLength?: number;
  /** A closed staircase's steps with a thing under them (layout.ts stepsOverThings): room is left there. */
  hollow?: number[];
};

// The rooms the dashboard card can build walls for: a room the plan check finds a problem in (its outline crosses itself, a side
// under 5 cm, it overlaps another) is left out, so one room drawn wrong does not hide the whole home (the editor says what is
// wrong and holds its 3D until it is fixed). Overlapping rooms: the later one is left out, as the check names it.
export function drawableRooms(rooms: Room[]): Room[] {
  let kept = rooms;
  // leaving rooms out can only clear problems, so a few rounds settle it; each round leaves out at least one room
  for (let round = 0; round < rooms.length; round++) {
    const problems = validate(kept);
    if (!problems.length) return kept;
    const bad = new Set(problems.map(problem => problem.room));
    kept = kept.filter(room => !bad.has(room.id));
  }
  return kept;
}
/** What the walls are built from: the rooms, openings and wall settings, and the furniture for its staircases. */
export type WallsInput = Pick<Plan, 'rooms' | 'openings' | 'wall'> &
  Partial<Pick<Plan, 'furniture' | 'buildings' | 'storey' | 'storeys'>>;

// The four facade groups are shared by the whole view. Build detached walls at their own
// ceiling heights, then put each opening back at its original index for glass and doors.
function siteWalls(plan: WallsInput, ops: PlacedOpening[], site?: Building[]): WallPlan {
  const outer = wallDefaults(plan).outer;
  const height = ceilingOf(plan);
  const standard = (): WallPlan => buildPlan2d(plan.rooms, ops, {outer, height});
  if (!plan.buildings?.some(b => b.facade || b.height)) return standard();
  const floor = shownStorey(plan).id;
  // A cutaway and the closed part of a level must inherit from the same main house.
  const included = site && new Set(plan.rooms);
  const groups = (site ?? buildingsOf(plan)).flatMap(building => {
    const own = building.rooms.get(floor);
    const rooms = included ? own?.filter(room => included.has(room)) : own;
    if (!rooms?.length) return [];
    const ids = new Set(rooms.map(room => room.id));
    const openings = ops.filter(op => ids.has(op.at.room));
    const walls = buildPlan2d(rooms, openings, {outer, height: buildingHeight(building, plan)});
    if (building.facade)
      for (const side of walls.sides) for (const band of side.bands) band.facade = building.facade;
    return [{rooms, openings, walls}];
  });
  if (!groups.length || groups.reduce((n, g) => n + g.rooms.length, 0) !== plan.rooms.length)
    return standard();
  const pieces = groups.map(group => group.walls);
  const sides = new Map<PlacedOpening, WallPlan['openingSide'][number]>();
  for (const group of groups) group.openings.forEach((op, i) => sides.set(op, group.walls.openingSide[i]));
  return {
    height,
    step: Math.min(...pieces.map(w => w.step)),
    footprint: pieces.flatMap(w => w.footprint),
    interior: pieces.flatMap(w => w.interior),
    rails: pieces.flatMap(w => w.rails),
    glassRails: pieces.flatMap(w => w.glassRails),
    openingSide: ops.map(op => sides.get(op) ?? null),
    sides: pieces[0].sides.map(({id}) => {
      const all = pieces.flatMap(w => w.sides.filter(side => side.id === id));
      return {id, shape: all.flatMap(s => s.shape), bands: all.flatMap(s => s.bands)};
    }),
    ceilings: pieces.filter(w => w.height !== height).map(w => ({height: w.height, footprint: w.footprint})),
  };
}

function wallSettings(plan: WallsInput): unknown {
  if (!plan.buildings?.some(b => b.facade || b.height)) return;
  return [
    plan.storey,
    plan.buildings.map(b => [b.floor, b.room, b.main, b.facade, b.height]),
    plan.storeys?.map(f => [f.id, f.level, f.rooms, f.wall]),
  ];
}

// walls: the 2D wall plan, the openings that fit a wall, how many do not (hidden); the walls go up to the plan's ceiling, and
// under a staircase up to its underside (the 3D view cuts them there: WallPlan.stairs)
export function planWalls(plan: WallsInput, site?: Building[]): PlanWalls {
  const all = plan.openings.map(o => openingCoords(plan.rooms, o));
  const ops = all.filter((o): o is PlacedOpening => Boolean(o));
  const g = siteWalls(plan, ops, site);
  const stairs = (plan.furniture ?? []).filter(isStairs).flatMap(stairSlices);
  return {
    g: stairs.length ? {...g, stairs} : g,
    ops,
    hidden: all.length - ops.length,
    looks: ops.map(opening => doorLook(opening)),
  };
}

/** What the walls are built from, as a key: the 3D builds them again only when it changes. */
export const wallsKey = (plan: WallsInput): string =>
  JSON.stringify([
    plan.rooms,
    plan.openings,
    plan.wall,
    wallSettings(plan),
    (plan.furniture ?? []).filter(isStairs),
  ]);

// The walls, or null when they fail to build (polygon-clipping gives up on some outlines a file can hold, an outline that crosses
// itself in a way the plan check does not see): the caller keeps what it has and the rest of the home is still drawn.
export function tryPlanWalls(plan: WallsInput, site?: Building[]): PlanWalls | null {
  try {
    return planWalls(plan, site);
  } catch (error) {
    console.warn('Home Twin: the walls failed to build', error);
    return null;
  }
}
/** A staircase as the 3D view takes it: with the room it leaves for the things under it. */
function withRoomUnder(plan: Pick<Plan, 'rooms' | 'furniture'>, stairs: FurnitureItem): SceneItem {
  const hollow = stepsOverThings(plan, stairs);
  return hollow.length ? {...stairs, hollow} : stairs;
}
// Connect to a nearby charger on the same circuit, on either side of the car.
// Use the ground socket if the lead would cross a wall or the car itself.
const MAX_LEAD_REACH_METRES = 2;
function chargerOutlet(plan: Pick<Plan, 'rooms' | 'furniture'>, car: FurnitureItem): Vec3 | undefined {
  const links = car.vehicle;
  if (!links) return;
  let nearest: Vec3 | undefined;
  let reach = MAX_LEAD_REACH_METRES;
  for (const charger of plan.furniture) {
    if (charger.model !== 'wallbox' || !charger.displayEntity) continue;
    if (!chargingSignal(links, charger.displayEntity)) continue;
    if (roomAt(plan, [car.x, car.y]) !== roomAt(plan, [charger.x, charger.y])) continue;
    const [, front] = axes(charger);
    const [across, along] = localXY(car, [
      charger.x + front[0] * charger.d * 0.4,
      charger.y + front[1] * charger.d * 0.4,
    ]);
    const gap = Math.abs(across) - car.w / 2;
    const height = zOf(charger) + charger.h * 0.41 - zOf(car);
    const distance = Math.hypot(gap, along + car.d * 0.31);
    if (gap < 0.1 || height < 0.2 || distance > reach) continue;
    nearest = [car.mx ? -across : across, height, along];
    reach = distance;
  }
  return nearest;
}
// furniture as the view takes it: built-in runs with their shape, curtains and doors as open as HA says (live — devices.ts:
// liveScene), an item a switch powers with the switch's state (switches.ts switchScene)
export const planFurniture = (
  plan: Pick<Plan, 'rooms' | 'furniture'>,
  live: Pick<LiveScene, 'open'> & Partial<Pick<LiveScene, 'heading'>> & {power?: Map<string, SwitchPower>},
): SceneItem[] =>
  plan.furniture.map((f): SceneItem => {
    if (isRun(f)) return {...f, geo: runGeo(plan, f)};
    if (isStairs(f)) return withRoomUnder(plan, f);
    const power = live.power?.get(f.id);
    const powered: SceneItem = power ? {...f, power} : f;
    if (f.model === 'car' && f.vehicle && power?.on)
      powered.power = {...power, charger: chargerOutlet(plan, f)};
    if (f.model === 'mower' && power?.mowing) powered.passLength = mowerPass(plan, f);
    if (!live.open.has(f.id)) return powered;
    const heading = live.heading?.get(f.id);
    return heading
      ? {...powered, open: live.open.get(f.id), heading}
      : {...powered, open: live.open.get(f.id)};
  });

// readings on the walls (D-033): ctx — sensors, areas, state (editor/app.ts: sensorCtx); cam — the home view direction; moving — the one being dragged; roomView — the room the view was flown to
export const planSpots = (
  plan: Pick<Plan, 'rooms' | 'openings' | 'furniture' | 'lights'> & Partial<Pick<Plan, 'sensors' | 'wall'>>,
  ctx: Pick<SensorContext, 'sensors' | 'state'>,
  {cam, moving, roomView}: {cam?: Vector | null; moving?: string; roomView?: RoomView | null} = {},
): PlacedSensor[] =>
  !plan.sensors?.length
    ? []
    : layoutSensors(plan, ctx, {
        moving,
        cam,
        roomView,
        openings: plan.openings
          .map(o => openingCoords(plan.rooms, o))
          .filter((o): o is PlacedOpening => Boolean(o)),
        baseOf: (r, i): string => {
          const w = sideWall(r, i);
          return wallBase(w.k, w.tint);
        },
      });

/**
 * Where a room's readings would be with its view seen from cam, towards the camera (Preview's room screen, scene focus): its
 * labels once they have come to the walls that view sees (sensors.ts RoomView).
 */
export function roomReadings(
  plan: Parameters<typeof planSpots>[0],
  ctx: Parameters<typeof planSpots>[1],
  room: string,
  homeCam: Vector | null | undefined,
  cam: Vector,
): PlacedSensor[] {
  return planSpots(plan, ctx, {cam: homeCam, roomView: {room, cam}}).filter(spot => spot.room === room);
}

/**
 * How the whole home is seen at once (Preview's "Whole home", D-145), the viewer's choice. `stacked`: as it is built, as a
 * dollhouse shows one, each floor under the top one drawn whole at its own height, its facades towards the camera hiding as
 * the floor shown's do, so it is seen into from the side. `apart`: every floor on the ground side by side, the lowest
 * first, each open from above with its name on the ground before it, as a listing shows a house of several. The owner,
 * 2026-12-11: the stack is the house he knows ("a stack with floors to switch is the best"), side by side shows every room
 * at once; let the user pick. A try before both, beside each other at their own heights, left the floor over hanging in
 * the air.
 */
export type WholeHomeLayout = 'stacked' | 'apart';

/** How far apart the floors stand side by side (WholeHomeLayout `apart`), metres. */
export const WHOLE_HOME_GAP_METRES = 2.5;
/** How far before the home's front the floors' names lie on the ground (side by side), metres. */
const WHOLE_HOME_LABEL_METRES = 1.2;

// A detached garage stays open at ground level while looking upstairs. Group all such
// buildings on the same level so they share one set of door and window states.
function splitDetached(
  storey: Plan,
  site: Building[],
  y: number,
): {open: LowerStorey; rest: Plan} | undefined {
  const id = shownStorey(storey).id;
  const single = site.filter(building => building.floors.length === 1 && building.rooms.has(id));
  if (!single.length) return;
  const own = new Set(single.flatMap(building => building.rooms.get(id) ?? []));
  const inside = storey.rooms.filter(room => own.has(room));
  if (!inside.length) return;
  const furniture: FurnitureItem[] = [];
  const remaining: FurnitureItem[] = [];
  for (const item of storey.furniture) {
    if (buildingAt(single, [item.x, item.y])) furniture.push(item);
    else remaining.push(item);
  }
  const part = {...storey, rooms: inside, furniture};
  const walls = tryPlanWalls(part, single);
  if (!walls) return;
  const open: LowerStorey = {
    walls: walls.g,
    openings: walls.ops,
    y,
    under: false,
    stairs: [],
    whole: {
      id,
      detached: true,
      rooms: inside,
      items: planFurniture(part, {open: new Map()}),
      doorLooks: walls.looks,
    },
  };
  return {open, rest: {...storey, rooms: storey.rooms.filter(room => !own.has(room)), furniture: remaining}};
}

// The floors under the one shown, of a home of several (D-145), as the 3D view stacks them (scene.ts setBelow): the nearest
// first, each its own ceiling and a slab lower than the one over it. A floor with no rooms, or whose walls fail to build, is
// left out, the ones under it keeping their heights. `whole`: the whole home seen at once (WholeHomeLayout), each floor
// under the top one drawn whole, its rooms' floors, walls and furniture. Stacked, each floor also gets the mass of the
// building under what the floors over it reach past it (overhang.ts), down to the lowest; drawn as a block, its rooms open
// to the sky come with their floors, railings and furniture, and no ceiling over them.
export function lowerStoreys(plan: Plan, whole: WholeHomeLayout | null = null): LowerStorey[] {
  const shown = shownStorey(plan);
  const lower = storeysOf(plan).filter(storey => storey.level < shown.level);
  const list: LowerStorey[] = [];
  const apart = whole === 'apart';
  const flat = plan.dwelling === 'flat' && !plan.buildings?.length;
  const site = !whole && lower.length && !flat ? buildingsOf(plan) : [];
  // side by side: each floor under the top one a step aside, by the widest floor and the gap, on the ground
  const xs = apart
    ? storeysOf(plan).flatMap(facts =>
        storeyAsPlan(plan, facts.id).rooms.flatMap(room => room.polygon.map(([x]) => x)),
      )
    : [];
  const step = xs.length ? Math.max(...xs) - Math.min(...xs) + WHOLE_HOME_GAP_METRES : 0;
  // and the floors' names on the ground, before the home's front edge (the plan's lowest y), under each floor's middle
  const ys = apart
    ? storeysOf(plan).flatMap(facts =>
        storeyAsPlan(plan, facts.id).rooms.flatMap(room => room.polygon.map(([, y]) => y)),
      )
    : [];
  const labelY = ys.length ? Math.min(...ys) - WHOLE_HOME_LABEL_METRES : 0;
  const middleX = (rooms: Plan['rooms']): number => {
    const own = rooms.flatMap(room => room.polygon.map(([x]) => x));
    return own.length ? (Math.min(...own) + Math.max(...own)) / 2 : 0;
  };
  let y = 0;
  let dx = 0;
  // what the floors over the next one cover, walls included (stacked only: side by side, each floor stands on the ground)
  let over: MultiPolygon = apart ? [] : footprintOf(storeyAsPlan(plan, shown.id));
  for (const facts of lower) {
    const level = plan.buildings?.length ? withStoreyShown(plan, facts.id) : storeyAsPlan(plan, facts.id);
    y -= ceilingOf(level) + STOREY_SLAB;
    dx -= step;
    const drawn = {...level, rooms: drawableRooms(level.rooms)};
    const detached = site.length > 1 ? splitDetached(drawn, site, y) : undefined;
    if (detached) list.push(detached.open);
    const storey = detached?.rest ?? drawn;
    const {rooms} = storey;
    if (!rooms.length) continue;
    const walls = tryPlanWalls(storey, detached ? site : undefined);
    if (!walls) continue;
    const stairs = storey.furniture.filter(isStairs).map(item => withRoomUnder(storey, item));
    // A basement is a hole in the ground under its own rooms: the ground floor around it rests on earth, not on a
    // building mass down to the cellar's floor (it would read as a ghost basement storey).
    const filler = apart || facts.level < 0 ? [] : overhang(over, walls.g.footprint);
    const wing = whole ? [] : notUnder(walls.g.footprint, over);
    if (!apart) over = joined(roofedFootprint(walls.g, rooms), filler);
    const open = whole ? [] : rooms.filter(openToSky);
    list.push({
      walls: walls.g,
      openings: walls.ops,
      y: apart ? 0 : y,
      stairs,
      under: facts.level === shown.level - 1,
      ...(filler.length ? {filler} : {}),
      ...(wing.length ? {wing} : {}),
      ...(open.length
        ? {
            outdoor: {
              rooms: open,
              items: itemsIn(storey, open),
              ...wallsFacingTheSky(walls.g, open, walls.ops),
            },
          }
        : {}),
      ...(whole
        ? {
            whole: {
              id: facts.id,
              rooms,
              items: planFurniture(storey, {open: new Map()}).filter(item => !isStairs(item)),
              doorLooks: walls.looks,
              ...(apart
                ? {
                    apart: {
                      dx,
                      label: {name: facts.name, x: middleX(rooms) + dx, y: labelY},
                      shownLabel: {name: shown.name, x: middleX(drawableRooms(plan.rooms)), y: labelY},
                    },
                  }
                : {}),
            },
          }
        : {}),
    });
  }
  return list;
}

/** A floor's outline with its walls, its terraces and balconies left out (overhang.ts roofedFootprint); none when its walls do not build. */
function footprintOf(storey: Plan): MultiPolygon {
  const rooms = drawableRooms(storey.rooms);
  if (!rooms.length) return [];
  const walls = tryPlanWalls({...storey, rooms});
  return walls ? roofedFootprint(walls.g, rooms) : [];
}

/** The furniture standing in these rooms (its middle inside one), staircases left out. */
function itemsIn(storey: Plan, rooms: Room[]): SceneItem[] {
  return planFurniture(storey, {open: new Map()}).filter(
    item => !isStairs(item) && rooms.some(room => pointIn([item.x, item.y], room.polygon)),
  );
}

/** A staircase (catalog STAIR_MODELS): it goes up through the floor over it, which has an opening there (D-145). */
export {isStairs};

/** Where a staircase comes through the floor: its outline on the plan (the floor over it is open there). */
export const stairwell = (item: FurnitureItem): Outline => itemOutline(item).pts;

/**
 * The whole home seen at once: the rooms of the floors under the one shown where a lamp is on, as `floor|room` (scene.ts
 * setBelowLit). lampOn: Home Assistant's state where it has the lamp, else the plan's (the editor's Preview, the card).
 */
export function litRoomsBelow(plan: Plan, lampOn: (lamp: PlanLight) => boolean): string[] {
  const lit: string[] = [];
  for (const facts of storeysOf(plan)) {
    if (facts.id === shownStorey(plan).id) continue;
    for (const lamp of storeyAsPlan(plan, facts.id).lights) {
      if (!lamp.placed || !lamp.room) continue;
      if (lampOn(lamp)) lit.push(`${facts.id}|${lamp.room}`);
    }
  }
  return lit;
}

/**
 * What moves in the openings of the floors under the one shown, as Home Assistant says (scene.ts setBelowOpenings): the windows
 * and the doors with a sensor (D-152, D-149) and the garage doors. The whole home seen at once draws them as the floor shown's.
 */
export function openingsBelow(plan: Plan, ha: Parameters<typeof liveScene>[1]): StoreyOpenings[] {
  const shown = shownStorey(plan);
  return storeysOf(plan)
    .filter(storey => storey.level < shown.level)
    .map(({id}) => {
      const {windows, doors, garages} = liveScene(storeyAsPlan(plan, id), ha);
      return {floor: id, windows, doors, garages};
    });
}

/** What lowerStoreys reads: the 3D view builds the floors under the one shown again only when it changes. */
export function lowerStoreysKey(plan: Plan, whole: WholeHomeLayout | null = null): string {
  const shown = shownStorey(plan);
  const lower = (plan.storeys ?? []).filter(storey => storey.level < shown.level);
  return JSON.stringify([
    shown.id,
    shown.level,
    // A level above the one shown can join an outbuilding to the house.
    !whole && lower.length
      ? [
          plan.dwelling,
          !!plan.buildings?.length,
          plan.storeys
            ?.filter(floor => floor.level > shown.level)
            .map(floor => [floor.id, floor.rooms, floor.wall]),
        ]
      : null,
    wallSettings(plan),
    whole,
    // the floor shown's outline: what reaches past the floors under it (overhang.ts)
    whole === 'apart' ? null : [storeyAsPlan(plan, shown.id).rooms, storeyAsPlan(plan, shown.id).wall],
    // the furniture: drawn whole, or on a terrace of a floor drawn as a block
    lower.map(storey => storey.furniture),
    lower.map(storey => [
      storey.id,
      storey.level,
      storey.wall,
      storey.rooms,
      storey.openings,
      storey.furniture.filter(isStairs),
    ]),
    plan.wall,
  ]);
}
