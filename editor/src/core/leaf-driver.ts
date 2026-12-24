// What drives the leaves of the doors (D-149, door-leaf3d.ts) and the sashes of the windows (D-152, window-sash3d.ts): each
// opening with a sensor on it gets its leaf when the walls are built, and the leaf follows the sensor. The scene gives the walls
// and the furniture round them (LeafSurroundings) and calls `step` each frame.
import * as THREE from 'three';
import {leafAtRest, leafMoving, leafShown, sendLeaf} from './door-leaf.ts';
import type {DoorLeafState, Doorway, LeafMotion} from './door-leaf.ts';
import type {ShownDoorLook} from './door-look.ts';
import {openingOut} from './geometry.ts';
import type {Outline, PlacedOpening, Room, Vector} from './types.ts';

/** What the scene knows round the leaves: the plan's rooms and openings as built, the walls' faces, what stands in the way. */
export interface LeafSurroundings {
  rooms: Room[];
  openings: PlacedOpening[];
  /** The home's model, and the group of the facade an opening is on (none: a wall inside the home), which the view hides. */
  home: THREE.Object3D;
  facadeOf(openingIndex: number): THREE.Object3D | undefined;
  /** How an opening looks as a door; null: a window or a glazed door, white both. */
  lookOf(openingIndex: number): ShownDoorLook | null;
  /** How far the wall's face is from the line of an opening, toward `into`. */
  faceOf(opening: PlacedOpening, outOfRoom: Vector, out: boolean): number;
  /** Whether a leaf may stand at this outline (as seen from above) in this opening: no wall and no furniture there. */
  isClear(leaf: Outline, opening: PlacedOpening): boolean;
  /** The still pane of a window or a glazed door, drawn across its opening when it has no leaf. */
  stillPane(openingId: string): THREE.Object3D | undefined;
  glass: THREE.Material;
}

/** An opening's leaf (or its leaves) as built. */
export interface BuiltLeaf {
  /** How it hangs, as a key (LeafMaker.hangs). */
  hangs: string | null;
  parts: THREE.Object3D[];
  /** `share` open: 0 shut, 1 as far as it opens. */
  set(share: number): void;
}

/** What makes the leaves of one kind of opening. */
export interface LeafMaker {
  /** The leaf of an opening; null: an opening of another kind. */
  build(around: LeafSurroundings, openingIndex: number): BuiltLeaf | null;
  /** How the leaf hangs now, with the furniture where it is; null: nothing can be in its way. Another answer than it was built
   * with: it is built again. */
  hangs(around: LeafSurroundings, openingIndex: number): string | null;
}

/** The leaves of the home, as the scene drives them. */
export interface DrivenLeaves {
  /** The walls were built again (their old meshes, the leaves' too, are gone); null: there is no home. */
  rebuild(around: LeafSurroundings | null): void;
  /** What the sensors say now; `still`: each leaf is at once where its sensor says. */
  setStates(states: DoorLeafState[], still: boolean): void;
  /** The furniture moved: the leaves it is in the way of open as far as they can now. */
  refit(): void;
  /** One frame: → whether any leaf is on its way. */
  step(): boolean;
}

/** An opening as its leaf sees it. */
export function doorwayOf(around: LeafSurroundings, opening: PlacedOpening): Doorway {
  const outOfRoom = openingOut(around.rooms, opening);
  return {
    a: opening.a,
    b: opening.b,
    outOfRoom,
    faceInRoom: around.faceOf(opening, outOfRoom, false),
    faceBeyond: around.faceOf(opening, outOfRoom, true),
  };
}

/** The edge of its room an opening is on: its length, metres. */
export function edgeLengthOf(rooms: Room[], opening: PlacedOpening): number {
  const outline = rooms.find(room => room.id === opening.at.room)?.polygon;
  if (!outline?.length) return opening.at.s1;
  const start = outline[opening.at.edge % outline.length];
  const end = outline[(opening.at.edge + 1) % outline.length];
  return Math.hypot(end[0] - start[0], end[1] - start[1]);
}

/** Lets go of a leaf's own geometry; its materials are shared by every leaf. */
function disposeParts(parts: THREE.Object3D[]): void {
  for (const part of parts) {
    part.removeFromParent();
    part.traverse(each => {
      if (each instanceof THREE.Mesh) each.geometry.dispose();
    });
  }
}

/** The leaves `maker` makes, following their sensors. `now` is the clock, ms. */
export function drivenLeaves(maker: LeafMaker, now: () => number = () => performance.now()): DrivenLeaves {
  let around: LeafSurroundings | null = null;
  // how open each leaf is drawn outlives the walls being built again
  const motions = new Map<string, LeafMotion>();
  const built = new Map<string, BuiltLeaf>();

  function drop(id: string): void {
    const leaf = built.get(id);
    if (!leaf) return;
    disposeParts(leaf.parts);
    built.delete(id);
    const pane = around?.stillPane(id);
    if (pane) pane.visible = true;
  }
  // every opening the sensors tell of that has no leaf yet gets one, where it is drawn now
  function buildMissing(): void {
    if (!around) return;
    for (const [index, opening] of around.openings.entries()) {
      const motion = motions.get(opening.id);
      if (!motion || built.has(opening.id)) continue;
      const leaf = maker.build(around, index);
      if (!leaf) continue;
      built.set(opening.id, leaf);
      leaf.set(leafShown(motion, now()));
      // the leaf carries the opening's glass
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
      // an opening with two sensors on it is open while either says so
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
      for (const [index, opening] of around.openings.entries()) {
        const leaf = built.get(opening.id);
        if (!leaf || maker.hangs(around, index) === leaf.hangs) continue;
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
