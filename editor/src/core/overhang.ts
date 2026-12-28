// What a floor under another leaves uncovered, and which rooms are open to the sky (D-145, the 13.12 walks).
// A floor reaching past the one under it (a penthouse's upper floor over the building's common stair, which the plan does
// not draw) stands on a plain mass of the building there, so it does not hang in the air. A terrace or an open balcony of a
// floor drawn under the one shown has no ceiling over it.

import pc from 'polygon-clipping';
import {pointIn} from './geometry.ts';
import type {MultiPolygon, PlacedOpening, Room, WallBand, WallPlan} from './types.ts';

/** How far apart two floors' outlines may lie and still count as one wall over the other, metres. */
export const OVERHANG_TOLERANCE = 0.12;
/** A piece of an upper floor reaching past the one under it, narrower than this or smaller in area, is left without a mass. */
const OVERHANG_MIN_WIDTH = 0.4;
const OVERHANG_MIN_AREA = 0.5;

/** The outline grown by `by` metres along both axes: the union of its copies moved left, right, up and down. */
function grown(shape: MultiPolygon, by: number): MultiPolygon {
  const moved = (dx: number, dy: number): MultiPolygon =>
    shape.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x + dx, y + dy] as [number, number])));
  return pc.union(shape, moved(by, 0), moved(-by, 0), moved(0, by), moved(0, -by));
}

/** A closed ring's area, metres². */
function ringArea(ring: [number, number][]): number {
  let twice = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[i + 1];
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

/** A closed ring's length, metres. */
function ringLength(ring: [number, number][]): number {
  let length = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    length += Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]);
  }
  return length;
}

/**
 * What of `over` (the floor above, walls included) stands over no part of `under` (the floor below): the pieces a mass of
 * the building fills. Pieces narrower than OVERHANG_MIN_WIDTH are left out (two floors drawn a few centimetres apart are
 * one wall over the other), and the pieces kept reach back to `under` with no gap. A part of `over` that touches no
 * part of `under` is another building on its own (a shed beside the house); it gets no mass under it, down to the
 * lowest floor.
 */
export function overhang(over: MultiPolygon, under: MultiPolygon): MultiPolygon {
  if (!over.length) return [];
  if (!under.length) return over;
  try {
    const reach = grown(under, OVERHANG_TOLERANCE);
    // Each polygon of a union is one connected piece: keep only the ones that meet `under` (walls included), so a
    // detached outbuilding at ground level does not hang its own basement-sized block under it.
    const sameBuilding = pc.union(over).filter(polygon => pc.intersection([polygon], reach).length > 0);
    if (!sameBuilding.length) return [];
    const loose = pc.difference(sameBuilding, reach);
    const kept = loose.filter(polygon => {
      const outer = polygon[0];
      const area = ringArea(outer) - polygon.slice(1).reduce((sum, hole) => sum + ringArea(hole), 0);
      const width = (2 * area) / ringLength(outer);
      return area >= OVERHANG_MIN_AREA && width >= OVERHANG_MIN_WIDTH;
    });
    if (!kept.length) return [];
    return pc.difference(pc.intersection(sameBuilding, grown(kept, OVERHANG_TOLERANCE * 1.5)), under);
  } catch {
    return [];
  }
}

/** What of a floor (walls included) has no floor over it: a one-storey wing, under a roof of its own. */
export function notUnder(floor: MultiPolygon, over: MultiPolygon): MultiPolygon {
  if (!floor.length || !over.length) return floor;
  try {
    return pc.difference(floor, over);
  } catch {
    return [];
  }
}

/** Both outlines as one. */
export function joined(a: MultiPolygon, b: MultiPolygon): MultiPolygon {
  if (!b.length) return a;
  if (!a.length) return b;
  try {
    return pc.union(a, b);
  } catch {
    return a;
  }
}

/** A room open to the sky: a terrace or an open balcony, with a railing in place of a wall at some edge (geometry.ts RAIL). */
export const openToSky = (room: Room): boolean =>
  !room.solid && (room.rail ?? []).some(height => (height ?? 0) > 0);

/**
 * What of a floor has a floor of its own over it all the way down: its outline with its walls, its rooms open to the sky
 * and their railings taken out (a balcony reaching past the floor under it stays a balcony, with nothing under it).
 */
export function roofedFootprint(walls: WallPlan, rooms: Room[]): MultiPolygon {
  const open = rooms.filter(openToSky);
  if (!open.length) return walls.footprint;
  try {
    return pc.difference(
      walls.footprint,
      ...open.map(room => [[...room.polygon, room.polygon[0]] as [number, number][]]),
      ...(walls.rails || []).map(band => band.mp),
    );
  } catch {
    return walls.footprint;
  }
}

/** How far from a terrace's edge a wall's band may lie and still face it, metres (the room's outline is the wall's inner face). */
const FACING_REACH = 0.05;
/** How far from a terrace's edge an opening's middle may lie and still open onto it: across a thick wall, metres. */
const OPENING_REACH = 0.4;

/**
 * The walls between a floor's rooms and its terraces, which a floor drawn as a block (outer walls only) must still draw:
 * seen from over the terrace they are the house's front. Also the openings in them, by index: the block's panes.
 */
export function wallsFacingTheSky(
  walls: WallPlan,
  open: Room[],
  openings: PlacedOpening[],
): {bands: WallBand[]; openings: number[]} {
  if (!open.length) return {bands: [], openings: []};
  const terraces: MultiPolygon = open.map(room => [[...room.polygon, room.polygon[0]] as [number, number][]]);
  try {
    const near = grown(terraces, FACING_REACH);
    const bands = walls.interior.filter(band => pc.intersection(band.mp, near).length > 0);
    const reach = grown(terraces, OPENING_REACH);
    const onto = openings
      .map((opening, index) => ({opening, index}))
      .filter(({opening, index}) => {
        if (walls.openingSide[index]) return false;
        const middle: [number, number] = [
          (opening.a[0] + opening.b[0]) / 2,
          (opening.a[1] + opening.b[1]) / 2,
        ];
        return reach.some(polygon => pointIn(middle, polygon[0]));
      })
      .map(({index}) => index);
    return {bands, openings: onto};
  } catch {
    return {bands: [], openings: []};
  }
}
