// Doors in 3D (D-149). A door of the plan with a door sensor from Home Assistant on it is drawn with its leaf: shut while the
// sensor says closed, swung open while it says open. A door with no sensor stays an open doorway: nothing says whether it is
// shut, and shut leaves everywhere would wall the rooms off from the view. This file holds what kind of leaf a door has, which
// way and how far it opens, and how the drawn leaf follows the sensor; door-leaf3d.ts builds the meshes.
import {byId, zOf} from './catalog.ts';
import {isGarageDoor} from './garage-door.ts';
import {pointIn} from './geometry.ts';
import {footRects, overlap} from './layout.ts';
import {OPENING, SWING, swingOf} from './plan.ts';
import {isRun, runGeo} from './runs.ts';
import type {
  FurnitureItem,
  MultiPolygon,
  Opening,
  Outline,
  PlacedOpening,
  Point,
  Room,
  Vector,
  WallPlan,
} from './types.ts';

/** The sizes of a door's leaf and how it moves. */
export const DOOR_LEAF = {
  thickness: 0.04,
  /** The gap round a shut leaf at its sides, its head and its foot, metres. */
  sideGap: 0.004,
  headGap: 0.005,
  footGap: 0.008,
  /** A door sensor says open or shut, not how far: an open leaf stands this far round, short of square to its wall. */
  openDegrees: 82,
  /** Something in its way (furniture, a wall): it stops this much earlier each time it is tried, but never shows less than ajar. */
  stepDegrees: 10,
  leastOpenDegrees: 22,
  /** A doorway wider than this has two leaves, each hung at its own end: one leaf is made up to about this wide. */
  widestLeaf: 1.15,
  /** A sliding glass door: each pane's share of the doorway, as the plan draws it (draw.ts). */
  paneShare: 0.55,
  /** From shut to open, or back. */
  swingMs: 1100,
  /** The shortest part of that a leaf turned back halfway takes. */
  leastSwingShare: 0.35,
};

/** A door with a door sensor on it: its opening, and whether the sensor says open. */
export interface DoorLeafState {
  opening: string;
  open: boolean;
}

/** How a door opens: one leaf on hinges, two of them, or a glass pane that slides over the other. */
export type DoorLeafKind = 'one' | 'two' | 'sliding';

type LeafOpening = Pick<Opening, 'kind' | 'leaf' | 'swing' | 'glass' | 'garage'> & {a: Point; b: Point};

const widthOf = (opening: {a: Point; b: Point}): number =>
  Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1]);

const isWide = (opening: LeafOpening): boolean => widthOf(opening) > DOOR_LEAF.widestLeaf;

/** Whether the plan says which way this door opens: it draws the leaf and its swing (draw.ts; a wide "door" of an old plan with
 * no swing set is an opening with no door in it). */
export const saysItsSwing = (opening: LeafOpening): boolean =>
  opening.leaf !== false && !(opening.swing == null && isWide(opening));

/** What leaf a door has; null: none (a window, a garage door). */
export function doorLeafKind(opening: LeafOpening): DoorLeafKind | null {
  if (opening.kind !== 'door' || isGarageDoor(opening)) return null;
  // the plan draws a glazed door with no swing as two panes, the sliding door of a printed plan (D-128)
  if (opening.glass && !saysItsSwing(opening)) return 'sliding';
  return isWide(opening) ? 'two' : 'one';
}

/** How a door hangs: the end its hinges are at (0: the opening's a), the side it opens to, and how far it opens, degrees. */
export interface DoorHang {
  hinge: 0 | 1;
  /** Out of the opening's room, or into it. */
  out: boolean;
  openDegrees: number;
}

/** A doorway as its leaf sees it: its ends, the way out of its room (a unit vector across the wall), and how far each face of the
 * wall is from the line between its ends. */
export interface Doorway {
  a: Point;
  b: Point;
  outOfRoom: Vector;
  faceInRoom: number;
  faceBeyond: number;
}

/** Where a leaf turns: its hinges, on the face of the wall it opens from; the way along the doorway and the way it opens. */
export interface LeafPivot {
  at: Point;
  along: Vector;
  into: Vector;
}

/** The pivot of the leaf hung at the `hinge` end of a doorway, opening `out` of its room or into it. */
export function leafPivot(doorway: Doorway, hinge: 0 | 1, out: boolean): LeafPivot {
  const from = hinge ? doorway.b : doorway.a;
  const to = hinge ? doorway.a : doorway.b;
  const width = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const [outX, outY] = doorway.outOfRoom;
  const into: Vector = out ? [outX, outY] : [-outX, -outY];
  const face = out ? doorway.faceBeyond : doorway.faceInRoom;
  return {
    at: [from[0] + into[0] * face, from[1] + into[1] * face],
    along: [(to[0] - from[0]) / width, (to[1] - from[1]) / width],
    into,
  };
}

/** A leaf from above, `degrees` open: its hinge corner on the wall's face, its two far corners, the corner behind the hinge. */
export function leafOutline(pivot: LeafPivot, width: number, degrees: number): Outline {
  const angle = (degrees * Math.PI) / 180;
  const {at, along, into} = pivot;
  const turned = (alongBy: number, intoBy: number): Point => [
    at[0] + along[0] * alongBy + into[0] * intoBy,
    at[1] + along[1] * alongBy + into[1] * intoBy,
  ];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const thickness = DOOR_LEAF.thickness;
  // shut, the leaf fills its thickness back into the wall from its face; turning, that back comes round to the hinge side
  return [
    turned(0, 0),
    turned(width * cos, width * sin),
    turned(width * cos + thickness * sin, width * sin - thickness * cos),
    turned(thickness * sin, -thickness * cos),
  ];
}

/** A leaf turns over what is this low: a doormat, a door sill. */
const LEAF_CLEARS_METRES = 0.03;

/** Where along a leaf, from its hinges, a wall is looked for: not by the hinges, which are on the wall. */
const LEAF_PROBES = [0.2, 0.4, 0.6, 0.8, 1];

const between = (from: Point, to: Point, share: number): Point => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
];
const inShape = (point: Point, shape: MultiPolygon): boolean =>
  shape.some(([outer, ...holes]) => pointIn(point, outer) && !holes.some(hole => pointIn(point, hole)));

/**
 * Whether a door's leaf may stand at this outline: no wall along it, and no furniture as high as it is. What gives way to
 * anything (a curtain, a rug: the catalog's soft) is not in its way.
 */
export function clearForLeaf(
  leaf: Outline,
  opening: Pick<Opening, 'bottom' | 'top'>,
  walls: Pick<WallPlan, 'interior' | 'sides'>,
  rooms: Room[],
  furniture: ReadonlyArray<FurnitureItem & {geo?: ReturnType<typeof runGeo>}>,
): boolean {
  const {foot, head} = leafHeights(opening);
  const middle = (foot + head) / 2;
  const [hinge, farCorner, farBack, hingeBack] = leaf;
  const alongLeaf = LEAF_PROBES.flatMap(share => [
    between(hinge, farCorner, share),
    between(hingeBack, farBack, share),
  ]);
  const pieces = [...walls.interior, ...walls.sides.flatMap(side => side.bands)].filter(
    band => band.bottom <= middle && band.top > middle,
  );
  if (pieces.some(({mp}) => alongLeaf.some(point => inShape(point, mp)))) return false;
  return !furniture.some(item => {
    if (byId(item.model)?.soft) return false;
    const bottom = zOf(item);
    if (bottom >= head || bottom + item.h <= foot + LEAF_CLEARS_METRES) return false;
    const run = item.geo ?? (isRun(item) ? runGeo({rooms}, item) : null);
    const outlines = run ? run.sides.map(side => side.quad) : footRects(item);
    return outlines.some(outline => overlap(leaf, outline));
  });
}

/** How far a leaf opens before something is in its way, degrees: `isClear` tells whether the leaf may stand at an outline. */
export function freeDegrees(pivot: LeafPivot, width: number, isClear: (leaf: Outline) => boolean): number {
  const {openDegrees, stepDegrees, leastOpenDegrees} = DOOR_LEAF;
  let free = leastOpenDegrees;
  // from ajar to open: what stops the leaf halfway stops it, whatever is free beyond
  const steps = Math.floor((openDegrees - leastOpenDegrees) / stepDegrees);
  for (let step = steps; step >= 0; step--) {
    const degrees = openDegrees - step * stepDegrees;
    if (!isClear(leafOutline(pivot, width, degrees))) break;
    free = Math.max(free, degrees);
  }
  return free;
}

/**
 * How a door hangs. A door the plan draws with a leaf opens as drawn, as far as it can. One the plan draws as a doorway (the AI
 * build could not tell how its door hangs) has a sensor on it, so there is a door: it takes the way it opens furthest, and of
 * ways as good the one a new door gets (hinges at the nearer corner of the room, into the room).
 */
export function doorHang(
  opening: LeafOpening & Pick<PlacedOpening, 'at'>,
  doorway: Doorway,
  roomEdgeLength: number,
  isClear: (leaf: Outline) => boolean,
): DoorHang {
  const leaves = doorLeafKind(opening) === 'two' ? 2 : 1;
  const width = widthOf(opening) / leaves;
  const opensTo = (hinge: 0 | 1, out: boolean): number => {
    const free = (end: 0 | 1): number => freeDegrees(leafPivot(doorway, end, out), width, isClear);
    return leaves === 2 ? Math.min(free(0), free(1)) : free(hinge);
  };
  if (saysItsSwing(opening)) {
    const {hinge, out} = swingOf(opening);
    return {hinge, out, openDegrees: opensTo(hinge, out)};
  }
  const nearStart = opening.at.s0 <= roomEdgeLength - opening.at.s1;
  const nearerCorner = nearStart ? 0 : 1;
  const asNewDoor = [...SWING].sort(
    (one, other) =>
      Number(one.out) - Number(other.out) ||
      Number(one.hinge !== nearerCorner) - Number(other.hinge !== nearerCorner),
  );
  let best: DoorHang | null = null;
  for (const {hinge, out} of asNewDoor) {
    const openDegrees = opensTo(hinge, out);
    if (!best || openDegrees > best.openDegrees) best = {hinge, out, openDegrees};
  }
  return best!; // SWING is never empty
}

/** A leaf's height: its foot and head above the floor. */
export function leafHeights(opening: Pick<Opening, 'bottom' | 'top'>): {foot: number; head: number} {
  const bottom = opening.bottom ?? OPENING.door.bottom;
  const top = opening.top ?? OPENING.door.top;
  return {foot: bottom + DOOR_LEAF.footGap, head: top - DOOR_LEAF.headGap};
}

// ---------- the drawn leaf follows the sensor ----------
/** A leaf on its way: from how open to how open (0 shut, 1 open), and when it set off, ms. */
export interface LeafMotion {
  from: number;
  to: number;
  startedAt: number;
}

/** A leaf that stands still, open or shut. */
export const leafAtRest = (open: boolean): LeafMotion => {
  const share = open ? 1 : 0;
  return {from: share, to: share, startedAt: 0};
};

const travelMs = (motion: LeafMotion): number =>
  DOOR_LEAF.swingMs * Math.max(DOOR_LEAF.leastSwingShare, Math.abs(motion.to - motion.from));

/** How open a leaf is drawn at `now`: it starts and stops gently, and is where it should be however few frames are drawn. */
export function leafShown(motion: LeafMotion, now: number): number {
  if (motion.from === motion.to) return motion.to;
  const share = Math.max(0, Math.min(1, (now - motion.startedAt) / travelMs(motion)));
  const eased = share * share * (3 - 2 * share);
  return motion.from + (motion.to - motion.from) * eased;
}

/** Whether a leaf is still on its way at `now`. */
export const leafMoving = (motion: LeafMotion, now: number): boolean =>
  motion.from !== motion.to && now - motion.startedAt < travelMs(motion);

/** A leaf sent to where the sensor says it is now, from where it is drawn. */
export function sendLeaf(motion: LeafMotion, open: boolean, now: number): LeafMotion {
  const to = open ? 1 : 0;
  if (motion.to === to) return motion;
  return {from: leafShown(motion, now), to, startedAt: now};
}
