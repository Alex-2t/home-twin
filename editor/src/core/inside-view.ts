// The home from inside it, at eye level (Preview's and the dashboard card's "Step inside"): coming down into a room, looking
// round, walking to where one taps or by the keys, up and down the stairs, and back to the view from above. The eye's motion
// is eye-walk.ts's, where it can go is walk-map.ts's, the camera and what it needs drawn eye-level.ts's; this puts them
// together. scene.ts gives it the home and draws with its camera; look.ts has its buttons and listens to it.
import * as THREE from 'three';
import {isStairs} from './catalog.ts';
import {EyeInput} from './eye-input.ts';
import {EyeLevel} from './eye-level.ts';
import {EYE_HEIGHT_METRES, EyeWalk, LEVEL_PITCH, NO_KEYS} from './eye-walk.ts';
import {STOREY_SLAB, pointIn} from './geometry.ts';
import {outline as itemOutline} from './layout.ts';
import {floorStrips} from './open-plan.ts';
import {stairClimb} from './stairs.ts';
import {
  clearestLook,
  seesFar,
  sightOutline,
  standsFree,
  standingNear,
  standingPlace,
  walkMap,
  wayTo,
} from './walk-map.ts';
import type {EyeLight, ViewFrame, ViewFromAbove} from './eye-level.ts';
import type {WalkKeys} from './eye-walk.ts';
import type {Item3d} from './furniture3d.ts';
import type {ClimbPoint} from './stairs.ts';
import type {StandingPlace, WalkMap} from './walk-map.ts';
import type {Outline, PlacedOpening, PlanLight, Point, Room, Vector, WallPlan} from './types.ts';

/** The floor shown, as it is now. */
export interface ShownFloor {
  walls: WallPlan;
  rooms: Room[];
  items: Item3d[];
  lights: PlanLight[];
  openings: PlacedOpening[];
  /** The staircases of the floor under it, and how far under it that floor is (metres, negative). */
  below: {stairs: Item3d[]; y: number} | null;
}

/** What is under a spot of the view (scene.ts pick): where, how high, and the furniture item it is. */
export interface TappedThing {
  p: Point;
  height: number;
  item: string | null;
}

/** What scene.ts gives the view from inside. */
export interface InsideHome {
  canvas: HTMLCanvasElement;
  /** The floor shown; null: no home. */
  floor: () => ShownFloor | null;
  /** Changes with anything of the floor that is walked round or has a ceiling over it. */
  floorVersion: () => string;
  /** The view from above, as it is now; settled: where it is flying to, and it is there from here on. */
  viewAbove: (settled: boolean) => ViewFromAbove;
  frame: () => ViewFrame;
  /** The light there is now, outside and in the rooms. */
  light: () => EyeLight;
  reducedMotion: () => boolean;
  redraw: () => void;
  /** The view came in, or is back above. */
  onSwitch: (inside: boolean) => void;
}

/** What the panel (look.ts) tells it and hears from it. */
export interface InsideListeners {
  /** Whether there is a floor over the one shown: its staircases lead up there. */
  floorAbove: () => boolean;
  /** Whether the home stands on the ground (a house), or high over it (a flat). */
  onGround: () => boolean;
  /** Came inside, or began to leave. */
  onInside: (inside: boolean) => void;
  /** Walked into another room. */
  onRoom: (room: string) => void;
  /** Half way along a staircase: the floor over the one shown (or under it) is to be shown now; landing: where it leads. */
  onFloor: (up: boolean, landing: Point) => void;
  /** Walked, by a tap, the joystick or the keys. */
  onWalk: () => void;
}

/** The view from inside, for the panel. */
export interface InsideControl {
  listen(listeners: InsideListeners): void;
  /** Connect the panel's touch joystick to the same walk as the keys. */
  bindStick(base: HTMLElement, knob: HTMLElement): void;
  /** At eye level, or on the way there; not on the way back up. */
  isOn(): boolean;
  /** Whether there is floor to stand on in a room. */
  mayEnter(room: string): boolean;
  /** Down into a room, smoothly from the view there is; at: to this spot of it; facing: looking at this one. */
  enter(room: string, spot?: {at?: Point; facing?: Point}): void;
  /** Marks where one would stand coming down to a spot of a room, on the view from above; null: no mark. */
  showLanding(landing: {room: string; at: Point} | null): void;
  /** Back above, to the view from above there is now or is being flown to; not animated: at once. */
  leave(animated?: boolean): void;
  /** Walks to a room of the floor shown, or is there at once when there is no way; at: to this spot of it; facing: to look at this one there. */
  goToRoom(room: string, spot?: {at?: Point; facing?: Point}): void;
  /** Walks to the spot of the page tapped (hit: what is there): on the floor, up to a thing or a wall, along a staircase. */
  goTo(x: number, y: number, hit: TappedThing | null): void;
  /** Whether the mouse is over a thing a tap controls: no ring on the floor behind it. */
  overThing(over: boolean): void;
  /** Whether something hit stands before a point of the home, seen from where one is. */
  hides(hit: TappedThing, point: Point, height: number): boolean;
  /** Which way one looks, on the plan: a vector 1 m long. */
  looking(): Vector;
  /** Where one is on the plan of the floor shown, and which way one looks: radians, counterclockwise from the plan's right. */
  standing(): {p: Point; yaw: number};
  /** What of the floor one sees from there, up to so many metres off. */
  sight(reach: number): Outline;
  /** The floor shown, and what changes with it; null: no home. */
  shownFloor(): {floor: ShownFloor; version: string} | null;
}

/** A staircase that leads off the floor shown. */
interface StairWay {
  item: string;
  up: boolean;
  /** From the floor shown to the other one, heights over the floor shown. */
  points: ClimbPoint[];
  /** What it covers on the plan: going down, the hole in the floor over it. */
  outline: Outline;
}

/**
 * A staircase being walked: which way, how high its other end is over the floor shown, whether that floor is asked for, and
 * whether it is known where to look on it.
 */
interface Climb {
  way: StairWay;
  rise: number;
  asked: boolean;
  faced: boolean;
}

// A floor that does not come this long after it was asked for (its walls cannot be built) is not walked onto.
const FLOOR_AWAITED_MS = 1500;
// A thing or a wall tapped is walked up to this close, metres.
const STAND_OFF_METRES = 0.9;
// Where a spot of the floor is tapped, this much is left before a wall straight ahead, metres.
const WALL_BEFORE_METRES = 0.7;
// A lamp's shade is itself before the middle of the lamp: something nearer than this hides it.
const HIDDEN_BEHIND_METRES = 0.6;
// The first step of a staircase is taken by walking on towards it from this close, metres.
const FOOT_REACH_METRES = 0.55;
// Walking on towards it: within some 50° of its way.
const FOOT_FACING = 0.64;
// A spot at most this high over the floor is the floor (a rug, a threshold).
const FLOOR_METRES = 0.12;
// Into another room this far: a step over a threshold and back does not change the panel.
const INTO_ROOM_METRES = 0.2;
// The flight is as good as over this close to where the eye stands, metres.
const AT_EYE_METRES = 0.4;
// What stands round the hole over a staircase (catalog.ts).
const RAILING_MODEL = 'balustrade';
const RING_OUTER_METRES = 0.2;
const RING_INNER_METRES = 0.165;
const RING_HOVER_OPACITY = 0.55;
const RING_GOING_OPACITY = 0.9;
// The mark of where one would stand, seen from above, is so many times the one on the floor before one's feet.
const LANDING_TIMES = 1.7;

export class InsideView implements InsideControl {
  /** The sky, the ceilings and the marks on the floor: scene.ts puts it in the scene. */
  readonly group = new THREE.Group();
  readonly level: EyeLevel;

  private readonly home: InsideHome;
  private readonly walk: EyeWalk;
  private readonly input: EyeInput;
  private readonly ring = floorRing();
  private listeners: InsideListeners | null = null;
  private map: WalkMap | null = null;
  private stairs: StairWay[] = [];
  private builtFor = '';
  private climb: Climb | null = null;
  // the other floor has been asked for and is not built yet
  private awaited: {rise: number; since: number} | null = null;
  private room: string | null = null;
  private keys: WalkKeys = NO_KEYS;
  private hovered: [number, number] | null = null;
  private onThing = false;
  private lastStepAt = 0;

  constructor(home: InsideHome) {
    this.home = home;
    this.level = new EyeLevel(home.redraw);
    this.walk = new EyeWalk(() => this.map, home.reducedMotion);
    this.group.add(this.level.group, this.ring);
    this.input = new EyeInput(home.canvas, {
      // A thumb already on the stick as the camera comes down starts walking as soon as it lands.
      active: source => this.isOn() && (source === 'stick' || !this.level.flying),
      drag: (right, down) => {
        const angle = Math.atan(this.level.tangentPerPixel());
        // the home follows the hand: dragged to the right, the eye turns to the left
        this.walk.look(-right * angle, down * angle);
        home.redraw();
      },
      push: metres => {
        this.walk.push(metres);
        if (metres > 0) this.stepOntoStairs();
        this.walked();
      },
      hold: keys => {
        this.keys = keys;
        this.walk.hold(keys);
        if (keys.ahead || keys.right) this.walked();
        else home.redraw();
      },
      hover: at => {
        this.hovered = at;
        home.redraw();
      },
    });
  }

  get camera(): THREE.PerspectiveCamera {
    return this.level.camera;
  }
  /** Whether the view is drawn with its camera: inside, on the way in and on the way out. */
  get drawn(): boolean {
    return this.level.on;
  }
  /** Whether a hand is turning the view. */
  get dragging(): boolean {
    return this.input.dragging;
  }
  /** Whether the camera is in the home, not over it or behind its walls on the way: they are all shown then. */
  get inHome(): boolean {
    if (!this.level.flying) return true;
    return this.camera.position.distanceTo(this.eyeAt) < AT_EYE_METRES;
  }

  /** The room the eye is over now, its id; null: none (a doorway). */
  get roomNow(): string | null {
    return this.roomUnder()?.id ?? null;
  }
  /** Where the eye is, or will be once the flight is over. */
  get eyeAt(): THREE.Vector3 {
    const {p, z} = this.walk.eye;
    return spotOf(p, z + EYE_HEIGHT_METRES);
  }

  listen(listeners: InsideListeners): void {
    this.listeners = listeners;
  }

  bindStick(base: HTMLElement, knob: HTMLElement): void {
    this.input.bindStick(base, knob);
  }

  isOn(): boolean {
    return this.level.on && !this.level.leaving;
  }

  looking(): Vector {
    return [Math.cos(this.walk.eye.yaw), Math.sin(this.walk.eye.yaw)];
  }

  standing(): {p: Point; yaw: number} {
    const {p, yaw} = this.walk.eye;
    return {p, yaw};
  }

  sight(reach: number): Outline {
    const {p, yaw} = this.walk.eye;
    return this.map ? sightOutline(this.map, p, {yaw, half: this.level.halfView(), reach}) : [];
  }

  shownFloor(): {floor: ShownFloor; version: string} | null {
    const floor = this.home.floor();
    return floor && {floor, version: this.home.floorVersion()};
  }

  mayEnter(roomId: string): boolean {
    this.keepUp();
    return this.placeIn(roomId, [1, 0]) !== null;
  }

  showLanding(landing: {room: string; at: Point} | null): void {
    if (landing) this.keepUp();
    const place = landing && this.placeIn(landing.room, [1, 0], landing.at);
    const {ring} = this;
    // seen from metres above: larger, and over the furniture
    ring.scale.setScalar(place ? LANDING_TIMES : 1);
    ring.material.depthTest = !place;
    ring.material.opacity = RING_GOING_OPACITY;
    ring.visible = !!place;
    if (place) ring.position.set(place.p[0], ring.position.y, -place.p[1]);
    this.home.redraw();
  }

  enter(roomId: string, {at, facing}: {at?: Point; facing?: Point} = {}): void {
    if (this.isOn()) return;
    // a floor may have been added over this one since
    this.builtFor = '';
    this.keepUp();
    const above = this.home.viewAbove(false);
    // the way the view from above looks, on the plan: coming down does not turn one round
    const place = this.placeIn(roomId, [-Math.sin(above.theta), Math.cos(above.theta)], at);
    if (!place) return;
    if (facing) place.yaw = yawTo(facing, place);
    this.level.grounded = this.listeners?.onGround() ?? false;
    // on the way out of this very room: back to where one stood
    if (!this.level.on || roomId !== this.room || at || facing)
      this.walk.place({p: place.p, z: 0, yaw: place.yaw, pitch: LEVEL_PITCH});
    this.room = roomId;
    this.climb = this.awaited = null;
    this.level.setFrame(this.home.frame());
    this.level.enter(above, !this.home.reducedMotion());
    this.home.onSwitch(true);
    this.listeners?.onInside(true);
    this.home.redraw();
  }

  /**
   * Where one stands on coming into a room looking this way: where one sees most of it, or by the spot asked for; null: no such
   * room, or no floor to stand on in it.
   */
  private placeIn(roomId: string, look: Vector, at?: Point): StandingPlace | null {
    const room = this.home.floor()?.rooms.find(found => found.id === roomId);
    if (!room || !this.map) return null;
    return at ? standingNear(this.map, room.polygon, at, look) : standingPlace(this.map, room.polygon, look);
  }

  leave(animated = true): void {
    if (!this.level.on) return;
    const wasInside = this.isOn();
    this.walk.stop();
    this.input.release();
    this.climb = this.awaited = null;
    this.hovered = null;
    this.onThing = false;
    this.level.leave(this.home.viewAbove(true), animated && !this.home.reducedMotion());
    if (!this.level.on) this.home.onSwitch(false);
    if (wasInside) this.listeners?.onInside(false);
    this.home.redraw();
  }

  goToRoom(roomId: string, {at, facing}: {at?: Point; facing?: Point} = {}): void {
    if (!this.isOn() || this.walk.climbing()) return;
    this.keepUp();
    const room = this.home.floor()?.rooms.find(found => found.id === roomId);
    if (!room || !this.map) return;
    const {p} = this.walk.eye;
    const to = at ?? middleOf(room.polygon);
    const place = this.placeIn(roomId, [to[0] - p[0], to[1] - p[1]], at);
    if (!place) return;
    if (facing) place.yaw = yawTo(facing, place);
    const way = wayTo(this.map, p, place.p);
    if (way) this.walk.walk(way.slice(1), {turning: true, endYaw: place.yaw});
    else this.walk.place({p: place.p, z: 0, yaw: place.yaw, pitch: LEVEL_PITCH});
    this.home.redraw();
  }

  hides(hit: TappedThing, point: Point, height: number): boolean {
    const eye = this.camera.position;
    const toHit = eye.distanceTo(spotOf(hit.p, hit.height));
    return toHit < eye.distanceTo(spotOf(point, height)) - HIDDEN_BEHIND_METRES;
  }

  overThing(over: boolean): void {
    if (over === this.onThing) return;
    this.onThing = over;
    this.home.redraw();
  }

  goTo(x: number, y: number, hit: TappedThing | null): void {
    if (!this.isOn() || this.level.flying || this.walk.climbing()) return;
    this.keepUp();
    const eye = this.camera.position;
    const floor = this.floorUnder(x, y);
    const toHit = hit ? eye.distanceTo(spotOf(hit.p, hit.height)) : Infinity;
    const toFloor = floor ? eye.distanceTo(spotOf(floor, 0)) : Infinity;
    // through the hole over a staircase coming up from the floor under this one, or on a staircase going up
    const down = this.stairs.find(way => !way.up && floor && pointIn(floor, way.outline));
    if (down && (toFloor <= toHit + 0.05 || this.isRailing(hit))) return this.takeStairs(down);
    const up = this.stairs.find(way => way.up && hit?.item === way.item);
    if (up) return this.takeStairs(up);
    if (!hit || !this.map) return;
    const {p} = this.walk.eye;
    const apart = Math.hypot(hit.p[0] - p[0], hit.p[1] - p[1]);
    if (hit.height <= FLOOR_METRES) {
      // by a wall, not with the nose to it: there would be nothing but the wall to see
      const heading = Math.atan2(hit.p[1] - p[1], hit.p[0] - p[0]);
      const tooClose = WALL_BEFORE_METRES - seesFar(this.map, hit.p, heading);
      const back = this.stairsAt(hit.p) ? 0 : Math.min(apart * 0.7, Math.max(0, tooClose));
      this.walkTo([hit.p[0] - Math.cos(heading) * back, hit.p[1] - Math.sin(heading) * back]);
      return;
    }
    // up to a thing or a wall, looking at it
    const share = Math.max(0, apart - STAND_OFF_METRES) / (apart || 1);
    const before: Point = [p[0] + (hit.p[0] - p[0]) * share, p[1] + (hit.p[1] - p[1]) * share];
    this.walkTo(before, hit.p);
  }

  /** A railing is looked through: the hole in the floor behind it is what was tapped. */
  private isRailing(hit: TappedThing | null): boolean {
    const item = this.home.floor()?.items.find(found => found.id === hit?.item);
    return item?.model === RAILING_MODEL;
  }

  /** Walks to a spot of the floor; `facing`: looks at this at the end. */
  private walkTo(target: Point, facing?: Point): void {
    const way = this.map && wayTo(this.map, this.walk.eye.p, target);
    if (!way) return;
    const end = way[way.length - 1];
    this.walk.walk(way.slice(1), {
      endYaw: facing && Math.atan2(facing[1] - end[1], facing[0] - end[0]),
    });
    this.markWay(end);
    this.walked();
  }

  private walked(): void {
    this.listeners?.onWalk();
    this.home.redraw();
  }

  // ---------- the staircases ----------

  /** To the staircase's foot (or its top), then along it to the other floor. */
  private takeStairs(way: StairWay): void {
    const foot = way.points[0].p;
    const toFoot = this.map && wayTo(this.map, this.walk.eye.p, foot);
    const next = way.points[1].p;
    if (!toFoot) return this.startClimb(way);
    this.walk.walk([...toFoot.slice(1), foot], {
      turning: true,
      endYaw: Math.atan2(next[1] - foot[1], next[0] - foot[0]),
      leadsOn: true,
      onEnd: () => this.startClimb(way, true),
    });
    this.walked();
  }

  private startClimb(way: StairWay, ledTo = false): void {
    this.climb = {way, rise: way.points[way.points.length - 1].z, asked: false, faced: false};
    const onEnd = (): void => {
      // there at once, with motion reduced
      if (!this.climb?.asked) this.askOtherFloor();
      this.climb = null;
      this.settle();
      // the keys still held walk on
      this.walk.hold(this.keys);
    };
    this.walk.climb(way.points, onEnd, ledTo);
    this.walked();
  }

  /** The keys or the wheel walk on towards a staircase one stands before: up it, or down. */
  private stepOntoStairs(): void {
    if (this.walk.climbing() || this.walk.onWay()) return;
    const way = this.stairsAt(this.walk.eye.p);
    if (!way) return;
    const [aheadX, aheadY] = this.goingTo();
    const [foot, next] = way.points;
    const along: Vector = [next.p[0] - foot.p[0], next.p[1] - foot.p[1]];
    const length = Math.hypot(along[0], along[1]) || 1;
    if ((along[0] * aheadX + along[1] * aheadY) / length > FOOT_FACING) this.startClimb(way);
  }

  /** Which way the keys held walk, on the plan: a vector 1 m long; none held (the wheel): the way one looks. */
  private goingTo(): Vector {
    const {ahead, right} = this.keys;
    const [lookX, lookY] = this.looking();
    const both = Math.hypot(ahead, right);
    if (!both) return [lookX, lookY];
    return [(lookX * ahead + lookY * right) / both, (lookY * ahead - lookX * right) / both];
  }

  /** The staircase whose first step is right by this spot. */
  private stairsAt(p: Point): StairWay | undefined {
    return this.stairs.find(({points: [foot]}) => {
      return Math.hypot(foot.p[0] - p[0], foot.p[1] - p[1]) <= FOOT_REACH_METRES;
    });
  }

  /** Off the staircase, and wherever a change of the home left one: on free floor again. */
  private settle(): void {
    if (this.awaited) return;
    this.keepUp();
    const {eye} = this.walk;
    if (!this.map || standsFree(this.map, eye.p)) return;
    const way = wayTo(this.map, eye.p, eye.p);
    if (way) this.walk.walk(way.slice(1));
  }

  /** Half way along a staircase, the eye passing through the floor between: the other floor is shown from here on. */
  private changeFloorOnStairs(): void {
    const {climb} = this;
    if (!climb || climb.asked) return;
    const eyeHeight = this.walk.eye.z + EYE_HEIGHT_METRES;
    const height = this.home.floor()?.walls.height ?? 0;
    const through = climb.way.up ? eyeHeight > height + STOREY_SLAB / 2 : eyeHeight < -STOREY_SLAB / 2;
    if (through) this.askOtherFloor();
  }

  /** Off the staircase one turns to the open side of the floor it leads to: there is often a wall right before it. */
  private faceOpenSide(): void {
    const {climb, map} = this;
    if (!climb?.asked || climb.faced || this.awaited || !map) return;
    climb.faced = true;
    const {points} = climb.way;
    const before = points[points.length - 2].p;
    const landing = points[points.length - 1].p;
    const ahead = Math.atan2(landing[1] - before[1], landing[0] - before[0]);
    this.walk.endLooking(clearestLook(map, landing, ahead).yaw);
  }

  private askOtherFloor(): void {
    const {climb} = this;
    if (!climb) return;
    climb.asked = true;
    this.awaited = {rise: climb.rise, since: performance.now()};
    this.listeners?.onFloor(climb.way.up, climb.way.points[climb.way.points.length - 1].p);
  }

  /** The walls were built: of the floor a staircase leads to, heights are counted from it now (scene.ts set). */
  floorBuilt(): void {
    this.builtFor = '';
    const {awaited} = this;
    if (!awaited) return;
    this.awaited = null;
    this.walk.countFrom(awaited.rise);
    this.room = null;
    if (!this.climb) this.settle();
  }

  // ---------- the frames ----------

  /** One frame's motion; true: the view moved, or is about to. */
  step(now: number): boolean {
    const seconds = this.lastStepAt ? (now - this.lastStepAt) / 1000 : 0;
    this.lastStepAt = now;
    if (!this.level.on) return false;
    if (this.awaited && now - this.awaited.since > FLOOR_AWAITED_MS) this.leave(false);
    if (!this.level.on) return true;
    this.keepUp();
    this.level.setFrame(this.home.frame());
    let moving: boolean;
    if (this.level.flying) {
      moving = this.level.stepFlight(seconds);
      if (!this.level.on) {
        this.home.onSwitch(false);
        return true;
      }
    } else {
      if (this.keys.ahead > 0) this.stepOntoStairs();
      moving = this.walk.step(seconds);
      this.changeFloorOnStairs();
      this.faceOpenSide();
      this.followRoom();
    }
    this.level.place(this.walk.eye);
    this.placeRing();
    const light = this.home.light();
    this.level.setLight(light);
    const adapting = this.level.adapt(light, this.roomNow, seconds);
    const coming = this.level.outside.step(seconds);
    return moving || adapting || coming;
  }

  /** The room one stands in. */
  private roomUnder(): Room | undefined {
    const {p} = this.walk.eye;
    const rooms = this.home.floor()?.rooms ?? [];
    return (
      rooms.find(room => !room.solid && pointIn(p, room.polygon)) ??
      // where the wall between two rooms open to each other was
      rooms.find(room => !room.solid && floorStrips({rooms}, room).some(strip => pointIn(p, strip)))
    );
  }

  /** The panel follows one into another room. */
  private followRoom(): void {
    // through a hall to another room, or up a staircase, the panel waits for the end of the way
    if (this.climb || this.awaited || this.walk.onWay()) return;
    const room = this.roomUnder();
    if (!room || room.id === this.room) return;
    if (fromSides(this.walk.eye.p, room.polygon) < INTO_ROOM_METRES) return;
    this.room = room.id;
    this.listeners?.onRoom(room.id);
  }

  /** The floor for walking, the ceilings and the staircases, worked out again when the home has changed. */
  private keepUp(): void {
    const version = this.home.floorVersion();
    if (version === this.builtFor) return;
    const isNew = this.builtFor !== '';
    this.builtFor = version;
    const floor = this.home.floor();
    this.stairs = floor ? stairWays(floor, this.listeners?.floorAbove() ?? false) : [];
    const wellsDown = floor?.below?.stairs.map(item => itemOutline(item).pts) ?? [];
    this.map = floor
      ? walkMap(
          {
            rooms: floor.rooms,
            furniture: floor.items,
            lights: floor.lights,
            openings: floor.openings,
            wells: wellsDown,
          },
          floor.walls,
        )
      : null;
    const wells = this.stairs.filter(way => way.up).map(way => way.outline);
    this.level.setCeilings(floor && {walls: floor.walls, rooms: floor.rooms, wells});
    // a wardrobe put where one stands
    if (isNew && this.isOn() && !this.level.flying && !this.climb && !this.walk.onWay()) this.settle();
  }

  // ---------- the marks on the floor ----------

  private markWay(end: Point): void {
    this.ring.position.set(end[0], this.ring.position.y, -end[1]);
    this.ring.material.opacity = RING_GOING_OPACITY;
    this.ring.visible = true;
  }

  /** The ring on the floor: where one is walking to, else under the mouse where one can stand. */
  private placeRing(): void {
    if (this.level.flying || this.walk.climbing()) {
      this.ring.visible = false;
      return;
    }
    if (this.walk.onWay()) return;
    this.ring.visible = false;
    if (!this.hovered || this.onThing || !this.map) return;
    const spot = this.floorUnder(...this.hovered);
    if (!spot || !standsFree(this.map, spot)) return;
    this.ring.position.set(spot[0], this.ring.position.y, -spot[1]);
    this.ring.material.opacity = RING_HOVER_OPACITY;
    this.ring.visible = true;
  }

  /** The spot of the floor under a spot of the page, whatever stands before it; null: over the horizon. */
  private floorUnder(x: number, y: number): Point | null {
    const box = this.home.canvas.getBoundingClientRect();
    const at = new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(at, this.camera);
    const {origin, direction} = ray.ray;
    if (direction.y > -1e-3) return null;
    const reach = -origin.y / direction.y;
    return [origin.x + direction.x * reach, -(origin.z + direction.z * reach)];
  }

  dispose(): void {
    this.input.dispose();
    this.level.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
  }
}

/** The staircases that lead off a floor: its own go up when there is a floor there, those of the floor under it go down. */
function stairWays(floor: ShownFloor, floorAbove: boolean): StairWay[] {
  const ways: StairWay[] = [];
  if (floorAbove)
    for (const item of floor.items.filter(isStairs))
      ways.push({item: item.id, up: true, points: stairClimb(item), outline: itemOutline(item).pts});
  const {below} = floor;
  for (const item of below?.stairs ?? []) {
    const points = stairClimb(item)
      .map(({p, z}): ClimbPoint => ({p, z: z + below!.y}))
      .reverse();
    ways.push({item: item.id, up: false, points, outline: itemOutline(item).pts});
  }
  return ways;
}

const spotOf = (p: Point, height: number): THREE.Vector3 => new THREE.Vector3(p[0], height, -p[1]);

// A spot nearer than this is under one's feet, or over one's head: the best look round is kept.
const FACED_FROM_METRES = 0.8;

/** The way to look from a place to have a spot straight ahead, radians. */
function yawTo(spot: Point, {p, yaw}: StandingPlace): number {
  const [x, y] = [spot[0] - p[0], spot[1] - p[1]];
  return Math.hypot(x, y) < FACED_FROM_METRES ? yaw : Math.atan2(y, x);
}

const middleOf = (outline: Outline): Point => {
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** How far a point inside an outline is from its nearest side, metres. */
function fromSides(p: Point, outline: Outline): number {
  let nearest = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const along: Vector = [b[0] - a[0], b[1] - a[1]];
    const lengthSquared = along[0] ** 2 + along[1] ** 2 || 1;
    const share = ((p[0] - a[0]) * along[0] + (p[1] - a[1]) * along[1]) / lengthSquared;
    const held = Math.min(1, Math.max(0, share));
    nearest = Math.min(nearest, Math.hypot(p[0] - a[0] - along[0] * held, p[1] - a[1] - along[1] * held));
  });
  return nearest;
}

/** The ring laid on the floor where one would walk to. */
function floorRing(): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(RING_INNER_METRES, RING_OUTER_METRES, 48),
    new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false}),
  );
  ring.rotation.x = -Math.PI / 2;
  // over a rug
  ring.position.y = 0.03;
  ring.renderOrder = 5;
  ring.visible = false;
  ring.raycast = () => {};
  return ring;
}
