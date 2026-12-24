// Skirting boards and door and window trim in the 3D view (D-080). A room read flat without them: one even colour from floor
// to ceiling, nothing to tell where a wall ends and a door begins. Each room gets its own on its own face of the walls, so a
// wall between two rooms has trim on both sides. No trim where there is no wall: an edge whose wall is taken away (wt 0) or a
// railing (rail). Two openings side by side on one wall (a balcony door and its window, a double door) share one post
// between them, as the frame of a balcony block does: each with its own casing there, either casing stood inside the other's
// opening (the owner's plan check, 2026-11-29). No casing round an opening from the floor up to the ceiling with no door: a
// stretch with no wall (the AI build's "no wall here", 2026-12-07), which a casing drew as a white frame round nothing.
import {WALL, area, offset} from './geometry.ts';
import {openSpans, walledSpans} from './open-plan.ts';
import type {OpeningKind, Point, Room, TrimBox, Vector} from './types.ts';

// An opening as the trim reads it: its ends now (openingCoords), its kind and heights.
export interface TrimOpening {
  a?: Point;
  b?: Point;
  kind: OpeningKind;
  /** false: no door in it (the editor's "No door"). */
  leaf?: boolean;
  bottom?: number;
  top?: number;
}
// An opening on one wall: from s0 to s1 along the wall's face, and its index in the list handed in.
interface OpeningSpan {
  opening: TrimOpening;
  index: number;
  s0: number;
  s1: number;
}
// An opening's frame heights: the opening's foot, its casing's foot, and its head.
interface FrameHeights {
  bottom: number;
  casingBottom: number;
  top: number;
}
// The post two openings side by side share: from `from` to `to` along the wall's face, from `bottom` to `top`.
interface SharedPost {
  from: number;
  to: number;
  bottom: number;
  top: number;
}

/** The sizes of the trim, metres. */
export const TRIM = {
  skirtingHeight: 0.09,
  skirtingDepth: 0.014,
  casingWidth: 0.065,
  casingDepth: 0.016,
  liningDepth: 0.002,
  sillDepth: 0.045,
  sillHeight: 0.025,
};

// An opening lies on a room's edge when both its ends are this close to the edge's line.
const ON_EDGE_METRES = 0.35;
// A window this low reaches the floor (a balcony door, a French window): the skirting stops at it.
const FLOOR_WINDOW_METRES = 0.1;
// An opening's head this near the ceiling reaches it (heights are kept to the centimetre).
const CEILING_NEAR_METRES = 0.01;
// Shorter than this, a piece of skirting is left out.
const SHORTEST_METRES = 0.05;
// A wall's thickness at the end of a side, where the wall across it is gone: up to this.
const WALL_END_METRES = 0.15;
// Two openings closer than this on one wall share one post: their own casings would meet or cross.
const SHARED_POST_GAP = 2 * TRIM.casingWidth;

const minus = (a: Point, b: Point): Vector => [a[0] - b[0], a[1] - b[1]];
const plus = (a: Point, b: Vector): Point => [a[0] + b[0], a[1] + b[1]];
const times = (a: Vector, k: number): Vector => [a[0] * k, a[1] * k];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1];

/**
 * A box standing on the plan: its footprint (a closed ring, as the 3D view's prism takes it), its bottom and its top, and the
 * opening it frames (its index; null for skirting).
 */
function box(
  start: Point,
  end: Point,
  inward: Vector,
  depth: number,
  bottom: number,
  top: number,
  opening: number | null = null,
): TrimBox {
  const ring = [start, end, plus(end, times(inward, depth)), plus(start, times(inward, depth)), start];
  return {mp: [[ring]], bottom, top, opening};
}

/**
 * The trim of a home: boxes {mp, bottom, top, opening} on the plan (metres, the plan's x and y; heights above the floor;
 * `opening`: the index of the opening a casing frames, so it hides with its facade).
 * rooms: the plan's rooms; openings: with their ends a, b, kind, bottom and top (openingCoords).
 */
export function trimBoxes(
  rooms: Room[],
  openings: ReadonlyArray<TrimOpening | null>,
  ceiling: number = WALL.height,
): TrimBox[] {
  const boxes: TrimBox[] = [];
  for (const room of rooms) {
    if (room.solid || room.polygon.length < 3) continue;
    const face = offset(room.polygon, -WALL.inner);
    // A room with a corner doubled: its edges and the face's do not pair up; it gets no trim rather than wrong trim.
    if (face.length !== room.polygon.length) continue;
    const turning = area(room.polygon) > 0 ? 1 : -1;
    for (let i = 0; i < room.polygon.length; i++) {
      if ((room.rail?.[i] ?? 0) > 0) continue;
      const next = (i + 1) % room.polygon.length;
      const start = room.polygon[i];
      const end = room.polygon[next];
      const length = Math.hypot(...minus(end, start));
      if (length < SHORTEST_METRES) continue;
      const along = times(minus(end, start), 1 / length);
      const inward = times([-along[1] * turning, along[0] * turning], WALL.inner);
      // a wall that ends where there is none goes on by WALL.inner past the open side's end, and its trim with it
      const faceAt = (metres: number): Point => plus(plus(start, times(along, metres)), inward);
      const {before, after} = openBeside({rooms}, room, i);
      for (const [from, to] of walledSpans({rooms}, room, i)) {
        // at a corner with no wall on its other side this is not a wall but the thickness of the one that is gone
        const isAtOpenCorner = (before && from === 0) || (after && to === length);
        if (isAtOpenCorner && to - from < WALL_END_METRES) continue;
        const faceStart = from > 0 || before ? faceAt(from - WALL.inner) : face[i];
        const faceEnd = to < length || after ? faceAt(to + WALL.inner) : face[next];
        boxes.push(...edgeTrim(start, end, faceStart, faceEnd, turning, openings, ceiling));
      }
    }
  }
  return boxes;
}

/** Whether the sides before and after a room's side have no wall at the corner they share with it. */
function openBeside(plan: {rooms: Room[]}, room: Room, i: number): {before: boolean; after: boolean} {
  const count = room.polygon.length;
  const previous = (i - 1 + count) % count;
  const next = (i + 1) % count;
  const start = room.polygon[previous];
  const previousLength = Math.hypot(...minus(room.polygon[i], start));
  return {
    before: openSpans(plan, room, previous).some(([, to]) => to > previousLength - SHORTEST_METRES),
    after: openSpans(plan, room, next).some(([from]) => from < SHORTEST_METRES),
  };
}

/** One wall's trim on one room's side: the skirting with its doors left out, and each opening's casing. */
function edgeTrim(
  axisStart: Point,
  axisEnd: Point,
  faceStart: Point,
  faceEnd: Point,
  turning: number,
  openings: ReadonlyArray<TrimOpening | null>,
  ceiling: number,
): TrimBox[] {
  const length = Math.hypot(...minus(faceEnd, faceStart));
  if (length < SHORTEST_METRES) return [];
  const along = times(minus(faceEnd, faceStart), 1 / length);
  const inward: Vector = [-along[1] * turning, along[0] * turning];
  const axisLength = Math.hypot(...minus(axisEnd, axisStart));
  const axisAlong = times(minus(axisEnd, axisStart), 1 / axisLength);
  const offLine = (point: Point): number =>
    Math.abs(dot(minus(point, axisStart), [-axisAlong[1], axisAlong[0]]));
  const at = (s: number): Point => plus(faceStart, times(along, s));
  const spans: OpeningSpan[] = [];
  for (const [index, opening] of openings.entries()) {
    if (!opening?.a || !opening?.b) continue;
    if (Math.max(offLine(opening.a), offLine(opening.b)) > ON_EDGE_METRES) continue;
    const s0 = Math.min(dot(minus(opening.a, faceStart), along), dot(minus(opening.b, faceStart), along));
    const s1 = Math.max(dot(minus(opening.a, faceStart), along), dot(minus(opening.b, faceStart), along));
    if (s1 < 0 || s0 > length) continue;
    spans.push({opening, index, s0: Math.max(0, s0), s1: Math.min(length, s1)});
  }
  spans.sort((a, b) => a.s0 - b.s0);
  const width = TRIM.casingWidth;
  const depth = TRIM.casingDepth;
  const frames = spans.map(({opening}) => frameHeights(opening));
  // posts[k]: the post between the opening k and the next, when they stand side by side; it covers what wall is left between
  // them and is a casing wide at least, from the lower casing's foot to the higher head.
  const posts: Array<SharedPost | null> = spans.map((span, k) => {
    const next = spans[k + 1];
    if (!next || next.s0 - span.s1 >= SHARED_POST_GAP) return null;
    const middle = (span.s1 + next.s0) / 2;
    return {
      from: Math.min(span.s1, middle - width / 2),
      to: Math.max(next.s0, middle + width / 2),
      bottom: Math.min(frames[k].casingBottom, frames[k + 1].casingBottom),
      top: Math.max(frames[k].top, frames[k + 1].top) + width,
    };
  });
  // Where an opening's trim begins and ends along the wall: its casing's outer edge, or the post it shares.
  const trimStart = (k: number): number => posts[k - 1]?.from ?? spans[k].s0 - width;
  const trimEnd = (k: number): number => posts[k]?.to ?? spans[k].s1 + width;
  const boxes: TrimBox[] = [];
  // The skirting: the whole wall but its doors and the windows down to the floor, each with its casing's width.
  const gaps = spans
    .map((span, k): [number, number] | null =>
      span.opening.kind !== 'window' || (span.opening.bottom ?? 0) < FLOOR_WINDOW_METRES
        ? [trimStart(k), trimEnd(k)]
        : null,
    )
    .filter((gap): gap is [number, number] => gap !== null)
    .sort((a, b) => a[0] - b[0]);
  let from = 0;
  const ends: Array<[number, number]> = [...gaps, [length, length]];
  for (const [gapStart, gapEnd] of ends) {
    if (gapStart - from >= SHORTEST_METRES)
      boxes.push(box(at(from), at(gapStart), inward, TRIM.skirtingDepth, 0, TRIM.skirtingHeight));
    from = Math.max(from, gapEnd);
  }
  // The casing round each opening: its sides (or the post it shares) and its head; a window also gets a sill, which stops at
  // a shared post.
  for (const [k, {opening, index, s0, s1}] of spans.entries()) {
    const {bottom, casingBottom, top} = frames[k];
    if (top - bottom < 0.2 || noWallStretch(opening, ceiling)) continue;
    const before = posts[k - 1] ?? null;
    const after = posts[k];
    if (!before) boxes.push(box(at(s0 - width), at(s0), inward, depth, casingBottom, top + width, index));
    if (after) boxes.push(box(at(after.from), at(after.to), inward, depth, after.bottom, after.top, index));
    else boxes.push(box(at(s1), at(s1 + width), inward, depth, casingBottom, top + width, index));
    boxes.push({...box(at(s0), at(s1), inward, depth, top, top + width, index), across: true});
    if (opening.kind === 'window' && bottom > FLOOR_WINDOW_METRES) {
      const sillStart = before ? before.to : s0 - width;
      const sillEnd = after ? after.from : s1 + width;
      boxes.push(
        box(at(sillStart), at(sillEnd), inward, TRIM.sillDepth, bottom - TRIM.sillHeight, bottom, index),
      );
    }
  }
  return boxes;
}

/** How far each face of the wall is from an opening's line, and the way out of its room (a unit vector across the wall). */
export interface WallFaces {
  outOfRoom: Vector;
  inRoom: number;
  beyond: number;
}

/**
 * The lining of a doorway, the wall's cut covered from face to face, at its sides and head: under a coloured or a wooden door
 * (D-150) the wall showed white between the casing and the leaf. Thinner than the gap round a shut leaf (door-leaf.ts).
 */
export function doorLining(
  opening: TrimOpening & {a: Point; b: Point},
  index: number,
  faces: WallFaces,
  ceiling: number = WALL.height,
): TrimBox[] {
  const {bottom, top} = frameHeights(opening);
  if (top - bottom < 0.2 || noWallStretch(opening, ceiling)) return [];
  const {a, b} = opening;
  const width = Math.hypot(...minus(b, a));
  if (width <= 2 * TRIM.liningDepth) return [];
  const along = times(minus(b, a), 1 / width);
  const depth = faces.inRoom + faces.beyond;
  const fromFace = (s: number): Point =>
    plus(plus(a, times(along, s)), times(faces.outOfRoom, -faces.inRoom));
  const board = (from: number, to: number, foot: number, head: number): TrimBox =>
    box(fromFace(from), fromFace(to), faces.outOfRoom, depth, foot, head, index);
  const {liningDepth} = TRIM;
  return [
    board(0, liningDepth, bottom, top),
    board(width - liningDepth, width, bottom, top),
    board(liningDepth, width - liningDepth, top - liningDepth, top),
  ];
}

/** Whether an opening is a stretch with no wall: a doorway with no door, from the floor up to the ceiling. */
function noWallStretch(opening: TrimOpening, ceiling: number): boolean {
  const doorless = opening.kind === 'door' && opening.leaf === false;
  return doorless && (opening.bottom ?? 0) <= 0 && (opening.top ?? 0) >= ceiling - CEILING_NEAR_METRES;
}

/** An opening's frame heights: a window stands on its sill (its casing a little lower), a door on the floor. */
function frameHeights(opening: TrimOpening): FrameHeights {
  const bottom = opening.kind === 'window' ? Math.max(0, opening.bottom ?? 0) : 0;
  const top = opening.top ?? WALL.height - 0.5;
  const casingBottom = bottom > FLOOR_WINDOW_METRES ? bottom - TRIM.casingWidth : 0;
  return {bottom, casingBottom, top};
}
