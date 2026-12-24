// The light in the home seen at eye level, all of it together: the light that comes back from everything (bounce-light.ts), the
// lamps' shadows (lamp-reach.ts), the room's reflections (room-reflections.ts), and how light it is for the eye. Worked out a
// little every frame once one comes in, and again only for what has changed; until it is ready, and wherever the graphics
// cannot do it, the home is lit as it is from above. In the realistic picture alone (quality.ts).
import * as THREE from 'three';
import {BounceLight} from './bounce-light.ts';
import {homeProxy} from './home-proxy.ts';
import {LampReach} from './lamp-reach.ts';
import {RoomReflections} from './room-reflections.ts';
import type {LitRoom} from './bounce-layout.ts';
import type {HomeLight, OutsideLight} from './bounce-light.ts';
import type {ProxyPart, ProxySource} from './home-proxy.ts';
import type {ReachingLamp} from './lamp-reach.ts';
import type {AoUniforms} from './surfaces.ts';
import type {Point} from './types.ts';

/** What scene.ts tells of the home and its light. */
export interface LitHome {
  /** Changes with the rooms, and with anything that stands in the light's way or gives it back. */
  roomsVersion: () => string;
  thingsVersion: () => string;
  rooms: () => {rooms: LitRoom[]; height: number} | null;
  things: () => ProxySource;
  /** All the light sources there are, off or on; those that cast shadows, the ones near the eye first. */
  lights: () => HomeLight[];
  reaching: (eye: THREE.Vector3) => ReachingLamp[];
  outside: () => OutsideLight;
}

/** The eye, this frame. */
export interface EyeNow {
  eye: THREE.Vector3;
  /** In the home or on the way in; not on the way out. */
  inside: boolean;
  /** The camera is in it: every wall is shown. */
  inHome: boolean;
  /** Since the frame before. */
  seconds: number;
  now: number;
}

// How long the light takes to come in once it is worked out, and to go as one leaves, seconds.
const COMES_SECONDS = 0.7;
const GOES_SECONDS = 0.45;
// A thing being moved: the home is looked at anew once it has stood still this long, milliseconds.
const SETTLED_MS = 350;
// How long the work on the home's shape may take in one frame, milliseconds.
const WORK_MS = 5;
// How much of a light's own colour the eye takes for white, and how near a light counts for it, metres.
const TAKEN_FOR_WHITE = 0.72;
const WHITE_METRES = 2;
const WHITE_SECONDS = 0.5;

// How light a lampshade that is on looks on the picture, 1 being white.
const GLOW_SEEN = 1.5;
// The reflections are taken again once the light has settled for this long, milliseconds.
const REFLECTIONS_AFTER_MS = 120;

export class InsideLight {
  readonly uniforms: Record<string, THREE.IUniform>;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly home: LitHome;
  private readonly reach: LampReach;
  private readonly bounce: BounceLight;
  private readonly reflections: RoomReflections;
  /** Whether the graphics can: pictures of plain numbers, drawn into. */
  private readonly able: boolean;

  private share = 0;
  private roomsFor = '';
  private thingsFor = '';
  private thingsSeen = '';
  private thingsSeenAt = 0;
  private gathering: Generator<void, ProxyPart[]> | null = null;
  // the light changed since the reflections were taken, and when it last did
  private reflectionsOld = true;
  private changedAt = 0;
  private reflectedSpace = -1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    prefilter: THREE.PMREMGenerator,
    finishes: AoUniforms,
    home: LitHome,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.home = home;
    this.able = renderer.extensions.has('EXT_color_buffer_float');
    this.reach = new LampReach(renderer);
    this.bounce = new BounceLight(renderer, this.reach, finishes);
    this.reflections = new RoomReflections(renderer, prefilter);
    this.uniforms = {
      ...this.bounce.uniforms,
      htInside: {value: 0},
      htFilm: {value: 0},
      htGlow: {value: 1},
      htUsedTo: {value: 1},
      htWhite: {value: new THREE.Vector3(1, 1, 1)},
      htRoomMin: {value: new THREE.Vector3(-1e3, -1e3, -1e3)},
      htRoomMax: {value: new THREE.Vector3(1e3, 1e3, 1e3)},
      htRoomAt: {value: new THREE.Vector4(0, 0, 0, 1)},
    };
  }

  /** How much of the light is this one, 0 to 1: the rest is the view from above's. */
  get shown(): number {
    return this.share;
  }
  /** The room's reflections, to be the scene's environment while any of this light is shown; null: not taken yet. */
  get environment(): THREE.Texture | null {
    return this.share > 0 ? this.reflections.texture : null;
  }

  /** The light, the shadows or the reflections are being worked out: this frame, and the one after it. */
  working = false;

  layerOf = (light: THREE.Light): number => this.reach.layerOf(light);

  /**
   * How brightly the picture is about to be developed: what shines itself is to look as bright on it as ever; and the light
   * round the eye that is right for: another room, lighter than that, is seen through its door as the eye sees it, not white.
   */
  developed(exposure: number, eyeUsedTo: number): void {
    this.uniforms.htGlow.value = GLOW_SEEN / Math.max(exposure, 1e-3);
    this.uniforms.htUsedTo.value = eyeUsedTo;
  }

  /** How light it is round the eye, once known. */
  lightAt(eye: THREE.Vector3): number | null {
    const space = this.spaceAt([eye.x, -eye.z]);
    return space < 0 ? null : this.bounce.lightNear(space, [eye.x, -eye.z]);
  }

  /**
   * One frame's share of the work, at eye level (inside), or on the way out. → true: the picture changes, or is about to:
   * another frame is wanted.
   */
  step({eye, inside, inHome, seconds, now}: EyeNow): boolean {
    if (!this.able) return false;
    const whitening = this.getUsedToColor(eye, seconds);
    const target = this.renderer.getRenderTarget();
    const autoClear = this.renderer.autoClear;
    const clearColor = this.renderer.getClearColor(new THREE.Color());
    const clearAlpha = this.renderer.getClearAlpha();
    this.renderer.autoClear = false;
    const working = inside && this.work(eye, now);
    this.renderer.autoClear = true;
    const reflecting = inside && inHome && this.reflect(eye, now);
    this.renderer.autoClear = autoClear;
    this.renderer.setClearColor(clearColor, clearAlpha);
    this.renderer.setRenderTarget(target);
    const wanted = inside && this.bounce.ready ? 1 : 0;
    const before = this.share;
    const change = seconds / (wanted > before ? COMES_SECONDS : GOES_SECONDS);
    this.share = wanted > before ? Math.min(wanted, before + change) : Math.max(wanted, before - change);
    this.working = working || reflecting;
    this.uniforms.htInside.value = this.share;
    this.uniforms.htFilm.value = this.share;
    return working || reflecting || whitening || this.share !== before;
  }

  /** The light and the shadows. → true: more to do. */
  private work(eye: THREE.Vector3, now: number): boolean {
    const {home, bounce} = this;
    const rooms = home.roomsVersion();
    if (rooms !== this.roomsFor) {
      this.roomsFor = rooms;
      const floor = home.rooms();
      if (floor) bounce.setRooms(floor.rooms, floor.height);
      this.reach.forget();
      this.reflections.forget();
      this.thingsFor = '';
      this.share = 0;
    }
    if (!bounce.layout) return false;
    const things = `${rooms}|${home.thingsVersion()}`;
    if (things !== this.thingsSeen) {
      this.thingsSeen = things;
      // the first time at once; a thing on its way once it stands
      this.thingsSeenAt = this.thingsFor ? now : -Infinity;
    }
    let waiting = false;
    if (things !== this.thingsFor && !this.gathering) {
      waiting = now - this.thingsSeenAt < SETTLED_MS;
      if (!waiting) {
        this.thingsFor = things;
        this.gathering = homeProxy(home.things());
      }
    }
    if (this.gathering) {
      this.gather(eye);
      return true;
    }
    const drawing = this.reach.keepUp(home.reaching(eye), bounce.home, bounce.version);
    const lit = bounce.step(home.lights(), home.outside(), this.reach);
    if (lit) {
      this.reflectionsOld = true;
      this.changedAt = now;
    }
    return waiting || drawing || lit;
  }

  private gather(eye: THREE.Vector3): void {
    const until = performance.now() + WORK_MS;
    while (this.gathering && performance.now() < until) {
      const step = this.gathering.next();
      if (!step.done) continue;
      this.gathering = null;
      this.bounce.setHome(step.value, eye);
    }
  }

  /** The reflections of the room the eye is in, taken when it is another one or its light has changed. → true: not yet done. */
  private reflect(eye: THREE.Vector3, now: number): boolean {
    const {reflections, bounce, uniforms} = this;
    const {layout} = bounce;
    if (!layout || !bounce.ready || !reflections.able) return false;
    if (reflections.busy) {
      // the room as it will be lit, whatever share of it is shown yet
      uniforms.htInside.value = 1;
      uniforms.htFilm.value = 0;
      const white = uniforms.htWhite.value.clone();
      uniforms.htWhite.value.set(1, 1, 1);
      const strength = this.scene.environmentIntensity;
      const environment = this.scene.environment;
      this.scene.environmentIntensity = reflections.texture ? 1 : 0;
      if (reflections.texture) this.scene.environment = reflections.texture;
      if (reflections.step(this.scene)) this.showReflected();
      this.scene.environment = environment;
      this.scene.environmentIntensity = strength;
      uniforms.htWhite.value.copy(white);
      return true;
    }
    const space = this.spaceAt([eye.x, -eye.z]);
    if (space >= 0 && space !== this.reflectedSpace) this.reflectionsOld = true;
    if (!this.reflectionsOld) return false;
    if (reflections.texture && now - this.changedAt < REFLECTIONS_AFTER_MS) return true;
    const taken = space >= 0 ? space : this.reflectedSpace;
    if (taken < 0) return false;
    this.reflectionsOld = false;
    this.reflectedSpace = taken;
    reflections.take(this.roomOf(taken));
    return true;
  }

  /** Lamps are warm and the sky is not: the eye makes up for most of it, by the lights nearest to it. → true: not yet. */
  private getUsedToColor(eye: THREE.Vector3, seconds: number): boolean {
    const sum = new THREE.Vector3();
    for (const {light, strength} of this.home.lights()) {
      if (strength <= 0) continue;
      const area = light as THREE.RectAreaLight;
      const gives = area.isRectAreaLight ? strength * area.width * area.height : strength;
      const share = gives / (1 + (light.position.distanceTo(eye) / WHITE_METRES) ** 4);
      sum.add(new THREE.Vector3(light.color.r, light.color.g, light.color.b).multiplyScalar(share));
    }
    const all = sum.x * 0.2126 + sum.y * 0.7152 + sum.z * 0.0722;
    const wanted = new THREE.Vector3(1, 1, 1);
    if (all > 1e-3) {
      const against = (part: number): number => (all / Math.max(part, all * 0.05)) ** TAKEN_FOR_WHITE;
      wanted.set(against(sum.x), against(sum.y), against(sum.z));
    }
    const white: THREE.Vector3 = this.uniforms.htWhite.value;
    if (white.distanceTo(wanted) < 0.004) return false;
    // before any of this light is shown it is used to it at once
    white.lerp(wanted, this.share === 0 ? 1 : 1 - Math.exp(-seconds / WHITE_SECONDS));
    return true;
  }

  private showReflected(): void {
    const {room} = this.reflections;
    if (!room) return;
    this.uniforms.htRoomMin.value.copy(room.box.min);
    this.uniforms.htRoomMax.value.copy(room.box.max);
    const light = this.bounce.lightNear(this.reflectedSpace, [room.at.x, -room.at.z]) ?? 1;
    this.uniforms.htRoomAt.value.set(room.at.x, room.at.y, room.at.z, light);
  }

  /** A space's box, and the place in its middle its reflections are taken from. */
  private roomOf(space: number): {at: THREE.Vector3; box: THREE.Box3} {
    const layout = this.bounce.layout!;
    const {rooms, height} = this.home.rooms()!;
    const corners = layout.spaces[space].rooms.flatMap(index => rooms[index].polygon);
    const box = new THREE.Box3();
    for (const [x, y] of corners) {
      box.expandByPoint(new THREE.Vector3(x, 0, -y));
      box.expandByPoint(new THREE.Vector3(x, height, -y));
    }
    const middle = box.getCenter(new THREE.Vector3());
    let at = middle.clone();
    let nearest = Infinity;
    for (const point of layout.points) {
      if (point.space !== space || point.layer !== 1) continue;
      const apart = Math.hypot(point.at[0] - middle.x, point.at[2] - middle.z);
      if (apart >= nearest) continue;
      nearest = apart;
      at = new THREE.Vector3(...point.at);
    }
    return {at, box};
  }

  private spaceAt([x, y]: Point): number {
    const map = this.bounce.layout?.map;
    if (!map) return -1;
    const column = Math.floor((x - map.x0) * 20);
    const row = Math.floor((y - map.y0) * 20);
    if (column < 0 || row < 0 || column >= map.cols || row >= map.rows) return -1;
    return map.space[row * map.cols + column];
  }

  dispose(): void {
    this.reach.dispose();
    this.bounce.dispose();
    this.reflections.dispose();
  }
}
