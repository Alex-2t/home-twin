// Sides too short to be a wall, taken out of an outline. Two rooms whose outer walls are a couple of centimetres out of line make one
// room with a step of that size when they are merged, and two rooms merged across a slanted wall one with sides of a millimetre. A
// room with such a side is no valid plan (geometry.ts validate), and its 3D stops.
import pc from 'polygon-clipping';
import {LEAST_SIDE, mpArea, poly, segDist} from './geometry.ts';
import type {Outline, Point, Vector} from './types.ts';

/** How far a corner may move along its wall to where that wall meets another, metres. */
const FARTHEST_MOVE = 0.15;
/** The sine of the least angle two walls are taken to meet at. */
const LEAST_ANGLE = 0.02;
/** A corner this close to the line between the ones beside it is a leftover of the merge, not a corner, metres. */
const NO_CORNER = 0.003;
/** How much of another room an outline may take, square metres: less than validate reports. */
const LEAST_OVERLAP = 5e-5;
/** A wall turned a little is worse than one moved: the floor it takes or gives counts this many times. */
const TURNED_COUNTS = 3;

/** An outline with one short side less, and whether a wall of it has turned for that. */
interface Shorter {
  outline: Outline;
  hasTurned: boolean;
}

const distance = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Where the lines a–b and c–d meet, if that is near the corner that would move there. */
function meeting(a: Point, b: Point, c: Point, d: Point, corner: Point): Point | null {
  const u: Vector = [b[0] - a[0], b[1] - a[1]];
  const v: Vector = [d[0] - c[0], d[1] - c[1]];
  const cross = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(cross) < LEAST_ANGLE * Math.hypot(...u) * Math.hypot(...v)) return null;
  const share = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / cross;
  const point: Point = [+(a[0] + u[0] * share).toFixed(4), +(a[1] + u[1] * share).toFixed(4)];
  return distance(point, corner) <= FARTHEST_MOVE ? point : null;
}

/** The ways to take a short side out: from its start to the next corner is the side. */
function waysWithout(outline: Outline, side: number): Shorter[] {
  const [start, end, ...rest] = [...outline.slice(side), ...outline.slice(0, side)];
  const [after, secondAfter] = rest;
  const before = rest[rest.length - 1];
  const secondBefore = rest[rest.length - 2];
  const ways: Shorter[] = [
    {outline: [start, ...rest], hasTurned: true},
    {outline: [end, ...rest], hasTurned: true},
  ];
  // the walls beside it go on until they meet
  const corner = meeting(before, start, end, after, start);
  if (corner) ways.push({outline: [corner, ...rest], hasTurned: false});
  if (rest.length < 3) return ways;
  // a step between two walls: the one after it moves into line with the one before, or the other way round
  const movedAfter = meeting(before, start, after, secondAfter, after);
  if (movedAfter) ways.push({outline: [movedAfter, ...rest.slice(1)], hasTurned: false});
  const movedBefore = meeting(end, after, secondBefore, before, before);
  if (movedBefore) ways.push({outline: [...rest.slice(0, -1), movedBefore], hasTurned: false});
  return ways;
}

/**
 * The outline without sides under 5 cm, each taken out the way that changes the floor least, turns no wall if it can, and takes
 * nothing of the other rooms.
 */
export function withoutShortSides(outline: Outline, otherRooms: Outline[]): Outline {
  const others = otherRooms.map(poly);
  const takes = (points: Outline): number =>
    others.reduce((most, other) => Math.max(most, mpArea(pc.intersection(poly(points), other))), 0);
  const cost = (way: Shorter, from: Outline): number => {
    const changed = mpArea(pc.xor(poly(from), poly(way.outline))) * (way.hasTurned ? TURNED_COUNTS : 1);
    const taken = takes(way.outline);
    return taken > LEAST_OVERLAP ? 1000 + taken : changed;
  };

  let points = outline;
  while (points.length > 3) {
    const lengths = points.map((point, i) => distance(point, points[(i + 1) % points.length]));
    const shortest = Math.min(...lengths);
    if (shortest >= LEAST_SIDE) break;
    const from = points;
    const costs = waysWithout(points, lengths.indexOf(shortest)).map(way => ({way, cost: cost(way, from)}));
    points = costs.reduce((best, next) => (next.cost < best.cost ? next : best)).way.outline;
  }
  if (points === outline) return outline;

  for (let i = 0; i < points.length && points.length > 3; i++) {
    const before = points[(i - 1 + points.length) % points.length];
    const after = points[(i + 1) % points.length];
    if (segDist(points[i], before, after)[0] > NO_CORNER) continue;
    const straight = points.filter((_, k) => k !== i);
    if (takes(straight) > LEAST_OVERLAP) continue;
    points = straight;
    i = -1; // the corners beside it may be on a straight run now
  }
  return points;
}
