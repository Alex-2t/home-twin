// What drives the garage doors of a floor (D-148): each is built with the walls, in its opening on the side it lifts into, and
// follows Home Assistant's garage door. The sections still in the wall's plane hide with its facade, as a window's glass does;
// the tracks, the opener and the sections lifted under the ceiling stay. The scene gives the walls round them, as to a door's
// leaf (leaf-driver.ts), and calls `step` each frame.
import {garageDoorSpot, buildGarageDoor} from './garage-door3d.ts';
import type {GarageDoor3d} from './garage-door3d.ts';
import {
  GARAGE_DOOR,
  frameSteps,
  garageDoorMoving,
  garageDoorShape,
  isGarageDoor,
  liftsOut,
  stepGarageDoor,
} from './garage-door.ts';
import type {GarageDoorMotion} from './garage-door.ts';
import type {GarageDoorState} from './devices.ts';
import {openingOut} from './geometry.ts';
import {OPENING} from './plan.ts';
import type {LeafSurroundings} from './leaf-driver.ts';
import type {Point, Vector} from './types.ts';
import type * as THREE from 'three';

/** The garage doors of one floor, as the scene drives them. */
export interface DrivenGarageDoors {
  /** The walls were built again, `ceiling` high (the doors' old meshes are gone with them); null: there is no home. */
  rebuild(around: LeafSurroundings | null, ceiling?: number | ((point: Point) => number)): void;
  /** What Home Assistant says now; `still`: each door is at once where it says. → whether a door has just begun to move. */
  setStates(states: GarageDoorState[], still: boolean): boolean;
  /** One frame, in steps as long as the time gone (a slow tablet's too): → whether any door is still on its way. */
  step(): boolean;
}

/** `onPart`: every part of a door as it is built, with its opening (what a tap on it does is the scene's). */
export function drivenGarageDoors(
  onPart: (part: THREE.Object3D, openingId: string) => void,
): DrivenGarageDoors {
  const doors = new Map<string, GarageDoor3d>();
  // how far each is drawn open outlives the walls being built again
  const motions = new Map<string, GarageDoorMotion>();
  let steppedAt = 0;
  const anyMoving = (): boolean => [...motions.values()].some(garageDoorMoving);

  return {
    rebuild(around, ceiling = 0) {
      doors.clear();
      around?.openings.forEach((opening, index) => {
        if (!isGarageDoor(opening)) return;
        const bottom = opening.bottom ?? OPENING.door.bottom;
        const top = opening.top ?? OPENING.door.top;
        const shape = garageDoorShape(
          bottom,
          top,
          typeof ceiling === 'function' ? ceiling(opening.a) : ceiling,
        );
        const outOfRoom = openingOut(around.rooms, opening);
        const into: Vector = liftsOut(opening) ? outOfRoom : [-outOfRoom[0], -outOfRoom[1]];
        const offset =
          around.faceOf(opening, outOfRoom, liftsOut(opening)) +
          GARAGE_DOOR.faceGap +
          GARAGE_DOOR.thickness / 2;
        const door = buildGarageDoor(garageDoorSpot(opening.a, opening.b, into, offset, shape));
        for (const group of [door.upright, door.away]) group.traverse(part => onPart(part, opening.id));
        (around.facadeOf(index) ?? around.home).add(door.upright);
        around.home.add(door.away);
        door.set(motions.get(opening.id)?.shown ?? 0);
        doors.set(opening.id, door);
      });
    },
    setStates(states, still) {
      const now = performance.now();
      const movedBefore = anyMoving();
      for (const [id, door] of doors) {
        const state = states.find(each => each.opening === id);
        const reported = Math.max(0, Math.min(1, state?.open ?? 0));
        const heading = state?.heading ?? 0;
        const motion = motions.get(id);
        // drawn for the first time, or with reduced motion: where HA says it is, at once
        if (!motion || still) {
          motions.set(id, {shown: reported, velocity: 0, reported, reportedAt: now, heading: 0});
          door.set(reported);
          continue;
        }
        if (motion.reported !== reported) motion.reportedAt = now;
        motion.reported = reported;
        motion.heading = heading;
      }
      const begins = anyMoving() && !movedBefore;
      if (begins) steppedAt = now;
      return begins;
    },
    step() {
      const now = performance.now();
      const steps = frameSteps(now - steppedAt);
      steppedAt = now;
      const stepsFrom = now - steps.reduce((sum, stepMs) => sum + stepMs, 0);
      let moving = false;
      for (const [id, motion] of motions) {
        const door = doors.get(id);
        if (!door || !garageDoorMoving(motion)) continue;
        let stillMoving = true;
        let at = stepsFrom;
        for (const stepMs of steps) {
          at += stepMs;
          stillMoving = stepGarageDoor(motion, at, stepMs);
          if (!stillMoving) break;
        }
        door.set(motion.shown);
        moving ||= stillMoving;
      }
      return moving;
    },
  };
}
