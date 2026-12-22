// A home's fronts, for a gable on a wall the ridge does not run into by itself: the ridge turned across the home.
//
// The straight skeleton (core/roof-shape.ts) runs a ridge along each wing's longer side, and only the walls it runs into can
// be gables. To turn it, the front that is to be a gable is carried far out, its side walls with it: the wing is then longer
// that way, its ridge runs to the front, and the roof is cut back at the real wall. So any skeleton builder does, with no
// weights for the walls.
//
// A front is a side of the home as one sees it from there, not one wall: a wall with a shallow step in it (a bay, an entrance
// set back) is one front, or the gable would stand on a piece of it.

import {crossesItself, distance, dot, minus, outwards, unit} from './roof-lines.ts';
import type {Point} from './types.ts';

/** A side of the outline as one front: its walls and the steps between them, and the straight line they stand behind. */
export interface Facade {
  /** The corner its first wall starts at, and how many of the outline's walls it takes, its steps counted. */
  from: number;
  walls: number;
  /** Its front line, at its outermost wall, from one side wall's line to the other's. */
  a: Point;
  b: Point;
  /** The way it faces (plan, unit). */
  out: Point;
}

/** An outline with some of its fronts to be gables: straight at those fronts, and the same with them carried out. */
export interface FrontedOutline {
  /** The real outline, each front straight at its front line. */
  ring: Point[];
  /** The same corners with each front carried out: what the skeleton is built on. */
  carried: Point[];
  fronts: Front[];
}

/** A front of a FrontedOutline: the wall of its `ring` it is, the way it faces, the corners of the home's walls behind it. */
export interface Front {
  wall: number;
  out: Point;
  corners: Point[];
}

/** Two walls face one way when their ways out part by less than this (a dot product): about 14 degrees. */
const SAME_WAY = 0.97;
/** A step's wall and a front's side walls stand across the front: their ways out along it at most this (about 17 degrees). */
const ACROSS = 0.3;
/** A piece of a front set back from its longest wall counts as the front's when it is at least this share of that wall. */
const REAL_PIECE = 0.25;
/** A front narrower than this is no gable of its own, metres. */
const NARROWEST_FRONT = 1.5;
/** How far a carried front goes out past its own width, metres. */
const CARRY_MARGIN = 1;

/** The middle of a front's line: its mark on the plan (RoofPlan.gables). */
export function facadeMiddle(facade: Facade): Point {
  return [(facade.a[0] + facade.b[0]) / 2, (facade.a[1] + facade.b[1]) / 2];
}

/** The point where the line through `from` along `way` comes `far` out along `out`. */
function reachedOut(from: Point, way: Point, out: Point, far: number): Point {
  const reach = (far - dot(out, from)) / dot(way, out);
  return [from[0] + way[0] * reach, from[1] + way[1] * reach];
}

/** The front the wall `base` belongs to, its steps up to `depth` metres deep; null when its ends do not turn away from it. */
function facadeOf(ring: Point[], outs: Point[], base: number, depth: number): Facade | null {
  const count = ring.length;
  const turn = (index: number): number => ((index % count) + count) % count;
  const out = outs[base];
  const wallLength = (wall: number): number => distance(ring[wall], ring[turn(wall + 1)]);
  /** Whether the outline turns away from the front at a corner (the home's own corner), not back out towards it. */
  const turnsAway = (corner: number): boolean => {
    const before = outs[turn(corner - 1)];
    const after = minus(ring[turn(corner + 1)], ring[corner]);
    return dot(before, after) < 0;
  };
  /** Whether the front goes on over a step to the next wall: one facing the same way, not too far in or out. */
  const goesOn = (step: number, next: number, corner: number): boolean => {
    const offset = Math.abs(dot(out, minus(ring[next], ring[base])));
    if (dot(outs[next], out) < SAME_WAY || offset > depth || Math.abs(dot(outs[step], out)) > ACROSS)
      return false;
    // out over a bay always; back to a piece set further in only when it is a real part of the front
    return !turnsAway(corner) || wallLength(next) >= REAL_PIECE * wallLength(base);
  };
  let first = base;
  let last = base;
  // a front leaves at least its two side walls and the wall behind
  const hasRoom = (): boolean => count - turn(last - first) >= 5;
  while (hasRoom() && goesOn(turn(last + 1), turn(last + 2), turn(last + 1))) last = turn(last + 2);
  while (hasRoom() && goesOn(turn(first - 1), turn(first - 2), first)) first = turn(first - 2);
  const end = turn(last + 1);
  if (!turnsAway(first) || !turnsAway(end)) return null;
  const sideBefore = turn(first - 1);
  if (Math.abs(dot(outs[sideBefore], out)) > ACROSS || Math.abs(dot(outs[end], out)) > ACROSS) return null;
  const walls = turn(last - first) + 1;
  let far = -Infinity;
  for (let i = 0; i <= walls; i++) far = Math.max(far, dot(out, ring[turn(first + i)]));
  const wayFirst = unit(minus(ring[first], ring[sideBefore]));
  const wayEnd = unit(minus(ring[end], ring[turn(end + 1)]));
  const a = reachedOut(ring[first], wayFirst, out, far);
  const b = reachedOut(ring[end], wayEnd, out, far);
  if (distance(a, b) < NARROWEST_FRONT) return null;
  return {from: first, walls, a, b, out};
}

/** Every front of the outline, the longest walls' first, with steps up to `depth` metres deep; each wall in one front. */
export function facadesOf(ring: Point[], depth: number): Facade[] {
  const count = ring.length;
  const outs = outwards(ring, true);
  const longestFirst = ring
    .map((corner, wall) => ({wall, size: distance(corner, ring[(wall + 1) % count])}))
    .sort((a, b) => b.size - a.size);
  const taken = new Set<number>();
  const facades: Facade[] = [];
  for (const {wall} of longestFirst) {
    if (taken.has(wall)) continue;
    const facade = facadeOf(ring, outs, wall, depth);
    if (!facade) continue;
    facades.push(facade);
    for (let i = 0; i < facade.walls; i++) taken.add((facade.from + i) % count);
  }
  return facades;
}

/**
 * The outline with these fronts to be gables; null when two of them share a corner (two walls that meet cannot both be
 * gables) or one carried out would run into the rest of the home.
 */
export function withFronts(ring: Point[], facades: Facade[]): FrontedOutline | null {
  const count = ring.length;
  const cornersTaken = new Set<number>();
  for (const facade of facades) {
    for (let i = 0; i <= facade.walls; i++) {
      const corner = (facade.from + i) % count;
      if (cornersTaken.has(corner)) return null;
      cornersTaken.add(corner);
    }
  }
  const byStart = new Map(facades.map(facade => [facade.from, facade]));
  const straight: Point[] = [];
  const fronts: Front[] = [];
  // from a front's first corner on, so no front is cut in two where the list ends
  const start = facades[0].from;
  for (let i = 0; i < count; i++) {
    const corner = (start + i) % count;
    const facade = byStart.get(corner);
    if (!facade) {
      straight.push(ring[corner]);
      continue;
    }
    const corners: Point[] = [];
    for (let k = 0; k <= facade.walls; k++) corners.push(ring[(facade.from + k) % count]);
    fronts.push({wall: straight.length, out: facade.out, corners});
    straight.push(facade.a, facade.b);
    i += facade.walls;
  }
  if (straight.length < 4 || crossesItself(straight)) return null;
  const carried = straight.slice();
  const size = straight.length;
  for (const {wall, out} of fronts) {
    const end = (wall + 1) % size;
    // out by more than its width, so that the wing is longer this way than across, however shallow the home is
    const reach = distance(straight[wall], straight[end]) + CARRY_MARGIN;
    const far = dot(out, straight[wall]) + reach;
    const wayFirst = unit(minus(straight[wall], straight[(wall - 1 + size) % size]));
    const wayEnd = unit(minus(straight[end], straight[(end + 1) % size]));
    carried[wall] = reachedOut(straight[wall], wayFirst, out, far);
    carried[end] = reachedOut(straight[end], wayEnd, out, far);
  }
  if (crossesItself(carried)) return null;
  return {ring: straight, carried, fronts};
}
