// Garage doors (D-148). A door of the plan marked `garage` is a sectional garage door, the usual kind: shut, its sections stand
// behind the opening on the side it lifts into; opening, they run up the side tracks, round the bend above the opening and lie
// under the ceiling, as a real one does. Home Assistant's garage door (a cover of class garage, or a garage door's contact
// sensor) opens it in 3D. This file holds the door's shape across its wall, where each section is for how far the door is
// open, and how the drawn door follows the state HA reports; garage-door3d.ts builds the meshes, and the plan draws the same
// shape from above (draw.ts).
import {swingOf} from './plan.ts';
import type {Opening} from './types.ts';

/** The sizes of a sectional garage door and its tracks, metres. */
export const GARAGE_DOOR = {
  /** A usual section's height: a door of 2.1 m has four. */
  sectionHeight: 0.53,
  fewestSections: 3,
  mostSections: 7,
  /** The sections' thickness (insulated steel panels). */
  thickness: 0.042,
  /** How far the door reaches past the opening at either side. */
  sideOverlap: 0.04,
  /** Between the wall's face and the back of the shut door. */
  faceGap: 0.02,
  /** The tracks' bend above the opening: a usual radius, and the least one a low ceiling still gets. */
  bendRadius: 0.38,
  leastBendRadius: 0.06,
  /** Room left between the level tracks and the ceiling: the opener hangs there (garage-door3d.ts). */
  ceilingGap: 0.14,
  /** How far the level tracks run on past the open door's end. */
  trackRunOn: 0.12,
  /** A new garage door's width: a one-car door. */
  width: 2.5,
  /** The narrowest wall stretch that is offered a garage door. */
  leastWidth: 1.8,
  /** From shut to open, or back, as a usual opener does it: about 15 cm a second over 2.1 m. */
  travelMs: 14000,
};

/** A door of the plan that is a garage door. */
export const isGarageDoor = (opening: Pick<Opening, 'kind' | 'garage'>): boolean =>
  opening.kind === 'door' && opening.garage === true;

/** Whether a garage door lifts out of its opening's room (into the room or the outside beyond the wall): its swing's side. */
export const liftsOut = (opening: Pick<Opening, 'swing'>): boolean => swingOf(opening).out;

/** "Rotate" on a garage door: it lifts into the other side of its wall (a hinge side means nothing to it). */
export function turnGarageDoor(opening: Opening): void {
  const SWING_INTO_ROOM = 0;
  const SWING_OUT_OF_ROOM = 3;
  opening.swing = liftsOut(opening) ? SWING_INTO_ROOM : SWING_OUT_OF_ROOM;
}

/** A garage door's shape across its wall: the opening's foot and head, the tracks' bend, how many sections. */
export interface GarageDoorShape {
  bottom: number;
  top: number;
  bendRadius: number;
  sections: number;
}

/** A point of the tracks' path: `into` metres from the shut door's plane into the side it lifts into, `y` above the floor. */
export interface TrackPoint {
  into: number;
  y: number;
}

/**
 * Where a section is: its middle, its tilt from upright toward the side it lifts into (0 upright, π/2 lying flat), and how long
 * it is drawn from its lower joint to its upper one (a little less than its height on the bend, so the joints meet).
 */
export interface SectionPose {
  into: number;
  y: number;
  tilt: number;
  length: number;
}

const LOWEST_DOOR_METRES = 0.3;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
const clampShare = (value: number): number => clamp(value, 0, 1);

/** The shape of a garage door in an opening from `bottom` to `top` under a ceiling at `ceiling`, metres. */
export function garageDoorShape(bottom: number, top: number, ceiling: number): GarageDoorShape {
  const height = Math.max(LOWEST_DOOR_METRES, top - bottom);
  const sections = clamp(
    Math.round(height / GARAGE_DOOR.sectionHeight),
    GARAGE_DOOR.fewestSections,
    GARAGE_DOOR.mostSections,
  );
  // a low ceiling bends the tracks tighter; a door up to the ceiling keeps the least bend (the ceiling is not drawn in 3D)
  const headroom = ceiling - GARAGE_DOOR.ceilingGap - (bottom + height);
  const bendRadius = clamp(headroom, GARAGE_DOOR.leastBendRadius, GARAGE_DOOR.bendRadius);
  return {bottom, top: bottom + height, bendRadius, sections};
}

/** The quarter circle of the bend: its length along the tracks. */
const bendLength = (shape: GarageDoorShape): number => (Math.PI / 2) * shape.bendRadius;

/** The point `along` metres along the tracks from the opening's foot: up the opening, round the bend, then level. */
export function trackPoint(shape: GarageDoorShape, along: number): TrackPoint {
  const rise = shape.top - shape.bottom;
  const radius = shape.bendRadius;
  if (along <= rise) return {into: 0, y: shape.bottom + along};
  if (along <= rise + bendLength(shape)) {
    const angle = (along - rise) / radius;
    return {into: radius - radius * Math.cos(angle), y: shape.top + radius * Math.sin(angle)};
  }
  return {into: radius + (along - rise - bendLength(shape)), y: shape.top + radius};
}

/**
 * Where each section is (the lowest first) with the door `open` (0 shut, 1 open). Opening, the door's foot runs up to the
 * opening's head, so the whole door slides `open` times its height along the tracks; each section lies across the stretch of
 * track it covers, from the roller at its lower joint to the one at its upper joint, so the door is a chain with no gap and
 * the open door's foot is at the opening's head.
 */
export function sectionPoses(shape: GarageDoorShape, open: number): SectionPose[] {
  const rise = shape.top - shape.bottom;
  const sectionLength = rise / shape.sections;
  const lift = clampShare(open) * rise;
  const poses: SectionPose[] = [];
  for (let index = 0; index < shape.sections; index++) {
    const lower = trackPoint(shape, lift + index * sectionLength);
    const upper = trackPoint(shape, lift + (index + 1) * sectionLength);
    poses.push({
      into: (lower.into + upper.into) / 2,
      y: (lower.y + upper.y) / 2,
      tilt: Math.atan2(upper.into - lower.into, upper.y - lower.y),
      length: Math.hypot(upper.into - lower.into, upper.y - lower.y),
    });
  }
  return poses;
}

/** How far into the side it lifts into the open door reaches: the end of its top section. */
export const openReach = (shape: GarageDoorShape): number =>
  trackPoint(shape, 2 * (shape.top - shape.bottom)).into;

/** Where the level tracks end, past the open door. */
export const trackReach = (shape: GarageDoorShape): number => openReach(shape) + GARAGE_DOOR.trackRunOn;

// ---------- the drawn door follows HA ----------
// As the curtains do (D-122): the drawn door travels toward the state HA reports at its opener's pace (GARAGE_DOOR.travelMs),
// speeding up and slowing down over RAMP_MS. While HA says it is opening or closing, the door carries on past the last
// position reported, at most LEAD_MS of travel ahead of it, so it glides between reports instead of stopping at each one.
const RAMP_MS = 600;
const LEAD_MS = 1500;
/** The longest step of a door's or a curtain's travel worked out at once: a longer frame is cut into steps of this (frameSteps). */
export const LONGEST_FRAME_MS = 100;
/** The most time one frame catches up: after a longer one (the page was in the background) the door goes on from where it was drawn. */
export const CATCH_UP_MS = 1000;
/** Closer than this to where it goes, the door is there. */
const ARRIVED_SHARE = 0.0005;

/** A garage door on its way: how open it is drawn now, how fast and which way it moves, and what HA last said. */
export interface GarageDoorMotion {
  shown: number;
  /** Open per millisecond; positive while opening. */
  velocity: number;
  reported: number;
  reportedAt: number;
  /** HA says the opener runs: 1 opening, -1 closing, 0 not. */
  heading: -1 | 0 | 1;
}

/** Whether the drawn door still has somewhere to go. */
export const garageDoorMoving = (motion: GarageDoorMotion): boolean =>
  motion.heading !== 0 || motion.velocity !== 0 || Math.abs(motion.reported - motion.shown) > ARRIVED_SHARE;

/** One frame of a door's travel, `frameMs` after the last one, at time `now`: → whether it is still moving. */
export function stepGarageDoor(motion: GarageDoorMotion, now: number, frameMs: number): boolean {
  const topSpeed = 1 / GARAGE_DOOR.travelMs;
  const acceleration = topSpeed / RAMP_MS;
  const sinceReportMs = Math.min(LEAD_MS, Math.max(0, now - motion.reportedAt));
  const goal = motion.heading
    ? clampShare(motion.reported + motion.heading * topSpeed * sinceReportMs)
    : motion.reported;
  const remaining = goal - motion.shown;
  // as fast as it can go while still able to stop at the goal
  const wanted = Math.sign(remaining) * Math.min(topSpeed, Math.sqrt(2 * acceleration * Math.abs(remaining)));
  const change = clamp(wanted - motion.velocity, -acceleration * frameMs, acceleration * frameMs);
  motion.velocity += change;
  const next = motion.shown + motion.velocity * frameMs;
  const overshot = Math.sign(goal - next) !== Math.sign(remaining);
  motion.shown = overshot ? goal : next;
  if (overshot) motion.velocity = 0;
  const arrived = !motion.heading && Math.abs(goal - motion.shown) < ARRIVED_SHARE && motion.velocity === 0;
  if (arrived) motion.shown = goal;
  return !arrived;
}

/**
 * The time since the last frame, cut into steps of LONGEST_FRAME_MS at most, CATCH_UP_MS of it in all: a wall tablet drawing
 * under ten frames a second moves a garage door or a curtain as far in a frame as the time gone, so it keeps up with the real
 * one (each of its frames used to move it as a frame of 100 ms does, and it fell behind). → each step's length, in order.
 */
export function frameSteps(sinceLastFrameMs: number): number[] {
  const total = clamp(sinceLastFrameMs, 0, CATCH_UP_MS);
  const steps: number[] = [];
  for (let done = 0; done < total; done += LONGEST_FRAME_MS)
    steps.push(Math.min(LONGEST_FRAME_MS, total - done));
  return steps;
}
