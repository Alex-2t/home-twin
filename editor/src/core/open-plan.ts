// Rooms with no wall between them (D-151): a kitchen, a living room and a hall in one open space, each a room of its own with its
// own Home Assistant area. The plan file keeps it as room.wt: 0 on a side of a room is no wall along that whole side.
//
// Two rooms seldom share a whole side: a hall runs past three rooms, and only the living room is open to it. The mark is then on
// the side that ends with the opening (the living room's), and the hall's long side stays unmarked, so its walls to the other
// rooms stay. So whether there is a wall at a point is asked of both sides (openSpans), never of one room's wt alone.
import pc from 'polygon-clipping';
import {area, openingCoords, pointIn, poly, segDist, segX, validate, WALL} from './geometry.ts';
import {cloneRooms, insertVertex, LINK, reattachOpenings, setWt, slideEdge, wallDefaults} from './plan.ts';
import type {
  MultiPolygon,
  Opening,
  Outline,
  Plan,
  Point,
  Room,
  Segment,
  Vector,
  WallStretch,
} from './types.ts';

/** A stretch of a room's side: from and to, metres from the side's start. */
export type Span = [from: number, to: number];

type RoomsPlan = Pick<Plan, 'rooms'> & Partial<Pick<Plan, 'wall'>>;
type OpenPlan = Pick<Plan, 'rooms' | 'openings' | 'wall'>;

/** Two rooms that share less than this only touch at a corner, metres. */
const LEAST_SHARED = 0.05;
/** A side ending this close to a stretch's end ends with it: an inner wall's half, metres. */
const SAME_END = 0.06;
/** A side open along its whole length may still stick out past the rooms across it by this much: a wall's end, metres. */
const PAST_END = 0.15;
/** Rooms are laid over each other by this much when they are joined into one outline, so no slit is left, metres. */
const OVERLAP = 0.002;

/** Rooms with less than this between them stand flush, metres. */
const FLUSH = 0.001;

/** Two rooms may overlap by this much and still have one wall between them, metres (as plan.ts wallInfo takes it). */
const NOT_ACROSS = 0.02;
/** The cosine of the most two sides of one wall may turn from each other. */
const PARALLEL = 0.995;

/** Another room's side across a wall (or with no wall): where it runs along ours, maybe past our ends. */
interface FacingSide {
  room: Room;
  edge: number;
  from: number;
  to: number;
  /** How far across from our side it is, metres. */
  gap: number;
}

const sideLength = (room: Room, edge: number): number => {
  const a = room.polygon[edge];
  const b = room.polygon[(edge + 1) % room.polygon.length];
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

const overlap = (a: Span, b: Span): number => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

const isMarked = (room: Room, edge: number): boolean => room.wt?.[edge] === 0;

/** Whether any two rooms of the plan are open to each other: most plans have none, and are not measured. */
const hasMarks = (rooms: Room[]): boolean => rooms.some(room => room.wt?.includes(0));

/** A room's side: its start, its direction, outwards from the room, and its length. */
interface Side {
  a: Point;
  u: Vector;
  n: Vector;
  length: number;
}
function sideOf(room: Room, edge: number, turning: number = Math.sign(area(room.polygon))): Side {
  const a = room.polygon[edge];
  const b = room.polygon[(edge + 1) % room.polygon.length];
  const length = sideLength(room, edge);
  const u: Vector = [(b[0] - a[0]) / (length || 1), (b[1] - a[1]) / (length || 1)];
  return {a, u, n: [u[1] * turning, -u[0] * turning], length};
}

/** The other rooms' sides across from a room's side. */
function facingSides(plan: RoomsPlan, room: Room, edge: number): FacingSide[] {
  const {a, u, n, length} = sideOf(room, edge);
  if (length < LEAST_SHARED) return [];
  const along = (p: Point): number => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
  const across = (p: Point): number => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
  const sides: FacingSide[] = [];
  for (const other of plan.rooms) {
    if (other === room) continue;
    const turning = Math.sign(area(other.polygon));
    other.polygon.forEach((c, j) => {
      const e = other.polygon[(j + 1) % other.polygon.length];
      const from = Math.min(along(c), along(e));
      const to = Math.max(along(c), along(e));
      if (overlap([0, length], [from, to]) < LEAST_SHARED) return;
      const gap = (across(c) + across(e)) / 2;
      if (gap < -NOT_ACROSS || gap > LINK + 0.01) return;
      const facing = sideOf(other, j, turning).n;
      if (facing[0] * n[0] + facing[1] * n[1] > -PARALLEL) return;
      sides.push({room: other, edge: j, from, to, gap: Math.max(0, gap)});
    });
  }
  // a room no wider than a wall (a niche, a strip cut off) may stand between: what is behind it is across from that room, not ours
  const isBehind = (side: FacingSide, nearer: FacingSide): boolean => {
    const middle = (Math.max(0, side.from) + Math.min(length, side.to)) / 2;
    return nearer.gap < side.gap - NOT_ACROSS && nearer.from < middle && middle < nearer.to;
  };
  return sides.filter(side => !sides.some(nearer => isBehind(side, nearer)));
}

/** Spans in order, the ones that touch joined into one. */
function joined(spans: Span[], slack = 0.005): Span[] {
  const out: Span[] = [];
  for (const [from, to] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && from <= last[1] + slack) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/** The stretches of a room's side with no wall. */
export function openSpans(plan: RoomsPlan, room: Room, edge: number): Span[] {
  const length = sideLength(room, edge);
  if (isMarked(room, edge)) return [[0, length]];
  if (!hasMarks(plan.rooms)) return [];
  return joined(
    facingSides(plan, room, edge)
      .filter(side => isMarked(side.room, side.edge))
      .map((side): Span => [Math.max(0, side.from), Math.min(length, side.to)]),
  );
}

/** The stretches of a room's side with a wall: all of it, for most sides. */
export function walledSpans(plan: RoomsPlan, room: Room, edge: number): Span[] {
  const length = sideLength(room, edge);
  const open = openSpans(plan, room, edge);
  if (!open.length) return [[0, length]];
  const starts = [0, ...open.map(([, to]) => to)];
  const ends = [...open.map(([from]) => from), length];
  return starts.map((from, k): Span => [from, ends[k]]).filter(([from, to]) => to - from > SAME_END);
}

/** A piece of wall on a room's side: the side, how far along it the piece starts, and its ends. */
export interface WallRun {
  edge: number;
  from: number;
  a: Point;
  b: Point;
}

/** The walls a room has, side by side: a side open in the middle has two. */
export function* wallRuns(plan: RoomsPlan, room: Room): Generator<WallRun, void, undefined> {
  for (let edge = 0; edge < room.polygon.length; edge++)
    for (const [from, to] of walledSpans(plan, room, edge))
      yield {edge, from, a: pointAt(room, edge, from), b: pointAt(room, edge, to)};
}

/** Whether the rooms across a side stand along all of it, but for the ends of the walls between them. */
function isShared(sides: FacingSide[], length: number): boolean {
  let at = 0;
  for (const [from, to] of joined(sides.map((side): Span => [side.from, side.to]))) {
    if (from - at > (at ? LINK : PAST_END)) return false;
    at = Math.max(at, to);
  }
  return length - at <= PAST_END;
}

/**
 * Takes the wall away along a stretch of a room's side, where another room is across. Only marks it (room.wt): on each side that
 * ends with the stretch, or, when neither does, on a piece of this side cut out for it with corners.
 */
export function openStretch(plan: OpenPlan, room: Room, edge: number, [from, to]: Span): void {
  const length = sideLength(room, edge);
  const sides = facingSides(plan, room, edge).filter(
    side => overlap([from, to], [side.from, side.to]) >= LEAST_SHARED,
  );
  const cuts: Span[] = [];
  for (const side of sides) {
    if (side.from >= from - SAME_END && side.to <= to + SAME_END) setWt(side.room, side.edge, 0);
    else cuts.push([Math.max(0, from, side.from), Math.min(length, to, side.to)]);
  }
  if (from <= SAME_END && to >= length - SAME_END && isShared(sides, length)) {
    setWt(room, edge, 0);
    return;
  }
  // from the far end back, so that a corner put in moves no edge still to be cut
  for (const [start, end] of joined(cuts, SAME_END).reverse()) {
    if (end < length - SAME_END) insertVertex(plan, room, edge, pointAt(room, edge, end));
    const piece = start > SAME_END ? insertVertex(plan, room, edge, pointAt(room, edge, start)) : edge;
    setWt(room, piece, 0);
  }
}

function pointAt(room: Room, edge: number, along: number): Point {
  const a = room.polygon[edge];
  const b = room.polygon[(edge + 1) % room.polygon.length];
  const length = sideLength(room, edge);
  if (along <= 0 || along >= length) return along <= 0 ? [...a] : [...b];
  const share = along / length;
  return [+(a[0] + (b[0] - a[0]) * share).toFixed(4), +(a[1] + (b[1] - a[1]) * share).toFixed(4)];
}

/** Puts the wall back along a stretch of a room's side; the rest of a side that was open past the stretch stays open. */
function closeStretch(plan: OpenPlan, room: Room, edge: number, stretch: Span): void {
  const ends: [Point, Point] = [pointAt(room, edge, stretch[0]), pointAt(room, edge, stretch[1])];
  const across = facingSides(plan, room, edge)
    .filter(side => overlap(stretch, [side.from, side.to]) >= LEAST_SHARED && isMarked(side.room, side.edge))
    .sort((x, y) => y.edge - x.edge);
  const reopen = (r: Room, i: number, span: Span): void => {
    const length = sideLength(r, i);
    setWt(r, i, null);
    if (length - span[1] > SAME_END) openStretch(plan, r, i, [span[1], length]);
    if (span[0] > SAME_END) openStretch(plan, r, i, [0, span[0]]);
  };
  const isOwnMarked = isMarked(room, edge);
  for (const side of across) {
    const a = side.room.polygon[side.edge];
    const length = sideLength(side.room, side.edge);
    const b = side.room.polygon[(side.edge + 1) % side.room.polygon.length];
    const along = ends.map(p => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length);
    reopen(side.room, side.edge, [Math.max(0, Math.min(...along)), Math.min(length, Math.max(...along))]);
  }
  if (isOwnMarked) reopen(room, edge, stretch);
}

/** The side across a stretch: null when several are, or none. */
function sideAcross(plan: RoomsPlan, {room, i, seg}: WallStretch): FacingSide | null {
  const sides = facingSides(plan, room, i).filter(side => overlap(seg, [side.from, side.to]) >= LEAST_SHARED);
  return sides.length === 1 ? sides[0] : null;
}

/** Whether a side's ends turn: moved across the wall, it takes no neighbouring side on its line askew. */
function turnsAtEnds({polygon}: Room, edge: number): boolean {
  const count = polygon.length;
  const [before, a, b, after] = [-1, 0, 1, 2].map(k => polygon[(edge + k + count) % count]);
  const sine = (p: Point, q: Point, r: Point): number => {
    const v: Vector = [q[0] - p[0], q[1] - p[1]];
    const w: Vector = [r[0] - q[0], r[1] - q[1]];
    return Math.abs(v[0] * w[1] - v[1] * w[0]) / (Math.hypot(...v) * Math.hypot(...w) || 1);
  };
  return sine(before, a, b) > 0.05 && sine(a, b, after) > 0.05;
}

/**
 * Sets how far apart the two sides of a stretch are, moving the one that ends with it: rooms open to each other stand flush,
 * or a strip of no floor would show between them; a wall put back there is as thick as the plan's inner walls.
 */
function setGap(plan: OpenPlan, stretch: WallStretch, gap: number): void {
  const {room, i, n, seg} = stretch;
  const side = sideAcross(plan, stretch);
  if (!side || Math.abs(side.gap - gap) < 0.001) return;
  const isWithin = side.from >= seg[0] - SAME_END && side.to <= seg[1] + SAME_END;
  const isWhole = seg[0] <= SAME_END && seg[1] >= sideLength(room, i) - SAME_END;
  const before = cloneRooms(plan);
  const problems = validate(plan.rooms).length;
  if (isWithin && turnsAtEnds(side.room, side.edge)) slideEdge(side.room, side.edge, side.gap - gap);
  else if (isWhole && turnsAtEnds(room, i)) slideEdge(room, i, side.gap - gap);
  // beside a slanted wall the room may have grown into a third one: better a strip between the two than that
  if (validate(plan.rooms).length > problems)
    plan.rooms.forEach((r, index) => (r.polygon = before[index].polygon));
  // the sides that got longer or shorter start elsewhere: their doors and windows stay where they were
  reattachOpenings(plan, before);
}

/** Takes away the wall under a stretch, the rooms staying two; the doors in it go with it. */
export function removeWall(plan: OpenPlan, stretch: WallStretch): void {
  const {room, i, u, n, seg, gap} = stretch;
  const a = room.polygon[i]; // the stretch's own start may be further along (the editor's selected wall)
  const isInWall = (opening: Opening): boolean => {
    const placed = openingCoords(plan.rooms, opening);
    if (!placed) return false;
    const middle: Vector = [(placed.a[0] + placed.b[0]) / 2 - a[0], (placed.a[1] + placed.b[1]) / 2 - a[1]];
    const along = middle[0] * u[0] + middle[1] * u[1];
    const across = middle[0] * n[0] + middle[1] * n[1];
    return along > seg[0] && along < seg[1] && across > -WALL.inner && across < gap + WALL.inner;
  };
  plan.openings = plan.openings.filter(opening => !isInWall(opening));
  setGap(plan, stretch, 0);
  openStretch(plan, room, i, seg);
  keepOpeningsInWalls(plan);
}

/**
 * How far apart the two sides of an inner wall are in this plan: by its set thickness, else as most of its walls between rooms
 * are (a plan traced from a drawing has no thickness set, and a thin wall put among its thick ones would stand out).
 */
function usualGap(plan: OpenPlan): number {
  if (plan.wall?.inner != null) return plan.wall.inner - 2 * WALL.inner;
  const lengths = new Map<number, number>();
  for (const room of plan.rooms)
    room.polygon.forEach((_, edge) => {
      for (const side of facingSides(plan, room, edge)) {
        if (isMarked(room, edge) || isMarked(side.room, side.edge)) continue;
        const gap = Math.round(side.gap * 100) / 100;
        const shared = overlap([0, sideLength(room, edge)], [side.from, side.to]);
        lengths.set(gap, (lengths.get(gap) ?? 0) + shared);
      }
    });
  const [usual] = [...lengths].sort((x, y) => y[1] - x[1])[0] ?? [wallDefaults(plan).inner - 2 * WALL.inner];
  return usual;
}

/** Puts a wall between two rooms that had none, as thick as the plan's inner walls. */
export function putWall(plan: OpenPlan, stretch: WallStretch): void {
  closeStretch(plan, stretch.room, stretch.i, stretch.seg);
  setGap(plan, stretch, Math.max(stretch.gap, usualGap(plan)));
}

/** The borders with no wall between two rooms, each once, whichever room it is marked on. */
export function openBorders(plan: RoomsPlan): Segment[] {
  if (!hasMarks(plan.rooms)) return [];
  return plan.rooms.flatMap((room, index) =>
    room.polygon.flatMap((_, edge) => {
      const length = sideLength(room, edge);
      const spans = facingSides(plan, room, edge)
        .filter(side => plan.rooms.indexOf(side.room) > index)
        .filter(side => isMarked(room, edge) || isMarked(side.room, side.edge))
        .map((side): Span => [Math.max(0, side.from), Math.min(length, side.to)]);
      return spans.map(([from, to]): Segment => [pointAt(room, edge, from), pointAt(room, edge, to)]);
    }),
  );
}

/**
 * Walls of rooms open to each other that go on in one line across the border are one wall for what stands along it. Each wall
 * is as roomWalls gives it: from a to b.
 */
export function joinedAcrossBorders<Wall extends {a: Point; b: Point; u: Vector; n: Vector; l: number}>(
  plan: RoomsPlan,
  walls: Wall[],
): Wall[] {
  const borderEnds = openBorders(plan).flat();
  if (!borderEnds.length) return walls;
  const distance = (p: Point, q: Point): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const goesOn = (wall: Wall, next: Wall): boolean => {
    if (distance(wall.b, next.a) > LINK) return false;
    if (wall.u[0] * next.u[0] + wall.u[1] * next.u[1] < PARALLEL) return false;
    const off = (next.a[0] - wall.a[0]) * wall.n[0] + (next.a[1] - wall.a[1]) * wall.n[1];
    return Math.abs(off) < FLUSH && borderEnds.some(end => distance(end, wall.b) < SAME_END);
  };
  const joinedWalls = [...walls];
  for (let i = 0; i < joinedWalls.length; i++) {
    const k = joinedWalls.findIndex((next, j) => j !== i && goesOn(joinedWalls[i], next));
    if (k < 0) continue;
    const {a} = joinedWalls[i];
    const {b} = joinedWalls[k];
    joinedWalls[i] = {...joinedWalls[i], b, l: distance(a, b)};
    joinedWalls.splice(k, 1);
    i = -1; // from the start: the longer wall may go on further
  }
  return joinedWalls;
}

// ---------- after the rooms change shape ----------
const pairOf = (a: Room, b: Room): string => [a.id, b.id].sort().join('|');

/** The pairs of rooms open to each other: taken before walls or corners are dragged, for keepOpenPairs after. */
export function openPairs(plan: RoomsPlan): Set<string> {
  const pairs = new Set<string>();
  if (!hasMarks(plan.rooms)) return pairs;
  for (const room of plan.rooms)
    room.polygon.forEach((_, edge) => {
      if (!isMarked(room, edge)) return;
      for (const side of facingSides(plan, room, edge)) pairs.add(pairOf(room, side.room));
    });
  return pairs;
}

/** A marked side keeps its mark only towards some of the rooms across it: moved to where just they are open. */
function narrowMark(plan: OpenPlan, room: Room, edge: number, keeps: (other: Room) => boolean): void {
  const length = sideLength(room, edge);
  const sides = facingSides(plan, room, edge).filter(side => keeps(side.room));
  setWt(room, edge, null);
  const spans = joined(sides.map((side): Span => [Math.max(0, side.from), Math.min(length, side.to)]));
  for (const span of spans.reverse()) openStretch(plan, room, edge, span);
}

/** A door or a window whose wall is gone goes with it, and one that reaches past where the wall ends now moves back into it. */
function keepOpeningsInWalls(plan: OpenPlan): void {
  const borders = openBorders(plan);
  if (!borders.length) return;
  plan.openings = plan.openings.filter(opening => {
    const room = plan.rooms.find(r => r.id === opening.at.room);
    if (!room || opening.at.edge >= room.polygon.length) return true;
    const {a, u, length} = sideOf(room, opening.at.edge);
    const from = Math.min(opening.at.s0, opening.at.s1);
    const to = Math.max(opening.at.s0, opening.at.s1);
    // past the side's own ends too: the side may be shorter now, and what is there another room's
    const isOnBorder = (along: number): boolean => {
      const point: Point = [a[0] + u[0] * along, a[1] + u[1] * along];
      return borders.some(([start, end]) => segDist(point, start, end)[0] < LINK);
    };
    const past: Span[] = [
      [from, Math.min(to, 0)],
      [Math.max(from, length), to],
    ];
    const isInOpen =
      openSpans(plan, room, opening.at.edge).some(span => overlap(span, [from, to]) > SAME_END) ||
      past.some(([start, end]) => end - start > SAME_END && isOnBorder((start + end) / 2));
    if (!isInOpen) return true;
    const middle = (from + to) / 2;
    const wall = walledSpans(plan, room, opening.at.edge).find(
      span => span[0] <= middle && middle <= span[1],
    );
    if (!wall || wall[1] - wall[0] - 2 * WALL.inner < to - from) return false;
    const shift = Math.max(wall[0] + WALL.inner - from, 0) + Math.min(wall[1] - WALL.inner - to, 0);
    const {s0, s1} = opening.at;
    opening.at = {...opening.at, s0: +(s0 + shift).toFixed(4), s1: +(s1 + shift).toFixed(4)};
    return true;
  });
}

/**
 * A side dragged longer may now reach a room it had a wall to, or no room at all: there the wall is. Only the rooms that were open
 * to each other before the drag stay so.
 */
export function keepOpenPairs(plan: OpenPlan, before: Set<string>): void {
  if (!hasMarks(plan.rooms)) return;
  for (const room of plan.rooms)
    for (let edge = room.polygon.length - 1; edge >= 0; edge--) {
      if (!isMarked(room, edge)) continue;
      const isKept = (other: Room): boolean => before.has(pairOf(room, other));
      if (facingSides(plan, room, edge).some(side => !isKept(side.room)))
        narrowMark(plan, room, edge, isKept);
    }
  keepOpeningsInWalls(plan);
}

/**
 * A side with no wall where no room is across any more (the neighbour was deleted, or a part of the side sticks out of the
 * home): its wall comes back, since “no wall” exists only between rooms (D-021). Returns how many sides were closed.
 */
export function closeOuterOpen(plan: OpenPlan): number {
  let closed = 0;
  if (!hasMarks(plan.rooms)) return closed;
  for (const room of plan.rooms)
    for (let edge = room.polygon.length - 1; edge >= 0; edge--) {
      if (!isMarked(room, edge)) continue;
      if (isShared(facingSides(plan, room, edge), sideLength(room, edge))) continue;
      narrowMark(plan, room, edge, () => true);
      closed++;
    }
  return closed;
}

/** The open stretches of rooms about to be merged, as points: the merged outline has other sides (carryOpen marks them there). */
export function openStretchesOf(rooms: Room[]): [Point, Point][] {
  return rooms.flatMap(room =>
    room.polygon.flatMap((a, edge): [Point, Point][] =>
      isMarked(room, edge) ? [[a, room.polygon[(edge + 1) % room.polygon.length]]] : [],
    ),
  );
}
/** One stretch of two that go on from each other in one line (the borders of two rooms now merged to a third); null otherwise. */
function joinedStretch([a, b]: [Point, Point], [c, d]: [Point, Point]): [Point, Point] | null {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < LEAST_SHARED) return null;
  const u: Vector = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const along = (p: Point): number => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
  const across = (p: Point): number => Math.abs((p[0] - a[0]) * u[1] - (p[1] - a[1]) * u[0]);
  if (across(c) > OVERLAP || across(d) > OVERLAP) return null;
  const isTouching = Math.abs(along(c) - length) < OVERLAP || Math.abs(along(d)) < OVERLAP;
  if (!isTouching) return null;
  const ends = [a, b, c, d].sort((p, q) => along(p) - along(q));
  return [ends[0], ends[3]];
}
function joinedStretches(stretches: [Point, Point][]): [Point, Point][] {
  const joined: [Point, Point][] = [];
  for (let stretch of stretches) {
    for (let k = 0; k < joined.length; k++) {
      const longer = joinedStretch(joined[k], stretch);
      if (!longer) continue;
      stretch = longer;
      joined.splice(k, 1);
      k = -1; // the longer one may touch one looked at before
    }
    joined.push(stretch);
  }
  return joined;
}
/** Marks the stretches kept by openStretchesOf on a merged room's sides. */
export function carryOpen(plan: OpenPlan, room: Room, stretches: [Point, Point][]): void {
  for (const stretch of joinedStretches(stretches))
    for (let edge = 0; edge < room.polygon.length; edge++) {
      const length = sideLength(room, edge);
      if (length < LEAST_SHARED || isMarked(room, edge)) continue;
      const a = room.polygon[edge];
      const b = room.polygon[(edge + 1) % room.polygon.length];
      const u: Vector = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      const isOnLine = stretch.every(p => Math.abs((p[0] - a[0]) * u[1] - (p[1] - a[1]) * u[0]) < OVERLAP);
      if (!isOnLine) continue;
      const along = stretch.map(p => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]);
      const span: Span = [Math.max(0, Math.min(...along)), Math.min(length, Math.max(...along))];
      if (span[1] - span[0] < LEAST_SHARED) continue;
      openStretch(plan, room, edge, span);
      break;
    }
}

// ---------- the open space ----------
/** What a room shares with the rooms around it: the ones open to it, and the ones with a wall between. */
function neighbours(plan: RoomsPlan, room: Room): {open: Set<Room>; walled: Set<Room>} {
  const open = new Set<Room>();
  const walled = new Set<Room>();
  room.polygon.forEach((_, edge) => {
    for (const side of facingSides(plan, room, edge))
      (isMarked(room, edge) || isMarked(side.room, side.edge) ? open : walled).add(side.room);
  });
  return {open, walled};
}

/**
 * The rooms one open space makes with this one, itself first: those open to it, and those open to them in turn, except a room
 * with a wall to this one and no opening (two rooms side by side, both open to one hall: a lamp in one does not light the other
 * through their wall).
 */
export function openSpace(plan: RoomsPlan, room: Room): Room[] {
  if (!hasMarks(plan.rooms)) return [room];
  const own = neighbours(plan, room);
  const isBehindWall = (other: Room): boolean => own.walled.has(other) && !own.open.has(other);
  return reached(plan, room, other => !isBehindWall(other));
}

/** The rooms reached from this one through sides with no wall, itself first, going on only through those that `goesOn` lets. */
function reached(plan: RoomsPlan, room: Room, goesOn: (other: Room) => boolean): Room[] {
  const rooms = new Set([room]);
  for (const next of rooms)
    // a set gives what is added to it on the way too
    for (const other of neighbours(plan, next).open) if (goesOn(other)) rooms.add(other);
  return [...rooms];
}

/** The strip between a room's side and the open side across from it, where a wall was: from `near` to `far` across, metres. */
function stripAcross(room: Room, edge: number, facing: FacingSide, near: number, far: number): Outline {
  const {a, u, n, length} = sideOf(room, edge);
  const from = Math.max(0, facing.from);
  const to = Math.min(length, facing.to);
  const at = (along: number, across: number): Point => [
    a[0] + u[0] * along + n[0] * across,
    a[1] + u[1] * along + n[1] * across,
  ];
  return [at(from, near), at(to, near), at(to, far), at(from, far)];
}

/** The sides across from a room's side with no wall between. */
const openAcross = (plan: RoomsPlan, room: Room, edge: number): FacingSide[] =>
  facingSides(plan, room, edge).filter(side => isMarked(room, edge) || isMarked(side.room, side.edge));

/**
 * The floor where a wall between this room and one open to it was, when the two do not stand flush (each longer than the other at
 * one end, or a room dragged away a little): it is laid as the room's own. Each strip is given for one room of the two.
 */
export function floorStrips(plan: RoomsPlan, room: Room): Outline[] {
  if (!hasMarks(plan.rooms)) return [];
  const index = plan.rooms.indexOf(room);
  return room.polygon.flatMap((_, edge) =>
    openAcross(plan, room, edge)
      .filter(side => side.gap > FLUSH && plan.rooms.indexOf(side.room) > index)
      .map(side => stripAcross(room, edge, side, -OVERLAP, side.gap)),
  );
}

/** The outline of rooms open to each other as one, with what was a wall between them; null when they do not join. */
export function spaceOutline(plan: RoomsPlan, space: Room[]): MultiPolygon | null {
  const strips = space.flatMap(room =>
    room.polygon.flatMap((_, edge) =>
      openAcross(plan, room, edge)
        .filter(side => space.includes(side.room))
        .map(side => stripAcross(room, edge, side, -OVERLAP, side.gap + OVERLAP)),
    ),
  );
  if (space.length < 2) return [[[...space[0].polygon, space[0].polygon[0]]]];
  try {
    const [first, ...rest] = [...space.map(room => room.polygon), ...strips].map(poly);
    return pc.union(first, ...rest) as MultiPolygon;
  } catch {
    // polygon-clipping gives up on some outlines: each room is then on its own, as before
    return null;
  }
}

/** Rooms whose lamps light the same space, and its outline's rings: the outer one, and the ones round what it goes round. */
export interface LightSpace {
  rooms: Room[];
  outline: Outline[];
}

/** Whether a wall between two rooms of one open space crosses a convex outline: they are open to each other elsewhere. */
export function isWallAcross(plan: RoomsPlan, room: Room, outline: Outline): boolean {
  const sides = outline.map((a, i): Segment => [a, outline[(i + 1) % outline.length]]);
  return openSpace(plan, room)
    .flatMap(each => [...wallRuns(plan, each)])
    .some(run => pointIn(run.a, outline) || sides.some(([a, b]) => segX(run.a, run.b, a, b)));
}

/** The rings of the open space a room is in: its own outline alone when it is open to none. */
export const spaceRings = (plan: RoomsPlan, room: Room): Outline[] => ringsOf(plan, openSpace(plan, room));

function ringsOf(plan: RoomsPlan, space: Room[]): Outline[] {
  const outline = space.length > 1 ? spaceOutline(plan, space) : null;
  return outline?.flatMap(rings => rings.map(ring => ring.slice(0, -1) as Outline)) ?? [space[0].polygon];
}

/** Every room's space for its lamps' light, the rooms with the same space together. */
export function lightSpaces(plan: RoomsPlan): LightSpace[] {
  const spaces = new Map<string, LightSpace>();
  for (const room of plan.rooms) {
    const space = openSpace(plan, room);
    const key = space
      .map(each => each.id)
      .sort()
      .join('|');
    const known = spaces.get(key);
    if (known) known.rooms.push(room);
    else spaces.set(key, {rooms: [room], outline: ringsOf(plan, space)});
  }
  return [...spaces.values()];
}

/**
 * The outline a room's floor is laid along: planks and tiles run on into the rooms open to it that have the same floor, so they
 * lie as they would in one room of that shape.
 */
export function floorOutline(plan: RoomsPlan, room: Room, hasSameFloor: (other: Room) => boolean): Outline {
  if (!hasMarks(plan.rooms)) return room.polygon;
  const space = reached(plan, room, hasSameFloor);
  if (space.length < 2) return room.polygon;
  // the same order whichever room asks, so that the outline starts at the same corner for all of them
  space.sort((x, y) => plan.rooms.indexOf(x) - plan.rooms.indexOf(y));
  const rings = (spaceOutline(plan, space) ?? []).map(([outer]) => outer.slice(0, -1) as Outline);
  const largest = rings.sort((x, y) => Math.abs(area(y)) - Math.abs(area(x)))[0];
  return largest ?? room.polygon;
}
