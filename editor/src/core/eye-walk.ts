// The eye of the home seen at eye level (eye-level.ts), where it is and how it moves: looking round, walking by the keys,
// walking a way to a spot tapped, going up and down a staircase. Pure motion: it is told the time and says whether it is
// still moving; what is in its way comes from the floor (walk-map.ts).
import {stepOnFloor} from './walk-map.ts';
import type {WalkMap} from './walk-map.ts';
import type {ClimbPoint} from './stairs.ts';
import type {Point, Vector} from './types.ts';

/** Where the eye is on the plan, how high the floor under it is (over the floor shown), and which way it looks, radians. */
export interface Eye {
  p: Point;
  z: number;
  /** From the plan's x axis towards its y. */
  yaw: number;
  /** Up is positive. */
  pitch: number;
}

/** What the keys or the joystick ask for, each −1 to 1: ahead, to the right, turning to the right; fast: to hurry. */
export interface WalkKeys {
  ahead: number;
  right: number;
  turn: number;
  fast: boolean;
}

/** No key held. */
export const NO_KEYS: Readonly<WalkKeys> = {ahead: 0, right: 0, turn: 0, fast: false};

/** How fast one goes by the keys now: shares of a walking pace, and of the pace of turning. */
type Pace = Omit<WalkKeys, 'fast'>;

/** How a way is walked. */
export interface WayOptions {
  /** Looks where it goes; else the view is turned only by hand. */
  turning?: boolean;
  /** Which way it looks at the end, radians. */
  endYaw?: number;
  /** Called once it is there; not when the way is left before its end. */
  onEnd?: () => void;
  /** Cannot be left half way (a staircase). */
  whole?: boolean;
  /** Does not slow down at the end: another way begins there. */
  leadsOn?: boolean;
  /** Begins at a walking pace: another way led there. */
  ledTo?: boolean;
}

/** How high the eyes are over the floor, metres. */
export const EYE_HEIGHT_METRES = 1.6;
/** Looking a little down, as one does in a room, radians. */
export const LEVEL_PITCH = (-6 * Math.PI) / 180;

const MOST_PITCH = (80 * Math.PI) / 180;
const KEY_SPEED_M_S = 2;
// Hurrying, so many times faster: through a large home in seconds.
const FAST_TIMES = 1.9;
const KEY_TURN_RAD_S = 1.7;
// How fast the walk and the look come to what is asked for: most of the way in a tenth of a second.
const START_STOP_PER_S = 12;
const LOOK_PER_S = 22;
// A walk to a spot: at this pace, but never longer than this, and a step to the next spot is not a jump.
const WAY_SPEED_M_S = 2.4;
const LONGEST_WAY_S = 3.4;
const SHORTEST_WAY_S = 0.55;
// A staircase takes its time.
const CLIMB_SPEED_M_S = 1.9;
// Corners of a way are rounded over this much of it either side, metres.
const ROUNDING_METRES = 0.35;
// While walking, one looks to where the way is this much further on, and turns to it so fast.
const LOOK_AHEAD_METRES = 0.9;
const TURN_TO_WAY_PER_S = 4;
// The wheel and the pinch push ahead or back by steps, which are walked this fast.
const PUSH_PER_S = 9;
const STILL = 1e-4;

/** An angle brought to −π…π. */
export const halfTurn = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** A way being walked: its points with how far along each is, how long it is, and when it began. */
interface Way {
  points: ClimbPoint[];
  at: number[];
  length: number;
  duration: number;
  elapsed: number;
  options: WayOptions;
}

/** How far along a way one is after a share of its time: speeding up at its beginning, slowing down at its end. */
function eased(share: number, {leadsOn = false, ledTo = false}: WayOptions): number {
  if (leadsOn && ledTo) return share;
  if (leadsOn) return speedingUp(share);
  if (ledTo) return 1 - speedingUp(1 - share);
  return share < 0.5 ? 2 * share * share : 1 - (2 - 2 * share) * (1 - share);
}

// This share of a way's time goes to reaching the pace, or to stopping, when the way has only one of them.
const PACE_SHARE = 0.4;

function speedingUp(share: number): number {
  const whole = 1 - PACE_SHARE / 2;
  if (share < PACE_SHARE) return share ** 2 / (2 * PACE_SHARE) / whole;
  return (share - PACE_SHARE / 2) / whole;
}

export class EyeWalk {
  // set by the constructor; only declared here, so the class gets no fields of its own
  declare eye: Eye;
  declare private floor: () => WalkMap | null;
  declare private reducedMotion: () => boolean;
  declare private keys: WalkKeys;
  declare private velocity: Pace;
  declare private asked: {yaw: number; pitch: number};
  declare private pushed: number;
  declare private way: Way | null;

  constructor(floor: () => WalkMap | null, reducedMotion: () => boolean) {
    this.floor = floor;
    this.reducedMotion = reducedMotion;
    this.eye = {p: [0, 0], z: 0, yaw: 0, pitch: LEVEL_PITCH};
    this.keys = NO_KEYS;
    this.velocity = {ahead: 0, right: 0, turn: 0};
    this.asked = {yaw: 0, pitch: LEVEL_PITCH};
    this.pushed = 0;
    this.way = null;
  }

  /** Puts the eye somewhere at once: whatever it was doing is over. */
  place(eye: Eye): void {
    this.eye = {...eye, p: [...eye.p]};
    this.asked = {yaw: eye.yaw, pitch: eye.pitch};
    this.stop();
  }

  /** Stops where it is. */
  stop(): void {
    this.keys = NO_KEYS;
    this.velocity = {ahead: 0, right: 0, turn: 0};
    this.pushed = 0;
    this.way = null;
  }

  /**
   * Heights are now counted from a floor `up` metres higher (another floor of the home is shown): the eye stays where it is,
   * and so does the way it walks.
   */
  countFrom(up: number): void {
    this.eye.z -= up;
    if (this.way) for (const point of this.way.points) point.z -= up;
  }

  /** Whether it is on a way that cannot be left (a staircase). */
  climbing(): boolean {
    return this.way?.options.whole === true;
  }

  /** Whether it is walking a way. */
  onWay(): boolean {
    return this.way !== null;
  }

  /** Looks round by a drag: right and up, radians. The way walked meanwhile goes on, but no longer turns the view. */
  look(right: number, up: number): void {
    this.asked.yaw -= right;
    this.asked.pitch = Math.max(-MOST_PITCH, Math.min(MOST_PITCH, this.asked.pitch + up));
    if (this.way) this.way.options = {...this.way.options, turning: false, endYaw: undefined};
  }

  /** The keys held now. */
  hold(keys: WalkKeys): void {
    this.keys = keys;
    const walks = keys.ahead !== 0 || keys.right !== 0;
    if (walks && !this.climbing()) this.way = null;
  }

  /** A step ahead (back: negative), metres: the wheel, a pinch. */
  push(metres: number): void {
    if (this.climbing()) return;
    this.way = null;
    this.pushed += metres;
  }

  /** Walks a way over the floor it is on. */
  walk(points: Point[], options: WayOptions = {}): void {
    this.follow(
      points.map(p => ({p, z: this.eye.z})),
      options,
      WAY_SPEED_M_S,
    );
  }

  /** Looks this way (radians) at the end of the way it is walking, unless a hand has turned the view meanwhile. */
  endLooking(yaw: number): void {
    if (this.way?.options.turning) this.way.options.endYaw = yaw;
  }

  /** Goes up or down a staircase (stairs.ts stairClimb), to its end; ledTo: walked up to it just now. */
  climb(points: ClimbPoint[], onEnd: () => void, ledTo = false): void {
    this.follow(points, {turning: true, whole: true, ledTo, onEnd}, CLIMB_SPEED_M_S);
  }

  private follow(points: ClimbPoint[], options: WayOptions, speed: number): void {
    this.stop();
    const last = points[points.length - 1];
    if (!last) return;
    const from: ClimbPoint = {p: [...this.eye.p], z: this.eye.z};
    const all = [from, ...points.map(point => ({...point}))];
    const at = [0];
    for (let i = 1; i < all.length; i++) at.push(at[i - 1] + apart(all[i - 1], all[i]));
    const length = at[at.length - 1];
    if (length < 0.02 || this.reducedMotion()) {
      this.eye.p = [...last.p];
      this.eye.z = last.z;
      if (options.turning && options.endYaw === undefined && all.length > 1) {
        const before = all[all.length - 2];
        this.turnTo(Math.atan2(last.p[1] - before.p[1], last.p[0] - before.p[0]));
      }
      if (options.endYaw !== undefined) this.turnTo(options.endYaw);
      this.eye.yaw = this.asked.yaw;
      options.onEnd?.();
      return;
    }
    const longest = options.whole ? Infinity : LONGEST_WAY_S;
    const duration = Math.min(longest, Math.max(SHORTEST_WAY_S, length / speed));
    this.way = {points: all, at, length, duration, elapsed: 0, options};
  }

  /** The turn asked for, the short way round from where one looks. */
  private turnTo(yaw: number): void {
    this.asked.yaw = this.eye.yaw + halfTurn(yaw - this.eye.yaw);
  }

  /** One frame, `seconds` long; true: it moved, or is about to. */
  step(seconds: number): boolean {
    // a page asleep for a while: no leap through the home
    const dt = Math.min(0.1, seconds);
    const before = {...this.eye, p: [...this.eye.p]};
    if (this.way) this.stepWay(this.way, dt);
    this.stepKeys(dt);
    this.stepLook(dt);
    const {p, z, yaw, pitch} = this.eye;
    const moved =
      Math.hypot(p[0] - before.p[0], p[1] - before.p[1]) + Math.abs(z - before.z) > 0 ||
      yaw !== before.yaw ||
      pitch !== before.pitch;
    return moved || this.way !== null || this.busy();
  }

  private busy(): boolean {
    const {ahead, right, turn} = this.velocity;
    return Math.abs(ahead) + Math.abs(right) + Math.abs(turn) > 0 || Math.abs(this.pushed) > 0;
  }

  private stepWay(way: Way, dt: number): void {
    way.elapsed += dt;
    const share = Math.min(1, way.elapsed / way.duration);
    const along = eased(share, way.options) * way.length;
    const here = roundedPlace(way, along);
    this.eye.p = here.p;
    this.eye.z = here.z;
    const {turning, endYaw, onEnd} = way.options;
    const nearEnd = way.length - along < LOOK_AHEAD_METRES;
    let facing: number | null = null;
    if (endYaw !== undefined && (nearEnd || !turning)) facing = endYaw;
    else if (turning && !nearEnd) {
      const next = placeAlong(way, along + LOOK_AHEAD_METRES);
      const heading: Vector = [next.p[0] - here.p[0], next.p[1] - here.p[1]];
      // right over the turn of a spiral there may be no way ahead to speak of
      if (Math.hypot(heading[0], heading[1]) > 0.05) facing = Math.atan2(heading[1], heading[0]);
    }
    if (facing !== null) {
      const catchUp = 1 - Math.exp(-dt * TURN_TO_WAY_PER_S);
      this.asked.yaw += halfTurn(facing - this.asked.yaw) * catchUp;
      this.asked.pitch += (LEVEL_PITCH - this.asked.pitch) * catchUp;
    }
    if (share < 1) return;
    this.way = null;
    if (endYaw !== undefined) this.turnTo(endYaw);
    onEnd?.();
  }

  private stepKeys(dt: number): void {
    const settle = 1 - Math.exp(-dt * START_STOP_PER_S);
    const {velocity} = this;
    const asked = paceOf(this.keys);
    for (const key of ['ahead', 'right', 'turn'] as const) {
      velocity[key] += (asked[key] - velocity[key]) * settle;
      if (asked[key] === 0 && Math.abs(velocity[key]) < 0.02) velocity[key] = 0;
    }
    if (velocity.turn) this.asked.yaw -= velocity.turn * KEY_TURN_RAD_S * dt;
    // the wheel's steps: walked most of the way at once, the rest slower
    let pushedNow = this.pushed * (1 - Math.exp(-dt * PUSH_PER_S));
    if (Math.abs(this.pushed) < 0.01) pushedNow = this.pushed;
    this.pushed -= pushedNow;
    if (this.climbing()) return;
    const ahead = velocity.ahead * KEY_SPEED_M_S * dt + pushedNow;
    const right = velocity.right * KEY_SPEED_M_S * dt;
    if (!ahead && !right) return;
    const floor = this.floor();
    if (!floor) return;
    const {yaw, p} = this.eye;
    const move: Vector = [
      Math.cos(yaw) * ahead + Math.sin(yaw) * right,
      Math.sin(yaw) * ahead - Math.cos(yaw) * right,
    ];
    const to = stepOnFloor(floor, p, move);
    // against a wall: the wheel's push is spent, or it would go on by itself once one turns away
    if (to === p) this.pushed = 0;
    this.eye.p = [...to];
  }

  private stepLook(dt: number): void {
    const settle = this.reducedMotion() ? 1 : 1 - Math.exp(-dt * LOOK_PER_S);
    for (const key of ['yaw', 'pitch'] as const) {
      const left = this.asked[key] - this.eye[key];
      this.eye[key] = Math.abs(left) < STILL ? this.asked[key] : this.eye[key] + left * settle;
    }
  }
}

/** Limit diagonal keys to one walking pace, keeping the slower speeds of a partly tilted joystick. */
function paceOf({ahead, right, turn, fast}: WalkKeys): Pace {
  const both = Math.max(1, Math.hypot(ahead, right));
  const times = (fast ? FAST_TIMES : 1) / both;
  return {ahead: ahead * times, right: right * times, turn};
}

/** How far two points of a way are apart, metres. */
const apart = (a: ClimbPoint, b: ClimbPoint): number =>
  Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.z - a.z);

/** The place so far along a way, metres. */
function placeAlong(way: Pick<Way, 'points' | 'at' | 'length'>, along: number): ClimbPoint {
  const {points, at} = way;
  if (along <= 0) return points[0];
  if (along >= way.length) return points[points.length - 1];
  let next = 1;
  while (at[next] < along) next++;
  const before = points[next - 1];
  const after = points[next];
  const share = (along - at[next - 1]) / (at[next] - at[next - 1]);
  return {
    p: [before.p[0] + (after.p[0] - before.p[0]) * share, before.p[1] + (after.p[1] - before.p[1]) * share],
    z: before.z + (after.z - before.z) * share,
  };
}

/** The same, the way's corners rounded: the middle of the stretch either side of it, shorter towards the way's ends. */
function roundedPlace(way: Way, along: number): ClimbPoint {
  const reach = Math.min(ROUNDING_METRES, along, way.length - along);
  const SAMPLES = 4;
  const sum = {x: 0, y: 0, z: 0};
  for (let i = -SAMPLES; i <= SAMPLES; i++) {
    const place = placeAlong(way, along + (reach * i) / SAMPLES);
    sum.x += place.p[0];
    sum.y += place.p[1];
    sum.z += place.z;
  }
  const count = 2 * SAMPLES + 1;
  return {p: [sum.x / count, sum.y / count], z: sum.z / count};
}
