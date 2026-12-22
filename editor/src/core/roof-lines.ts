// Plain geometry in the plan for the roof's outline (core/roof-shape.ts, core/roof-facade.ts): points and ways as [x, y] in
// metres, rings as lists of corners without the first one repeated.

import type {Point} from './types.ts';

export function minus(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1]];
}

export function dot(a: Point, b: Point): number {
  return a[0] * b[0] + a[1] * b[1];
}

export function cross(a: Point, b: Point): number {
  return a[0] * b[1] - a[1] * b[0];
}

export function length(a: Point): number {
  return Math.hypot(a[0], a[1]);
}

export function unit(a: Point): Point {
  const size = length(a) || 1;
  return [a[0] / size, a[1] / size];
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** A ring's signed area: positive when it runs counterclockwise (x right, y up). */
export function signedArea(ring: Point[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    twice += ax * by - bx * ay;
  }
  return twice / 2;
}

/** The ring without a repeated last point. */
export function open(ring: Point[]): Point[] {
  const last = ring[ring.length - 1];
  return ring.length > 1 && distance(ring[0], last) < 1e-9 ? ring.slice(0, -1) : ring.slice();
}

/** The point on the line through `origin` along `way` (unit) nearest to `point`. */
export function ontoLine(point: Point, origin: Point, way: Point): Point {
  const along = dot(minus(point, origin), way);
  return [origin[0] + way[0] * along, origin[1] + way[1] * along];
}

/** Whether the point `r` lies left of the line from `p` to `q` (positive), right of it (negative) or on it (zero). */
function side(p: Point, q: Point, r: Point): number {
  return cross(minus(q, p), minus(r, p));
}

/** Whether the point `r`, on the line through the segment from `p` to `q`, lies within the segment. */
function withinSegment(p: Point, q: Point, r: Point): boolean {
  const withinX = Math.min(p[0], q[0]) - 1e-9 <= r[0] && r[0] <= Math.max(p[0], q[0]) + 1e-9;
  const withinY = Math.min(p[1], q[1]) - 1e-9 <= r[1] && r[1] <= Math.max(p[1], q[1]) + 1e-9;
  return withinX && withinY;
}

/** Whether the segment from `a` to `b` and the one from `c` to `d` cross or touch. */
function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const aSide = side(c, d, a);
  const bSide = side(c, d, b);
  const cSide = side(a, b, c);
  const dSide = side(a, b, d);
  const abAcross = (aSide > 1e-12 && bSide < -1e-12) || (aSide < -1e-12 && bSide > 1e-12);
  const cdAcross = (cSide > 1e-12 && dSide < -1e-12) || (cSide < -1e-12 && dSide > 1e-12);
  if (abAcross && cdAcross) return true;
  // one's end on the other
  if (Math.abs(aSide) <= 1e-12 && withinSegment(c, d, a)) return true;
  if (Math.abs(bSide) <= 1e-12 && withinSegment(c, d, b)) return true;
  if (Math.abs(cSide) <= 1e-12 && withinSegment(a, b, c)) return true;
  return Math.abs(dSide) <= 1e-12 && withinSegment(a, b, d);
}

/** Whether a ring crosses or touches itself: two of its walls that do not follow each other meet. */
export function crossesItself(ring: Point[]): boolean {
  const count = ring.length;
  for (let i = 0; i < count; i++) {
    for (let j = i + 2; j < count; j++) {
      const firstAndLast = i === 0 && j === count - 1;
      if (firstAndLast) continue;
      if (segmentsMeet(ring[i], ring[(i + 1) % count], ring[j], ring[(j + 1) % count])) return true;
    }
  }
  return false;
}

/** Each wall's way out of the roof's area (unit), for a ring that is the outline (outer) or a courtyard (not outer). */
export function outwards(ring: Point[], outer: boolean): Point[] {
  const turn = signedArea(ring) > 0 === outer ? 1 : -1;
  return ring.map((point, i) => {
    const [dx, dy] = unit(minus(ring[(i + 1) % ring.length], point));
    return [dy * turn, -dx * turn];
  });
}

/** How far a point is from the segment from `a` to `b`, metres. */
export function toSegment(point: Point, a: Point, b: Point): number {
  const way = minus(b, a);
  const size = dot(way, way) || 1;
  const along = Math.max(0, Math.min(1, dot(minus(point, a), way) / size));
  return distance(point, [a[0] + way[0] * along, a[1] + way[1] * along]);
}
