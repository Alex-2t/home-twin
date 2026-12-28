// An outdoor room's own roof (RoofPlan.own): a porch's, a terrace's or a balcony's, apart from the house's. One slope falling
// away from the house, or a flat one, on posts at its open corners, as the planners with porches have it: Homestyler's Porch (a
// roof of its own form and slope on columns), Cedreo's covered porch (a single-slope roof drawn over it, and posts), Home
// Designer's attached porch (posts at most 12 feet apart, a gentler slope than the house's). In plan terms, no three.js, like
// core/roof-shape.ts.
//
// How high it stands. Beside a wall that goes on up (a floor above) its low side is at the top of its own floor's walls and it
// rises to that wall. Beside the house's roof it goes on from the top of the house's wall, gentler, so the house's eaves there
// give way to it. Where that would leave too little room to stand under its low side (a steep slope, a deep terrace), or the
// terrace has walls up to the ceiling, it rises over the house's eaves until it meets the house's slope.

import pc from 'polygon-clipping';
import {pointIn, WALL} from './geometry.ts';
import {walledSpans} from './open-plan.ts';
import {dot, minus, toSegment, unit} from './roof-lines.ts';
import {edgesOf, pointAt, stretchesBeside, type Edge, type Stretch} from './roof-open-rooms.ts';
import type {Canopy, RoofPlane, RoofPoint, RoofRim, RoofShape} from './roof-shape.ts';
import type {MultiPolygon, OwnRoof, Point, Room, RoofPlan} from './types.ts';

/** The usual slope of an outdoor room's own roof, degrees, and the least one. */
const USUAL_PITCH = 12;
const LEAST_PITCH = 3;
/** The usual slope rises at most this much to the house, metres: over a deep terrace it is gentler. */
const USUAL_RISE = 0.9;
/** The room to stand under its low side, metres. */
const HEADROOM = 2.1;
/** How far it reaches past its posts, metres. */
const EAVES = 0.3;
/** The centre of a post inside the edge of a canopy with no overhang, metres. */
const POST_INSET = 0.1;
/** The posts stand at most this far apart, metres (12 feet). */
const POST_SPACING = 3.6;
/** How far the house may end from a corner of the terrace and still hold the roof there instead of a post, metres. */
const CORNER_REACH = 0.3;
/** How far over the house the roof may go on to meet its slope, metres. */
const LONGEST_REACH = 3;
/** The roofing's thickness (core/roof3d.ts), metres. */
const ROOFING = 0.1;
/** Two heights nearer than this are one, metres. */
const LEVEL = 0.02;

/** An outdoor room and what stands round it. */
export interface CanopyPlace {
  room: Room;
  /** All rooms of this floor, including the uncovered half of a split terrace. */
  rooms: Room[];
  /** The rooms of its floor under the house's roof. */
  house: Room[];
  /** An outer wall's thickness, metres. */
  outer: number;
  /** The room's floor and the top of its floor's walls, metres. */
  floor: number;
  top: number;
  /** Whether a floor above stands over this point. */
  isUnderFloor: (point: Point) => boolean;
}

/** A side of the room: the house's wall beside it, a wall of its own up to the ceiling, or open (a railing). */
interface Side extends Edge {
  kind: 'house' | 'wall' | 'open';
  /** A division across an open terrace has no outer wall or eaves. */
  split: boolean;
  beside: Stretch[];
}

/** How the roof leans: down the way `down`, from `from` metres that way to `to`. */
interface Lean {
  down: Point;
  from: number;
  to: number;
  /** The side its high edge is at; null: none faces that way. */
  high: Side | null;
}

const heightOn = (plane: RoofPlane, [x, y]: Point): number => {
  const [px, py, ph] = plane.points[0];
  return ph + ((x - px) * plane.up[0] + (y - py) * plane.up[1]) * plane.slope;
};

/** How much of a side the house is beside, metres. */
function lengthBeside({beside, length}: Side): number {
  return beside.reduce((sum, {from, to}) => sum + Math.max(0, Math.min(to, length) - Math.max(from, 0)), 0);
}

/** Whether the house is beside this point of a side, `along` metres from its start, or ends near it. */
function isHouseAt(side: Side, along: number): boolean {
  return side.beside.some(({from, to}) => along >= from - CORNER_REACH && along <= to + CORNER_REACH);
}

function sidesOf({room, rooms, house}: CanopyPlace): Side[] {
  const sides = edgesOf(room.polygon).map((edge, i): Side => {
    const beside = stretchesBeside(edge, house, 0);
    const split = !walledSpans({rooms}, room, i).length;
    const side: Side = {...edge, kind: 'open', split, beside};
    const isRailing = (room.rail?.[i] ?? 0) > 0;
    if (lengthBeside(side) >= edge.length / 2) side.kind = 'house';
    else if (!split && !isRailing) side.kind = 'wall';
    return side;
  });
  return sides.filter(side => side.length > 1e-6);
}

/**
 * The ring with each side moved out by its own distance: two corners a side, those of neighbours together where they meet.
 */
function movedOut(sides: Side[], by: (side: Side) => number): {a: Point; b: Point}[] {
  const count = sides.length;
  const corner = (before: Side, after: Side): [endOfBefore: Point, startOfAfter: Point] => {
    const turn = before.along[0] * after.along[1] - before.along[1] * after.along[0];
    const end = pointAt(before, before.length, by(before));
    const start = pointAt(after, 0, by(after));
    // in one line, or nearly: a step between the two
    if (Math.abs(turn) < 0.05) return [end, start];
    const gap = minus(start, end);
    const reach = (gap[0] * after.along[1] - gap[1] * after.along[0]) / turn;
    const meeting: Point = [end[0] + before.along[0] * reach, end[1] + before.along[1] * reach];
    return [meeting, meeting];
  };
  return sides.map((side, i) => ({
    a: corner(sides[(i + count - 1) % count], side)[1],
    b: corner(side, sides[(i + 1) % count])[0],
  }));
}

/** The corners of a ring of sides, one each where two sides meet. */
function cornersOf(ring: {a: Point; b: Point}[]): Point[] {
  const corners: Point[] = [];
  for (const point of ring.flatMap(({a, b}) => [a, b])) {
    const last = corners.at(-1);
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) > 1e-6) corners.push(point);
  }
  return corners;
}

/** Which way the roof slopes down: to the side marked, else away from the house's longest wall beside it. */
function leanOf(sides: Side[], low: Point | undefined): Lean {
  const longest = (among: Side[], measure: (side: Side) => number): Side =>
    among.reduce((best, side) => (measure(side) > measure(best) ? side : best));
  const houseSides = sides.filter(side => side.kind === 'house');
  let down: Point;
  if (low) {
    const away = (side: Side): number => -toSegment(low, side.start, pointAt(side, side.length, 0));
    down = longest(sides, away).out;
  } else if (houseSides.length) {
    const {out} = longest(houseSides, lengthBeside);
    down = [-out[0], -out[1]];
  } else down = longest(sides, side => side.length).out;
  const reaches = sides.map(side => dot(down, side.start));
  const from = Math.min(...reaches);
  const facing = sides.filter(
    side => side.kind === 'house' && dot(side.out, down) < -0.99 && dot(down, side.start) - from < 0.05,
  );
  return {
    down,
    from,
    to: Math.max(...reaches),
    high: facing.length ? longest(facing, lengthBeside) : null,
  };
}

/** The slope, degrees: the one set, or the usual one, gentler where it would rise too much. */
function pitchOf(own: OwnRoof, depth: number, mostRise: number): number {
  if (own.form === 'flat') return 0;
  if (own.pitch !== undefined) return Math.min(Math.max(own.pitch, LEAST_PITCH), 45);
  const gentler = (Math.atan2(mostRise, Math.max(depth, 0.1)) * 180) / Math.PI;
  return Math.max(LEAST_PITCH, Math.min(USUAL_PITCH, Math.floor(gentler)));
}

/** Where an outdoor room's own roof stands and how steep it is. */
interface CanopyRise {
  sides: Side[];
  lean: Lean;
  /** Degrees. */
  pitch: number;
  /** The heights of its low side and at the house, metres. */
  low: number;
  high: number;
  /** A wall of a floor above stands behind its high side. */
  isUnderWall: boolean;
}

function riseOf(place: CanopyPlace, own: OwnRoof): CanopyRise {
  const {floor, top} = place;
  const sides = sidesOf(place);
  const lean = leanOf(sides, own.low);
  // down to the outer face of the terrace's walls: their tops stay under the slope
  const depth = lean.to - lean.from + place.outer - WALL.inner;
  const isUnderWall =
    !!lean.high && place.isUnderFloor(pointAt(lean.high, lean.high.length / 2, place.outer + CORNER_REACH));
  const hasWalls = sides.some(side => side.kind === 'wall');
  // it goes on from the house's roof, lower than the walls' top: only over a terrace with nothing standing up to the ceiling
  const isLower = !!lean.high && !isUnderWall && !hasWalls;
  const mostLower = Math.max(top - floor - HEADROOM, 0);
  const pitch = pitchOf(own, depth, isLower ? Math.min(mostLower, USUAL_RISE) : USUAL_RISE);
  const rise = depth * Math.tan((pitch * Math.PI) / 180);
  // a flat one lies on the terrace's walls, not level with their tops, which would show through
  const lying = own.form === 'flat' && hasWalls ? ROOFING : 0;
  const low = isLower ? top - Math.min(rise, mostLower) : top + lying;
  return {sides, lean, pitch, low, high: low + rise, isUnderWall};
}

/** The slope an outdoor room's own roof has now, degrees. */
export function canopyPitch(place: CanopyPlace, own: OwnRoof): number {
  return riseOf(place, own).pitch;
}

/** The side the roof slopes down to when turned by a quarter: the next one round the room, as a mark (OwnRoof.low). */
export function canopyTurned(place: CanopyPlace, own: OwnRoof): Point {
  const {sides, lean} = riseOf(place, own);
  // a quarter turn clockwise on the plan
  const wanted: Point = [lean.down[1], -lean.down[0]];
  const next = sides.reduce((best, side) => (dot(side.out, wanted) > dot(best.out, wanted) ? side : best));
  const [x, y] = pointAt(next, next.length / 2, 0);
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
}

/** How far over the house the roof goes on to meet the house's slope (metres from the wall), or 0 where it does not. */
function reachOverHouse(place: CanopyPlace, rise: CanopyRise, slope: number, planes: RoofPlane[]): number {
  const {high} = rise.lean;
  if (!high || rise.isUnderWall || rise.high <= place.top + LEVEL) return 0;
  const start = pointAt(high, 0, -WALL.inner);
  const end = pointAt(high, high.length, -WALL.inner);
  for (const plane of planes) {
    // the house's slope over that wall, rising away from the terrace, and steeper than this roof
    if (dot(plane.up, high.out) < 0.99 || plane.slope - slope < 0.05) continue;
    const above = rise.high - heightOn(plane, start);
    if (Math.abs(heightOn(plane, start) - place.top) > 0.3 || above <= 0) continue;
    const reach = above / (plane.slope - slope);
    if (reach > LONGEST_REACH) return 0;
    const outline = plane.points.map(([x, y]): Point => [x, y]);
    const inwards = ([x, y]: Point): Point => [x + high.out[0] * reach, y + high.out[1] * reach];
    // both ends on that slope: past its hip or its gable the roof would hang over nothing
    if ([start, end].every(point => pointIn(inwards(point), outline))) return reach;
  }
  return 0;
}

/** The places of the posts: the open corners the house does not hold, and between them where they are far apart. */
function postPlaces(sides: Side[], line: {a: Point; b: Point}[]): Point[] {
  const places: Point[] = [];
  const count = sides.length;
  const add = (point: Point): void => {
    if (places.every(([x, y]) => Math.hypot(x - point[0], y - point[1]) > 0.2)) places.push(point);
  };
  sides.forEach((side, i) => {
    if (side.kind !== 'open') return;
    const before = sides[(i + count - 1) % count];
    const after = sides[(i + 1) % count];
    const {a, b} = line[i];
    const isHeldAtStart = isHouseAt(before, before.length) || isHouseAt(side, 0);
    const isHeldAtEnd = isHouseAt(after, 0) || isHouseAt(side, side.length);
    if (!isHeldAtStart && before.kind !== 'wall') add(a);
    if (!isHeldAtEnd && after.kind !== 'wall') add(b);
    const gaps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / POST_SPACING - 0.05);
    for (let step = 1; step < gaps; step++) {
      const share = step / gaps;
      if (isHouseAt(side, side.length * share)) continue;
      add([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]);
    }
  });
  return places;
}

/** An outdoor room's own roof, `planes` being the house's roof's; null when the room has no area to cover. */
export function canopyShape(
  place: CanopyPlace,
  own: OwnRoof,
  roof: RoofPlan,
  planes: RoofPlane[],
): RoofShape | null {
  if (place.room.polygon.length < 3) return null;
  const rise = riseOf(place, own);
  const {sides, lean} = rise;
  const slope = Math.tan((rise.pitch * Math.PI) / 180);
  const heightAt = (point: Point): number => rise.high - (dot(lean.down, point) - lean.from) * slope;
  const lift = (point: Point): RoofPoint => [point[0], point[1], heightAt(point)];
  const reach = reachOverHouse(place, rise, slope, planes);
  // the terrace's own walls and railings stand `outer` thick, WALL.inner of it on the room's side
  const face = place.outer - WALL.inner;
  const eaves = movedOut(sides, side => {
    if (side.split) return 0;
    if (side.kind !== 'house') return face + EAVES;
    return side === lean.high && reach ? reach - WALL.inner : 0;
  });
  const points = cornersOf(eaves);
  const shape: RoofShape = {
    planes: [
      {
        points: points.map(lift),
        holes: [],
        along: unit([-lean.down[1], lean.down[0]]),
        up: [-lean.down[0], -lean.down[1]],
        slope,
      },
    ],
    walls: [],
    copings: [],
    eaves: [],
    rakes: [],
    ridges: [],
    valleys: [],
    edges: [],
    outline: [points],
  };
  sides.forEach((side, i) => {
    if (side.kind === 'house') return;
    const rim: RoofRim = {a: lift(eaves[i].a), b: lift(eaves[i].b), out: side.out};
    if (dot(side.out, lean.down) > 0.99) shape.eaves.push(rim);
    else shape.rakes.push(rim);
  });
  shape.walls = uprights(place, rise, heightAt, reach);
  const middle = movedOut(sides, side => {
    if (side.split) return -POST_INSET;
    return side.kind === 'house' ? 0 : place.outer / 2 - WALL.inner;
  });
  shape.canopy = {
    look: lookOf(own, roof),
    over: cornersOf(movedOut(sides, side => (side.kind === 'house' || side.split ? 0 : face))),
    posts: postPlaces(sides, middle).map(at => ({at, from: place.floor, to: heightAt(at)})),
    beams: sides.flatMap((side, i): Canopy['beams'] =>
      side.kind === 'open' ? [[lift(middle[i].a), lift(middle[i].b)]] : [],
    ),
  };
  return shape;
}

/** The upright walls that close the roof: over the terrace's own walls, and over the house's where the roof stands above it. */
function uprights(
  place: CanopyPlace,
  rise: CanopyRise,
  heightAt: (point: Point) => number,
  reach: number,
): RoofPoint[][] {
  const {sides, lean, isUnderWall} = rise;
  const {top} = place;
  const walls: RoofPoint[][] = [];
  const faces = movedOut(sides, side => {
    if (side.split) return 0;
    return side.kind === 'house' ? -WALL.inner : place.outer - WALL.inner;
  });
  const over = (point: Point): RoofPoint => [point[0], point[1], Math.max(heightAt(point), top)];
  sides.forEach((side, i) => {
    if (side.kind === 'open' || (side.kind === 'house' && isUnderWall)) return;
    if (side === lean.high && reach) return;
    const {a, b} = faces[i];
    if (Math.max(heightAt(a), heightAt(b)) - top <= LEVEL) return;
    walls.push([[a[0], a[1], top], [b[0], b[1], top], over(b), over(a)]);
  });
  if (!reach || !lean.high) return walls;
  // over the house's eaves: a triangle at each end, from the house's wall to where the two slopes meet
  const {a, b} = faces[sides.indexOf(lean.high)];
  for (const [x, y] of [a, b]) {
    const meeting: Point = [x + lean.high.out[0] * reach, y + lean.high.out[1] * reach];
    walls.push([
      [x, y, top],
      [meeting[0], meeting[1], heightAt(meeting)],
      [x, y, heightAt([x, y])],
    ]);
  }
  return walls;
}

/** What the roof is covered with: as the house's; beside a flat roof, whose deck does not go on a slope, a metal sheet. */
function lookOf(own: OwnRoof, roof: RoofPlan): RoofPlan {
  if (own.form === 'flat') return {form: 'flat', deck: roof.deck};
  if (roof.form === 'flat') return {form: 'shed', covering: roof.covering ?? 'metal', color: roof.color};
  return {form: 'shed', covering: roof.covering, color: roof.color};
}

// ---------- the house's roof beside it ----------

/** What a canopy takes of the roof beside it: what is over the terrace and under the canopy's plane. */
interface Taken {
  over: Point[];
  plane: RoofPlane;
}

/** The part of the terrace where the canopy is higher than the other plane. */
function regionOver({over: outline, plane: own}: Taken, plane: RoofPlane): MultiPolygon {
  // how much higher the canopy is at the outline's corners; the outline is cut along the line where the two planes meet
  const over = outline.map(point => heightOn(own, point) - heightOn(plane, point));
  const kept: [number, number][] = [];
  outline.forEach((point, i) => {
    const j = (i + 1) % outline.length;
    const next = outline[j];
    if (over[i] >= 0) kept.push([point[0], point[1]]);
    if (over[i] >= 0 !== over[j] >= 0) {
      const share = over[i] / (over[i] - over[j]);
      kept.push([point[0] + (next[0] - point[0]) * share, point[1] + (next[1] - point[1]) * share]);
    }
  });
  if (kept.length < 3) return [];
  return [[[...kept, kept[0]]]];
}

/** The pieces of a plane left outside the region. */
function planeOutside(plane: RoofPlane, region: MultiPolygon): RoofPlane[] {
  if (!region.length) return [plane];
  const closed = (ring: RoofPoint[]): [number, number][] =>
    [...ring, ring[0]].map(([x, y]): [number, number] => [x, y]);
  const outline = [plane.points, ...plane.holes].map(closed);
  if (!pc.intersection([outline], region).length) return [plane];
  const lifted = (ring: [number, number][]): RoofPoint[] =>
    ring.slice(0, -1).map(([x, y]): RoofPoint => [x, y, heightOn(plane, [x, y])]);
  return pc
    .difference([outline], region)
    .map(([outer, ...holes]) => ({...plane, points: lifted(outer), holes: holes.map(lifted)}));
}

/** The pieces of a line from `a` to `b` that are not under the canopy. */
function lineOutside(
  a: RoofPoint,
  b: RoofPoint,
  {over: outline, plane: own}: Taken,
): [RoofPoint, RoofPoint][] {
  const at = (share: number): RoofPoint => [
    a[0] + (b[0] - a[0]) * share,
    a[1] + (b[1] - a[1]) * share,
    a[2] + (b[2] - a[2]) * share,
  ];
  const isUnder = (share: number): boolean => {
    const [x, y, height] = at(share);
    return pointIn([x, y], outline) && heightOn(own, [x, y]) > height - LEVEL;
  };
  // it may go under or come out only at the outline or where the heights cross
  const shares = [0, 1];
  const way: Point = [b[0] - a[0], b[1] - a[1]];
  outline.forEach((corner, i) => {
    const side = minus(outline[(i + 1) % outline.length], corner);
    const turn = way[0] * side[1] - way[1] * side[0];
    if (Math.abs(turn) < 1e-9) return;
    const gap = minus(corner, [a[0], a[1]]);
    const share = (gap[0] * side[1] - gap[1] * side[0]) / turn;
    if (share > 0 && share < 1) shares.push(share);
  });
  const overA = heightOn(own, [a[0], a[1]]) - a[2];
  const overB = heightOn(own, [b[0], b[1]]) - b[2];
  if (overA * overB < 0) shares.push(overA / (overA - overB));
  shares.sort((first, second) => first - second);
  const pieces: [RoofPoint, RoofPoint][] = [];
  for (let i = 0; i + 1 < shares.length; i++) {
    const [from, to] = [shares[i], shares[i + 1]];
    if (to - from > 1e-6 && !isUnder((from + to) / 2)) pieces.push([at(from), at(to)]);
  }
  return pieces;
}

/** The house's roof with what of it a canopy covers taken out: its eaves over the terrace, their boards and gutters. */
export function givenWay(shape: RoofShape, {canopy, planes}: RoofShape): RoofShape {
  if (!canopy) return shape;
  const taken: Taken = {over: canopy.over, plane: planes[0]};
  const rims = (list: RoofRim[]): RoofRim[] =>
    list.flatMap(rim => lineOutside(rim.a, rim.b, taken).map(([a, b]) => ({a, b, out: rim.out})));
  const lines = (list: [RoofPoint, RoofPoint][]): [RoofPoint, RoofPoint][] =>
    list.flatMap(([a, b]) => lineOutside(a, b, taken));
  try {
    return {
      ...shape,
      planes: shape.planes.flatMap(plane =>
        // a flat roof's deck lies inside its parapet, away from the terrace
        plane.slope > 0 ? planeOutside(plane, regionOver(taken, plane)) : [plane],
      ),
      eaves: rims(shape.eaves),
      rakes: rims(shape.rakes),
      ridges: lines(shape.ridges),
      valleys: lines(shape.valleys),
    };
  } catch {
    return shape;
  }
}
