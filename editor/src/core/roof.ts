// The home's roof from its plan: which parts of the home it covers and how high, its shapes (core/roof-shape.ts)
// and its 3D (core/roof3d.ts).
//
// As Home Designer builds its roof over every outer wall with no wall over it: the top floor's outline, and each floor's part
// that no floor over it covers (a garage beside a two-storey house), each at its own walls' top. An outdoor room is covered
// as its walls have it: with walls all round (a patio's posts, a porch, a loggia; the plan's outdoor rooms have walls to the
// ceiling, their open sides wide openings) it is under the roof, as its frame would stand bare without one; with a railing in
// place of a wall at some edge (an open terrace), or a garden, it is open. A press on it in the "Outside" step turns it the
// other way (roof.rooms), or gives it a roof of its own (roof.own, core/roof-canopy.ts). What lies under an upper
// floor's terrace has none. Only the top floor shown gets one: with a floor over the one shown, what is drawn has no roof of
// its own.

import {buildingsOf, buildingHeight, type Building} from './buildings.ts';
import pc from 'polygon-clipping';
import * as THREE from 'three';
import {ceilingOf, pointIn, STOREY_SLAB} from './geometry.ts';
import {wallDefaults} from './plan.ts';
import {outdoorKind, roomKind} from './overview.ts';
import {openToSky} from './overhang.ts';
import {drawableRooms, tryPlanWalls} from './plan-scene.ts';
import {canopyShape, givenWay, type CanopyPlace} from './roof-canopy.ts';
import {toSegment} from './roof-lines.ts';
import {openRoomCut} from './roof-open-rooms.ts';
import {roofObject} from './roof3d.ts';
import {laidSolar} from './solar-panels.ts';
import {solarObject} from './solar-panels3d.ts';
import {
  atEnd,
  OVER_WALLS,
  roofShape,
  signedArea,
  withGables,
  type RoofEdge,
  type RoofPart,
  type RoofShape,
  type SkeletonOf,
} from './roof-shape.ts';
import {acrossChoice, gableChoices, markDistance, type AcrossChoice} from './roof-turn.ts';
import {shownStorey, storeyAsPlan, storeysOf} from './storeys.ts';
import type {MultiPolygon, OwnRoof, Plan, Point, RoofPlan, Room} from './types.ts';

/** A part smaller than this gets no roof, metres². */
const SMALLEST_PART = 2;
/**
 * A part thinner than this gets none either: its area over its outline's length, metres (a band of wall is half its
 * thickness, about 0.1; a room's part, a metre or more).
 */
const THINNEST_PART = 0.3;

/** A room outdoors: a terrace, a balcony, a patio, a porch (by its railing or its name). */
export function outdoorRoom(room: Room): boolean {
  return openToSky(room) || roomKind(room.name) === 'balcony';
}

/**
 * Whether the roof covers an outdoor room when nobody chose: one with walls all round is under it (a covered patio, a porch, a
 * loggia), one with a railing at some edge (an open terrace, a balcony) or a garden is open.
 */
export function coveredUsually(room: Room): boolean {
  return !openToSky(room) && outdoorKind(room.name) !== 'garden';
}

/** What a room's choice is kept under in roof.rooms: its floor's id and its own (two floors may have rooms of one id). */
export function roomKey(floorId: string, roomId: string): string {
  return `${floorId}/${roomId}`;
}

/** Whether the house's roof covers an outdoor room: as chosen, or by its kind; one with a roof of its own is left to it. */
function covers(roof: RoofPlan, floorId: string, room: Room): boolean {
  if (roof.own?.[roomKey(floorId, room.id)]) return false;
  const chosen = roof.rooms?.[roomKey(floorId, room.id)];
  if (chosen !== undefined) return chosen;
  return coveredUsually(room);
}

/** An outdoor room the roof may cover or leave open, on the floor shown or one under it, with nothing over it. */
export interface OutdoorPart {
  room: Room;
  /** Its key in roof.rooms (roomKey). */
  key: string;
  /** The house's roof covers it now. */
  covered: boolean;
  /** The roof of its own it has; null: none. */
  own: OwnRoof | null;
  /** What stands round it, for a roof of its own (core/roof-canopy.ts). */
  place: CanopyPlace;
}

/** The outdoor rooms a press in the "Outside" step covers or opens: no floor over them, the floor shown's first. */
export function outdoorParts(plan: Plan, roof: RoofPlan, building?: Building): OutdoorPart[] {
  const shown = shownStorey(plan);
  const floors = storeysOf(plan)
    .filter(floor => floor.level <= shown.level)
    .sort((a, b) => b.level - a.level);
  const parts: OutdoorPart[] = [];
  const upper: Room[] = [];
  let base = 0;
  floors.forEach((facts, index) => {
    const storey = facts.id === shown.id ? plan : storeyAsPlan(plan, facts.id);
    if (index > 0) base -= ceilingOf(storey) + STOREY_SLAB;
    const rooms = drawableRooms(building ? (building.rooms.get(facts.id) ?? []) : storey.rooms);
    const house = rooms.filter(room => !outdoorRoom(room) || covers(roof, facts.id, room));
    const above = upper.slice();
    const isUnderFloor = (point: Point): boolean => above.some(over => pointIn(point, over.polygon));
    for (const room of rooms) {
      if (!outdoorRoom(room) || isUnderFloor(middleOf(room.polygon))) continue;
      const key = roomKey(facts.id, room.id);
      const place: CanopyPlace = {
        room,
        rooms,
        house: house.filter(other => other !== room),
        outer: wallDefaults(storey).outer,
        floor: base,
        top: base + (building ? buildingHeight(building, storey) : ceilingOf(storey)) + OVER_WALLS,
        isUnderFloor,
      };
      parts.push({room, key, covered: covers(roof, facts.id, room), own: roof.own?.[key] ?? null, place});
    }
    upper.push(...rooms);
  });
  return parts;
}

// What of the 3D is an outdoor room's own round its outline: its railing, its roof's eaves and the house's wall behind it.
const PART_REACH_METRES = 0.5;
// Over its walls' top: a steep roof of its own.
const PART_RISE_METRES = 2.5;

/**
 * The outdoor room a spot of the 3D is of: its floor, its railing, its own roof or the house's wall over it; null: none. The
 * height is over the shown floor's, metres: what stands under a balcony is not the balcony's.
 */
export function outdoorPartAt(parts: OutdoorPart[], point: Point, height: number): OutdoorPart | null {
  let nearest: OutdoorPart | null = null;
  let nearestAway = PART_REACH_METRES;
  for (const part of parts) {
    const {room, house, floor, top} = part.place;
    if (height < floor - STOREY_SLAB || height > top + PART_RISE_METRES) continue;
    if (pointIn(point, room.polygon)) return part;
    // the house's own roof and rooms beside it are not the outdoor room's
    if (house.some(other => pointIn(point, other.polygon))) continue;
    const away = Math.min(
      ...room.polygon.map((corner, index) =>
        toSegment(point, corner, room.polygon[(index + 1) % room.polygon.length]),
      ),
    );
    if (away >= nearestAway) continue;
    nearest = part;
    nearestAway = away;
  }
  return nearest;
}

/** A point inside a room's outline: its corners' average, or, for an L that leaves it outside, the middle of its widest row. */
function middleOf(polygon: Point[]): Point {
  const average: Point = [
    polygon.reduce((sum, [x]) => sum + x, 0) / polygon.length,
    polygon.reduce((sum, [, y]) => sum + y, 0) / polygon.length,
  ];
  if (pointIn(average, polygon)) return average;
  return polygon[0];
}

/** A ring's length, metres. */
function ringLength(ring: Point[]): number {
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    total += Math.hypot(bx - ax, by - ay);
  }
  return total;
}

/** The parts of the home under a roof, each with its walls' top (the floor shown stands at 0, those under it lower). */
export function roofParts(plan: Plan, roof: RoofPlan, building?: Building): RoofPart[] {
  const shown = shownStorey(plan);
  const floors = storeysOf(plan);
  if (floors.some(floor => floor.level > shown.level)) return [];
  const downwards = floors.filter(floor => floor.level <= shown.level).sort((a, b) => b.level - a.level);
  const parts: RoofPart[] = [];
  let above: MultiPolygon = [];
  let base = 0;
  downwards.forEach((facts, index) => {
    const storey = facts.id === shown.id ? plan : storeyAsPlan(plan, facts.id);
    if (index > 0) base -= ceilingOf(storey) + STOREY_SLAB;
    const rooms = drawableRooms(building ? (building.rooms.get(facts.id) ?? []) : storey.rooms);
    if (!rooms.length) return;
    const walls = tryPlanWalls({...storey, rooms, buildings: undefined});
    if (!walls) return;
    let covered: MultiPolygon = walls.g.footprint;
    try {
      // an outdoor room left open, with its own walls (a patio's low walls, posts); the house's wall beside it stays covered
      const isOpen = (room: Room): boolean => outdoorRoom(room) && !covers(roof, facts.id, room);
      const roofed = rooms.filter(room => !isOpen(room));
      const outdoors = rooms
        .filter(isOpen)
        .map(room => openRoomCut(room, roofed, wallDefaults(storey).outer, roof.form !== 'flat'));
      if (outdoors.length) covered = pc.difference(covered, ...outdoors);
      if (above.length) covered = pc.difference(covered, above);
      above = above.length ? pc.union(above, walls.g.footprint) : walls.g.footprint;
    } catch {
      return;
    }
    for (const polygon of covered) {
      const rings = polygon.map(ring => ring.slice(0, -1).map(([x, y]): Point => [x, y]));
      if (!rings.length || Math.abs(signedArea(rings[0])) < SMALLEST_PART) continue;
      const area =
        Math.abs(signedArea(rings[0])) -
        rings.slice(1).reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0);
      const outline = rings.reduce((sum, ring) => sum + ringLength(ring), 0);
      if (area / outline < THINNEST_PART) continue;
      parts.push({
        rings,
        top: base + (building ? buildingHeight(building, storey) : ceilingOf(storey)) + OVER_WALLS,
      });
    }
  });
  return parts;
}

/**
 * The roof as each part has it: its marks of the fronts turned to (RoofPlan.gables) are its own ones only, so a garage beside
 * the house does not turn with the house's front it stands along.
 */
function roofByPart(parts: RoofPart[], roof: RoofPlan): RoofPlan[] {
  const marks = roof.gables ?? [];
  if (!marks.length || parts.length < 2) return parts.map(() => roof);
  const own = parts.map((): Point[] => []);
  for (const mark of marks) {
    const away = parts.map(part => markDistance(part, roof, mark));
    own[away.indexOf(Math.min(...away))].push(mark);
  }
  return own.map(gables => ({...roof, gables}));
}

/** The house's roof beside the outdoor rooms with a roof of their own, and those roofs after it. */
function withCanopies(house: RoofShape[], plan: Plan, roof: RoofPlan, building?: Building): RoofShape[] {
  if (!roof.own) return house;
  // with a floor over the one shown, what is drawn has no roof (roofParts)
  const level = shownStorey(plan).level;
  if (storeysOf(plan).some(floor => floor.level > level)) return house;
  const planes = house.flatMap(shape => shape.planes);
  const canopies: RoofShape[] = [];
  for (const {own, place} of outdoorParts(plan, roof, building)) {
    const canopy = own && canopyShape(place, own, roof, planes);
    if (canopy) canopies.push(canopy);
  }
  const beside = house.map(shape => canopies.reduce(givenWay, shape));
  return [...beside, ...canopies];
}

/** The roof's shapes over every part, then the outdoor rooms' own roofs; a part whose roof cannot be built is left out. */
export function roofShapes(
  plan: Plan,
  roof: RoofPlan,
  skeletonOf: SkeletonOf,
  buildings?: Building[],
): RoofShape[] {
  const site = buildings ?? (plan.buildings?.length ? buildingsOf(plan) : []);
  if (!site.length) return shapesFor(plan, roof, skeletonOf);
  return site.flatMap(building => {
    const look = building.roof;
    if (!look) return [];
    const shapes = shapesFor(plan, look, skeletonOf, building);
    for (const shape of shapes) shape.building = {key: building.key, look, facade: building.facade};
    return shapes;
  });
}

function shapesFor(plan: Plan, roof: RoofPlan, skeletonOf: SkeletonOf, building?: Building): RoofShape[] {
  const shapes: RoofShape[] = [];
  const parts = roofParts(plan, roof, building);
  const roofs = roofByPart(parts, roof);
  parts.forEach((part, index) => {
    const shape = roofShape(part, roofs[index], skeletonOf);
    if (shape) shapes.push(shape);
  });
  return withCanopies(shapes, plan, roof, building);
}

/** A wall that can be made a gable, though no ridge runs into it by itself, and the roof once it is. */
export interface TurnableWall {
  edge: RoofEdge;
  roof: RoofPlan;
}

/** What can be turned in the roof as it is. */
export interface RoofTurns {
  /** The roof with the house's main ridge turned across, or back where it is turned; null: it cannot be turned well. */
  across: RoofPlan | null;
  /** The main ridge is turned now. */
  isAcross: boolean;
  walls: TurnableWall[];
}

/**
 * The roof without the ends made slopes (RoofPlan.ends) that no ridge runs to now, such as a long wall turned to once: such a
 * wall slopes by itself, and its mark would keep the wall opposite from being a gable.
 */
function withoutIdleSlopes(roof: RoofPlan, shapes: (RoofShape | null)[]): RoofPlan {
  const isEnd = (at: Point): boolean =>
    shapes.some(shape => shape?.edges.some(edge => edge.canGable && atEnd(at, edge)));
  const ends = roof.ends?.filter(({at, kind}) => kind !== 'hip' || isEnd(at));
  return {...roof, ends: ends?.length ? ends : undefined};
}

/** What the "Outside" step offers to turn (core/roof-turn.ts): the ridge of the largest part, and the walls of every part. */
export function roofTurns(
  plan: Plan,
  roof: RoofPlan,
  skeletonOf: SkeletonOf,
  building?: Building,
): RoofTurns {
  const parts = roofParts(plan, roof, building);
  const roofs = roofByPart(parts, roof);
  const shapes = parts.map((part, index) => roofShape(part, roofs[index], skeletonOf));
  const areas = parts.map(part => Math.abs(signedArea(part.rings[0])));
  const main = areas.indexOf(Math.max(...areas));
  /** All the marks, one part's own changed to these. */
  const withOwn = (index: number, gables: Point[]): Point[] =>
    roofs.flatMap((each, other) => (other === index ? gables : (each.gables ?? [])));
  const live = withoutIdleSlopes(roof, shapes);
  const walls: TurnableWall[] = [];
  let across: AcrossChoice | null = null;
  for (const [index, part] of parts.entries()) {
    const shape = shapes[index];
    if (!shape) continue;
    if (index === main) across = acrossChoice(part, roofs[index], shape, skeletonOf);
    const own = {...live, gables: roofs[index].gables};
    for (const {edge, gables} of gableChoices(part, own, shape, skeletonOf)) {
      // a plain gable, whatever its end was marked as before
      const ends = live.ends?.filter(({at}) => !atEnd(at, edge));
      walls.push({edge, roof: withGables({...live, ends}, withOwn(index, gables))});
    }
  }
  if (!across) return {across: null, isAcross: false, walls};
  return {across: withGables(roof, withOwn(main, across.gables)), isAcross: across.isAcross, walls};
}

/** The roof without what stands on it: its solar panels change nothing of its shape. */
export function bareRoof(roof: RoofPlan): RoofPlan {
  const {solar, ...bare} = roof;
  return bare;
}

/** What the roof is built from, as a key: it is built again only when this changes. */
export function roofKey(plan: Plan, roof: RoofPlan | null): string {
  if (!roof) return 'none';
  return JSON.stringify([
    bareRoof(roof),
    plan.roof === roof ? true : plan.roof && bareRoof(plan.roof),
    plan.buildings,
    plan.rooms,
    plan.wall,
    plan.storey,
    plan.storeys?.map(storey => [storey.id, storey.level, storey.rooms, storey.wall]),
  ]);
}

/** What the solar panels are laid by besides the roof's shapes, as a key; 'none': the roof has no panels. */
export function solarKey(plan: Plan): string {
  const blocks = plan.roof?.solar?.blocks;
  return blocks?.length ? JSON.stringify([blocks, plan.north ?? 0]) : 'none';
}

/** The solar panels in 3D on the roof's shapes, the block `chosen` marked; null: there are none. */
export function solarIn3d(shapes: RoofShape[], plan: Plan, chosen?: number | null): THREE.Group | null {
  return solarObject(laidSolar(shapes, plan.roof?.solar, plan.north), chosen);
}

/** The roof in 3D from its shapes (roofShapes); null when no part of the home can have one. */
export function roofIn3d(shapes: RoofShape[], roof: RoofPlan): THREE.Group | null {
  if (!shapes.length) return null;
  return roofObject(shapes, roof);
}
