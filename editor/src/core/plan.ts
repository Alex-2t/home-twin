import {buildingsOf, localWalls} from './buildings.ts';
// The floor plan and operations on it. The plan is plain JSON (D-005), stored by the editor and then by the HA integration.
// Rooms: an outline of [x,y] in meters (x is east, y is north). Walls are not stored: geometry.ts builds them from the outlines.
import {STOREY_PARTS, shownStorey} from './storeys.ts';
import {t} from '../i18n/i18n.ts';
import {
  area,
  centroid,
  attachOpening,
  ceilingOf,
  labelPoint,
  openingCoords,
  pointIn,
  segDist,
  poly,
  WALL,
  OUTER,
  edgeThickness,
  LEAST_SIDE,
} from './geometry.ts';
import pc from 'polygon-clipping';
import {carryOpen, closeOuterOpen, openSpans, openStretchesOf, wallRuns} from './open-plan.ts';
import {mendPlan} from './plan-mend.ts';
import {withoutShortSides} from './short-sides.ts';
import {PLAN_VERSION, dropLegacyUnits, upgradeFormat} from './plan-format.ts';
import {scalePressViews, turnPressViews} from './press-view.ts';
import {
  splitPieces,
  joinPieces,
  carryPieces,
  fractionAlong,
  mapFloorPieces,
  keepFloorPiecesInside,
} from './pieces.ts';
import type {
  EdgeFinish,
  EdgeRef,
  Opening,
  OpeningAt,
  OpeningKind,
  Outline,
  Plan,
  PlanCore,
  PlanInput,
  Point,
  Room,
  RoomEdge,
  RoomZone,
  Segment,
  SettleMove,
  SplitPart,
  Storey,
  Vector,
  WallInfo,
  WallPiece,
  WallStretch,
  ZoneParts,
} from './types.ts';

export {PLAN_VERSION} from './plan-format.ts';
export const LINK = 0.45; // edges of neighboring rooms closer than this form one wall
// How far outside an edge the home's outside is looked for: past the thickest outer wall (WALL.outer).
const OUTSIDE_PROBE = 0.5;

export const emptyPlan = (): Plan => ({
  version: PLAN_VERSION,
  rooms: [],
  openings: [],
  furniture: [],
  lights: [],
  sensors: [],
  sensorSkip: [],
  devices: [],
});
/**
 * Whether a saved plan holds something the owner made: a room, an opening, a thing, a device or sensor, or a light put on the
 * plan. What the app saves by itself when it opens — the lights it takes from Home Assistant, not placed, the wizard's marks —
 * does not count: such a plan is still a first visit, not one to continue (the start screen's "Welcome back").
 */
export function hasOwnerWork(p: PlanInput): boolean {
  const some = (list: unknown): boolean => Array.isArray(list) && list.length > 0;
  // a home of several floors (D-145) is work in itself, whichever floor it shows (an empty one, the next to set up)
  if (
    some(p.rooms) ||
    some(p.openings) ||
    some(p.furniture) ||
    some(p.devices) ||
    some(p.sensors) ||
    some(p.storeys) ||
    !!p.yard
  )
    return true;
  return Array.isArray(p.lights) && p.lights.some(light => light?.placed);
}
// A list from a file that should be one: anything else becomes empty.
const listOr = <Entry>(value: Entry[]): Entry[] => (Array.isArray(value) ? value : []);
// What mendPlan changed in a plan is told in the console, once per plan: a developer looking at a plan that draws oddly sees why.
function tellMended(notes: ReturnType<typeof mendPlan>): void {
  if (!notes.length || typeof console === 'undefined') return;
  const lines = notes.map(n => `${n.list}${n.id ? ' ' + n.id : ''}: ${n.what}`);
  console.warn(`Home Twin: the plan had values it cannot draw, mended:\n  ${lines.join('\n  ')}`);
}
// Bring old, incomplete and damaged plans up to the current shape: an older format step by step (plan-format.ts), then what is
// missing filled in and what is damaged mended (plan-mend.ts). A plan of a newer format keeps its own version: the editor then
// shows it and does not save it (D-121).
export function migrate(p: PlanInput): Plan {
  const input: Record<string, unknown> = {...p};
  const version = upgradeFormat(input);
  dropLegacyUnits(input);
  // the steps have brought the input to this format: it has the shape PlanInput describes
  const plan = {...emptyPlan(), ...(input as PlanInput)};
  plan.rooms = listOr(plan.rooms);
  plan.openings = listOr(plan.openings);
  plan.furniture = listOr(plan.furniture);
  plan.lights = listOr(plan.lights);
  plan.sensors = listOr(plan.sensors);
  plan.sensorSkip = listOr(plan.sensorSkip);
  plan.devices = listOr(plan.devices);
  tellMended(mendPlan(plan as Plan));
  plan.version = version;
  // Openings from a file may be stored as plain coordinates: attach them to room edges.
  plan.openings = plan.openings
    .map(o =>
      o.at
        ? o
        : attachOpening(plan.rooms, {
            bottom: o.kind === 'door' ? 0 : 0.85,
            top: o.kind === 'door' ? 2.1 : 2.4,
            ...o,
          }),
    )
    .filter(o => o !== null);
  for (const o of plan.openings) if (!o.id) o.id = openingId(plan);
  // the project has its own id: the editor uses it to remember what it has already asked in this project (the “Shaft or column?” hint)
  if (!plan.id) plan.id = 'plan_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  closeOuterOpen(plan as Plan); // every opening sits on an edge by now
  // The other floors of a home of several (core/storeys.ts) are mended as the floor shown is: each read as a plan of its own.
  if (plan.storeys?.length) plan.storeys = plan.storeys.map(storey => migrateStorey(storey, plan as Plan));
  // every opening now sits on an edge and has an id
  return plan as Plan;
}

/** A floor of a home of several, its lists brought into shape as migrate does the plan's own. */
function migrateStorey(storey: Storey, plan: Plan): Storey {
  const asPlan = migrate({...emptyPlan(), wall: plan.wall, ...storey, id: plan.id, storeys: []} as PlanInput);
  const mended: Record<string, unknown> = {...storey};
  for (const part of STOREY_PARTS) {
    // a part the mending took out is not brought back from the file
    if (asPlan[part] === undefined) delete mended[part];
    else mended[part] = asPlan[part];
  }
  return mended as unknown as Storey;
}
export const roomById = (plan: Pick<Plan, 'rooms'>, id: string | null | undefined): Room | undefined =>
  plan.rooms.find(r => r.id === id);
export const roomAt = (plan: Pick<Plan, 'rooms'>, p: Point): Room | undefined =>
  plan.rooms.find(r => pointIn(p, r.polygon));
export const cloneRooms = (plan: Pick<Plan, 'rooms'>): Room[] =>
  plan.rooms.map(r => ({...r, polygon: r.polygon.map((v): Point => [...v])}));
// Every room's outline by its id, copied: where edges start from when they are dragged.
export const snapshot = (plan: Pick<Plan, 'rooms'>): Map<string, Outline> =>
  new Map(plan.rooms.map(r => [r.id, r.polygon.map((v): Point => [...v])]));

export function addRoom(plan: Pick<Plan, 'rooms'>, polygon: Outline, name?: string): Room {
  if (area(polygon) < 0) polygon = [...polygon].reverse();
  let k = 1;
  while (roomById(plan, 'room_' + k)) k++;
  const room: Room = {id: 'room_' + k, name: name || t('Room {0}', k), polygon};
  plan.rooms.push(room);
  return room;
}
export function removeRoom(
  plan: Pick<Plan, 'rooms' | 'openings' | 'storey' | 'storeys' | 'wall' | 'buildings'> &
    Partial<Pick<Plan, 'devices'>>,
  id: string,
): void {
  // Keep a building's settings with a surviving room. A future room may reuse the removed id.
  const floor = shownStorey(plan).id;
  const anchor = plan.buildings?.find(entry => entry.floor === floor && entry.room === id);
  if (anchor) {
    const building = buildingsOf(plan).find(b => b.settings === anchor);
    const replacement =
      building &&
      [...building.rooms].flatMap(([level, rooms]) =>
        rooms.filter(room => level !== floor || room.id !== id).map(room => ({floor: level, room: room.id})),
      )[0];
    if (replacement) Object.assign(anchor, replacement);
    else plan.buildings = plan.buildings?.filter(entry => entry !== anchor);
  }
  plan.rooms = plan.rooms.filter(r => r.id !== id);
  plan.openings = plan.openings.filter(o => o.at.room !== id);
  if (plan.devices) plan.devices = plan.devices.filter(record => record.floorRoom !== id);
}
// Inserting or removing a corner shifts edge indices: reattach openings by their previous position.
export function reattachOpenings(
  plan: Pick<Plan, 'rooms' | 'openings' | 'facadeLights' | 'storey'>,
  beforeRooms: Room[],
): void {
  // A changed edge number must not move a light around a corner. Find the old mounting point on the new outline.
  for (const light of plan.facadeLights ?? []) {
    if (light.floor !== shownStorey(plan).id) continue;
    const outline = beforeRooms.find(room => room.id === light.room)?.polygon;
    if (!outline?.[light.edge]) continue;
    const a = outline[light.edge];
    const b = outline[(light.edge + 1) % outline.length];
    const p: Point = [a[0] + light.at * (b[0] - a[0]), a[1] + light.at * (b[1] - a[1])];
    let error = 0.002;
    for (const room of plan.rooms) {
      const poly = room.polygon;
      for (let edge = 0; edge < poly.length; edge++) {
        const c = poly[edge];
        const d = poly[(edge + 1) % poly.length];
        if (Math.hypot(d[0] - c[0], d[1] - c[1]) < 0.001) continue;
        const [distance, at] = segDist(p, c, d);
        if (distance >= error) continue;
        error = distance;
        Object.assign(light, {room: room.id, edge, at});
      }
    }
  }
  plan.openings = plan.openings.map(o => {
    const c = openingCoords(beforeRooms, o);
    return c ? attachOpening(plan.rooms, c) || o : o;
  });
}
// Edge thicknesses (room.wt), edge finishes (room.wf) and railings (room.rail) follow the corners: a new edge inherits the one it
// was split from; removing a corner keeps the previous one.
export const EDGE_KEYS: Array<'wt' | 'wf' | 'rail'> = ['wt', 'wf', 'rail'];
// A new corner after corner i: the new edge takes edge i's value.
function insertEdgeValue(list: unknown[] | undefined, i: number): void {
  if (list) list.splice(i + 1, 0, list[i] ?? null);
}
// Corner i removed: its edge's value goes.
function removeEdgeValue(list: unknown[] | undefined, i: number): void {
  if (list) list.splice(i, 1);
}
// Pieces of finish on the walls (room.wp, pieces.ts, D-084) follow the corners by position: a new corner splits the pieces of
// its edge between the two parts, a removed one joins the pieces of both edges.
function padWallPieces(wallPieces: Array<WallPiece[] | null>, count: number): void {
  while (wallPieces.length < count) wallPieces.push(null);
}
function tidyWallPieces(room: Room): void {
  if (room.wp && !room.wp.some(list => list?.length)) delete room.wp;
}
function splitEdgePieces(room: Room, wallPieces: Array<WallPiece[] | null>, edge: number, cut: number): void {
  padWallPieces(wallPieces, room.polygon.length - 1); // the corner is in already: one edge more than the pieces have
  const [before, after] = splitPieces(wallPieces[edge], cut);
  wallPieces.splice(edge, 1, before, after);
}
function joinEdgePieces(room: Room, wallPieces: Array<WallPiece[] | null>, corner: number): void {
  const points = room.polygon;
  const count = points.length;
  const previous = (corner - 1 + count) % count;
  const edgeLength = (j: number): number => {
    const a = points[j];
    const b = points[(j + 1) % count];
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  padWallPieces(wallPieces, count);
  wallPieces[previous] = joinPieces(
    wallPieces[previous],
    wallPieces[corner],
    edgeLength(previous),
    edgeLength(corner),
  );
  wallPieces.splice(corner, 1);
}
export function insertVertex(
  plan: Pick<Plan, 'rooms' | 'openings'>,
  room: Room,
  i: number,
  p: Point,
): number {
  const before = cloneRooms(plan);
  const cut = fractionAlong(p, room.polygon[i], room.polygon[(i + 1) % room.polygon.length]);
  room.polygon.splice(i + 1, 0, p);
  for (const k of EDGE_KEYS) insertEdgeValue(room[k], i);
  if (room.wp) {
    splitEdgePieces(room, room.wp, i, cut);
    tidyWallPieces(room);
  }
  reattachOpenings(plan, before);
  return i + 1;
}
export function removeVertex(plan: Pick<Plan, 'rooms' | 'openings'>, room: Room, i: number): boolean {
  if (room.polygon.length <= 3) return false;
  const before = cloneRooms(plan);
  if (room.wp) {
    joinEdgePieces(room, room.wp, i);
    tidyWallPieces(room);
  }
  room.polygon.splice(i, 1);
  for (const k of EDGE_KEYS) removeEdgeValue(room[k], i);
  reattachOpenings(plan, before);
  return true;
}

// An edge's geometry for linking walls: its ends, length, direction and outward normal.
interface EdgeGeometry {
  a: Point;
  b: Point;
  l: number;
  u: Vector;
  n: Vector;
}
// One wall is the adjacent edges of the same room on one line (a redundant corner mid-wall) plus the parallel edges of neighbors
// closer than LINK (transitively): the nursery wall drags along both the bathroom and the hallway. A double point (“Add corner”)
// breaks the wall: the halves move separately, which makes a step. With `facade` (a wall dragged), an outer wall is also the
// next room's on the same line past the inner wall that meets it (12.12: a facade dragged in the kitchen left the hall's part
// behind, a step); not for its thickness or a railing, which stay the room's.
export function linkedEdges(
  plan: Pick<Plan, 'rooms'>,
  room: Room,
  i: number,
  {facade = false}: {facade?: boolean} = {},
): EdgeRef[] {
  const key = (r: Room, j: number): string => r.id + ':' + j;
  const seen = new Set([key(room, i)]);
  const out: EdgeRef[] = [];
  const queue: EdgeRef[] = [[room, i]];
  const geom = (r: Room, j: number): EdgeGeometry | null => {
    const p = r.polygon;
    const a = p[j];
    const b = p[(j + 1) % p.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return null;
    const u: Vector = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const s = area(p) > 0 ? 1 : -1;
    return {a, b, l, u, n: [u[1] * s, -u[0] * s]};
  };
  // an edge with no room outside it, past the outer wall's width: the home's outside
  const outer = (H: EdgeGeometry): boolean => {
    const at: Point = [
      (H.a[0] + H.b[0]) / 2 + H.n[0] * OUTSIDE_PROBE,
      (H.a[1] + H.b[1]) / 2 + H.n[1] * OUTSIDE_PROBE,
    ];
    return !plan.rooms.some(q => pointIn(at, q.polygon));
  };
  while (queue.length) {
    const [er, ei] = queue.shift()!; // the loop runs while the queue has an edge
    const G = geom(er, ei);
    if (!G) continue;
    for (const r of plan.rooms)
      for (let j = 0; j < r.polygon.length; j++) {
        if (seen.has(key(r, j))) continue;
        const H = geom(r, j);
        if (!H || Math.abs(H.u[0] * G.u[0] + H.u[1] * G.u[1]) < 0.995) continue;
        const off =
          ((H.a[0] - G.a[0]) * G.n[0] +
            (H.a[1] - G.a[1]) * G.n[1] +
            (H.b[0] - G.a[0]) * G.n[0] +
            (H.b[1] - G.a[1]) * G.n[1]) /
          2; // signed: outward from the edge
        if (r === er) {
          // same room: only the adjacent edge on the same line (a redundant corner mid-wall)
          if (
            Math.abs(off) > 0.005 ||
            !(j === (ei + 1) % er.polygon.length || ei === (j + 1) % r.polygon.length)
          )
            continue;
        } else if (H.n[0] * G.n[0] + H.n[1] * G.n[1] > 0) {
          if (!facade) continue;
          // neighbor on the same outer wall: on its line, facing out the same way, past the end of this one by no more
          // than an inner wall
          if (Math.abs(off) > 0.005 || !outer(G) || !outer(H)) continue;
          const s0 = (H.a[0] - G.a[0]) * G.u[0] + (H.a[1] - G.a[1]) * G.u[1];
          const s1 = (H.b[0] - G.a[0]) * G.u[0] + (H.b[1] - G.a[1]) * G.u[1];
          const gap = Math.max(Math.min(s0, s1) - G.l, -Math.max(s0, s1));
          if (gap < -0.005 || gap > LINK) continue;
        } else {
          // neighbor: only on the other side of the wall and facing it; not through a narrow room in between
          if (off < -0.02 || off > LINK) continue;
          const s0 = (H.a[0] - G.a[0]) * G.u[0] + (H.a[1] - G.a[1]) * G.u[1];
          const s1 = (H.b[0] - G.a[0]) * G.u[0] + (H.b[1] - G.a[1]) * G.u[1];
          const lo = Math.max(0, Math.min(s0, s1));
          const hi = Math.min(G.l, Math.max(s0, s1));
          if (hi - lo < 0.05) continue;
          const t = (lo + hi) / 2;
          const mid: Point = [
            G.a[0] + G.u[0] * t + (G.n[0] * off) / 2,
            G.a[1] + G.u[1] * t + (G.n[1] * off) / 2,
          ];
          if (off > 0.03 && plan.rooms.some(q => q !== er && q !== r && pointIn(mid, q.polygon))) continue;
        }
        seen.add(key(r, j));
        out.push([r, j]);
        queue.push([r, j]);
      }
  }
  return out;
}
// ---------- a corner where rooms meet ----------
// Rooms are outlines with a wall's width between them: the wall is two parallel edges facing each other (linkedEdges). Dragging
// one room's corner alone turned that wall into a wedge and left a gap at its end. So the corner is the junction's: the corners
// across the walls at it move by the same shift, and every wall there stays a strip of one width. Where a neighbour's wall runs
// straight past the junction (a T), it gets corners across from the ones there, so it bends with them; and each wall that bends
// gets a corner on its longer side across from the shorter side's far end, so only the stretch up to the next junction turns.

/** A corner that moves with a dragged one: its room, the corner itself (its point in the outline) and where it began. */
export interface JunctionCorner {
  room: Room;
  point: Point;
  from: Point;
}

/**
 * A wall side a junction corner keeps its distance from: the neighbour's edge across from one of the corner's edges (its ends,
 * as they are now) and how far the corner's edge is from it, signed, along the neighbour edge's left normal.
 */
interface FacingSide {
  start: () => Point;
  end: () => Point;
  offset: number;
}

/** A junction corner whose both edges face a neighbour's edge at the junction: it goes where the two kept distances cross. */
interface CornerGuide {
  corner: JunctionCorner;
  sides: [FacingSide, FacingSide];
}

/** The corners of a junction, the dragged one first, and the corners put into straight walls for it (taken out if unused). */
export interface CornerJunction {
  corners: JunctionCorner[];
  guides: CornerGuide[];
  /** Put in for the drag: the junction's own (they move) and where a wall's side bends (they stay). */
  added: Array<{room: Room; at: () => Point}>;
}

// How far from the dragged corner the junction reaches, m: across the thickest linked wall (LINK) and diagonally, to the far
// room of four that meet.
const JUNCTION_REACH = LINK * Math.SQRT2;
// A neighbour's corner is the one across from a junction corner when it is this close to where that corner falls on its wall, m.
const ACROSS_M = 0.02;
// A corner diagonally across is at most this many wall widths along from where the corner falls on the neighbour's wall.
const DIAGONAL_SLACK = 1.6;
// A corner put into a straight wall stays only where it bends it by more than this, m.
const STRAIGHT_M = 0.002;
// The two sides of a wall end across from each other when their far ends are this close along it, m.
const SIDES_ALIGNED_M = 0.01;
// Two edges face each other across a wall when they overlap along it by at least this, m (as linkedEdges asks).
const MIN_FACING_M = 0.05;

const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Where `p` falls on the segment a–b, kept to it. */
function across(p: Point, a: Point, b: Point): Point {
  const [, along] = segDist(p, a, b);
  return [+(a[0] + (b[0] - a[0]) * along).toFixed(4), +(a[1] + (b[1] - a[1]) * along).toFixed(4)];
}

/** Whether the room's outline turns at this corner of it (not a corner on a straight wall). */
function turnsAt(room: Room, point: Point): boolean {
  const ring = room.polygon;
  const i = ring.indexOf(point);
  const count = ring.length;
  const [offLine] = segDist(point, ring[(i - 1 + count) % count], ring[(i + 1) % count]);
  return offLine > STRAIGHT_M;
}

/** The corner's place in its room's outline now. */
const indexOf = (corner: {room: Room; point: Point}): number => corner.room.polygon.indexOf(corner.point);

/**
 * The neighbours' edges right across the wall from `room`'s edge: linked to it (linkedEdges) and overlapping it along the wall.
 * (linkedEdges goes on along the whole wall line, through a room's next edge on it: those are not across from this edge.)
 */
function facingEdges(plan: Pick<Plan, 'rooms'>, room: Room, edge: number): EdgeRef[] {
  const ring = room.polygon;
  const a = ring[edge];
  const b = ring[(edge + 1) % ring.length];
  const length = distance(a, b);
  if (length < 1e-6) return [];
  const u: Vector = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const along = (p: Point): number => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
  return linkedEdges(plan, room, edge).filter(([neighbour, j]) => {
    if (neighbour === room) return false;
    const theirs = neighbour.polygon;
    const s0 = along(theirs[j]);
    const s1 = along(theirs[(j + 1) % theirs.length]);
    const overlap = Math.min(length, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
    return overlap >= MIN_FACING_M;
  });
}

/** The room's two edges at its corner `i`: the one ending there and the one starting there. */
function edgesAt(room: Room, i: number): [number, number] {
  const count = room.polygon.length;
  return [(i - 1 + count) % count, i];
}

/**
 * The junction at `room`'s corner `i`: the corners across the walls from it, and across from those (four rooms meeting), as far
 * as JUNCTION_REACH. A wall that passes without a corner across from one gets one there. Then each wall that bends with the
 * junction gets a corner on its longer side across from the shorter side's far end.
 */
export function joinCorners(plan: Pick<Plan, 'rooms' | 'openings'>, room: Room, i: number): CornerJunction {
  const start = room.polygon[i];
  const corners: Array<{room: Room; point: Point}> = [{room, point: start}];
  const added: Array<{room: Room; point: Point}> = [];
  const known = (r: Room, point: Point): boolean => corners.some(c => c.room === r && c.point === point);
  for (let next = 0; next < corners.length; next++) {
    const current = corners[next];
    const at = current.point;
    for (const edge of edgesAt(current.room, indexOf(current))) {
      for (const [neighbour, j] of facingEdges(plan, current.room, edge)) {
        const ring = neighbour.polygon;
        const a = ring[j];
        const b = ring[(j + 1) % ring.length];
        const target = across(at, a, b);
        if (distance(target, start) > JUNCTION_REACH) continue;
        // the neighbour's corner across from this one: right across, or a corner its outline turns at diagonally across (a
        // room wrapped round this corner); a corner only put into a straight wall counts only right across (a T has two)
        let point = [a, b].find(end => distance(end, target) <= ACROSS_M);
        // (diagonally across: about one wall's width along from where this corner falls, as far as across)
        const wallWidth = distance(at, target);
        point ??= [a, b]
          .filter(
            end => distance(end, target) <= wallWidth * DIAGONAL_SLACK + ACROSS_M && turnsAt(neighbour, end),
          )
          .sort((p, q) => distance(p, target) - distance(q, target))[0];
        if (!point) {
          // the neighbour's wall runs past here: a corner on it, across from this one
          insertVertex(plan, neighbour, j, target);
          point = target;
          added.push({room: neighbour, point});
        }
        if (!known(neighbour, point)) corners.push({room: neighbour, point});
      }
    }
  }
  const bends = alignWallSides(plan, corners);
  const moving = corners.map((c): JunctionCorner => ({
    room: c.room,
    point: c.point,
    from: [c.point[0], c.point[1]],
  }));
  return {
    corners: moving,
    guides: cornerGuides(plan, moving),
    added: [
      // a junction corner put in: where it is now (it moves with the drag)
      ...added.map(c => {
        // every one put in is a junction corner; moveJunction keeps its point up to date
        const corner = moving.find(m => m.room === c.room && m.point === c.point)!;
        return {room: c.room, at: () => corner.point};
      }),
      // a bend: it stays where it was put
      ...bends.map(bend => ({room: bend.room, at: () => bend.point})),
    ],
  };
}

// Two kept distances cross at a usable point only when the walls meet at more than this angle (sine): not along one line.
const GUIDE_MIN_SINE = Math.sin((10 * Math.PI) / 180);

/** For each junction corner but the dragged one: the neighbours' edges its two edges face, when both do. */
function cornerGuides(plan: Pick<Plan, 'rooms'>, corners: JunctionCorner[]): CornerGuide[] {
  // an end of a neighbour's edge as it is now: a junction corner moves, any other end stays
  const live = (room: Room, point: Point): (() => Point) => {
    const corner = corners.find(c => c.room === room && c.point === point);
    return corner ? () => corner.point : () => point;
  };
  const isJunctionCorner = (room: Room, point: Point): boolean =>
    corners.some(c => c.room === room && c.point === point);
  const guides: CornerGuide[] = [];
  for (const corner of corners.slice(1)) {
    const facingSides: FacingSide[] = [];
    // the corner's own edge that faces no wall of the junction, when its far end stays: the corner slides along it
    const freeSides: FacingSide[] = [];
    for (const edge of edgesAt(corner.room, indexOf(corner))) {
      const facing = facingEdges(plan, corner.room, edge).find(([neighbour, j]) => {
        const ring = neighbour.polygon;
        return (
          isJunctionCorner(neighbour, ring[j]) || isJunctionCorner(neighbour, ring[(j + 1) % ring.length])
        );
      });
      if (facing) {
        const [neighbour, j] = facing;
        const ring = neighbour.polygon;
        const a = ring[j];
        const b = ring[(j + 1) % ring.length];
        facingSides.push({
          start: live(neighbour, a),
          end: live(neighbour, b),
          offset: offsetFrom(corner.point, a, b),
        });
        continue;
      }
      const far = sideFrom(corner.room, corner.point, edge).far;
      if (isJunctionCorner(corner.room, far)) continue;
      const was: Point = [corner.point[0], corner.point[1]];
      freeSides.push({start: () => far, end: () => was, offset: 0});
    }
    if (facingSides.length === 2) guides.push({corner, sides: [facingSides[0], facingSides[1]]});
    // one wall of the junction and a free edge: on that wall's kept distance, along its own free edge (a room further along)
    else if (facingSides.length === 1 && freeSides.length === 1)
      guides.push({corner, sides: [facingSides[0], freeSides[0]]});
  }
  return guides;
}

/** How far `p` is from the line a–b, signed along its left normal. */
function offsetFrom(p: Point, a: Point, b: Point): number {
  const length = distance(a, b) || 1;
  return (-(p[0] - a[0]) * (b[1] - a[1]) + (p[1] - a[1]) * (b[0] - a[0])) / length;
}

/** Where the two kept distances cross now, or null where the walls run along one line. */
function guidedPlace(guide: CornerGuide): Point | null {
  const lines = guide.sides.map(side => {
    const a = side.start();
    const b = side.end();
    const length = distance(a, b) || 1;
    const u: Vector = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const through: Point = [a[0] - u[1] * side.offset, a[1] + u[0] * side.offset];
    return {through, u};
  });
  const [first, second] = lines;
  const sine = first.u[0] * second.u[1] - first.u[1] * second.u[0];
  if (Math.abs(sine) < GUIDE_MIN_SINE) return null;
  const dx = second.through[0] - first.through[0];
  const dy = second.through[1] - first.through[1];
  const along = (dx * second.u[1] - dy * second.u[0]) / sine;
  return [
    +(first.through[0] + first.u[0] * along).toFixed(4),
    +(first.through[1] + first.u[1] * along).toFixed(4),
  ];
}

/** A junction room's edge from its junction corner: the far end, and how long it is. */
function sideFrom(room: Room, corner: Point, edge: number): {far: Point; length: number} {
  const ring = room.polygon;
  const a = ring[edge];
  const b = ring[(edge + 1) % ring.length];
  const far = a === corner ? b : a;
  return {far, length: distance(far, corner)};
}

/**
 * Each wall at the junction whose both sides move (an edge from a junction corner facing a neighbour's edge from one of theirs)
 * ends across from itself: the longer side gets a corner across from the shorter side's far end. Then both sides turn about
 * points across from each other, and the wall stays one width. Returns the corners put in.
 */
function alignWallSides(
  plan: Pick<Plan, 'rooms' | 'openings'>,
  corners: Array<{room: Room; point: Point}>,
): Array<{room: Room; point: Point}> {
  const bends: Array<{room: Room; point: Point}> = [];
  // a corner put in changes the edges, so the search runs again until none is put in (a few walls at most)
  for (let pass = 0; pass < 12; pass++) {
    const bend = oneUnalignedWall(plan, corners);
    if (!bend) return bends;
    insertVertex(plan, bend.room, bend.edge, bend.point);
    bends.push({room: bend.room, point: bend.point});
  }
  return bends;
}

/** One wall at the junction whose sides do not end across from each other: where its longer side needs a corner. */
function oneUnalignedWall(
  plan: Pick<Plan, 'rooms'>,
  corners: Array<{room: Room; point: Point}>,
): {room: Room; edge: number; point: Point} | null {
  for (const corner of corners) {
    for (const edge of edgesAt(corner.room, indexOf(corner))) {
      for (const [neighbour, j] of facingEdges(plan, corner.room, edge)) {
        const ring = neighbour.polygon;
        const theirCorner = corners.find(
          c => c.room === neighbour && (c.point === ring[j] || c.point === ring[(j + 1) % ring.length]),
        );
        if (!theirCorner) continue;
        const mine = sideFrom(corner.room, corner.point, edge);
        const theirs = sideFrom(neighbour, theirCorner.point, j);
        if (Math.abs(mine.length - theirs.length) <= SIDES_ALIGNED_M) continue;
        const mineLonger = mine.length > theirs.length;
        const longRoom = mineLonger ? corner.room : neighbour;
        const longEdge = mineLonger ? edge : j;
        const shortFar = mineLonger ? theirs.far : mine.far;
        const longRing = longRoom.polygon;
        const longStart = longRing[longEdge];
        const longEnd = longRing[(longEdge + 1) % longRing.length];
        const point = across(shortFar, longStart, longEnd);
        // already a corner there (the long side ends just past it): nothing to put in
        if (distance(point, longStart) <= ACROSS_M || distance(point, longEnd) <= ACROSS_M) continue;
        return {room: longRoom, edge: longEdge, point};
      }
    }
  }
  return null;
}

/** Moves the junction's corners by the shift from where the dragged corner began to `to`. */
export function moveJunction(junction: CornerJunction, to: Point): void {
  const start = junction.corners[0].from;
  const dx = to[0] - start[0];
  const dy = to[1] - start[1];
  const place = (corner: JunctionCorner, at: Point): void => {
    const i = indexOf(corner);
    if (i < 0) return;
    corner.room.polygon[i] = at;
    corner.point = at;
  };
  for (const corner of junction.corners)
    place(corner, [+(corner.from[0] + dx).toFixed(4), +(corner.from[1] + dy).toFixed(4)]);
  // a corner whose both edges face the junction's walls goes where it keeps both widths (a room wrapped round the corner)
  for (const guide of junction.guides) {
    const at = guidedPlace(guide);
    if (at) place(guide.corner, at);
  }
}

/** After the drag: a corner put in for it goes again where its wall is still straight (the drag came back, or barely moved). */
export function tidyJunction(plan: Pick<Plan, 'rooms' | 'openings'>, junction: CornerJunction): void {
  // where each one is, read before any goes: taking one out moves the others' places in its room
  const spots = junction.added.map(added => ({room: added.room, at: added.at()}));
  for (const spot of spots) {
    const ring = spot.room.polygon;
    const i = ring.indexOf(spot.at);
    if (i < 0) continue;
    const count = ring.length;
    const [offLine] = segDist(ring[i], ring[(i - 1 + count) % count], ring[(i + 1) % count]);
    if (offLine < STRAIGHT_M) removeVertex(plan, spot.room, i);
  }
}

// Shift edges by d along normal n from their original position orig (Map id → outline).
export function moveEdges(edges: EdgeRef[], orig: Map<string, Outline>, n: Vector, d: number): void {
  for (const [r, j] of edges) {
    const k = (j + 1) % r.polygon.length;
    for (const t of [j, k]) {
      const v = orig.get(r.id)![t]; // every room that moves is in the snapshot
      r.polygon[t] = [+(v[0] + n[0] * d).toFixed(4), +(v[1] + n[1] * d).toFixed(4)];
    }
  }
}
/** The sine of the least angle at which a moved wall's end slides along the wall beside it: under it, it would slide too far. */
const LEAST_SLIDE = 0.3;
/**
 * Moves one wall of a room outwards (or inwards, below zero), its ends sliding along the walls beside it, so that these stay on
 * their lines even where they meet the wall at a slant.
 */
export function slideEdge(room: Room, edge: number, outwards: number): void {
  const count = room.polygon.length;
  const n = outN(room, edge);
  const [before, a, b, after] = [-1, 0, 1, 2].map(k => room.polygon[(edge + k + count) % count]);
  const moved = (corner: Point, beside: Point): Point => {
    const length = Math.hypot(corner[0] - beside[0], corner[1] - beside[1]) || 1;
    const along: Vector = [(corner[0] - beside[0]) / length, (corner[1] - beside[1]) / length];
    const sine = along[0] * n[0] + along[1] * n[1];
    const step: Vector = Math.abs(sine) < LEAST_SLIDE ? n : [along[0] / sine, along[1] / sine];
    return [+(corner[0] + step[0] * outwards).toFixed(4), +(corner[1] + step[1] * outwards).toFixed(4)];
  };
  room.polygon[edge] = moved(a, before);
  room.polygon[(edge + 1) % count] = moved(b, after);
}
// The openings' places at the start of a wall drag, for holdOpenings.
export function openingPlaces(plan: Pick<Plan, 'openings'>): Map<string, OpeningAt> {
  return new Map(plan.openings.map(o => [o.id, {...o.at}]));
}
// During a wall drag (moveEdges from orig), the openings on the walls it does not move keep their place on the plan. An
// opening is measured from its edge's first corner, and that corner moves when the dragged wall is the edge before: the door
// slid along with it, over the junction with the next room (the walks of 12.12). Openings on the dragged walls go with them.
export function holdOpenings(
  plan: Pick<Plan, 'rooms' | 'openings'>,
  orig: Map<string, Outline>,
  places: Map<string, OpeningAt>,
  moved: EdgeRef[],
): void {
  for (const o of plan.openings) {
    const at = places.get(o.id);
    if (!at) continue;
    const room = plan.rooms.find(r => r.id === at.room);
    const before = orig.get(at.room);
    if (!room || !before || moved.some(([r, j]) => r === room && j === at.edge)) {
      o.at = {...at};
      continue;
    }
    const count = room.polygon.length;
    const start = room.polygon[at.edge % count];
    const end = room.polygon[(at.edge + 1) % count];
    const startBefore = before[at.edge % count];
    const endBefore = before[(at.edge + 1) % count];
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const lengthBefore = Math.hypot(endBefore[0] - startBefore[0], endBefore[1] - startBefore[1]);
    if (length < 1e-6 || lengthBefore < 1e-6) {
      o.at = {...at};
      continue;
    }
    const along: Vector = [(end[0] - start[0]) / length, (end[1] - start[1]) / length];
    const alongBefore: Vector = [
      (endBefore[0] - startBefore[0]) / lengthBefore,
      (endBefore[1] - startBefore[1]) / lengthBefore,
    ];
    // a wall that turned (a slanted neighbour) has no same place to keep: measured from its corner as before
    const sameLine = along[0] * alongBefore[0] + along[1] * alongBefore[1] > 0.9999;
    const shift = sameLine
      ? (start[0] - startBefore[0]) * along[0] + (start[1] - startBefore[1]) * along[1]
      : 0;
    o.at = {...at, s0: +(at.s0 - shift).toFixed(4), s1: +(at.s1 - shift).toFixed(4)};
  }
}
// Edge length: move the next edge together with its neighbors so right angles stay right.
export function setEdgeLength(plan: Pick<Plan, 'rooms'>, room: Room, i: number, L: number): void {
  const pp = room.polygon;
  const n = pp.length;
  const a = pp[i];
  const b = pp[(i + 1) % n];
  const c = pp[(i + 2) % n];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: Vector = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const d = L - l;
  const nx = c[0] - b[0];
  const ny = c[1] - b[1];
  const nl = Math.hypot(nx, ny);
  if (Math.abs((nx * u[0] + ny * u[1]) / nl) < 0.05)
    moveEdges([[room, (i + 1) % n], ...linkedEdges(plan, room, (i + 1) % n)], snapshot(plan), u, d);
  else pp[(i + 1) % n] = [b[0] + u[0] * d, b[1] + u[1] * d];
}
// Room edges with inward normals: for snapping furniture, light strips and openings.
export function* roomEdges(plan: Pick<Plan, 'rooms'>): Generator<RoomEdge, void, undefined> {
  for (const r of plan.rooms) {
    const pp = r.polygon;
    const s = area(pp) > 0 ? 1 : -1;
    for (let i = 0; i < pp.length; i++) {
      const a = pp[i];
      const b = pp[(i + 1) % pp.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const u: Vector = [dx / l, dy / l];
      yield {room: r, i, a, b, l, u, n: [-u[1] * s, u[0] * s]};
    }
  }
}
// Room walls with inward normals: like roomEdges, but edges one after another on one straight line are one wall. A room keeps
// points on a straight wall (where a cut ended, where the wall's thickness changes); for snapping furniture and a strip along
// the whole wall such a point is not a corner. i is the wall's first edge. Where there is no wall to the next room there is
// nothing to stand against: only the rest of that side is given (open-plan.ts).
export function* roomWalls(plan: Pick<Plan, 'rooms'>): Generator<RoomEdge, void, undefined> {
  const byRoom = new Map<Room, RoomEdge[]>();
  for (const e of roomEdges(plan)) {
    const edges = byRoom.get(e.room) ?? [];
    edges.push(e);
    byRoom.set(e.room, edges);
  }
  for (const [room, edges] of byRoom) {
    const walls = [...wallRuns(plan, room)].flatMap(run => {
      const edge = edges.find(e => e.i === run.edge);
      return edge ? [{...edge, a: run.a, b: run.b, l: distance(run.a, run.b)}] : [];
    });
    yield* mergeStraight(walls);
  }
}
// The next edge goes on along the same line: from where this one ends, the same way and no farther than 5 mm from it.
function goesOn(e: RoomEdge, next: RoomEdge): boolean {
  const sameWay = e.u[0] * next.u[0] + e.u[1] * next.u[1] > 0.9999;
  const offLine = Math.abs((next.b[0] - e.a[0]) * e.n[0] + (next.b[1] - e.a[1]) * e.n[1]);
  return sameWay && offLine < 0.005 && distance(e.b, next.a) < 0.005;
}
function mergeStraight(edges: RoomEdge[]): RoomEdge[] {
  const n = edges.length;
  // start at an edge that does not go on from the one before it, so that no wall is cut in two at the outline's start
  const start = edges.findIndex((e, k) => !goesOn(edges[(k - 1 + n) % n], e));
  if (start < 0) return edges;
  const walls: RoomEdge[] = [];
  for (let k = 0; k < n; k++) {
    const e = edges[(start + k) % n];
    const last = walls[walls.length - 1];
    if (last && goesOn(last, e)) {
      const l = Math.hypot(e.b[0] - last.a[0], e.b[1] - last.a[1]);
      walls[walls.length - 1] = {...last, b: e.b, l};
    } else walls.push(e);
  }
  return walls;
}

// ---------- wall thickness ----------
// Plan defaults: exterior walls and partitions (a partition is where rooms touch or stand with a gap).
export const wallDefaults = (plan: Pick<Plan, 'wall'>): {outer: number; inner: number} => ({
  outer: plan.wall?.outer ?? OUTER,
  inner: plan.wall?.inner ?? 2 * WALL.inner,
});
export const INNER_RANGE: [number, number] = [2 * WALL.inner, 0.54]; // interior wall: from rooms touching up to the “one wall” limit (LINK)
// The wall at edge i of a room: edges on this side (A) and on the other side (B), interior or exterior, thickness, whether it exists at all.
export function wallInfo(plan: Pick<Plan, 'rooms' | 'wall'>, room: Room, i: number): WallInfo {
  const p = room.polygon;
  const a = p[i];
  const b = p[(i + 1) % p.length];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: Vector = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const s = area(p) > 0 ? 1 : -1;
  const n: Vector = [u[1] * s, -u[0] * s];
  const A: EdgeRef[] = [[room, i]];
  const B: EdgeRef[] = [];
  let gap: number | null = null;
  for (const [r, j] of linkedEdges(plan, room, i)) {
    const c = r.polygon[j];
    const e = r.polygon[(j + 1) % r.polygon.length];
    const off =
      ((c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] + (e[0] - a[0]) * n[0] + (e[1] - a[1]) * n[1]) / 2;
    // a neighbor's edge facing ours is on the other side of the wall (even when flush, with zero gap)
    const rs = area(r.polygon) > 0 ? 1 : -1;
    const el = Math.hypot(e[0] - c[0], e[1] - c[1]);
    const facing = r !== room && ((e[1] - c[1]) / el) * rs * n[0] - ((e[0] - c[0]) / el) * rs * n[1] < 0;
    if (facing && off > -0.02 && off <= LINK + 0.01) {
      B.push([r, j]);
      gap = gap == null ? Math.max(0, off) : Math.min(gap, Math.max(0, off));
    } else if (!facing && Math.abs(off) <= 0.02) A.push([r, j]);
  }
  const {outer} = wallDefaults(plan);
  const interior = B.length > 0;
  const railing = room.rail?.[i];
  return {
    room,
    i,
    a,
    b,
    u,
    n,
    A,
    B,
    interior,
    gap: gap ?? 0,
    open: room.wt?.[i] === 0,
    rail: railing != null && railing > 0 ? railing : 0,
    t: interior ? (gap ?? 0) + 2 * WALL.inner : edgeThickness(room, i, outer),
  };
}
/** Sets room.wt for one side: its thickness, 0 for no wall (open-plan.ts), null for the plan's default. */
export const setWt = (r: Room, j: number, v: number | null): void => {
  r.wt ||= r.polygon.map(() => null);
  while (r.wt.length < r.polygon.length) r.wt.push(null);
  r.wt[j] = v;
  if (r.wt.every(x => x == null)) delete r.wt;
};
// New thickness: an interior wall grows both ways from its axis (both rooms get slightly smaller), an exterior wall grows outward only.
export function setWallThickness(
  plan: Pick<Plan, 'rooms'>,
  info: WallInfo,
  t: number,
  orig: Map<string, Outline> = snapshot(plan),
): void {
  if (info.interior) {
    t = Math.max(INNER_RANGE[0], Math.min(INNER_RANGE[1], t));
    const d = t - 2 * WALL.inner - info.gap;
    moveEdges(info.A, orig, info.n, -d / 2);
    moveEdges(info.B, orig, info.n, d / 2);
  } else {
    t = Math.max(0.08, Math.min(1, t));
    for (const [r, j] of info.A) setWt(r, j, +t.toFixed(4));
  }
}
// A railing instead of the exterior wall (an open balcony, a terrace) or the wall back: h — the railing's height, 0 — a wall.
// Every edge on this side of the wall's line (info.A) changes with it.
export function setRail(plan: PlanCore, info: WallInfo, h: number): void {
  for (const [r, j] of info.A) {
    r.rail ||= r.polygon.map(() => null);
    while (r.rail.length < r.polygon.length) r.rail.push(null);
    r.rail[j] = h > 0 ? +h.toFixed(2) : null;
    if (r.rail.every(x => !x)) {
      delete r.rail;
      delete r.railGlass;
    }
  }
}
// A new room is “settled” against its neighbors and returns what it moved ([{i, d, kind}]: edge, distance along the outward normal):
// - flush with or slightly overlapping a neighbor → backs off to the default partition (kind 'gap');
// - an edge almost in line with the same-facing edge of a nearby neighbor (up to 30 cm, e.g. a back wall) → snaps into line (kind 'align'):
//   otherwise the back wall gets a step, and a gap shows at the joint in 3D.
export const ALIGN = 0.3;
export function settleRoom(plan: Pick<Plan, 'rooms' | 'wall'>, room: Room): SettleMove[] {
  const gap = Math.max(0, wallDefaults(plan).inner - 2 * WALL.inner);
  const p = room.polygon;
  const s = area(p) > 0 ? 1 : -1;
  const done: SettleMove[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.1) continue;
    const u: Vector = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const n: Vector = [u[1] * s, -u[0] * s];
    let face: number | null = null;
    let line: number | null = null;
    for (const r of plan.rooms) {
      if (r === room) continue;
      const q = r.polygon;
      const rs = area(q) > 0 ? 1 : -1;
      for (let j = 0; j < q.length; j++) {
        const c = q[j];
        const e = q[(j + 1) % q.length];
        const el = Math.hypot(e[0] - c[0], e[1] - c[1]);
        if (el < 1e-6 || Math.abs(((e[0] - c[0]) * u[0] + (e[1] - c[1]) * u[1]) / el) < 0.995) continue;
        const o =
          ((c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] + (e[0] - a[0]) * n[0] + (e[1] - a[1]) * n[1]) / 2;
        const s0 = (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1];
        const s1 = (e[0] - a[0]) * u[0] + (e[1] - a[1]) * u[1];
        const lo = Math.min(s0, s1);
        const hi = Math.max(s0, s1);
        const same = ((e[1] - c[1]) / el) * rs * n[0] - ((e[0] - c[0]) / el) * rs * n[1] > 0; // the neighbor's edge faces the same way as ours
        if (!same && o >= -0.12 && o <= gap + 0.05 && hi > 0.1 && lo < l - 0.1)
          face = face == null ? o : Math.min(face, o);
        // the same side of the building, next to ours lengthwise (not overlapping), slightly offset: align it
        const apart = Math.max(lo - l, -hi);
        if (
          same &&
          Math.abs(o) > 0.002 &&
          Math.abs(o) <= ALIGN &&
          apart >= -0.05 &&
          apart <= 0.6 &&
          (line == null || Math.abs(o) < Math.abs(line))
        )
          line = o;
      }
    }
    if (face != null && Math.abs(face - gap) > 0.002) {
      moveEdges([[room, i]], snapshot(plan), n, face - gap);
      done.push({i, d: face - gap, kind: 'gap'});
    } else if (face == null && line != null) {
      moveEdges([[room, i]], snapshot(plan), n, line);
      done.push({i, d: line, kind: 'align'});
    }
  }
  return done;
}
// Rotate the whole plan by th (rad, counterclockwise) around point c: rooms, furniture, lights. Openings are attached to room edges and follow on their own.
export function rotatePlan(plan: Pick<Plan, 'rooms' | 'furniture' | 'lights'>, c: Point, th: number): void {
  const cs = Math.cos(th);
  const sn = Math.sin(th);
  const R = ([x, y]: Point): Point => [
    +(c[0] + (x - c[0]) * cs - (y - c[1]) * sn).toFixed(4),
    +(c[1] + (x - c[0]) * sn + (y - c[1]) * cs).toFixed(4),
  ];
  for (const r of plan.rooms) {
    r.polygon = r.polygon.map(R);
    mapFloorPieces(r, R);
    turnPressViews(r, th);
  }
  for (const f of plan.furniture) {
    [f.x, f.y] = R([f.x, f.y]);
    f.rot = +(((((f.rot || 0) + (th * 180) / Math.PI) % 360) + 360) % 360).toFixed(3);
    if (f.a) f.a = R(f.a);
    if (f.b) f.b = R(f.b);
  } // a, b: the ends of a built-in wardrobe
  for (const L of plan.lights) {
    if (L.points) L.points = L.points.map(R);
    if (L.segments) L.segments = L.segments.map(s => s.map(R) as Segment); // a segment's two ends stay two
  }
}

/** The whole plan moved by `by` metres: rooms with their floor pieces, furniture, lamps' points and strips. */
export function movePlan(plan: Pick<Plan, 'rooms' | 'furniture' | 'lights'>, by: Vector): void {
  const moved = ([x, y]: Point): Point => [+(x + by[0]).toFixed(4), +(y + by[1]).toFixed(4)];
  for (const room of plan.rooms) {
    room.polygon = room.polygon.map(moved);
    mapFloorPieces(room, moved);
  }
  for (const item of plan.furniture) {
    [item.x, item.y] = moved([item.x, item.y]);
    if (item.a) item.a = moved(item.a);
    if (item.b) item.b = moved(item.b);
  }
  for (const light of plan.lights) {
    if (light.points) light.points = light.points.map(moved);
    if (light.segments) light.segments = light.segments.map(segment => segment.map(moved) as Segment);
  }
}

// ---------- split a room, add a corner ----------
// Split segment: the line through point c along dir, from the nearest intersection with the outline to the nearest one on the other side.
export function cutChord(room: Room, c: Point, dir: Vector): Segment | null {
  const P = room.polygon;
  const ts: number[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = dir[0] * ey - dir[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = a[0] - c[0];
    const wy = a[1] - c[1];
    const t = (wx * ey - wy * ex) / den;
    const sp = (wx * dir[1] - wy * dir[0]) / den;
    if (sp >= -1e-9 && sp <= 1 + 1e-9) ts.push(t);
  }
  const neg = ts.filter(t => t < -1e-6);
  const pos = ts.filter(t => t > 1e-6);
  if (!neg.length || !pos.length) return null;
  const t0 = Math.max(...neg);
  const t1 = Math.min(...pos);
  const R = (v: number): number => +v.toFixed(4);
  return [
    [R(c[0] + dir[0] * t0), R(c[1] + dir[1] * t0)],
    [R(c[0] + dir[0] * t1), R(c[1] + dir[1] * t1)],
  ];
}
/** How far a cut is moved aside at most to come out beside an opening and not in it, metres. */
const FARTHEST_ASIDE = 2;
/**
 * The point c of a cut along dir, moved aside by the least that keeps both ends of the cut out of the windows and doors of the
 * room's walls: a wall never ends in the middle of a window, and an opening is a part of one room, so it was cut down to what is
 * left in it. c itself when the cut is clear already, or no place near it is.
 */
export function besideOpenings(
  plan: Pick<Plan, 'rooms' | 'openings'>,
  room: Room,
  c: Point,
  dir: Vector,
): Point {
  const n: Vector = [-dir[1], dir[0]];
  const aside = (q: Point): number => (q[0] - c[0]) * n[0] + (q[1] - c[1]) * n[1];
  const moved = (by: number): Point => [c[0] + n[0] * by, c[1] + n[1] * by];
  const openings = plan.openings.flatMap(opening => {
    const placed = openingCoords(plan.rooms, opening);
    if (!placed) return [];
    const ends = [aside(placed.a), aside(placed.b)];
    // half a wall's thickness from the opening: the wall put there stands beside its frame
    return [{...placed, from: Math.min(...ends) - WALL.inner, to: Math.max(...ends) + WALL.inner}];
  });
  const isClear = (by: number): boolean => {
    const chord = cutChord(room, moved(by), dir);
    if (!chord) return false;
    const crossed = openings.filter(({from, to}) => by > from + 1e-3 && by < to - 1e-3);
    return !crossed.some(({a, b}) => chord.some(end => segDist(end, a, b)[0] < LINK));
  };
  if (isClear(0)) return c;
  const places = openings
    .flatMap(({from, to}) => [from, to])
    .filter(by => Math.abs(by) <= FARTHEST_ASIDE && pointIn(moved(by), room.polygon))
    .sort((x, y) => Math.abs(x) - Math.abs(y));
  const nearest = places.find(isClear);
  return nearest === undefined ? c : moved(nearest);
}
// Split an outline (and edge thicknesses) along p1–p2 into two parts. The parts follow the traversal order; the last edge of each is the split.
// Wall pieces (wp, pieces.ts): a split point on an edge splits its pieces too.
export function splitPolygon(
  polygon: Outline,
  wt: Array<number | null> | null | undefined,
  p1: Point,
  p2: Point,
  wf?: Array<EdgeFinish | null>,
  rail?: Array<number | null>,
  wp?: Array<WallPiece[] | null>,
): [SplitPart, SplitPart] | null {
  const P = polygon.map((v): Point => [...v]);
  const W = wt ? [...wt] : null;
  const F = wf ? [...wf] : null;
  const R = rail ? [...rail] : null;
  const same = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;
  const WP = wp ? P.map((_, i) => wp[i] ?? null) : null;
  const put = (p: Point): void => {
    const k = P.findIndex(q => same(q, p));
    if (k >= 0) return;
    for (let i = 0; i < P.length; i++) {
      // the same 0.1 mm as same(): cutChord rounds the ends to 0.1 mm, so an end on a slanted wall lies up to 0.07 mm off it
      if (segDist(p, P[i], P[(i + 1) % P.length])[0] < 1e-4) {
        const cut = fractionAlong(p, P[i], P[(i + 1) % P.length]);
        P.splice(i + 1, 0, p);
        W?.splice(i + 1, 0, W[i] ?? null);
        F?.splice(i + 1, 0, F[i] ?? null);
        R?.splice(i + 1, 0, R[i] ?? null);
        if (WP) {
          const [before, after] = splitPieces(WP[i], cut);
          WP.splice(i, 1, before, after);
        }
        return;
      }
    }
  };
  put(p1);
  put(p2);
  const i1 = P.findIndex(q => same(q, p1));
  const i2 = P.findIndex(q => same(q, p2));
  if (i1 < 0 || i2 < 0 || i1 === i2) return null;
  const walk = (from: number, to: number): SplitPart => {
    const pts: Outline = [];
    const ws: Array<number | null> = [];
    const fs: Array<EdgeFinish | null> = [];
    const rs: Array<number | null> = [];
    const ps: Array<WallPiece[] | null> = [];
    for (let k = from; ; k = (k + 1) % P.length) {
      pts.push(P[k]);
      ws.push(k === to ? null : W ? (W[k] ?? null) : null);
      fs.push(k === to ? null : F ? (F[k] ?? null) : null);
      rs.push(k === to ? null : R ? (R[k] ?? null) : null);
      ps.push(k === to ? null : WP ? (WP[k] ?? null) : null);
      if (k === to) break;
    }
    return {pts, ws, fs, rs, ps};
  };
  const A = walk(i1, i2);
  const B = walk(i2, i1);
  if (A.pts.length < 3 || B.pts.length < 3) return null;
  return [A, B];
}
// The outward normal of edge i of a room.
const outN = (room: Room, i: number): Vector => {
  const p = room.polygon;
  const a = p[i];
  const b = p[(i + 1) % p.length];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const s = area(p) > 0 ? 1 : -1;
  return [((b[1] - a[1]) / l) * s, (-(b[0] - a[0]) / l) * s];
};
/** The fields of a room's own finish (FINISH_KEYS). */
type FinishField = 'wall' | 'wallTint' | 'wallPattern' | 'floor' | 'floorTint' | 'floorPattern';
// A room's finish that the new part of a split room gets too, with its pattern (D-089).
const FINISH_KEYS: FinishField[] = ['wall', 'wallTint', 'wallPattern', 'floor', 'floorTint', 'floorPattern'];
// A copy, not the same object: the two rooms' patterns are edited apart.
function copyFinish<Key extends FinishField>(from: Room, to: Room, key: Key): void {
  if (from[key] != null) to[key] = structuredClone(from[key]);
}
// Split a room: two rooms flush along the split (with the default partition between them). The larger part stays this room
// (name, HA area), or the part holding `stay`; the other one is new. Openings and lights go to the part they are in.
// With `open`, no wall is put along the split: two rooms in one open space (D-151).
export function splitRoom(
  plan: Pick<Plan, 'rooms' | 'openings' | 'lights' | 'wall'>,
  room: Room,
  p1: Point,
  p2: Point,
  {stay, open = false}: {stay?: Point; open?: boolean} = {},
): [Room, Room] | null {
  const parts = splitPolygon(room.polygon, room.wt, p1, p2, room.wf, room.rail, room.wp);
  if (!parts) return null;
  const [A, B] = parts;
  const aA = Math.abs(area(A.pts));
  const aB = Math.abs(area(B.pts));
  if (aA < 0.01 - 1e-8 || aB < 0.01 - 1e-8) return null;
  const before = cloneRooms(plan);
  const firstStays = stay ? pointIn(stay, A.pts) : aA >= aB;
  const [big, small] = firstStays ? [A, B] : [B, A];
  const hasWt = !!room.wt;
  room.polygon = big.pts;
  if (hasWt) room.wt = big.ws;
  if (room.wf) room.wf = big.fs;
  if (room.rail) room.rail = big.rs;
  const nr = addRoom(plan, small.pts);
  if (hasWt) nr.wt = small.ws;
  if (room.wf && small.fs.some(x => x)) nr.wf = small.fs;
  if (room.rail && small.rs.some(x => x)) nr.rail = small.rs;
  if (room.wp) {
    room.wp = big.ps;
    tidyWallPieces(room);
    if (small.ps.some(list => list?.length)) nr.wp = small.ps;
  }
  if (room.fp) nr.fp = structuredClone(room.fp); // each part keeps the floor pieces that reach into it (below, after the walls settle)
  if (room.railGlass && nr.rail) nr.railGlass = true; // glass railings stay glass on both parts (D-075)
  if (room.rail?.every(x => !x)) {
    delete room.rail;
    delete room.railGlass;
  }
  for (const k of FINISH_KEYS) copyFinish(room, nr, k); // the new part gets the same finish
  if (room.wt?.every(x => x == null)) delete room.wt;
  if (nr.wt?.every(x => x == null)) delete nr.wt;
  const gap = open ? 0 : Math.max(0, wallDefaults(plan).inner - 2 * WALL.inner);
  for (const r of [room, nr]) {
    const border = r.polygon.length - 1; // splitPolygon ends each part's outline with the split
    if (open) setWt(r, border, 0);
    if (gap > 0.001) slideEdge(r, border, -gap / 2);
  }
  for (const r of [room, nr]) keepFloorPiecesInside(r);
  reattachOpenings(plan, before);
  for (const L of plan.lights)
    if (L.room === room.id) {
      const q: Point | undefined =
        L.points?.[0] ||
        (L.segments?.[0] && [
          (L.segments[0][0][0] + L.segments[0][1][0]) / 2,
          (L.segments[0][0][1] + L.segments[0][1][1]) / 2,
        ]);
      const r = q && roomAt(plan, q);
      if (r) L.room = r.id;
    }
  return [room, nr];
}
// Add a corner at t (0…1) along edge i: a double point. Drag one half of the wall and you get a right-angle step.
export function addCorner(plan: Pick<Plan, 'rooms' | 'openings'>, room: Room, i: number, t: number): number {
  const p = room.polygon;
  const a = p[i];
  const b = p[(i + 1) % p.length];
  const q: Point = [+(a[0] + (b[0] - a[0]) * t).toFixed(4), +(a[1] + (b[1] - a[1]) * t).toFixed(4)];
  const k = insertVertex(plan, room, i, q);
  insertVertex(plan, room, k, [...q]);
  return k;
}

// An old edge's values, for the edges of a merged room that lie on it.
interface MergeSource {
  c: Point;
  e: Point;
  t: number | null;
  f: EdgeFinish | null;
  h: number | null;
}
// Merge two rooms across a shared wall (info is the wallInfo of an interior wall): one room without that wall; the name and area come from the larger one.
// A door in the removed wall disappears; lights and furniture stay in place.
export function mergeRooms(
  plan: Pick<Plan, 'rooms' | 'openings' | 'lights' | 'buildings' | 'storey'>,
  info: WallInfo,
  stays?: Room,
): Room | null {
  const others = [...new Set(info.B.map(([r]) => r))];
  if (!info.interior || others.length !== 1) return null;
  const A = info.room;
  const B = others[0];
  const u = info.u;
  const n = info.n;
  const a = info.a;
  const L = Math.hypot(info.b[0] - a[0], info.b[1] - a[1]);
  // the wall strip between them, along the shared stretch
  let lo = L;
  let hi = 0;
  for (const [r, j] of info.B) {
    for (const q of [r.polygon[j], r.polygon[(j + 1) % r.polygon.length]]) {
      const t = (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1];
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
  }
  lo = Math.max(0, lo);
  hi = Math.min(L, hi);
  if (hi - lo < 0.05) return null;
  const g = info.gap;
  const e = 0.002;
  const P = (t: number, d: number): Point => [a[0] + u[0] * t + n[0] * d, a[1] + u[1] * t + n[1] * d];
  const band: Outline = [P(lo, -e), P(hi, -e), P(hi, g + e), P(lo, g + e)];
  const un = pc.union(poly(A.polygon), poly(B.polygon), poly(band));
  if (un.length !== 1 || un[0].length !== 1) return null;
  // outline without redundant points on straight runs
  let pts = un[0][0].slice(0, -1).map((q): Point => [+q[0].toFixed(4), +q[1].toFixed(4)]);
  for (let changed = true; changed && pts.length > 3;) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[(i - 1 + pts.length) % pts.length];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const cr = (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]);
      if (Math.abs(cr) < 1e-6) {
        pts.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  const otherRooms = plan.rooms.filter(r => r !== A && r !== B);
  const mended = withoutShortSides(
    pts,
    otherRooms.map(r => r.polygon),
  );
  // how far off its old edge a new one may lie: more where a short side was taken out and the walls beside it moved
  const offEdge = mended === pts ? 1e-3 : LEAST_SIDE;
  pts = mended;
  if (area(pts) < 0) pts.reverse();
  // edge thicknesses come from the edges of the old rooms that the new edges lie on
  const src = [A, B].flatMap(r =>
    r.polygon.map((c, j): MergeSource => ({
      c,
      e: r.polygon[(j + 1) % r.polygon.length],
      t: r.wt?.[j] ?? null,
      f: r.wf?.[j] ?? null,
      h: r.rail?.[j] ?? null,
    })),
  );
  const srcOf = (p: Point, i: number): MergeSource | undefined => {
    const q = pts[(i + 1) % pts.length];
    const off = (x: MergeSource): number => Math.max(segDist(p, x.c, x.e)[0], segDist(q, x.c, x.e)[0]);
    return src.filter(x => off(x) < offEdge).sort((x, y) => off(x) - off(y))[0];
  };
  const wt = pts.map((p, i) => srcOf(p, i)?.t ?? null);
  const wf = pts.map((p, i) => srcOf(p, i)?.f ?? null);
  const rail = pts.map((p, i) => srcOf(p, i)?.h ?? null);
  // wall pieces: from every old edge each new edge lies along (two rooms side by side: one long wall gets the pieces of both)
  const wallPiecesOf = (start: Point, end: Point): WallPiece[] | null => {
    const carried: WallPiece[] = [];
    for (const r of [A, B])
      r.polygon.forEach((c, j) =>
        carried.push(
          ...carryPieces(r.wp?.[j], c, r.polygon[(j + 1) % r.polygon.length], start, end, offEdge),
        ),
      );
    return carried.length ? carried : null;
  };
  const wp = pts.map((p, i) => wallPiecesOf(p, pts[(i + 1) % pts.length]));
  const fp = [...(A.fp || []), ...(B.fp || [])];
  // the room that stays (its id, name and area): the one asked for, else the larger
  const firstStays =
    stays === A || stays === B ? stays === A : Math.abs(area(A.polygon)) >= Math.abs(area(B.polygon));
  const [keep, gone] = firstStays ? [A, B] : [B, A];
  const before = cloneRooms(plan);
  const openStretches = openStretchesOf([A, B]);
  // a door in the removed wall disappears
  plan.openings = plan.openings.filter(o => {
    const c = openingCoords(before, o);
    if (!c) return true;
    const m: Point = [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
    return !pointIn(m, band);
  });
  keep.polygon = pts;
  if (wt.some(x => x != null)) keep.wt = wt;
  else delete keep.wt;
  if (wf.some(x => x)) keep.wf = wf;
  else delete keep.wf;
  if (rail.some(x => x)) keep.rail = rail;
  else delete keep.rail;
  if (wp.some(x => x)) keep.wp = wp;
  else delete keep.wp;
  if (fp.length) keep.fp = fp;
  else delete keep.fp;
  if (keep.rail && (A.railGlass || B.railGlass)) keep.railGlass = true;
  else delete keep.railGlass;
  plan.rooms = plan.rooms.filter(r => r !== gone);
  for (const entry of plan.buildings ?? [])
    if (entry.floor === shownStorey(plan).id && entry.room === gone.id) entry.room = keep.id;
  // first by where each stood in the old rooms, under the old ids: a window of the room that goes would else be looked up on the
  // staying room's side of the same number, and jump to another wall
  reattachOpenings(plan, before);
  for (const o of plan.openings) if (o.at?.room === gone.id) o.at = {...o.at, room: keep.id};
  for (const L of plan.lights) if (L.room === gone.id) L.room = keep.id;
  carryOpen(plan, keep, openStretches);
  return keep;
}

// Scale the whole plan around point c: rooms were traced over a photo at the wrong scale, so after “Set scale from a wall” they are adjusted too.
// Furniture sizes and wall thicknesses are left alone (they are already real); openings are attached to edges in meters, so they are scaled too.
export function scalePlan(plan: PlanCore, c: Point, k: number): void {
  const S = ([x, y]: Point): Point => [
    +(c[0] + (x - c[0]) * k).toFixed(4),
    +(c[1] + (y - c[1]) * k).toFixed(4),
  ];
  for (const r of plan.rooms) {
    r.polygon = r.polygon.map(S);
    mapFloorPieces(r, S);
    scalePressViews(r, k);
  }
  for (const o of plan.openings) if (o.at) o.at = {...o.at, s0: o.at.s0 * k, s1: o.at.s1 * k, d: o.at.d * k};
  for (const f of plan.furniture) {
    [f.x, f.y] = S([f.x, f.y]);
    if (f.a) f.a = S(f.a);
    if (f.b) f.b = S(f.b);
  }
  for (const L of plan.lights) {
    if (L.points) L.points = L.points.map(S);
    if (L.segments) L.segments = L.segments.map(s => s.map(S) as Segment); // a segment's two ends stay two
  }
}

// ---------- wall segment and removing a “leftover” room ----------
// The wall stretch at t (0…1) along edge i: only the part shared with one neighbor (or the exterior part between neighbors).
// This way any wall can be removed: “Remove wall” joins exactly two rooms.
export function wallAt(plan: Pick<Plan, 'rooms' | 'wall'>, room: Room, i: number, t = 0.5): WallStretch {
  const W = wallInfo(plan, room, i);
  const L = Math.hypot(W.b[0] - W.a[0], W.b[1] - W.a[1]);
  const x = Math.max(0, Math.min(1, t)) * L;
  // [from, to] along our edge that another edge covers
  const iv = ([r, j]: EdgeRef): [number, number] => {
    const c = r.polygon[j];
    const e = r.polygon[(j + 1) % r.polygon.length];
    const s0 = (c[0] - W.a[0]) * W.u[0] + (c[1] - W.a[1]) * W.u[1];
    const s1 = (e[0] - W.a[0]) * W.u[0] + (e[1] - W.a[1]) * W.u[1];
    return [Math.max(0, Math.min(s0, s1)), Math.min(L, Math.max(s0, s1))];
  };
  // how far out another edge is
  const off = ([r, j]: EdgeRef): number => {
    const c = r.polygon[j];
    const e = r.polygon[(j + 1) % r.polygon.length];
    return Math.max(
      0,
      ((c[0] - W.a[0]) * W.n[0] +
        (c[1] - W.a[1]) * W.n[1] +
        (e[0] - W.a[0]) * W.n[0] +
        (e[1] - W.a[1]) * W.n[1]) /
        2,
    );
  };
  const hit: EdgeRef | undefined = W.B.filter(b => {
    const [lo, hi] = iv(b);
    return hi - lo > 1e-6 && x >= lo - 1e-6 && x <= hi + 1e-6;
  }).sort((p, q) => off(p) - off(q))[0];
  if (hit) {
    const nb = hit[0];
    // no wall at one side's edge is no wall there (open-plan.ts); the same neighbour's edge past it may have one
    const isOpen = ([r, j]: EdgeRef): boolean => W.open || r.wt?.[j] === 0;
    const Bn = W.B.filter(b => b[0] === nb && isOpen(b) === isOpen(hit));
    const ivs = Bn.map(iv);
    const gap = Math.min(...Bn.map(off));
    return {
      ...W,
      A: [[room, i]],
      B: Bn,
      neighbor: nb,
      seg: [Math.min(...ivs.map(v => v[0])), Math.max(...ivs.map(v => v[1]))],
      interior: true,
      open: isOpen(hit),
      gap,
      t: gap + 2 * WALL.inner,
    };
  }
  let lo = 0;
  let hi = L;
  for (const [a, b] of W.B.map(iv)) {
    if (b <= x + 1e-6) lo = Math.max(lo, b);
    if (a >= x - 1e-6) hi = Math.min(hi, a);
  }
  return {
    ...W,
    A: [[room, i]],
    B: [],
    neighbor: null,
    seg: [lo, hi],
    interior: false,
    gap: 0,
    t: edgeThickness(room, i, wallDefaults(plan).outer),
  };
}
// A room surrounded by others on all sides (a leftover strip after a bad split): deleting it gives its area to the neighbor
// with the longest shared wall instead of leaving a walled-in hole. Returns the neighbor, or null (then delete as usual).
export function absorbRoom(
  plan: Pick<Plan, 'rooms' | 'openings' | 'lights' | 'wall'>,
  room: Room,
): Room | null {
  const P = room.polygon;
  let per = 0;
  let shared = 0;
  let best: {r: Room; l: number; i: number; t: number} | null = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    per += L;
    const W = wallInfo(plan, room, i);
    if (!W.interior) continue;
    // per neighbor: how much of this edge it shares, and from where to where
    const by = new Map<Room, {l: number; lo: number; hi: number}>();
    for (const [r, j] of W.B) {
      const c = r.polygon[j];
      const e = r.polygon[(j + 1) % r.polygon.length];
      const s0 = (c[0] - a[0]) * W.u[0] + (c[1] - a[1]) * W.u[1];
      const s1 = (e[0] - a[0]) * W.u[0] + (e[1] - a[1]) * W.u[1];
      const lo = Math.max(0, Math.min(s0, s1));
      const hi = Math.min(L, Math.max(s0, s1));
      if (hi > lo) {
        const o = by.get(r) || {l: 0, lo: L, hi: 0};
        o.l += hi - lo;
        o.lo = Math.min(o.lo, lo);
        o.hi = Math.max(o.hi, hi);
        by.set(r, o);
      }
    }
    for (const [r, o] of by) {
      shared += o.l;
      if (!best || o.l > best.l) best = {r, l: o.l, i, t: (o.lo + o.hi) / 2 / L};
    }
  }
  if (!best || shared < per * 0.9) return null;
  // the neighbour stays, whichever is larger: a hall deleted in the middle of smaller rooms swallowed one of them instead
  return mergeRooms(plan, wallAt(plan, room, best.i, best.t), best.r);
}

/** The wall of room r that it shares with only room other (a stretch of one of r's sides, as wallAt gives it); none: null. */
export function sharedWall(plan: Pick<Plan, 'rooms' | 'wall'>, r: Room, other: Room): WallStretch | null {
  for (let i = 0; i < r.polygon.length; i++)
    for (const at of [0.5, 0.25, 0.75]) {
      const W = wallAt(plan, r, i, at);
      const neighbours = new Set(W.B.map(([room]) => room));
      if (W.interior && neighbours.size === 1 && neighbours.has(other)) return W;
    }
  return null;
}
/** Whether room `other` is across a wall of the second part of a divided room (its zone's part). */
export function zonePartBeside(plan: Pick<Plan, 'rooms' | 'wall'>, room: Room, other: Room): boolean {
  const zp = zoneParts(room);
  if (!zp) return false;
  const P = room.polygon;
  // the part's sides that lie on the room's own sides, looked at in a few places each
  for (let k = 0; k < zp.zone.length; k++) {
    const a = zp.zone[k];
    const b = zp.zone[(k + 1) % zp.zone.length];
    for (const f of [0.25, 0.5, 0.75]) {
      const q: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      for (let i = 0; i < P.length; i++) {
        const [d, t] = segDist(q, P[i], P[(i + 1) % P.length]);
        if (d < 1e-4 && wallAt(plan, room, i, t).neighbor === other) return true;
      }
    }
  }
  return false;
}
// The second part of a divided room (its zone's part) joined into the room beside it (the owner, 2026-11-30: the plan drew
// a hall's nook into the bathroom, the bathroom divided there and that part said to be the hall): the room is split along
// its division, a wall standing there, and the part joins `other`, the wall between them going with the door in it. That
// door led from the part into `other`, so a door of the usual width goes through the new wall, as near as it fits to where
// the old one was: the room keeps its way into `other`, and the user slides the door along the wall. The room keeps its id,
// name and area, and `other` its own. Worked out on a copy: null, the plan as it was, when the two do not make one room.
export function joinZonePart(
  plan: Pick<Plan, 'rooms' | 'openings' | 'lights' | 'wall'>,
  room: Room,
  other: Room,
): Room | null {
  const zp = zoneParts(room);
  if (!zp) return null;
  const draft = {
    rooms: structuredClone(plan.rooms),
    openings: structuredClone(plan.openings),
    lights: structuredClone(plan.lights),
    wall: plan.wall,
  };
  const main = roomById(draft, room.id);
  const beside = roomById(draft, other.id);
  if (!main || !beside) return null;
  const split = splitRoom(draft, main, zp.ch[0], zp.ch[1], {stay: labelPoint(zp.main)});
  if (!split) return null;
  const part = split[1];
  delete main.zone;
  const wall = sharedWall(draft, part, beside);
  if (!wall) return null;
  const doorsBefore = draft.openings
    .filter(o => o.kind === 'door')
    .map(o => ({id: o.id, at: openingCoords(draft.rooms, o)}));
  const joined = mergeRooms(draft, wall, beside);
  if (!joined) return null;
  const gone = doorsBefore.find(door => door.at && !draft.openings.some(o => o.id === door.id));
  if (gone?.at)
    doorThrough(draft, main, joined, [(gone.at.a[0] + gone.at.b[0]) / 2, (gone.at.a[1] + gone.at.b[1]) / 2]);
  plan.rooms = draft.rooms;
  plan.openings = draft.openings;
  plan.lights = draft.lights;
  return joined;
}
// A door of the usual width through the wall between rooms a and b nearest to point m (on a's side), as near to m as it fits.
function doorThrough(
  plan: Pick<Plan, 'rooms' | 'openings' | 'wall'>,
  a: Room,
  b: Room,
  m: Point,
): Opening | null {
  const P = a.polygon;
  let best: {i: number; s: number; seg: [number, number]; d: number} | null = null;
  for (let i = 0; i < P.length; i++) {
    const [d, t] = segDist(m, P[i], P[(i + 1) % P.length]);
    const W = wallAt(plan, a, i, t);
    if (W.neighbor !== b || (best && best.d <= d)) continue;
    const L = Math.hypot(W.b[0] - W.a[0], W.b[1] - W.a[1]);
    best = {i, s: t * L, seg: W.seg, d};
  }
  return best && addOpening(plan, a, best.i, best.s, 'door', {lo: best.seg[0], hi: best.seg[1]});
}

// ---------- windows and doors ----------
// An opening lives on a room edge: at={room,edge,s0,s1,d}, s measured from the start of the edge, in m. It is placed by clicking a wall,
// then moved along it and resized by its ends; it never leaves its wall and never overlaps neighboring openings.
// A door's swing is the leaf position; “Rotate” cycles through: hinges at the start or at the end, opening into the room or outward.
export const OPENING: Record<OpeningKind, {w: number; bottom: number; top: number}> = {
  door: {w: 0.8, bottom: 0, top: 2.1},
  window: {w: 1.4, bottom: 0.85, top: 2.4},
};
// A window's head stays this far under a ceiling lower than its usual top (2.1–2.4 m), as a lowered ceiling leaves it
// (ceiling.ts): a window put in, or made "Standard" again, reached above the wall
const WINDOW_HEAD_UNDER_LOW_CEILING_METRES = 0.1;
/** The top of a new opening of this kind: its usual one, a window's under a low ceiling. */
export function openingTop(plan: {wall?: {height?: number}}, kind: OpeningKind): number {
  const usual = OPENING[kind].top;
  if (kind !== 'window') return usual;
  const underCeiling = ceilingOf(plan) - WINDOW_HEAD_UNDER_LOW_CEILING_METRES;
  return +Math.min(usual, underCeiling).toFixed(2);
}
export const ENTRY_W = 0.9;
export const MIN_OPENING = 0.4;
// A door leaf's positions: hinges at the edge's start (0) or end (1), opening into the room or outward.
export const SWING: Array<{hinge: 0 | 1; out: boolean}> = [
  {hinge: 0, out: false},
  {hinge: 1, out: false},
  {hinge: 1, out: true},
  {hinge: 0, out: true},
];
// A door's leaf: a swing this editor does not know (a newer editor's, a broken file's) opens as the first one.
export const swingOf = (o: Pick<Opening, 'swing'>): {hinge: 0 | 1; out: boolean} =>
  SWING[o.swing || 0] ?? SWING[0];
export function openingId(plan: {openings: ReadonlyArray<{id?: string}>}): string {
  const ids = new Set(plan.openings.map(o => o.id));
  let k = plan.openings.length + 1;
  while (ids.has('op_' + k)) k++;
  return 'op_' + k;
}
// Edge i of a room: its start, length and direction.
const edgeOf = (room: Room, i: number): {a: Point; l: number; u: Vector} => {
  const p = room.polygon;
  const a = p[i % p.length];
  const b = p[(i + 1) % p.length];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return {a, l, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l]};
};
// Occupied stretches [s0,s1] of an edge: openings on it, the neighbor's openings on the other side of the same wall, and where
// there is no wall to open (open-plan.ts).
export function openingSpans(
  plan: Pick<Plan, 'rooms' | 'openings' | 'wall'>,
  room: Room,
  i: number,
  skip?: string,
): Array<[number, number]> {
  const {a, u, l} = edgeOf(room, i);
  const n: Vector = [-u[1], u[0]];
  const t = wallInfo(plan, room, i).t + 0.05;
  const out: Array<[number, number]> = openSpans(plan, room, i);
  // along the edge from its start, and across it
  const pr = (q: Point): [number, number] => [
    (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1],
    (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1],
  ];
  for (const o of plan.openings) {
    if (o.id === skip) continue;
    const c = openingCoords(plan.rooms, o);
    if (!c) continue;
    const [s0, d0] = pr(c.a);
    const [s1, d1] = pr(c.b);
    if (Math.abs(d0 - d1) > 0.02 || Math.abs(d0) > t) continue; // not on this wall
    const lo = Math.min(s0, s1);
    const hi = Math.max(s0, s1);
    if (hi > 0 && lo < l) out.push([lo, hi]);
  }
  return out;
}
// The free stretch around s between lo and hi; null if s is inside another opening.
function freeGap(spans: Array<[number, number]>, s: number, lo: number, hi: number): [number, number] | null {
  for (const [a, b] of spans) {
    if (s > a && s < b) return null;
    if (b <= s) lo = Math.max(lo, b);
    else if (a >= s) hi = Math.min(hi, a);
  }
  return hi - lo > 1e-6 ? [lo, hi] : null;
}
// The wall stretch an opening can move along: corner to corner (up to where a cross wall joins), minus neighboring openings.
export function openingGap(
  plan: Pick<Plan, 'rooms' | 'openings' | 'wall'>,
  o: Opening,
): [number, number] | null {
  const r = roomById(plan, o.at.room);
  if (!r) return null;
  const {l} = edgeOf(r, o.at.edge);
  const c = (o.at.s0 + o.at.s1) / 2;
  const [lo, hi] = wallAt(plan, r, o.at.edge, c / l).seg;
  // the opening's ends stay out of the walls at the stretch's ends: their faces are WALL.inner in from the corners
  return freeGap(
    openingSpans(plan, r, o.at.edge, o.id),
    c,
    Math.max(WALL.inner, lo + WALL.inner),
    Math.min(l - WALL.inner, hi - WALL.inner),
  );
}
// Place an opening on edge i of a room at s (ideally centered on the click point). lo/hi: the wall stretch under the click,
// outer: the wall is exterior (an entrance door is wider). Less than 40 cm of space → null.
export function addOpening(
  plan: Pick<Plan, 'rooms' | 'openings' | 'wall'>,
  room: Room,
  i: number,
  s: number,
  kind: OpeningKind,
  {lo = 0, hi, outer = false}: {lo?: number; hi?: number; outer?: boolean} = {},
): Opening | null {
  const {l} = edgeOf(room, i);
  // the opening's ends stay out of the walls at the stretch's ends: their faces are WALL.inner in from the corners
  hi = Math.min(hi ?? l, l) - WALL.inner;
  lo = Math.max(lo, 0) + WALL.inner;
  const g = freeGap(openingSpans(plan, room, i), s, lo, hi);
  if (!g || g[1] - g[0] < MIN_OPENING) return null;
  const w = Math.min(kind === 'door' && outer ? ENTRY_W : OPENING[kind].w, g[1] - g[0]);
  const c = Math.max(g[0] + w / 2, Math.min(g[1] - w / 2, s));
  const o: Opening = {
    id: openingId(plan),
    kind,
    at: {room: room.id, edge: i, s0: +(c - w / 2).toFixed(3), s1: +(c + w / 2).toFixed(3), d: 0},
    bottom: OPENING[kind].bottom,
    top: openingTop(localWalls(plan, room.id), kind),
  };
  if (kind === 'door') o.swing = c - lo <= hi - c ? 0 : 1; // hinges at the nearer corner, the leaf opens into the room on the side that was clicked
  plan.openings.push(o);
  return o;
}
// Width keeping the center, within the opening's own wall stretch.
export function setOpeningWidth(
  plan: Pick<Plan, 'rooms' | 'openings' | 'wall'>,
  o: Opening,
  w: number,
): void {
  const g = openingGap(plan, o);
  if (!g) return;
  w = Math.max(MIN_OPENING, Math.min(w, g[1] - g[0]));
  const c = Math.max(g[0] + w / 2, Math.min(g[1] - w / 2, (o.at.s0 + o.at.s1) / 2));
  o.at = {...o.at, s0: +(c - w / 2).toFixed(4), s1: +(c + w / 2).toFixed(4)};
}
export const turnDoor = (o: Opening): void => {
  o.swing = ((o.swing || 0) + 1) % SWING.length;
};

// ---------- room names ----------
// the default name is “Room 3” in the UI language (and in Russian: the plan was started before the language was switched)
const DEF = (): RegExp =>
  new RegExp(
    '^(?:' +
      [t('Room {0}'), 'Room {0}', 'Комната {0}']
        .map(x => x.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace('{0}', '\\d+'))
        .join('|') +
      ')$',
  );
export const isDefaultName = (n: string | null | undefined): boolean => DEF().test(n || '');
// Another room already has this name: “Bedroom 2”, “Bedroom 3”.
export function uniqueName(plan: Pick<Plan, 'rooms'>, room: Room | null, name: string): string {
  const taken = new Set(plan.rooms.filter(r => r !== room).map(r => r.name));
  if (!taken.has(name)) return name;
  let k = 2;
  while (taken.has(`${name} ${k}`)) k++;
  return `${name} ${k}`;
}

// ---------- two areas in one room (kitchen-living room) ----------
// A boundary without a wall: room.zone={a,b,area,left} is a segment across the room; area is the HA area of the part to the left
// of a→b (left), the rest is room.area. When the room is edited, the boundary is recomputed from the segment's midpoint and direction;
// once it no longer crosses the room, there is no division (zoneParts → null). Walls and 3D are not affected.
const zoneDir = (z: {a: Point; b: Point}): Vector => {
  const L = Math.hypot(z.b[0] - z.a[0], z.b[1] - z.a[1]) || 1;
  return [(z.b[0] - z.a[0]) / L, (z.b[1] - z.a[1]) / L];
};
export function zoneParts(room: Room): ZoneParts | null {
  return room.zone ? zonePartsOf(room, room.zone) : null;
}
// The two parts the boundary z would make of the room; null when it does not cross it.
function zonePartsOf(room: Room, z: RoomZone): ZoneParts | null {
  const d = zoneDir(z);
  const m: Point = [(z.a[0] + z.b[0]) / 2, (z.a[1] + z.b[1]) / 2];
  if (!pointIn(m, room.polygon)) return null;
  const ch = cutChord(room, m, d);
  if (!ch) return null;
  const parts = splitPolygon(room.polygon, null, ch[0], ch[1]);
  if (!parts) return null;
  // the part lies to the left of the boundary's direction
  const left = (pts: Outline): boolean => {
    const c = centroid(pts);
    return d[0] * (c[1] - m[1]) - d[1] * (c[0] - m[0]) > 0;
  };
  const [A, B] = parts.map(x => x.pts);
  const zA = left(A) === z.left;
  return {ch, d, n: [-d[1], d[0]], zone: zA ? A : B, main: zA ? B : A};
}
// The divisions that no longer cross their rooms (a wall moved past the border), taken off with their links: hidden, a part's
// area would stay on the plan where no one sees it, offered to another room, and back when the wall comes back (2026-12-01).
// The ids of the rooms whose division went. Called when a drag of walls or corners ends, not while it runs.
export function dropLostZones(plan: Pick<Plan, 'rooms'>): string[] {
  const dropped: string[] = [];
  for (const room of plan.rooms) {
    if (room.zone && !zoneParts(room)) {
      delete room.zone;
      dropped.push(room.id);
    }
  }
  return dropped;
}
// Set the boundary along segment ch (across the room): the left side is a new area, not linked yet.
export function setZone(room: Room, ch: Segment): ZoneParts | null {
  room.zone = {a: ch[0], b: ch[1], area: null, left: true};
  return zoneParts(room);
}
// Move the boundary by t along the normal; both parts must stay at least 30 cm wide, otherwise the boundary stays put. Dragged
// back over the zone's own part to under 30 cm of it, the division is gone, as it came (zoneFromEdge): the room is one area
// again, and dragged out once more in the same drag it comes back from z0 (the owner, 2026-12-01: a strip cut off by mistake
// could not be taken back). Returns whether the room changed.
export function moveZone(room: Room, z0: RoomZone, t: number): boolean {
  const d = zoneDir(z0);
  const n: Vector = [-d[1], d[0]];
  const m: Point = [(z0.a[0] + z0.b[0]) / 2 + n[0] * t, (z0.a[1] + z0.b[1]) / 2 + n[1] * t];
  if (tryZone(room, m, d, z => ({...z0, ...z}))) return true;
  const parts = zonePartsOf(room, z0);
  if (!parts) return false;
  // the zone's part lies on the left of the boundary (n's side) when z0.left: a move along n narrows it
  const narrowing = z0.left ? t : -t;
  const widths = parts.zone.map(q => q[0] * n[0] + q[1] * n[1]);
  const width = Math.max(...widths) - Math.min(...widths);
  if (narrowing <= 0 || width - narrowing >= 0.3) return false;
  const had = !!room.zone;
  delete room.zone;
  return had;
}
// Boundary along the chord through m in direction d; both parts at least 30 cm wide, otherwise the room stays as it was. make(z) gives the new room.zone.
function tryZone(room: Room, m: Point, d: Vector, make: (z: {a: Point; b: Point}) => RoomZone): boolean {
  if (!pointIn(m, room.polygon)) return false;
  const ch = cutChord(room, m, d);
  if (!ch) return false;
  const parts = splitPolygon(room.polygon, null, ch[0], ch[1]);
  if (!parts) return false;
  const n: Vector = [-d[1], d[0]];
  // a part's width across the boundary
  const w = (pts: Outline): number => {
    const pr = pts.map(q => q[0] * n[0] + q[1] * n[1]);
    return Math.max(...pr) - Math.min(...pr);
  };
  if (parts.some(x => w(x.pts) < 0.3)) return false;
  room.zone = make({a: ch[0], b: ch[1]});
  return true;
}
// Edge i of the region was dragged inward by t: the boundary runs parallel to the edge, the strip cut off along the edge is the second part
// (no area yet), the rest is the room's area. Under 30 cm, there is no division.
export function zoneFromEdge(room: Room, i: number, t: number): boolean {
  const P = room.polygon;
  const a = P[i];
  const b = P[(i + 1) % P.length];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-6) return false;
  const u: Vector = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const s = area(P) > 0 ? 1 : -1;
  const nIn: Vector = [-u[1] * s, u[0] * s];
  const em: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (t < 0.3) {
    const had = !!room.zone;
    delete room.zone;
    return had;
  }
  const m: Point = [em[0] + nIn[0] * t, em[1] + nIn[1] * t];
  return tryZone(room, m, u, z => {
    const c = [(z.a[0] + z.b[0]) / 2, (z.a[1] + z.b[1]) / 2];
    const d = zoneDir(z);
    return {...z, area: null, left: d[0] * (em[1] - c[1]) - d[1] * (em[0] - c[0]) > 0};
  });
}
