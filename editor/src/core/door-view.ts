// Where the 3D looks at a door from when the door is selected on the plan (the owner, 2026-12-22): close, from the side that
// shows it. The angles are listed here, the best worth first; the scene says how much of the door each one sees (scene.ts
// lookAtOpening), since the walls, the hidden facades and the furniture are its own.
import * as THREE from 'three';
import type {Vector} from './types.ts';

/** An angle to look at a door from: the camera's own (round the vertical, and down from it) and what it is worth. */
export interface DoorAngle {
  theta: number;
  phi: number;
  /** Which side of the door the camera is on: out of the opening's room, or in it. */
  out: boolean;
  /** How far round from square to the door, radians. */
  turn: number;
  /** 0–1: how large and how well it shows the door when nothing is in the way. */
  worth: number;
}

/** Round from square to the door, degrees, and how good a door looks so: a little aside its depth and an open leaf show. */
const TURNS: ReadonlyArray<{degrees: number; look: number}> = [
  {degrees: 0, look: 0.93},
  {degrees: 25, look: 1},
  {degrees: -25, look: 1},
  {degrees: 48, look: 0.8},
  {degrees: -48, look: 0.8},
];
/** Down from the vertical, degrees: low shows the door at its full height, steep sees it over a near wall. */
const TILTS = [62, 52, 42, 32];
/** What a half turn round the home takes off: of two sides as good, the one nearer the view there is now. */
const HALF_TURN_COST = 0.15;

/** The angles to look at a door from, the best first; `outOfRoom`: the way out of its room; `now`: the camera's theta. */
export function doorAngles(outOfRoom: Vector, now: number): DoorAngle[] {
  const angles: DoorAngle[] = [];
  for (const out of [true, false]) {
    const [x, y] = out ? outOfRoom : [-outOfRoom[0], -outOfRoom[1]];
    // the plan's [x, y] is three's [x, −z], where theta is counted from z
    const square = Math.atan2(x, -y);
    for (const {degrees, look} of TURNS)
      for (const tilt of TILTS) {
        const turn = THREE.MathUtils.degToRad(degrees);
        const theta = square + turn;
        const phi = THREE.MathUtils.degToRad(tilt);
        const round = Math.abs(Math.atan2(Math.sin(theta - now), Math.cos(theta - now)));
        const worth = look * Math.sin(phi) * (1 - (HALF_TURN_COST * round) / Math.PI);
        angles.push({theta, phi, out, turn, worth});
      }
  }
  return angles.sort((a, b) => b.worth - a.worth);
}

/** The best of `angles` (sorted by worth), by `seen`: the share of the door an angle sees, 0–1. It is asked only while it matters. */
export function bestDoorAngle(angles: DoorAngle[], seen: (angle: DoorAngle) => number): DoorAngle {
  let best = angles[0];
  let bestScore = -1;
  for (const angle of angles) {
    if (angle.worth <= bestScore) break;
    const score = angle.worth * seen(angle);
    if (score > bestScore) {
      best = angle;
      bestScore = score;
    }
  }
  return best;
}

/** What is left round the door in the frame, metres on each side: enough to tell where in the home it is. */
const ROUND_DOOR = {across: 0.9, along: 0.5};
/** How far under the middle of the frame the door's middle is, metres: the 3D window's buttons lie over its top. */
export const DOOR_BELOW_MIDDLE = 0.18;

/** The half sizes of the frame a door of this size is shown in. */
export function doorFrame(
  width: number,
  height: number,
  {turn, phi}: Pick<DoorAngle, 'turn' | 'phi'>,
): [number, number] {
  const across = (width / 2) * Math.cos(turn);
  const up = (height / 2) * Math.sin(phi) + (width / 2) * Math.abs(Math.sin(turn)) * Math.cos(phi);
  return [across + ROUND_DOOR.across, up + ROUND_DOOR.along];
}
