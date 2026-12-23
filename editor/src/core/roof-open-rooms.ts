// What an outdoor room left open (a terrace, a balcony) takes out of the roof (core/roof.ts): the room and its own walls and
// railings, but not the wall between it and the house. That wall is the house's: the roof goes over it to its face on the
// terrace. The cut used to take that wall too and a strip of the rooms behind it, counting on the eaves to cover them; a flat
// roof has no eaves, and a user saw the walls bare and the rooms through a slit beside the parapet (a report of 2026-12-23).

import pc from 'polygon-clipping';
import {WALL} from './geometry.ts';
import {signedArea} from './roof-shape.ts';
import type {MultiPolygon, Point, Room} from './types.ts';

/** How much further than the wall's outer face the cut goes, metres: no film of the wall is left. */
const CUT_MARGIN = 0.02;
/** How far across the wall a room of the house may stand and still be beside the terrace (geometry.ts facingGap), metres. */
const WALL_GAP = {least: -0.02, most: 0.5};
/** How parallel two rooms' edges are where they face each other across a wall (the cosine of about 6°). */
const PARALLEL = 0.995;
/** A stretch of an edge shorter than this is not beside anything, metres. */
const SHORTEST_STRETCH = 0.05;

/**
 * A stretch of an open room's edge with the house across the wall: from and to, metres from the edge's start, as far as the
 * house's room goes (past the edge's ends too).
 */
export interface Stretch {
  from: number;
  to: number;
}

/** An edge of an outline: its start, its length, its direction and the way out of the room. */
export interface Edge {
  start: Point;
  length: number;
  along: Point;
  out: Point;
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

/** An outline's edges, each with the way out of the room. */
export function edgesOf(polygon: Point[]): Edge[] {
  // the way out is to the right of an outline that goes counterclockwise
  const side = signedArea(polygon) > 0 ? 1 : -1;
  return polygon.map((start, i): Edge => {
    const end = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const along: Point = length ? [(end[0] - start[0]) / length, (end[1] - start[1]) / length] : [1, 0];
    return {start, length, along, out: [along[1] * side, -along[0] * side]};
  });
}

/** A point `s` metres along an edge and `off` metres out of the room. */
export const pointAt = ({start, along, out}: Edge, s: number, off: number): [number, number] => [
  start[0] + along[0] * s + out[0] * off,
  start[1] + along[1] * s + out[1] * off,
];

/** The stretches of an edge, or up to `past` metres past its ends, with one of these rooms across the wall from it. */
export function stretchesBeside(edge: Edge, rooms: Room[], past: number): Stretch[] {
  const stretches: Stretch[] = [];
  for (const room of rooms)
    for (const other of edgesOf(room.polygon)) {
      if (!other.length) continue;
      // face to face: the way out of the one is into the other (two rooms in line along one outer wall are not)
      if (edge.out[0] * other.out[0] + edge.out[1] * other.out[1] > -PARALLEL) continue;
      const ends = [other.start, pointAt(other, other.length, 0)].map(([x, y]) => {
        const dx = x - edge.start[0];
        const dy = y - edge.start[1];
        return {s: dx * edge.along[0] + dy * edge.along[1], off: dx * edge.out[0] + dy * edge.out[1]};
      });
      const gap = (ends[0].off + ends[1].off) / 2;
      if (gap < WALL_GAP.least || gap > WALL_GAP.most) continue;
      const from = Math.min(ends[0].s, ends[1].s);
      const to = Math.max(ends[0].s, ends[1].s);
      const shared = Math.min(edge.length + past, to) - Math.max(-past, from);
      if (shared >= SHORTEST_STRETCH) stretches.push({from, to});
    }
  return stretches;
}

/**
 * What an open outdoor room takes out of the roof over its floor: the room with its own walls, `outer` metres thick, less the
 * walls it shares with the rooms under the roof (`roofed`). Those walls are thinner than the house's outer ones beside them: a
 * flat roof ends at their faces on the terrace; a sloped one (`isSloped`) at the line of the outer walls, as an eave runs
 * straight past a balcony. Set back with the thinner wall, the slope let the tops of the walls beside it through.
 */
export function openRoomCut(room: Room, roofed: Room[], outer: number, isSloped = false): MultiPolygon {
  /** How far into the terrace the roof's edge lies from the rooms' line, metres. */
  const face = isSloped ? outer - WALL.inner : WALL.inner;
  // the terrace's own walls stand `outer` thick, WALL.inner of it on the room's side
  const grown = outer - WALL.inner + CUT_MARGIN;
  const whole = withItsWalls(room, grown);
  // the furthest the cut goes from an edge: across a slanting one the copies of withItsWalls reach by their diagonal
  const reach = grown * Math.SQRT2 + CUT_MARGIN;
  const edges = edgesOf(room.polygon);
  const beside = edges.map(edge => stretchesBeside(edge, roofed, reach));
  const count = edges.length;
  /**
   * How far past the corner between two edges the house's wall beside one of them goes on. `short`: how far short of the
   * corner that house's room ends (less than nothing: it goes on past it); `isBesideToo`: the house is beside the other edge.
   */
  const pastCorner = (before: number, after: number, short: number, isBesideToo: boolean): number => {
    // the house's own outer face, where its wall ends
    const outerFace = outer - WALL.inner - short;
    if (short > outer) return outerFace;
    const [first, second] = [edges[before], edges[after]];
    // a corner of the house standing into the terrace: its walls end at each other's faces
    const isInnerCorner = first.along[0] * second.out[0] + first.along[1] * second.out[1] < 0;
    if (isInnerCorner) return face;
    // the house all round this corner, or its wall longer than the edge: past everything the cut takes there
    return isBesideToo ? reach : Math.min(reach, outerFace);
  };
  const kept: MultiPolygon[] = [];
  edges.forEach((edge, i) => {
    const previous = (i + count - 1) % count;
    const next = (i + 1) % count;
    for (const {from, to} of beside[i]) {
      const besideBefore = beside[previous].some(stretch => edges[previous].length - stretch.to <= outer);
      const besideAfter = beside[next].some(stretch => stretch.from <= outer);
      const start = -pastCorner(previous, i, from, besideBefore);
      const end = edge.length + pastCorner(i, next, edge.length - to, besideAfter);
      const corners = [
        pointAt(edge, start, -face),
        pointAt(edge, end, -face),
        pointAt(edge, end, reach),
        pointAt(edge, start, reach),
      ];
      kept.push([[[...corners, corners[0]]]]);
    }
  });
  return kept.length ? pc.difference(whole, ...kept) : whole;
}
