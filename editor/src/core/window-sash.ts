// Windows in 3D that open (D-152). A window with a window sensor from Home Assistant on it is drawn with its frame and sashes:
// shut while the sensor says closed, swung into the home while it says open, as the doors are (D-149, door-leaf.ts). A window
// with no sensor stays a pane of glass. This file holds how a window is parted into sashes, which of them open and how far;
// window-sash3d.ts builds the meshes.
import {freeDegrees, leafPivot} from './door-leaf.ts';
import type {Doorway} from './door-leaf.ts';
import {WALL, pointIn} from './geometry.ts';
import {roomKind} from './overview.ts';
import type {Opening, Outline, PlacedOpening, Point, Room, Vector} from './types.ts';

/** The sizes of a window's frame and sashes, metres. */
export const WINDOW_SASH = {
  /** A wider window is parted into sashes of the same width: one sash is made up to about this wide. */
  widest: 1,
  /** The frame fixed in the wall and the posts that part it, and what of each shows beside the sashes, which lie over them. */
  frameWidth: 0.045,
  frameShows: 0.032,
  postWidth: 0.066,
  postShows: 0.04,
  frameDepth: 0.07,
  /** How far the frame stands back from the sashes' face, which is flush with the wall. */
  frameBack: 0.012,
  /** A sash that cannot swing this far, degrees, tilts instead: its top leans into the room by so much. */
  leastSwingDegrees: 42,
  tiltDegrees: 14,
};

/** A part of a window along it, from its end a; `hinge`: which of the part's ends the sash turns about; null: it stays shut. */
export interface WindowPart {
  from: number;
  to: number;
  hinge: 0 | 1 | null;
}

/** A sash that opens, as it hangs: its part of the window, how it opens and how far, degrees. */
export interface HungSash extends WindowPart {
  hinge: 0 | 1;
  /** Swung on its side, or tilted: turned about its foot, its top into the room. */
  tilts: boolean;
  openDegrees: number;
}

/**
 * How a window is parted. A sensor does not say which sash is open, so the outer ones open, both of a window of two and the
 * sides of a wider one, each hung at its own end of the window; those between are fixed. The one sash of a narrow window may
 * hang at either end (hangSashes picks).
 */
export function windowParts(width: number): WindowPart[] {
  const {widest, frameShows, postShows} = WINDOW_SASH;
  const count = Math.max(1, Math.ceil(width / widest - 1e-6));
  const partWidth = (width - 2 * frameShows - (count - 1) * postShows) / count;
  return Array.from({length: count}, (_, i): WindowPart => {
    const from = frameShows + i * (partWidth + postShows);
    const hinge = i === 0 ? 0 : i === count - 1 ? 1 : null;
    return {from, to: from + partWidth, hinge};
  });
}

/** How far past a wall's line the room on its other side is looked for, metres. */
const BEYOND_WALL_METRES = WALL.outer + 0.1;

/**
 * Whether a window's sashes open out of the room it is drawn from. A window opens into the home; one between a room and its
 * balcony may be drawn from the balcony's side, and opens into the room all the same.
 */
export function opensOutOfRoom(opening: PlacedOpening, rooms: Room[], outOfRoom: Vector): boolean {
  const own = rooms.find(room => room.id === opening.at.room);
  if (!own || roomKind(own.name) !== 'balcony') return false;
  const beyond: Point = [
    (opening.a[0] + opening.b[0]) / 2 + outOfRoom[0] * BEYOND_WALL_METRES,
    (opening.a[1] + opening.b[1]) / 2 + outOfRoom[1] * BEYOND_WALL_METRES,
  ];
  const across = rooms.find(room => room !== own && !room.solid && pointIn(beyond, room.polygon));
  return !!across && roomKind(across.name) !== 'balcony';
}

/** The part of a window as a doorway of its own, for its sash to hang in. */
export function partDoorway(window: Doorway, {from, to}: WindowPart): Doorway {
  const {a, b} = window;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const at = (metres: number): Point => [
    a[0] + ((b[0] - a[0]) * metres) / length,
    a[1] + ((b[1] - a[1]) * metres) / length,
  ];
  return {...window, a: at(from), b: at(to)};
}

/**
 * The sashes of a window that open, `out` of its room or into it, each as far as the walls and the furniture let it. A desk
 * with a monitor or a plant stands before a window more often than before a door: there a sash tilts, as a tilt-and-turn
 * window's does with things on its sill. One sash alone hangs where it opens furthest, and of both ends as good, at the nearer
 * corner of the room, out of the way.
 */
export function hangSashes(
  opening: Pick<Opening, 'at'>,
  window: Doorway,
  out: boolean,
  roomEdgeLength: number,
  isClear: (sash: Outline) => boolean,
): HungSash[] {
  const width = Math.hypot(window.b[0] - window.a[0], window.b[1] - window.a[1]);
  const parts = windowParts(width);
  const hung = (part: WindowPart, hinge: 0 | 1): HungSash => {
    const pivot = leafPivot(partDoorway(window, part), hinge, out);
    const free = freeDegrees(pivot, part.to - part.from, isClear);
    const tilts = free < WINDOW_SASH.leastSwingDegrees;
    return {...part, hinge, tilts, openDegrees: tilts ? WINDOW_SASH.tiltDegrees : free};
  };
  if (parts.length === 1) {
    const nearStart = opening.at.s0 <= roomEdgeLength - opening.at.s1;
    const byCorner = hung(parts[0], nearStart ? 0 : 1);
    const byOther = hung(parts[0], nearStart ? 1 : 0);
    return [byOther.openDegrees > byCorner.openDegrees ? byOther : byCorner];
  }
  return parts.flatMap(part => (part.hinge === null ? [] : [hung(part, part.hinge)]));
}
