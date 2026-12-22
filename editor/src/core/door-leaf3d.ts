// The leaves of the doors with a door sensor on them (D-149), in 3D: a leaf in its door's look (D-150, door-look.ts) with its
// handle, a glazed one in a white frame, two leaves in a wide doorway, a sliding glass door. The scene gives the walls and the
// furniture round them (DoorSurroundings) and calls `step` each frame; door-leaf.ts says how each door hangs and how far it is
// open.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DOOR_LEAF,
  doorHang,
  doorLeafKind,
  leafAtRest,
  leafHeights,
  leafMoving,
  leafPivot,
  leafShown,
  sendLeaf,
} from './door-leaf.ts';
import type {DoorHang, DoorLeafState, Doorway, LeafMotion, LeafPivot} from './door-leaf.ts';
import {shownLook} from './door-look.ts';
import type {DoorForm, ShownDoorLook} from './door-look.ts';
import {doorMaterial, grainAcross} from './door-material.ts';
import {openingOut} from './geometry.ts';
import type {Outline, PlacedOpening, Point, Room, Vec3, Vector} from './types.ts';

/** What the scene knows round the doors: the plan's rooms and openings as built, the walls' faces, what stands in the way. */
export interface DoorSurroundings {
  rooms: Room[];
  openings: PlacedOpening[];
  /** The home's model, and the group of the facade an opening is on (none: a wall inside the home), which the view hides. */
  home: THREE.Object3D;
  facadeOf(openingIndex: number): THREE.Object3D | undefined;
  /** How an opening looks as a door; null: a glazed one, white as the windows are. */
  lookOf(openingIndex: number): ShownDoorLook | null;
  /** How far the wall's face is from the line of an opening, toward `into`. */
  faceOf(opening: PlacedOpening, outOfRoom: Vector, out: boolean): number;
  /** Whether a leaf may stand at this outline (as seen from above) in this opening: no wall and no furniture there. */
  isClear(leaf: Outline, opening: PlacedOpening): boolean;
  /** The still pane of a glazed door, drawn across its opening when it has no leaf. */
  stillPane(openingId: string): THREE.Object3D | undefined;
  glass: THREE.Material;
}

/** The doors' leaves, as the scene drives them. */
export interface DoorLeaves {
  /** The walls were built again (their old meshes, the leaves' too, are gone); null: there is no home. */
  rebuild(around: DoorSurroundings | null): void;
  /** What the sensors say now; `still`: each door is at once where its sensor says. */
  setStates(states: DoorLeafState[], still: boolean): void;
  /** The furniture moved: the doors it is in the way of open as far as they can now. */
  refit(): void;
  /** One frame: → whether any leaf is on its way. */
  step(): boolean;
}

/** A door as built: what it was built from, its groups, and how far open it is set. */
interface BuiltDoor {
  hang: DoorHang | null;
  parts: THREE.Object3D[];
  /** `share` open: 0 shut, 1 as far as the door opens. */
  set(share: number): void;
}

// a glazed or a sliding door's frame, and a leaf with no look of its own
const whiteMaterial = doorMaterial(shownLook(null));
const handleMaterial = new THREE.MeshStandardMaterial({color: 0x8d9298, roughness: 0.3, metalness: 0.8});
const blackHandleMaterial = new THREE.MeshStandardMaterial({
  color: 0x1f2123,
  roughness: 0.45,
  metalness: 0.5,
});
const frostedGlass = new THREE.MeshStandardMaterial({
  color: 0xe4ebed,
  roughness: 0.6,
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
  side: THREE.DoubleSide,
});

/** The parts of a leaf, metres. */
const PART = {
  /** A panelled leaf: the uprights and rails round its panels. */
  stileWidth: 0.11,
  headRail: 0.11,
  lockRail: 0.13,
  footRail: 0.2,
  /** The lock rail's middle above the floor: the handle is on it. */
  handleHeight: 1.0,
  /** A front door's window: its height, and the bars that part it in three; under it, the upright between two panels. */
  windowHeight: 0.36,
  windowBar: 0.025,
  windowBarDepth: 0.03,
  middleStile: 0.09,
  /** A flat leaf's narrow strip of glass: its width, and how far it stays from the leaf's head and foot. */
  stripWidth: 0.1,
  stripFromEnd: 0.24,
  /** A leaf that is a sheet of frosted glass in a frame. */
  sheetStile: 0.1,
  sheetFootRail: 0.18,
  /** A glazed leaf's frame. */
  glazedStile: 0.085,
  glazedFootRail: 0.14,
  /** Glass in a thin frame: the frame, the bars between its panes, and how many rows of panes there are. */
  loftFrame: 0.045,
  loftBar: 0.022,
  loftBarDepth: 0.026,
  loftRows: 4,
  /** Its handle: an upright bar on the frame, on both faces. */
  pullLength: 0.45,
  pullRadius: 0.009,
  pullOut: 0.045,
  /** The handle: its plate, and its lever, which points to the hinges. */
  plateRadius: 0.026,
  plateDepth: 0.008,
  leverLength: 0.125,
  leverHeight: 0.02,
  leverDepth: 0.014,
  leverOut: 0.045,
  /** The handle's middle from the leaf's free edge. */
  handleIn: 0.06,
  /** A sliding door's panes: how far apart their middles are across the wall, their frame's width and depth. */
  trackApart: 0.05,
  paneFrame: 0.055,
  paneDepth: 0.036,
};

/**
 * The moulding of a panel, from its edge in: how far in, and how far back from the leaf's face. Its slopes catch the light, so
 * a panel shows from across the home too; steps square to the face were hairlines there.
 */
const PANEL_MOULDING: ReadonlyArray<{inset: number; back: number}> = [
  {inset: 0, back: 0},
  {inset: 0.022, back: 0.013},
  {inset: 0.04, back: 0.013},
  {inset: 0.085, back: 0.004},
];
/** A panel narrower than this has the slope at its edge alone, and no raised field. */
const LEAST_RAISED_METRES = 0.24;
/** A panel narrower than this has no slope that would fit. */
const LEAST_PANEL_METRES = 0.06;

const QUARTER_TURN = Math.PI / 2;

/** A box from (x0, y0) to (x1, y1), `depth` thick about the leaf's middle. */
function slab(x0: number, x1: number, y0: number, y1: number, depth: number): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(x1 - x0, y1 - y0, depth);
  box.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  return box;
}

/** The frame of a glazed leaf or a sliding pane: its uprights, its head and its foot. */
function framePieces(
  width: number,
  height: number,
  stile: number,
  footRail: number,
  depth: number,
): Pick<LeafPieces, 'upright' | 'across'> {
  return {
    upright: [slab(0, stile, 0, height, depth), slab(width - stile, width, 0, height, depth)],
    across: [
      slab(stile, width - stile, height - stile, height, depth),
      slab(stile, width - stile, 0, footRail, depth),
    ],
  };
}

/** A leaf's pieces: those whose wood has its grain upright, those it runs along, and a pane of glass. */
interface LeafPieces {
  upright: THREE.BufferGeometry[];
  across: THREE.BufferGeometry[];
  pane?: THREE.BufferGeometry;
}

/** A sheet of glass from (x0, y0) to (x1, y1), in the leaf's middle. */
function sheet(x0: number, x1: number, y0: number, y1: number): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
  plane.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  return plane;
}

/** A panel from (x0, y0) to (x1, y1), on both faces of the leaf: its moulding, a slope at a time, and the field it goes round. */
function panel(x0: number, x1: number, y0: number, y1: number): THREE.BufferGeometry {
  const least = Math.min(x1 - x0, y1 - y0);
  if (least < LEAST_PANEL_METRES) return slab(x0, x1, y0, y1, DOOR_LEAF.thickness);
  const moulding = least < LEAST_RAISED_METRES ? PANEL_MOULDING.slice(0, 2) : PANEL_MOULDING;
  const face = DOOR_LEAF.thickness / 2;
  const positions: number[] = [];
  const quad = (corners: Vec3[]): void => {
    const [a, b, c, d] = corners;
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  for (const side of [1, -1]) {
    // the corners of the moulding's line at a step, counter-clockwise as this face is looked at
    const corners = ({inset, back}: {inset: number; back: number}): Vec3[] => {
      const z = side * (face - back);
      const around: Vec3[] = [
        [x0 + inset, y0 + inset, z],
        [x1 - inset, y0 + inset, z],
        [x1 - inset, y1 - inset, z],
        [x0 + inset, y1 - inset, z],
      ];
      return side > 0 ? around : around.reverse();
    };
    for (let step = 1; step < moulding.length; step++) {
      const outer = corners(moulding[step - 1]);
      const inner = corners(moulding[step]);
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        quad([outer[i], outer[next], inner[next], inner[i]]);
      }
    }
    quad(corners(moulding[moulding.length - 1]));
  }
  return flatShaded(positions);
}

/** Triangles with a normal each, with the attributes a box has, so that both merge. */
function flatShaded(positions: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const count = positions.length / 3;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setIndex([...Array(count).keys()]);
  geometry.computeVertexNormals();
  return geometry;
}

/** The uprights at both sides of a panelled leaf, its head rail and its foot rail. */
function panelFrame(width: number, height: number): LeafPieces {
  const depth = DOOR_LEAF.thickness;
  const {stileWidth, headRail, footRail} = PART;
  const right = width - stileWidth;
  return {
    upright: [slab(0, stileWidth, 0, height, depth), slab(right, width, 0, height, depth)],
    across: [
      slab(stileWidth, right, height - headRail, height, depth),
      slab(stileWidth, right, 0, footRail, depth),
    ],
  };
}

/** A panelled leaf: two panels, one over the other, the same on both faces; `frosted`: glass instead of the upper one. */
function panelledLeaf(width: number, height: number, frosted: boolean): LeafPieces {
  const {stileWidth, headRail, lockRail, footRail, handleHeight} = PART;
  const right = width - stileWidth;
  const top = height - headRail;
  const {upright, across} = panelFrame(width, height);
  const lockFrom = handleHeight - lockRail / 2;
  const lockTo = handleHeight + lockRail / 2;
  // a low door (a cupboard under the stairs) has one panel
  if (lockFrom <= footRail || lockTo >= top) {
    return {upright: [...upright, panel(stileWidth, right, footRail, top)], across};
  }
  across.push(slab(stileWidth, right, lockFrom, lockTo, DOOR_LEAF.thickness));
  upright.push(panel(stileWidth, right, footRail, lockFrom));
  if (frosted) return {upright, across, pane: sheet(stileWidth, right, lockTo, top)};
  return {upright: [...upright, panel(stileWidth, right, lockTo, top)], across};
}

/** A front door: a low window across its top, parted in three, and two tall panels side by side under it. */
function windowedLeaf(width: number, height: number): LeafPieces {
  const {stileWidth, headRail, lockRail, footRail, windowHeight, windowBar, windowBarDepth, middleStile} =
    PART;
  const right = width - stileWidth;
  const top = height - headRail;
  const sill = top - windowHeight;
  const panelTop = sill - lockRail;
  // a low door has no room for a window
  if (panelTop < 2 * footRail) return panelledLeaf(width, height, false);
  const depth = DOOR_LEAF.thickness;
  const {upright, across} = panelFrame(width, height);
  across.push(slab(stileWidth, right, panelTop, sill, depth));
  const clear = right - stileWidth;
  for (const third of [1, 2]) {
    const x = stileWidth + (clear * third) / 3;
    upright.push(slab(x - windowBar / 2, x + windowBar / 2, sill, top, windowBarDepth));
  }
  const middle = width / 2;
  const [middleFrom, middleTo] = [middle - middleStile / 2, middle + middleStile / 2];
  // a narrow door has one panel
  if (middleFrom - stileWidth < LEAST_PANEL_METRES)
    upright.push(panel(stileWidth, right, footRail, panelTop));
  else {
    upright.push(slab(middleFrom, middleTo, footRail, panelTop, depth));
    upright.push(
      panel(stileWidth, middleFrom, footRail, panelTop),
      panel(middleTo, right, footRail, panelTop),
    );
  }
  return {upright, across, pane: sheet(stileWidth, right, sill, top)};
}

/** A flat leaf with a narrow strip of glass up its middle. */
function stripLeaf(width: number, height: number): LeafPieces {
  const {stripWidth, stripFromEnd} = PART;
  const depth = DOOR_LEAF.thickness;
  const [left, right] = [(width - stripWidth) / 2, (width + stripWidth) / 2];
  const [foot, head] = [stripFromEnd, height - stripFromEnd];
  return {
    upright: [
      slab(0, left, 0, height, depth),
      slab(right, width, 0, height, depth),
      slab(left, right, 0, foot, depth),
      slab(left, right, head, height, depth),
    ],
    across: [],
    pane: sheet(left, right, foot, head),
  };
}

/** A sheet of glass in a frame of the door's colour. */
function sheetLeaf(width: number, height: number): LeafPieces {
  const {sheetStile, sheetFootRail} = PART;
  const frame = framePieces(width, height, sheetStile, sheetFootRail, DOOR_LEAF.thickness);
  return {...frame, pane: sheet(sheetStile, width - sheetStile, sheetFootRail, height - sheetStile)};
}

/** Glass in a thin frame, its bars making two columns of panes. */
function loftLeaf(width: number, height: number): LeafPieces {
  const {loftFrame, loftBar, loftBarDepth, loftRows} = PART;
  const right = width - loftFrame;
  const top = height - loftFrame;
  const {upright, across} = framePieces(width, height, loftFrame, loftFrame, DOOR_LEAF.thickness);
  const middle = width / 2;
  upright.push(slab(middle - loftBar / 2, middle + loftBar / 2, loftFrame, top, loftBarDepth));
  for (let row = 1; row < loftRows; row++) {
    const y = loftFrame + ((top - loftFrame) * row) / loftRows;
    across.push(slab(loftFrame, right, y - loftBar / 2, y + loftBar / 2, loftBarDepth));
  }
  return {upright, across, pane: sheet(loftFrame, right, loftFrame, top)};
}

/** The leaf of each form. */
const LEAF_OF_FORM: Record<DoorForm, (width: number, height: number) => LeafPieces> = {
  panel: (width, height) => panelledLeaf(width, height, false),
  flat: (width, height) => ({upright: [slab(0, width, 0, height, DOOR_LEAF.thickness)], across: []}),
  strip: stripLeaf,
  insert: (width, height) => panelledLeaf(width, height, true),
  frosted: sheetLeaf,
  loft: loftLeaf,
  window: windowedLeaf,
};

/** A glazed leaf, as a balcony's door is. */
function glazedLeaf(width: number, height: number): LeafPieces {
  const {glazedStile, glazedFootRail} = PART;
  const frame = framePieces(width, height, glazedStile, glazedFootRail, DOOR_LEAF.thickness);
  return {...frame, pane: sheet(glazedStile, width - glazedStile, glazedFootRail, height - glazedStile)};
}

/** The pieces as meshes in `material`, the glass in `glass`. */
function dressed(pieces: LeafPieces, material: THREE.Material, glass: THREE.Material): THREE.Mesh[] {
  const meshes = [solid(mergeGeometries(pieces.upright), material)];
  if (pieces.across.length) {
    const rails = solid(mergeGeometries(pieces.across), material);
    grainAcross(rails, new THREE.Vector3(0, 0, 1));
    meshes.push(rails);
  }
  if (pieces.pane) meshes.push(solid(pieces.pane, glass, false));
  return meshes;
}

/** The upright bar handles of a leaf of glass in a thin frame, on both its faces, on the frame at its free edge. */
function pullsGeometry(width: number, height: number): THREE.BufferGeometry {
  const y = Math.min(PART.handleHeight, height / 2);
  const x = width - PART.loftFrame / 2;
  const face = DOOR_LEAF.thickness / 2;
  const length = Math.min(PART.pullLength, height / 2);
  const pieces: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const bar = new THREE.CylinderGeometry(PART.pullRadius, PART.pullRadius, length, 12);
    bar.translate(x, y, side * (face + PART.pullOut));
    pieces.push(bar);
    for (const end of [-1, 1]) {
      const post = new THREE.CylinderGeometry(PART.pullRadius * 0.8, PART.pullRadius * 0.8, PART.pullOut, 10);
      post.rotateX(QUARTER_TURN);
      post.translate(x, y + end * length * 0.38, side * (face + PART.pullOut / 2));
      pieces.push(post);
    }
  }
  return mergeGeometries(pieces);
}

/** The lever handles of a leaf, on both its faces, their levers pointing to the hinges. */
function handlesGeometry(width: number, height: number): THREE.BufferGeometry {
  const y = Math.min(PART.handleHeight, height / 2);
  const x = width - PART.handleIn;
  const face = DOOR_LEAF.thickness / 2;
  const pieces: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const plate = new THREE.CylinderGeometry(PART.plateRadius, PART.plateRadius, PART.plateDepth, 20);
    plate.rotateX(QUARTER_TURN);
    plate.translate(x, y, side * (face + PART.plateDepth / 2));
    const neck = new THREE.BoxGeometry(PART.leverDepth, PART.leverDepth, PART.leverOut);
    neck.translate(x, y, side * (face + PART.leverOut / 2));
    const lever = new THREE.BoxGeometry(PART.leverLength, PART.leverHeight, PART.leverDepth);
    const leverMiddle = x - PART.leverLength / 2 + PART.leverDepth / 2;
    lever.translate(leverMiddle, y, side * (face + PART.leverOut));
    pieces.push(plate, neck, lever);
  }
  // the plate is indexed as the boxes are, so all of them merge
  return mergeGeometries(pieces);
}

/** A mesh a tap goes through, to the room behind it, as it does through a window and a garage door. */
function solid(geometry: THREE.BufferGeometry, material: THREE.Material, casts = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = casts;
  mesh.receiveShadow = casts;
  mesh.raycast = () => {};
  return mesh;
}

/**
 * A leaf on its hinges: a group turning about them. x runs along the shut leaf from the hinges, y up. `look` null: a glazed
 * one in a white frame.
 */
function hungLeaf(
  pivot: LeafPivot,
  width: number,
  heights: {foot: number; head: number},
  look: ShownDoorLook | null,
  glass: THREE.Material,
): {group: THREE.Group; turn(degrees: number): void} {
  const {at, along, into} = pivot;
  // whether it opens to the right of `along`, seen from above: the leaf fills its thickness on the other side of its hinges
  const opensRight = along[1] * into[0] - along[0] * into[1] > 0;
  const side = opensRight ? 1 : -1;
  const height = heights.head - heights.foot;
  const leafWidth = width - 2 * DOOR_LEAF.sideGap;
  const body = new THREE.Group();
  body.position.set(DOOR_LEAF.sideGap, heights.foot, (-side * DOOR_LEAF.thickness) / 2);
  const loft = look?.form === 'loft';
  body.add(
    ...(look
      ? dressed(LEAF_OF_FORM[look.form](leafWidth, height), doorMaterial(look), loft ? glass : frostedGlass)
      : dressed(glazedLeaf(leafWidth, height), whiteMaterial, glass)),
    loft
      ? solid(pullsGeometry(leafWidth, height), blackHandleMaterial)
      : solid(handlesGeometry(leafWidth, height), handleMaterial),
  );
  const group = new THREE.Group();
  // the plan's [x, y] is three's [x, −z]
  group.position.set(at[0], 0, -at[1]);
  group.add(body);
  const shutTurn = Math.atan2(along[1], along[0]);
  return {
    group,
    turn(degrees) {
      group.rotation.y = shutTurn - side * THREE.MathUtils.degToRad(degrees);
    },
  };
}

/** A sliding glass door: two framed panes one behind the other, the inner one running over the outer (the plan's two panes). */
function slidingDoor(
  doorway: Doorway,
  heights: {foot: number; head: number},
  glass: THREE.Material,
): {group: THREE.Group; slide(share: number): void} {
  const {a, b, outOfRoom} = doorway;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const paneWidth = length * DOOR_LEAF.paneShare;
  const height = heights.head - heights.foot;
  const along: Vector = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const outIsRight = along[1] * outOfRoom[0] - along[0] * outOfRoom[1] > 0;
  const outward = outIsRight ? 1 : -1;
  const wallMiddle = (doorway.faceBeyond - doorway.faceInRoom) / 2;
  const group = new THREE.Group();
  group.position.set(a[0], heights.foot, -a[1]);
  group.rotation.y = Math.atan2(along[1], along[0]);
  const pane = (from: number, outBy: number): THREE.Group => {
    const {paneFrame, paneDepth} = PART;
    const sash = new THREE.Group();
    const frame = framePieces(paneWidth, height, paneFrame, paneFrame, paneDepth);
    const panes = sheet(paneFrame, paneWidth - paneFrame, paneFrame, height - paneFrame);
    sash.add(...dressed({...frame, pane: panes}, whiteMaterial, glass));
    sash.position.set(from, 0, outward * outBy);
    return sash;
  };
  const running = pane(0, wallMiddle - PART.trackApart / 2);
  const standing = pane(length - paneWidth, wallMiddle + PART.trackApart / 2);
  group.add(running, standing);
  return {
    group,
    slide(share) {
      running.position.x = share * (length - paneWidth);
    },
  };
}

/** The edge of its room an opening is on: its length, metres. */
function edgeLengthOf(rooms: Room[], opening: PlacedOpening): number {
  const outline = rooms.find(room => room.id === opening.at.room)?.polygon;
  if (!outline?.length) return opening.at.s1;
  const start = outline[opening.at.edge % outline.length];
  const end = outline[(opening.at.edge + 1) % outline.length];
  return Math.hypot(end[0] - start[0], end[1] - start[1]);
}

/** Lets go of a door's own geometry; its materials are shared by every door. */
function disposeParts(parts: THREE.Object3D[]): void {
  for (const part of parts) {
    part.removeFromParent();
    part.traverse(each => {
      if (each instanceof THREE.Mesh) each.geometry.dispose();
    });
  }
}

/** The leaves of a home's doors. `now` is the clock, ms. */
export function doorLeaves(now: () => number = () => performance.now()): DoorLeaves {
  let around: DoorSurroundings | null = null;
  // how open each door is drawn outlives the walls being built again
  const motions = new Map<string, LeafMotion>();
  const built = new Map<string, BuiltDoor>();

  function doorwayOf(walls: DoorSurroundings, opening: PlacedOpening): Doorway {
    const outOfRoom = openingOut(walls.rooms, opening);
    return {
      a: opening.a,
      b: opening.b,
      outOfRoom,
      faceInRoom: walls.faceOf(opening, outOfRoom, false),
      faceBeyond: walls.faceOf(opening, outOfRoom, true),
    };
  }
  const hangOf = (walls: DoorSurroundings, opening: PlacedOpening, doorway: Doorway): DoorHang =>
    doorHang(opening, doorway, edgeLengthOf(walls.rooms, opening), leaf => walls.isClear(leaf, opening));

  function build(walls: DoorSurroundings, index: number): BuiltDoor | null {
    const opening = walls.openings[index];
    const kind = doorLeafKind(opening);
    if (!kind) return null;
    const doorway = doorwayOf(walls, opening);
    const heights = leafHeights(opening);
    // in the wall's plane a leaf hides with its facade, as a window's glass does; swung off it, it stays: the front door is the
    // one most homes have a sensor on, and half the views have its wall hidden
    const wall = walls.facadeOf(index) ?? walls.home;
    if (kind === 'sliding') {
      const door = slidingDoor(doorway, heights, walls.glass);
      wall.add(door.group);
      return {hang: null, parts: [door.group], set: door.slide};
    }
    const hang = hangOf(walls, opening, doorway);
    const width = Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1]);
    const hinges: Array<0 | 1> = kind === 'two' ? [0, 1] : [hang.hinge];
    const look = walls.lookOf(index);
    const leaves = hinges.map(hinge =>
      hungLeaf(leafPivot(doorway, hinge, hang.out), width / hinges.length, heights, look, walls.glass),
    );
    return {
      hang,
      parts: leaves.map(leaf => leaf.group),
      set(share) {
        const place = share > 0 ? walls.home : wall;
        for (const {group, turn} of leaves) {
          turn(share * hang.openDegrees);
          if (group.parent !== place) place.add(group);
        }
      },
    };
  }
  function drop(id: string): void {
    const door = built.get(id);
    if (!door) return;
    disposeParts(door.parts);
    built.delete(id);
    const pane = around?.stillPane(id);
    if (pane) pane.visible = true;
  }
  // every door the sensors tell of that has no leaf yet gets one, where it is drawn now
  function buildMissing(): void {
    if (!around) return;
    for (const [index, opening] of around.openings.entries()) {
      const motion = motions.get(opening.id);
      if (!motion || built.has(opening.id)) continue;
      const door = build(around, index);
      if (!door) continue;
      built.set(opening.id, door);
      door.set(leafShown(motion, now()));
      // the leaf carries the door's glass
      const pane = around.stillPane(opening.id);
      if (pane) pane.visible = false;
    }
  }
  return {
    rebuild(surroundings) {
      around = surroundings;
      built.clear();
      buildMissing();
    },
    setStates(states, still) {
      // a door with two sensors on it is open while either says so
      const openNow = new Map<string, boolean>();
      for (const {opening, open} of states) openNow.set(opening, open || !!openNow.get(opening));
      for (const id of [...motions.keys()]) {
        if (openNow.has(id)) continue;
        motions.delete(id);
        drop(id);
      }
      for (const [id, open] of openNow) {
        const motion = motions.get(id);
        const known = motion && !still ? sendLeaf(motion, open, now()) : leafAtRest(open);
        motions.set(id, known);
        built.get(id)?.set(leafShown(known, now()));
      }
      buildMissing();
    },
    refit() {
      if (!around) return;
      for (const opening of around.openings) {
        const door = built.get(opening.id);
        if (!door?.hang) continue;
        const hang = hangOf(around, opening, doorwayOf(around, opening));
        const {hinge, out, openDegrees} = door.hang;
        if (hang.hinge === hinge && hang.out === out && hang.openDegrees === openDegrees) continue;
        drop(opening.id);
      }
      buildMissing();
    },
    step() {
      let moving = false;
      for (const [id, motion] of motions) {
        if (motion.from === motion.to) continue;
        const at = now();
        built.get(id)?.set(leafShown(motion, at));
        // the frame that brings it there is drawn too
        if (!leafMoving(motion, at)) motions.set(id, {...motion, from: motion.to});
        moving = true;
      }
      return moving;
    },
  };
}
