// Where a person can walk in the home (the home seen at eye level, eye-level.ts): the floor on the grid the robot vacuum uses
// (floor-grid.ts), each cell free, taken up by something low, or blocked. A wall, a window, a railing, a wardrobe and a hole
// over a staircase block the way. A sofa or a table does not quite: one walks round it, but where a home is so full that the
// only way is over it (an AI build may put a chair in a doorway), the way goes over it, as the eyes are above it anyway.
// Data only: eye-walk.ts moves the eye, scene.ts draws what it sees.
import {
  boxOf,
  CELL_M,
  cellOf,
  cellPath,
  centreOf,
  circleObstacle,
  distancesFrom,
  distanceToBlocked,
  eachCellInShape,
  eachCellOf,
  itemObstacles,
  nearestOpen,
  outlineObstacle,
  pulledTight,
} from './floor-grid.ts';
import {byId, isStairs, zOf} from './catalog.ts';
import {formFor} from './fixtures.ts';
import {pointIn, rect} from './geometry.ts';
import {stairSteps} from './stairs.ts';
import type {Grid} from './floor-grid.ts';
import type {RunGeo} from './runs.ts';
import type {
  FurnitureItem,
  MultiPolygon,
  Opening,
  Outline,
  PlanLight,
  Point,
  Room,
  Vector,
  WallPlan,
} from './types.ts';

/** What stands on a floor, for walking on it. */
export interface WalkedFloor {
  rooms: Room[];
  furniture: Array<FurnitureItem & {geo?: RunGeo | null}>;
  lights: PlanLight[];
  /** The openings with their ends on the plan. */
  openings: Array<Pick<Opening, 'kind'> & {a: Point; b: Point}>;
  /** Holes in the floor over the staircases coming up from the floor under it. */
  wells: Outline[];
}

/** The floor for walking: each cell's ground (FREE, LOW or BLOCKED), and the same as the masks the paths are worked out on. */
export interface WalkMap extends Grid {
  ground: Uint8Array;
  /** 1: nothing there. */
  free: Uint8Array;
  /** 1: one can be there, over something low or squeezed past something if need be. */
  standable: Uint8Array;
  /** How many times harder than plain floor each cell is to go over: things and walls are kept away from. */
  weight: Float32Array;
  /** The room a cell is in, an index into the floor's rooms; -1: none (a doorway). */
  room: Int16Array;
  /** The part of the floor a cell is in, all of it walked without leaving it; -1: one cannot stand there. */
  part: Int32Array;
}

export const FREE = 0;
// over something low, or squeezed between two tall things: only the ways found go there, and only when they have to
export const LOW = 1;
export const BLOCKED = 2;

// How close one's middle comes to a wall or a tall thing, and to a low one, metres.
const BODY_METRES = 0.22;
// Sideways, where there is no other way: a wardrobe drawn a little too near a doorway must not close the room behind it.
const SQUEEZED_METRES = 0.12;
const LOW_THING_METRES = 0.1;
// What reaches from under this height is in the way; what hangs higher, one walks under.
const HEAD_METRES = 1.85;
// A thing up to this high is under the eyes: low. A higher one is walked round, never through.
const LOW_TOP_METRES = 1.3;
// A thing no higher than this lies flat (a rug, a threshold): one steps over it.
const FLAT_METRES = 0.12;
// A floor lamp's shade: at the height of the eyes.
const FLOOR_LAMP_RADIUS_METRES = 0.2;
// A window's place in its wall: as thick as any wall is.
const WINDOW_DEPTH_METRES = 0.4;
// Round the home, so that its edge cells are on the grid.
const MARGIN_METRES = 0.3;
// The ways keep this far from walls where there is room, metres; a cell nearer weighs more, one with a low thing in it much more.
const COMFORT_METRES = 0.4;
const NEAR_WALL_WEIGHT = 1.6;
const LOW_WEIGHT = 8;
// How far from the spot tapped a free one is looked for, metres.
const TARGET_REACH_METRES = 3;
// How far from where one stands free floor is looked for when a wall or a thing has come there since, metres.
const START_REACH_METRES = 1.5;

/** The floor of a home for walking on it; null: it has no room to walk in. */
export function walkMap(floor: WalkedFloor, walls: WallPlan): WalkMap | null {
  const rooms = floor.rooms.filter(room => !room.solid && room.polygon.length >= 3);
  if (!rooms.length) return null;
  const [minX, minY, maxX, maxY] = boxOf(rooms.flatMap(room => room.polygon));
  const grid: Grid = {
    x0: minX - MARGIN_METRES,
    y0: minY - MARGIN_METRES,
    cols: Math.ceil((maxX - minX + 2 * MARGIN_METRES) / CELL_M),
    rows: Math.ceil((maxY - minY + 2 * MARGIN_METRES) / CELL_M),
  };
  const count = grid.cols * grid.rows;
  // the footprint without its walls: a doorway is a gap in them; then what is in the way in it
  const hard = new Uint8Array(count).fill(1);
  const low = new Uint8Array(count);
  const block = (cell: number): void => {
    hard[cell] = 1;
  };
  eachCellInShape(grid, walls.footprint, cell => {
    hard[cell] = 0;
  });
  eachCellInShape(grid, wallsInTheWay(walls), block);
  for (const opening of floor.openings)
    if (opening.kind === 'window')
      eachCellInShape(grid, [rect(opening.a, opening.b, WINDOW_DEPTH_METRES) as Outline[]], block);
  for (const rail of walls.glassRails)
    eachCellInShape(grid, [rect(rail.a, rail.b, CELL_M * 2) as Outline[]], block);
  const roomOfCell = new Int16Array(count).fill(-1);
  floor.rooms.forEach((room, index) => {
    if (room.polygon.length < 3) return;
    eachCellInShape(grid, [[room.polygon]], cell => {
      if (room.solid) block(cell);
      else roomOfCell[cell] = index;
    });
  });
  for (const well of floor.wells) eachCellOf(grid, outlineObstacle(well), block);
  for (const item of floor.furniture) placeItem(grid, floor, item, block, low);
  for (const light of floor.lights) {
    if (!light.placed || formFor(light) !== 'lamp' || (light.opt ?? 'floor') !== 'floor') continue;
    for (const point of light.points)
      eachCellOf(grid, circleObstacle(point, FLOOR_LAMP_RADIUS_METRES), block);
  }
  const fromHard = distanceToBlocked(hard, grid.cols, grid.rows);
  const fromLow = distanceToBlocked(low, grid.cols, grid.rows);
  // a cell's centre is half a cell from its edge
  const cellsSquared = (metres: number): number => (metres / CELL_M + 0.5) ** 2;
  const body = cellsSquared(BODY_METRES);
  const squeezed = cellsSquared(SQUEEZED_METRES);
  const beside = cellsSquared(LOW_THING_METRES);
  const comfort = cellsSquared(COMFORT_METRES);
  const map: WalkMap = {
    ...grid,
    ground: new Uint8Array(count),
    free: new Uint8Array(count),
    standable: new Uint8Array(count),
    weight: new Float32Array(count),
    room: roomOfCell,
    part: new Int32Array(count).fill(-1),
  };
  for (let cell = 0; cell < count; cell++) {
    let ground = FREE;
    if (fromHard[cell] < squeezed) ground = BLOCKED;
    else if (fromHard[cell] < body || fromLow[cell] < beside) ground = LOW;
    map.ground[cell] = ground;
    map.free[cell] = ground === FREE ? 1 : 0;
    map.standable[cell] = ground === BLOCKED ? 0 : 1;
    map.weight[cell] = ground === LOW ? LOW_WEIGHT : fromHard[cell] < comfort ? NEAR_WALL_WEIGHT : 1;
  }
  markParts(map);
  return map;
}

/** Numbers the parts of the floor one cannot get between (map.part). */
function markParts(map: WalkMap): void {
  const {standable, part, cols, rows} = map;
  let parts = 0;
  for (let first = 0; first < part.length; first++) {
    if (!standable[first] || part[first] >= 0) continue;
    part[first] = parts;
    const waiting = [first];
    for (let cell = waiting.pop(); cell !== undefined; cell = waiting.pop()) {
      const col = cell % cols;
      const beside = [
        col > 0 ? cell - 1 : -1,
        col < cols - 1 ? cell + 1 : -1,
        cell - cols,
        cell + cols < cols * rows ? cell + cols : -1,
      ];
      for (const next of beside) {
        if (next < 0 || !standable[next] || part[next] >= 0) continue;
        part[next] = parts;
        waiting.push(next);
      }
    }
    parts++;
  }
}

/** The walls one bumps into: what stands between the floor and one's head. */
function wallsInTheWay(walls: WallPlan): MultiPolygon {
  const bands = [...walls.interior, ...walls.sides.flatMap(side => side.bands), ...walls.rails];
  return bands.filter(band => band.bottom < HEAD_METRES && band.top > FLAT_METRES).flatMap(band => band.mp);
}

/** Puts a piece of furniture on the grid: in the way, low, or neither (a rug, a curtain, a high shelf). */
function placeItem(
  grid: Grid,
  floor: WalkedFloor,
  item: WalkedFloor['furniture'][number],
  block: (cell: number) => void,
  low: Uint8Array,
): void {
  // a staircase: under its steps as far as one's head goes
  if (isStairs(item)) {
    for (const step of stairSteps(item))
      if (step.under < HEAD_METRES) eachCellOf(grid, outlineObstacle(step.ring), block);
    return;
  }
  if (byId(item.model)?.soft) return;
  const bottom = zOf(item);
  const top = bottom + item.h;
  if (bottom >= HEAD_METRES || top <= FLAT_METRES) return;
  const place =
    top > LOW_TOP_METRES
      ? block
      : (cell: number): void => {
          low[cell] = 1;
        };
  for (const obstacle of itemObstacles(floor, item)) eachCellOf(grid, obstacle, place);
}

// ---------- by the keys ----------

// A step into something slides along it: the ways tried beside the one asked for, degrees off it.
const SLIDES = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75];
const SLIDE_APART_DEGREES = 15;
// Between two of them the least turn aside is found by halving, so often: to a quarter of a degree. Along a wall one then goes
// evenly, not off it and against it again.
const SLIDE_HALVINGS = 6;

const groundAt = (map: WalkMap, point: Point): number => {
  const cell = cellOf(map, point);
  return cell < 0 ? BLOCKED : map.ground[cell];
};

/**
 * Where a step from a point gets to: as asked, or along what is in its way, or nowhere. Never onto harder ground than one is
 * on: off a low thing one can always walk, onto it only the paths go.
 */
export function stepOnFloor(map: WalkMap, from: Point, move: Vector): Point {
  const length = Math.hypot(move[0], move[1]);
  if (length < 1e-6) return from;
  const ground = groundAt(map, from);
  const heading = Math.atan2(move[1], move[0]);
  const turnedAside = (degrees: number): Point | null => {
    const off = (degrees * Math.PI) / 180;
    const reach = length * Math.cos(off);
    const to: Point = [from[0] + Math.cos(heading + off) * reach, from[1] + Math.sin(heading + off) * reach];
    return openStep(map, from, to, ground) ? to : null;
  };
  for (const degrees of SLIDES) {
    let step = turnedAside(degrees);
    if (!step) continue;
    if (degrees === 0) return step;
    let open = degrees;
    let shut = degrees - Math.sign(degrees) * SLIDE_APART_DEGREES;
    for (let i = 0; i < SLIDE_HALVINGS; i++) {
      const middle = (open + shut) / 2;
      const nearer = turnedAside(middle);
      if (nearer) [step, open] = [nearer, middle];
      else shut = middle;
    }
    return step;
  }
  return from;
}

/** Whether every cell from a to b is no harder than `ground`. */
function openStep(map: WalkMap, a: Point, b: Point, ground: number): boolean {
  const pieces = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL_M / 2)));
  for (let i = 1; i <= pieces; i++) {
    const share = i / pieces;
    const at: Point = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
    if (groundAt(map, at) > ground) return false;
  }
  return true;
}

/** Whether one stands on free floor here: no wall, nothing tall or low in the way. */
export const standsFree = (map: WalkMap, point: Point): boolean => groundAt(map, point) === FREE;

// ---------- to a spot ----------

/**
 * The way from where one stands to the free floor nearest a spot, as few straight runs as can be; null: there is no way.
 * A spot in a room is reached in that room when it can be: the floor behind its wall may be nearer.
 */
export function wayTo(map: WalkMap, from: Point, target: Point): Point[] | null {
  const here = cellOf(map, from);
  const start =
    here >= 0 && map.standable[here] ? here : nearestOpen(map, map.standable, from, START_REACH_METRES);
  if (start < 0) return null;
  const reached = distancesFrom(map, map.standable, start);
  const end = nearestSpot(map, reached, target);
  if (end < 0) return null;
  const cells = cellPath(map, map.standable, start, end, map.weight);
  if (!cells) return null;
  return pulledTight(map, map.free, [from, ...cells.slice(1).map(cell => centreOf(map, cell))]);
}

/** The free cell nearest a spot among those reached (distancesFrom), in the spot's own room first; -1: none near. */
function nearestSpot(map: WalkMap, reached: Float64Array, target: Point): number {
  const targetCell = cellOf(map, target);
  const room = targetCell < 0 ? -1 : map.room[targetCell];
  const reachedFree = new Uint8Array(map.free.length);
  const inRoom = new Uint8Array(map.free.length);
  for (let cell = 0; cell < reachedFree.length; cell++) {
    if (!map.free[cell] || reached[cell] < 0) continue;
    reachedFree[cell] = 1;
    if (map.room[cell] === room) inRoom[cell] = 1;
  }
  const own = room < 0 ? -1 : nearestOpen(map, inRoom, target, TARGET_REACH_METRES);
  return own >= 0 ? own : nearestOpen(map, reachedFree, target, TARGET_REACH_METRES);
}

// ---------- where to stand in a room ----------

/** Where one stands on coming into a room, and which way one looks there, radians from the plan's x axis towards its y. */
export interface StandingPlace {
  p: Point;
  yaw: number;
}

// Every so many cells is tried: 20 cm apart.
const PLACE_CELLS = 4;
// From each, how far one sees is measured in this many directions round.
const SIGHT_RAYS = 32;
// A view is this many of them, some 80°: what the eye takes in at once.
const VIEW_RAYS = 7;
// Further than this one sees no better, metres.
const FAR_SIGHT_METRES = 5;
// Something this close right before the eyes spoils a view: this much worse, for each metre it is too close.
const CLOSE_METRES = 1.3;
const CLOSE_COST = 0.5;
// Seeing the whole room is worth this much, against the wall before the nose.
const SEEN_WORTH = 1.6;
// Looking the way asked for is worth this much, against looking the other way.
const SAME_WAY_WORTH = 0.35;
// A place on the free floor over one in a chair.
const OVER_LOW_COST = 0.6;
// Free floor this much further off is still taken first.
const OVER_LOW_METRES = 1;

/**
 * The place in a room that shows most of it, and the way to look there: as far as one sees over the low things, nothing tall
 * right before the eyes. Of two alike the one looking about `look` is taken (a direction on the plan: the way the view from
 * above looked, so coming down into the room does not turn one round). null: there is no floor to stand on in the room.
 */
export function standingPlace(map: WalkMap, room: Outline, look: Vector): StandingPlace | null {
  const wanted = Math.atan2(look[1], look[0]);
  const cells: number[] = [];
  for (let row = 0; row < map.rows; row += PLACE_CELLS)
    for (let col = 0; col < map.cols; col += PLACE_CELLS) {
      const cell = row * map.cols + col;
      if (map.standable[cell] && pointIn(centreOf(map, cell), room)) cells.push(cell);
    }
  // not behind an armchair in a corner, where there is no way out: in the part of the room that has the most floor
  const sizes = new Map<number, number>();
  for (const cell of cells) sizes.set(map.part[cell], (sizes.get(map.part[cell]) ?? 0) + 1);
  const largest = Math.max(...sizes.values());
  let best: StandingPlace | null = null;
  let bestWorth = -Infinity;
  for (const cell of cells) {
    if (sizes.get(map.part[cell]) !== largest) continue;
    const place = centreOf(map, cell);
    const seen = clearestLook(map, place, wanted);
    const worth = seen.worth - (map.free[cell] ? 0 : OVER_LOW_COST);
    if (worth <= bestWorth) continue;
    best = {p: place, yaw: seen.yaw};
    bestWorth = worth;
  }
  return best;
}

/**
 * The free floor of a room nearest a spot, and the way to look there; `look` as for standingPlace. null: there is no floor to
 * stand on in the room.
 */
export function standingNear(map: WalkMap, room: Outline, spot: Point, look: Vector): StandingPlace | null {
  let nearest = -1;
  let least = Infinity;
  for (let cell = 0; cell < map.standable.length; cell++) {
    if (!map.standable[cell]) continue;
    const centre = centreOf(map, cell);
    // over a chair only where there is nowhere else
    const apart =
      Math.hypot(centre[0] - spot[0], centre[1] - spot[1]) + (map.free[cell] ? 0 : OVER_LOW_METRES);
    if (apart >= least || !pointIn(centre, room)) continue;
    least = apart;
    nearest = cell;
  }
  if (nearest < 0) return null;
  const p = centreOf(map, nearest);
  return {p, yaw: clearestLook(map, p, Math.atan2(look[1], look[0])).yaw};
}

/**
 * The way to look from a place to see the most of the room it is in (radians), of two alike the one nearer `wanted`; and
 * how good a view that is, against other places.
 */
export function clearestLook(map: WalkMap, place: Point, wanted: number): {yaw: number; worth: number} {
  const turn = (2 * Math.PI) / SIGHT_RAYS;
  // the room itself: through a wide doorway one sees far, but it is the next room
  const cell = cellOf(map, place);
  const room = cell < 0 ? undefined : map.room[cell];
  const sight = Array.from({length: SIGHT_RAYS}, (_, ray) => seesFar(map, place, ray * turn, room));
  let best = {yaw: wanted, worth: -Infinity};
  for (let ray = 0; ray < SIGHT_RAYS; ray++) {
    // a wardrobe over half the view spoils it, however far the other half goes: the root counts the near more
    let seen = 0;
    for (let i = 0; i < VIEW_RAYS; i++)
      seen += Math.sqrt(sight[(ray + i - (VIEW_RAYS >> 1) + SIGHT_RAYS) % SIGHT_RAYS] / FAR_SIGHT_METRES);
    const worth =
      (SEEN_WORTH * seen) / VIEW_RAYS +
      (SAME_WAY_WORTH * Math.cos(ray * turn - wanted)) / 2 -
      Math.max(0, CLOSE_METRES - sight[ray]) * CLOSE_COST;
    if (worth > best.worth) best = {yaw: ray * turn, worth};
  }
  return best;
}

// How finely what one sees is drawn: a ray to each so many radians.
const SIGHT_OUTLINE_TURN = Math.PI / 90;

/**
 * What of the floor one sees from a point, looking one way: up to the walls and the tall things, through the doorways, and no
 * farther than `reach` metres. half: to each side of the way one looks, radians.
 */
export function sightOutline(
  map: WalkMap,
  from: Point,
  {yaw, half, reach}: {yaw: number; half: number; reach: number},
): Outline {
  const rays = Math.max(1, Math.ceil((2 * half) / SIGHT_OUTLINE_TURN));
  const ends = Array.from({length: rays + 1}, (_, ray): Point => {
    const heading = yaw - half + (2 * half * ray) / rays;
    const along = Math.min(reach, seesFar(map, from, heading));
    return [from[0] + Math.cos(heading) * along, from[1] + Math.sin(heading) * along];
  });
  return [from, ...ends];
}

/** How far one sees from a point in a direction before a wall or a tall thing, metres; within a room only, when it is given. */
export function seesFar(map: WalkMap, from: Point, yaw: number, room?: number): number {
  const step = CELL_M * 2;
  const along: Vector = [Math.cos(yaw) * step, Math.sin(yaw) * step];
  const steps = Math.ceil(FAR_SIGHT_METRES / step);
  const at: Point = [from[0], from[1]];
  for (let i = 1; i <= steps; i++) {
    at[0] += along[0];
    at[1] += along[1];
    const cell = cellOf(map, at);
    if (cell < 0 || map.ground[cell] === BLOCKED) return i * step;
    if (room !== undefined && map.room[cell] !== room) return i * step;
  }
  return FAR_SIGHT_METRES;
}
