// What the leaves of the doors (door-leaf3d.ts) and the sashes of the windows (window-sash3d.ts) are both made of: boards and
// sheets of glass put together into a leaf, and the hinges it turns about.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {DOOR_LEAF} from './door-leaf.ts';
import type {Doorway, LeafPivot} from './door-leaf.ts';
import {shownLook} from './door-look.ts';
import {doorMaterial, grainAcross} from './door-material.ts';
import type {Vector} from './types.ts';

/** The white of a window's frame, a glazed or a sliding door's, and a leaf with no look of its own. */
export const whiteMaterial = doorMaterial(shownLook(null));
export const handleMaterial = new THREE.MeshStandardMaterial({
  color: 0x8d9298,
  roughness: 0.3,
  metalness: 0.8,
});

/** A leaf's pieces: those whose wood has its grain upright, those it runs along, and a pane of glass. */
export interface LeafPieces {
  upright: THREE.BufferGeometry[];
  across: THREE.BufferGeometry[];
  pane?: THREE.BufferGeometry;
}

/** A box from (x0, y0) to (x1, y1), `depth` thick about the leaf's middle. */
export function slab(x0: number, x1: number, y0: number, y1: number, depth: number): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(x1 - x0, y1 - y0, depth);
  box.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  return box;
}

/** A sheet of glass from (x0, y0) to (x1, y1), in the leaf's middle. */
export function sheet(x0: number, x1: number, y0: number, y1: number): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
  plane.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  return plane;
}

/** The frame of a glazed leaf or a sliding pane: its uprights, its head and its foot. */
export function framePieces(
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

/** The pieces as meshes in `material`, the glass in `glass`. */
export function dressed(pieces: LeafPieces, material: THREE.Material, glass: THREE.Material): THREE.Mesh[] {
  const meshes = [solid(mergeGeometries(pieces.upright), material)];
  if (pieces.across.length) {
    const rails = solid(mergeGeometries(pieces.across), material);
    grainAcross(rails, new THREE.Vector3(0, 0, 1));
    meshes.push(rails);
  }
  if (pieces.pane) meshes.push(solid(pieces.pane, glass, false));
  return meshes;
}

/** A mesh a tap goes through, to the room behind it, as it does through a window and a garage door. */
export function solid(geometry: THREE.BufferGeometry, material: THREE.Material, casts = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = casts;
  mesh.receiveShadow = casts;
  mesh.raycast = () => {};
  return mesh;
}

/** A leaf on its hinges: `body` holds its parts, x along the shut leaf from the hinges, y up from its foot, z across it. */
export interface HungBody {
  group: THREE.Group;
  body: THREE.Group;
  /** Which way along z the leaf opens. */
  side: 1 | -1;
  turn(degrees: number): void;
}

/** The hinges of a leaf whose foot is this high above the floor. */
export function onHinges(pivot: LeafPivot, foot: number): HungBody {
  const {at, along, into} = pivot;
  // whether it opens to the right of `along`, seen from above: the leaf fills its thickness on the other side of its hinges
  const opensRight = along[1] * into[0] - along[0] * into[1] > 0;
  const side = opensRight ? 1 : -1;
  const body = new THREE.Group();
  body.position.set(DOOR_LEAF.sideGap, foot, (-side * DOOR_LEAF.thickness) / 2);
  const group = new THREE.Group();
  // the plan's [x, y] is three's [x, −z]
  group.position.set(at[0], 0, -at[1]);
  group.add(body);
  const shutTurn = Math.atan2(along[1], along[0]);
  return {
    group,
    body,
    side,
    turn(degrees) {
      group.rotation.y = shutTurn - side * THREE.MathUtils.degToRad(degrees);
    },
  };
}

/** A group lying along an opening: x from its end a to its end b, y up from `foot`, z across the wall. */
export interface AlongOpening {
  group: THREE.Group;
  length: number;
  /** Which way along z is out of the opening's room. */
  outward: 1 | -1;
}

/** The group a sliding door's panes and a window's fixed frame lie in. */
export function alongOpening({a, b, outOfRoom}: Doorway, foot: number): AlongOpening {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along: Vector = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const outIsRight = along[1] * outOfRoom[0] - along[0] * outOfRoom[1] > 0;
  const group = new THREE.Group();
  // the plan's [x, y] is three's [x, −z]
  group.position.set(a[0], foot, -a[1]);
  group.rotation.y = Math.atan2(along[1], along[0]);
  return {group, length, outward: outIsRight ? 1 : -1};
}
