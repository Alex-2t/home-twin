// The home's roof from its plan: which parts of the home it covers and how high, its shapes (core/roof-shape.ts)
// and its 3D (core/roof3d.ts).
//
// As Home Designer builds its roof over every outer wall with no wall over it: the top floor's outline, and each floor's part
// that no floor over it covers (a garage beside a two-storey house), each at its own walls' top. An outdoor room is covered
// as its walls have it: with walls all round (a patio's posts, a porch, a loggia; the plan's outdoor rooms have walls to the
// ceiling, their open sides wide openings) it is under the roof, as its frame would stand bare without one; with a railing in
// place of a wall at some edge (an open terrace), or a garden, it is open. A press on it in the "Outside" step turns it the
// other way (roof.rooms). What lies under an upper
// floor's terrace has none. Only the top floor shown gets one: with a floor over the one shown, what is drawn has no roof of
// its own.

import pc from 'polygon-clipping';
import * as THREE from 'three';
import {ceilingOf, pointIn, STOREY_SLAB} from './geometry.ts';
import {wallDefaults} from './plan.ts';
import {outdoorKind, roomKind} from './overview.ts';
import {openToSky} from './overhang.ts';
import {drawableRooms, tryPlanWalls} from './plan-scene.ts';
import {roofObject} from './roof3d.ts';
import {roofShape, signedArea, type RoofPart, type RoofShape, type SkeletonOf} from './roof-shape.ts';
import {shownStorey, storeyAsPlan, storeysOf} from './storeys.ts';
import type {MultiPolygon, Plan, Point, RoofPlan, Room} from './types.ts';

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

/** Whether the roof covers an outdoor room: as chosen, or by its kind. */
function covers(roof: RoofPlan, floorId: string, room: Room): boolean {
  const chosen = roof.rooms?.[roomKey(floorId, room.id)];
  if (chosen !== undefined) return chosen;
  return coveredUsually(room);
}

/** An outdoor room the roof may cover or leave open, on the floor shown or one under it, with nothing over it. */
export interface OutdoorPart {
  room: Room;
  /** Its key in roof.rooms (roomKey). */
  key: string;
  /** The roof covers it now. */
  covered: boolean;
}

/** The outdoor rooms a press in the "Outside" step covers or opens: no floor over them, the floor shown's first. */
export function outdoorParts(plan: Plan, roof: RoofPlan): OutdoorPart[] {
  const shown = shownStorey(plan);
  const floors = storeysOf(plan)
    .filter(floor => floor.level <= shown.level)
    .sort((a, b) => b.level - a.level);
  const parts: OutdoorPart[] = [];
  const upper: Room[] = [];
  for (const facts of floors) {
    const storey = facts.id === shown.id ? plan : storeyAsPlan(plan, facts.id);
    const rooms = drawableRooms(storey.rooms);
    for (const room of rooms) {
      if (!outdoorRoom(room)) continue;
      const middle = middleOf(room.polygon);
      if (upper.some(over => pointIn(middle, over.polygon))) continue;
      parts.push({room, key: roomKey(facts.id, room.id), covered: covers(roof, facts.id, room)});
    }
    upper.push(...rooms);
  }
  return parts;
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

/** A room's outline grown by `by` all round (its copies moved every way, joined): with its own walls. */
function withItsWalls(room: Room, by: number): MultiPolygon {
  const ring = [...room.polygon, room.polygon[0]].map(([x, y]): [number, number] => [x, y]);
  const moved = (dx: number, dy: number): MultiPolygon => [
    [ring.map(([x, y]): [number, number] => [x + dx, y + dy])],
  ];
  const ways: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  return pc.union(moved(0, 0), ...ways.map(([dx, dy]) => moved(dx * by, dy * by)));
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
export function roofParts(plan: Plan, roof: RoofPlan): RoofPart[] {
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
    const rooms = drawableRooms(storey.rooms);
    if (!rooms.length) return;
    const walls = tryPlanWalls({...storey, rooms});
    if (!walls) return;
    let covered: MultiPolygon = walls.g.footprint;
    try {
      // an outdoor room left open, with its own walls (a patio's low walls, posts): the house's wall beside it goes too, its
      // eaves cover it
      const outdoors = rooms
        .filter(room => outdoorRoom(room) && !covers(roof, facts.id, room))
        .map(room => withItsWalls(room, wallDefaults(storey).outer + 0.02));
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
      parts.push({rings, top: base + ceilingOf(storey) + 0.02});
    }
  });
  return parts;
}

/** The roof's shapes over every part; a part whose roof cannot be built is left out. */
export function roofShapes(plan: Plan, roof: RoofPlan, skeletonOf: SkeletonOf): RoofShape[] {
  const shapes: RoofShape[] = [];
  for (const part of roofParts(plan, roof)) {
    const shape = roofShape(part, roof, skeletonOf);
    if (shape) shapes.push(shape);
  }
  return shapes;
}

/** What the roof is built from, as a key: it is built again only when this changes. */
export function roofKey(plan: Plan, roof: RoofPlan | null): string {
  if (!roof) return 'none';
  return JSON.stringify([
    roof,
    plan.rooms,
    plan.wall,
    plan.storey,
    plan.storeys?.map(storey => [storey.id, storey.level, storey.rooms, storey.wall]),
  ]);
}

/** The roof in 3D from its shapes (roofShapes); null when no part of the home can have one. */
export function roofIn3d(shapes: RoofShape[], roof: RoofPlan): THREE.Group | null {
  if (!shapes.length) return null;
  return roofObject(shapes, roof);
}
