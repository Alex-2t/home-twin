// The windows with a window sensor on them (D-152), in 3D: a white frame fixed in the wall, with the parts that do not open in
// it, and the sashes that do, each with its handle. window-sash.ts says how a window is parted and how far each sash opens;
// leaf-driver.ts has them follow their sensors.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {DOOR_LEAF, leafHeights, leafPivot} from './door-leaf.ts';
import type {Doorway} from './door-leaf.ts';
import {doorwayOf, drivenLeaves, edgeLengthOf} from './leaf-driver.ts';
import type {BuiltLeaf, DrivenLeaves, LeafMaker, LeafSurroundings} from './leaf-driver.ts';
import {
  alongOpening,
  framePieces,
  handleMaterial,
  onHinges,
  sheet,
  slab,
  solid,
  whiteMaterial,
} from './leaf-parts.ts';
import {WINDOW_SASH, hangSashes, opensOutOfRoom, partDoorway, windowParts} from './window-sash.ts';
import type {HungSash, WindowPart} from './window-sash.ts';
import type {PlacedOpening} from './types.ts';

/** The parts of a sash, metres. */
const PART = {
  /** The sash's own frame round its glass. */
  rail: 0.055,
  /** The handle on the room's side: its plate, and its lever, which points down while the window is shut. */
  handleHeight: 1.0,
  plateWidth: 0.028,
  plateHeight: 0.07,
  plateDepth: 0.01,
  leverWidth: 0.018,
  leverLength: 0.12,
  leverDepth: 0.014,
  leverOut: 0.04,
};

/** The heights of a window's hole in the wall, and of the sashes in its frame. */
interface WindowHeights {
  bottom: number;
  top: number;
  foot: number;
  head: number;
}

function heightsOf(opening: PlacedOpening): WindowHeights {
  const {foot, head} = leafHeights(opening);
  const {frameShows} = WINDOW_SASH;
  return {
    bottom: foot - DOOR_LEAF.footGap,
    top: head + DOOR_LEAF.headGap,
    foot: foot + frameShows,
    head: head - frameShows,
  };
}

/** A sash's frame, in one piece, and its glass. */
function sashGeometry(
  width: number,
  height: number,
): {frame: THREE.BufferGeometry; pane: THREE.BufferGeometry} {
  const {rail} = PART;
  const {upright, across} = framePieces(width, height, rail, rail, DOOR_LEAF.thickness);
  return {
    frame: mergeGeometries([...upright, ...across]),
    pane: sheet(rail, width - rail, rail, height - rail),
  };
}

/** A sash's handle, on its face toward the room (`side` along z), at its free edge. */
function handleGeometry(width: number, height: number, side: 1 | -1): THREE.BufferGeometry {
  const x = width - PART.rail / 2;
  const y = Math.min(PART.handleHeight, height / 2);
  const face = DOOR_LEAF.thickness / 2;
  const plate = slab(
    x - PART.plateWidth / 2,
    x + PART.plateWidth / 2,
    y - PART.plateHeight / 2,
    y + PART.plateHeight / 2,
    PART.plateDepth,
  );
  plate.translate(0, 0, side * (face + PART.plateDepth / 2));
  const half = PART.leverWidth / 2;
  const neck = slab(x - half, x + half, y - half, y + half, PART.leverOut);
  neck.translate(0, 0, side * (face + PART.leverOut / 2));
  const lever = slab(x - half, x + half, y - PART.leverLength, y + half, PART.leverDepth);
  lever.translate(0, 0, side * (face + PART.leverOut));
  return mergeGeometries([plate, neck, lever]);
}

/** A sash that opens, on its hinges. */
function hungSash(
  window: Doorway,
  sash: HungSash,
  out: boolean,
  {foot, head}: WindowHeights,
  glass: THREE.Material,
): {group: THREE.Group; open(share: number): void} {
  const {group, body, side, turn} = onHinges(leafPivot(partDoorway(window, sash), sash.hinge, out), foot);
  const width = sash.to - sash.from - 2 * DOOR_LEAF.sideGap;
  const height = head - foot;
  const {frame, pane} = sashGeometry(width, height);
  body.add(
    solid(frame, whiteMaterial),
    solid(pane, glass, false),
    solid(handleGeometry(width, height, side), handleMaterial),
  );
  turn(0);
  const tilt = (degrees: number): void => {
    body.rotation.x = side * THREE.MathUtils.degToRad(degrees);
  };
  const move = sash.tilts ? tilt : turn;
  return {group, open: share => move(share * sash.openDegrees)};
}

/** What of a window does not move: the frame in the wall with its posts, and the sashes between those that open. */
function fixedFrame(
  window: Doorway,
  parts: WindowPart[],
  out: boolean,
  {bottom, top, foot, head}: WindowHeights,
  glass: THREE.Material,
): THREE.Group {
  const {frameWidth, frameDepth, frameBack, postWidth} = WINDOW_SASH;
  const {group, length, outward} = alongOpening(window, 0);
  // which way along z the sashes open, and the wall's face there
  const side = out ? outward : -outward;
  const face = out ? window.faceBeyond : window.faceInRoom;
  const frameZ = side * (face - frameBack - frameDepth / 2);
  const sashZ = side * (face - DOOR_LEAF.thickness / 2);
  const posts = parts.slice(1).map((part, i) => {
    const middle = (parts[i].to + part.from) / 2;
    const [from, to] = [middle - postWidth / 2, middle + postWidth / 2];
    return slab(from, to, bottom + frameWidth, top - frameWidth, frameDepth);
  });
  const solids = [
    slab(0, frameWidth, bottom, top, frameDepth),
    slab(length - frameWidth, length, bottom, top, frameDepth),
    slab(frameWidth, length - frameWidth, bottom, bottom + frameWidth, frameDepth),
    slab(frameWidth, length - frameWidth, top - frameWidth, top, frameDepth),
    ...posts,
  ].map(piece => piece.translate(0, 0, frameZ));
  const panes: THREE.BufferGeometry[] = [];
  for (const {from, to} of parts.slice(1, -1)) {
    const {frame, pane} = sashGeometry(to - from, head - foot);
    solids.push(frame.translate(from, foot, sashZ));
    panes.push(pane.translate(from, foot, sashZ));
  }
  group.add(solid(mergeGeometries(solids), whiteMaterial));
  if (panes.length) group.add(solid(mergeGeometries(panes), glass, false));
  return group;
}

/** A window of the plan as its sashes hang now. */
interface HungWindow {
  window: Doorway;
  out: boolean;
  sashes: HungSash[];
}

function hungWindow(around: LeafSurroundings, opening: PlacedOpening): HungWindow {
  const window = doorwayOf(around, opening);
  const out = opensOutOfRoom(opening, around.rooms, window.outOfRoom);
  const edgeLength = edgeLengthOf(around.rooms, opening);
  const sashes = hangSashes(opening, window, out, edgeLength, sash => around.isClear(sash, opening));
  return {window, out, sashes};
}
const hangKey = ({out, sashes}: HungWindow): string =>
  [out, ...sashes.flatMap(({hinge, tilts, openDegrees}) => [hinge, tilts, openDegrees])].join();

function buildWindow(around: LeafSurroundings, index: number): BuiltLeaf | null {
  const opening = around.openings[index];
  if (opening.kind !== 'window') return null;
  const hung = hungWindow(around, opening);
  const {window, out, sashes} = hung;
  const heights = heightsOf(opening);
  const width = Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1]);
  const frame = fixedFrame(window, windowParts(width), out, heights, around.glass);
  const movable = sashes.map(sash => hungSash(window, sash, out, heights, around.glass));
  // an open sash hides with its wall too: a door left standing without its wall is a door still, a sash would hang in the air
  const wall = around.facadeOf(index) ?? around.home;
  const parts = [frame, ...movable.map(({group}) => group)];
  wall.add(...parts);
  return {
    hangs: hangKey(hung),
    parts,
    set(share) {
      for (const {open} of movable) open(share);
    },
  };
}

const WINDOWS: LeafMaker = {
  build: buildWindow,
  hangs(around, index) {
    const opening = around.openings[index];
    return opening.kind === 'window' ? hangKey(hungWindow(around, opening)) : null;
  },
};

/** The sashes of a home's windows. `now` is the clock, ms. */
export const windowSashes = (now?: () => number): DrivenLeaves => drivenLeaves(WINDOWS, now);
