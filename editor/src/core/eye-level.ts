// The home seen at eye level, from inside it: the camera, the flight down into a room and back up, and what the view from above
// does without, a ceiling over the rooms and a sky behind the windows. Where the eye goes is eye-walk.ts's; scene.ts draws with
// this camera while it is on, every wall and tall thing shown.
import * as THREE from 'three';
import {EYE_HEIGHT_METRES, halfTurn} from './eye-walk.ts';
import {FILM_GLSL} from './inside-glsl.ts';
import {OUTSIDE_VIEW_GLSL, OutsideView} from './outside-view.ts';
import {floorStrips} from './open-plan.ts';
import {closed, cutWells, openedTo, prism, toShapes} from './plan-shapes.ts';
import type {Eye} from './eye-walk.ts';
import type {MultiPolygon, Outline, Room, WallPlan} from './types.ts';

/** The view from above as the flight leaves it or comes back to it (scene.ts): what it looks at, from where, how large. */
export interface ViewFromAbove {
  target: THREE.Vector3;
  /** The turn round the target and the tilt from straight above, radians, as three.js has them. */
  theta: number;
  phi: number;
  /** Metres of the home a pixel of the view shows. */
  metresPerPixel: number;
}

/** What the panels leave of the view, CSS pixels: the view's size and how much of it each side covers. */
export interface ViewFrame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The flight down into the home, or back up: how far along it is, and the frame of the view as it began. */
interface Flight {
  above: ViewFromAbove;
  leaving: boolean;
  share: number;
  from: ViewFrame;
}

/** The floor whose rooms get a ceiling: its walls, its rooms, and the staircases going up through it. */
export interface CeiledFloor {
  walls: WallPlan;
  rooms: Room[];
  wells: Outline[];
}

/** The light outside and in the rooms. */
export interface EyeLight {
  /** 0 at night, 1 by day. */
  daylight: number;
  /** How brightly a room is lit by its lamps, 0 to 1. */
  lampsOf: (room: string) => number;
  /** How much of the light is worked out for the home as it is (inside-light.ts), 0 to 1. */
  worked: number;
  /** How light it is round the eye by it; null: not known. */
  roundEye: number | null;
}

// How much of the free part of the view the eye takes in: its height, and at least and at most this much across.
const TALL_DEGREES = 62;
const NARROWEST_DEGREES = 58;
const WIDEST_DEGREES = 96;
const FLIGHT_SECONDS = 1.5;
// The first frames in a home may take long to prepare (its shaders): the flight waits for them, it does not jump.
const LONGEST_FLIGHT_STEP_SECONDS = 0.05;
// The flight begins as the view from above is, seen straight on with no perspective: from very far through a very long lens.
const LONG_LENS_DEGREES = 7;
// It ends looking at a point this far ahead of the eye.
const FLIGHT_END_METRES = 0.6;
const NEAR_METRES = 0.04;
const FAR_METRES = 140;
const CEILING_COLOR = 0xf4f1ea;
// A ceiling takes the light the room throws back up at it, which the view has no lights for: by day, and from a room's lamps.
const CEILING_DAY = 0.3;
const CEILING_NIGHT = 0.035;
const CEILING_LAMPS = 0.42;
const DAY_BOUNCE = new THREE.Color(0xfff8ee);
const LAMP_BOUNCE = new THREE.Color(0xffd9ae);
// The eye gets used to the light of the room it is in, as an eye does: at night a room with its lamps on is developed darker than
// from above, where it is one bright spot of a dark picture and here fills all of it, and a dark one lighter. By day it is as it is.
const EXPOSURE_LAMPLIT = 0.8;
const EXPOSURE_DARK = 1.5;
const GETS_USED_SECONDS = 0.45;
// To the dark more slowly, as an eye does: a light turned off is seen going, and only then what is there without it.
const GETS_USED_TO_DARK_SECONDS = 0.9;
// While the light that was worked out first comes in, the eye keeps up with it: the room is never seen burnt out, or black.
const KEEPS_UP_SECONDS = 0.06;
// By the light there is round the eye, once that is worked out: this much of it is developed as it is, by day and at night, and
// what is lighter or darker is made even by a part of the difference: a bright room still is brighter than a dim one, at night
// by much, when a lamp more or less is what one looks for.
const EVEN_LIGHT_DAY = 0.3;
const EVEN_LIGHT_NIGHT = 0.12;
const GETS_USED_SHARE_DAY = 0.8;
const GETS_USED_SHARE_NIGHT = 0.62;
const LEAST_EXPOSURE = 0.05;
// a garage with its door shut is dark, and looks it
const MOST_EXPOSURE = 2.8;
const EXPOSURE_SETTLED = 0.01;
// The shaft over a staircase, seen going up: as high as the floor above it.
const SHAFT_METRES = 2.6;
// What keeps the sun out over the rooms lies this much over them: right on the walls it let a line of sun in under itself, as
// a shadow begins only a little way behind what casts it.
const SUN_ROOF_OVER_METRES = 0.08;

const tangentOf = (degrees: number): number => Math.tan((degrees * Math.PI) / 360);

export class EyeLevel {
  readonly camera = new THREE.PerspectiveCamera(60, 1, NEAR_METRES, FAR_METRES);
  /** The sky and the ceilings: in the scene all the time, shown while the home is seen at eye level. */
  readonly group = new THREE.Group();
  /** How brightly the picture is developed, against the view from above. */
  exposure = 1;
  /** The home stands on the ground (a house); else it is a flat high over it. */
  grounded = false;

  /** What there is outside the windows besides the sky. */
  readonly outside: OutsideView;

  private readonly sky: SkyMesh;
  private readonly ceilings = new THREE.Group();
  private readonly ceilingOf = new Map<string, THREE.MeshStandardMaterial>();
  private frame: ViewFrame = {width: 1, height: 1, left: 0, right: 0, top: 0, bottom: 0};
  private flight: Flight | null = null;
  private shown = false;
  private cameAtOnce = false;
  /** The light has been worked out once since one came in: from then on it goes out as a light does. */
  private sawWorked = false;

  /** redraw: the view outside has come in between two frames. */
  constructor(redraw: () => void) {
    this.outside = new OutsideView(redraw);
    this.sky = skyMesh(this.outside.uniforms);
    this.group.add(this.sky, this.ceilings);
    this.group.visible = false;
  }

  /** The view is drawn with this camera now: in the home, or on the way into it or out of it. */
  get on(): boolean {
    return this.shown;
  }
  /** On the way into the home or out of it. */
  get flying(): boolean {
    return this.flight !== null;
  }
  /** On the way out of it. */
  get leaving(): boolean {
    return this.flight?.leaving === true;
  }

  /** From above into the home; animated: the flight down (turned back on its way out: from where it is). */
  enter(above: ViewFromAbove, animated: boolean): void {
    this.shown = true;
    this.group.visible = true;
    this.cameAtOnce = !animated;
    this.flight = animated ? {above, leaving: false, share: this.flightLeft(), from: this.frame} : null;
  }

  /** Out of the home, to a view from above; not animated: at once. */
  leave(above: ViewFromAbove, animated: boolean): void {
    if (!this.shown) return;
    if (animated) this.flight = {above, leaving: true, share: this.flightLeft(), from: this.frame};
    else this.close();
  }

  /** How much of a flight is done already when it turns back half way. */
  private flightLeft(): number {
    return this.flight ? 1 - this.flight.share : 0;
  }

  private close(): void {
    this.flight = null;
    this.shown = false;
    this.group.visible = false;
    this.exposure = 1;
    this.sawWorked = false;
  }

  /** One frame of the flight, `seconds` long; true while it is on. Once a flight out is over, the view is off (`on`). */
  stepFlight(seconds: number): boolean {
    const {flight} = this;
    if (!flight) return false;
    flight.share += Math.min(LONGEST_FLIGHT_STEP_SECONDS, seconds) / FLIGHT_SECONDS;
    if (flight.share < 1) return true;
    if (flight.leaving) this.close();
    else this.flight = null;
    return true;
  }

  setFrame(frame: ViewFrame): void {
    this.frame = frame;
  }

  /** What a pixel of the view takes of the picture's plane a metre ahead: a drag turns the view by it, as if holding the home. */
  tangentPerPixel(frame = this.frame): number {
    const width = freeWidth(frame);
    const height = freeHeight(frame);
    const across = tangentOf(TALL_DEGREES) * (width / height);
    const wanted = Math.min(tangentOf(WIDEST_DEGREES), Math.max(tangentOf(NARROWEST_DEGREES), across));
    return (2 * wanted) / width;
  }

  /** How far to each side of the middle of the picture one sees, radians. */
  halfView(): number {
    return Math.atan((this.tangentPerPixel() * freeWidth(this.frame)) / 2);
  }

  /** Puts the camera where the eye is, or where the flight has got to. */
  place(eye: Eye): void {
    const from = new THREE.Vector3(eye.p[0], eye.z + EYE_HEIGHT_METRES, -eye.p[1]);
    const {flight} = this;
    if (!flight) {
      this.lens(this.tangentPerPixel(), NEAR_METRES, this.frame);
      this.camera.position.copy(from);
      this.camera.lookAt(from.clone().add(directionOf(eye.yaw, eye.pitch)));
      this.camera.updateMatrixWorld();
      this.paintSky(1);
      return;
    }
    const {above} = flight;
    // 0: the view from above, 1: the eye's
    const share = eased(flight.leaving ? 1 - flight.share : flight.share);
    // the panels may cover another part of the view from inside: one goes over into the other too
    const [frameAbove, frameInside] = flight.leaving ? [this.frame, flight.from] : [flight.from, this.frame];
    const frame = frameBetween(frameAbove, frameInside, share);
    // the way the camera looks: turned and tilted from the one to the other, the short way round
    const yawAbove = Math.atan2(Math.cos(above.theta), -Math.sin(above.theta));
    const pitchAbove = above.phi - Math.PI / 2;
    const yaw = yawAbove + halfTurn(eye.yaw - yawAbove) * share;
    const pitch = pitchAbove + (eye.pitch - pitchAbove) * share;
    const ahead = directionOf(yaw, pitch);
    // the lens and the size of what it sees go evenly, each step as many times larger as the one before; how far off the
    // camera is comes from the two
    const longLens = (2 * tangentOf(LONG_LENS_DEGREES)) / freeHeight(frameAbove);
    const eyeLens = this.tangentPerPixel(frameInside);
    const lens = between(longLens, eyeLens, share);
    const eyeScale = eyeLens * FLIGHT_END_METRES;
    const scale = between(above.metresPerPixel, eyeScale, share);
    const distance = scale / lens;
    // what is looked at moves as the view closes in on it, so the place it goes to does not run away on the screen
    const eyeTarget = from.clone().addScaledVector(directionOf(eye.yaw, eye.pitch), FLIGHT_END_METRES);
    const spread = above.metresPerPixel - eyeScale;
    const left = Math.abs(spread) < 1e-9 ? 1 - share : (scale - eyeScale) / spread;
    const target = eyeTarget.clone().lerp(above.target, Math.min(1, Math.max(0, left)));
    this.lens(lens, Math.max(NEAR_METRES, Math.min(20, distance * 0.25)), frame);
    this.camera.position.copy(target).addScaledVector(ahead, -distance);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
    this.paintSky(THREE.MathUtils.smoothstep(share, 0.25, 0.85));
  }

  /** The lens by what a pixel takes in; the middle of the picture is the middle of the view's free part. */
  private lens(tangentPerPixel: number, near: number, frame: ViewFrame): void {
    const {width, height, left, right, top, bottom} = frame;
    this.camera.fov = (2 * Math.atan((tangentPerPixel * height) / 2) * 180) / Math.PI;
    this.camera.aspect = width / height;
    this.camera.near = near;
    this.camera.far = FAR_METRES + near;
    this.camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
  }

  // ---------- the ceilings ----------

  /**
   * A ceiling over each room under a roof (none over a terrace with a railing), open over the staircases that go up; over
   * the walls between them too, where a passage as high as the room would show a strip of the sky.
   */
  setCeilings(floor: CeiledFloor | null): void {
    for (const mesh of this.ceilings.children as THREE.Mesh[]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.ceilings.clear();
    this.ceilingOf.clear();
    if (!floor) return;
    const {walls, rooms, wells} = floor;
    const add = (geometry: THREE.BufferGeometry, name: string): void => {
      const material = new THREE.MeshStandardMaterial({color: CEILING_COLOR, roughness: 0.96});
      const mesh = new THREE.Mesh(geometry, material);
      // the light comes in from above, as in the view from above: through the ceiling
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.raycast = () => {};
      this.ceilings.add(mesh);
      this.ceilingOf.set(name, material);
    };
    // a room's own ceiling goes on over the strip where the wall to a room open to it was, as its floor does
    const outlineOf = (room: Room): MultiPolygon =>
      [room.polygon, ...floorStrips({rooms}, room)].map(outline => [closed(outline)]);
    const drawn = rooms.filter(room => !room.solid && room.polygon.length >= 3);
    for (const room of drawn) {
      if (hasRailing(room)) continue;
      add(facingDown(cutWells(outlineOf(room), wells), walls.height), room.id);
    }
    const between = openedTo(walls.footprint, drawn.flatMap(outlineOf));
    add(facingDown(cutWells(between, wells), walls.height), BETWEEN_ROOMS);
    this.addSunRoof([...drawn.filter(room => !hasRailing(room)).map(outlineOf), between], walls.height);
    for (const [index, well] of wells.entries()) add(shaftOver(well, walls.height), `${SHAFT}${index}`);
  }

  /** Never drawn: it only casts the sun's shadow, over the rooms and the walls between them. */
  private addSunRoof(outlines: MultiPolygon[], height: number): void {
    for (const outline of outlines) {
      const material = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const roof = new THREE.Mesh(facingDown(outline, height + SUN_ROOF_OVER_METRES), material);
      roof.castShadow = true;
      roof.raycast = () => {};
      this.ceilings.add(roof);
    }
  }

  /** The sky and the ceilings in the light there is now. */
  setLight({daylight, lampsOf, worked}: EyeLight): void {
    this.sky.material.uniforms.daylight.value = daylight;
    // the light the room does throw back takes this one's place
    const stand = 1 - worked;
    const day = CEILING_NIGHT + (CEILING_DAY - CEILING_NIGHT) * daylight;
    for (const [name, material] of this.ceilingOf) {
      const lamps = lampsOf(name) * CEILING_LAMPS * (1 - 0.6 * daylight) * stand;
      material.emissive.copy(DAY_BOUNCE).multiplyScalar(day * stand);
      material.emissive.r += LAMP_BOUNCE.r * lamps;
      material.emissive.g += LAMP_BOUNCE.g * lamps;
      material.emissive.b += LAMP_BOUNCE.b * lamps;
    }
  }

  /** The eye gets used to the light of the room it is in, and to the view from above's on the way out; true: not yet. */
  adapt(light: EyeLight, room: string | null, seconds: number): boolean {
    const wanted = this.leaving ? 1 : exposureFor(light, room);
    // inside at once (motion reduced), it is used to it at once
    const comingIn = !this.leaving && light.worked > 0 && light.worked < 1;
    const darker = wanted > this.exposure;
    let takes = GETS_USED_SECONDS;
    if (comingIn && (!darker || !this.sawWorked)) takes = KEEPS_UP_SECONDS;
    else if (darker && !this.leaving) takes = GETS_USED_TO_DARK_SECONDS;
    if (light.worked === 1) this.sawWorked = true;
    const left = this.cameAtOnce ? 0 : Math.exp(-seconds / takes);
    this.cameAtOnce = false;
    // by how many times it is off, as an eye goes
    this.exposure = wanted * (this.exposure / wanted) ** left;
    if (Math.abs(this.exposure / wanted - 1) > EXPOSURE_SETTLED) return true;
    this.exposure = wanted;
    return false;
  }

  // ---------- the sky ----------

  /** The studio behind the home seen from above (scene.ts backdrop), which the sky comes out of on the way down. */
  setStudio(inner: THREE.Color, outer: THREE.Color): void {
    this.sky.material.uniforms.studioIn.value.copy(inner);
    this.sky.material.uniforms.studioOut.value.copy(outer);
  }
  /** How high the ground is round the home, metres. */
  setGround(y: number): void {
    this.sky.material.uniforms.groundY.value = y;
  }
  /** The sky is developed as the home is (inside-light.ts): its uniforms, before the first frame. */
  developLike({htInside, htFilm}: Record<string, THREE.IUniform>): void {
    Object.assign(this.sky.material.uniforms, {htInside, htFilm});
  }
  /** How far the sky has come out of the studio, 0 to 1. */
  get skyShown(): number {
    return this.sky.material.uniforms.amount.value;
  }
  private paintSky(amount: number): void {
    const {uniforms} = this.sky.material;
    uniforms.amount.value = amount;
    uniforms.grounded.value = this.grounded ? 1 : 0;
    uniforms.aspect.value = this.frame.width / this.frame.height;
  }

  dispose(): void {
    this.setCeilings(null);
    this.outside.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
  }
}

/** How brightly the light there is should be developed, against the view from above. */
function exposureFor({daylight, lampsOf, worked, roundEye}: EyeLight, room: string | null): number {
  // one lamp makes most of the difference, the next ones less
  const lit = Math.sqrt(room === null ? 0 : lampsOf(room));
  const atNight = between(EXPOSURE_DARK, EXPOSURE_LAMPLIT, lit);
  const supposed = atNight + (1 - atNight) * daylight;
  if (roundEye === null || worked === 0) return supposed;
  const even = between(EVEN_LIGHT_NIGHT, EVEN_LIGHT_DAY, daylight);
  const share = shareAt(daylight);
  const wanted = (even / Math.max(roundEye, 1e-3)) ** share;
  const measured = Math.min(MOST_EXPOSURE, Math.max(LEAST_EXPOSURE, wanted));
  return supposed * (measured / supposed) ** worked;
}

// How much of a difference in light the eye makes even.
const shareAt = (daylight: number): number => between(GETS_USED_SHARE_NIGHT, GETS_USED_SHARE_DAY, daylight);

/** The light round the eye this much developing is for (exposureFor): what is lighter than that glares. */
export const lightFor = (exposure: number, daylight: number): number =>
  between(EVEN_LIGHT_NIGHT, EVEN_LIGHT_DAY, daylight) * Math.max(exposure, 1e-3) ** (-1 / shareAt(daylight));

const BETWEEN_ROOMS = ' between';
const SHAFT = ' shaft';

const hasRailing = (room: Room): boolean => (room.rail ?? []).some(height => (height ?? 0) > 0);

const freeWidth = (frame: ViewFrame): number => Math.max(1, frame.width - frame.left - frame.right);
const freeHeight = (frame: ViewFrame): number => Math.max(1, frame.height - frame.top - frame.bottom);

/** The view's size now, what the panels cover of it on the way from one frame to another. */
function frameBetween(from: ViewFrame, to: ViewFrame, share: number): ViewFrame {
  const part = (side: 'left' | 'right' | 'top' | 'bottom'): number =>
    from[side] + (to[side] - from[side]) * share;
  return {...to, left: part('left'), right: part('right'), top: part('top'), bottom: part('bottom')};
}

const eased = (share: number): number => share * share * (3 - 2 * share);

/** Between two sizes, evenly by how many times larger the one is than the other. */
const between = (from: number, to: number, share: number): number =>
  Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * share);

/** The way an eye looks, as three.js has it: the plan's (x, y) is its (x, −z), up is y. */
const directionOf = (yaw: number, pitch: number): THREE.Vector3 =>
  new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.sin(yaw) * Math.cos(pitch));

/** A shape on the plan as a surface seen from under it, at a height. */
function facingDown(shape: MultiPolygon, height: number): THREE.BufferGeometry {
  const geometry = new THREE.ShapeGeometry(toShapes(shape));
  // turned over, the plan's y would run the other way: laid like a floor, then each triangle turned round
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, height, 0);
  const index = geometry.getIndex();
  if (index)
    for (let i = 0; i < index.count; i += 3) {
      const second = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, second);
    }
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, -1, 0);
  return geometry;
}

/** The walls and the ceiling over a staircase that goes up through the floor over it: what one sees looking up it. */
function shaftOver(well: Outline, height: number): THREE.BufferGeometry {
  const ring = closed(well);
  const top = height + SHAFT_METRES;
  const positions: number[] = [];
  const quad = (a: [number, number], b: [number, number]): void => {
    const [ax, ay] = a;
    const [bx, by] = b;
    positions.push(ax, height, -ay, bx, height, -by, bx, top, -by);
    positions.push(ax, height, -ay, bx, top, -by, ax, top, -ay);
  };
  // its inside faces the staircase, whichever way round the outline goes
  const inward = signedArea(ring) > 0;
  for (let i = 1; i < ring.length; i++) quad(ring[inward ? i : i - 1], ring[inward ? i - 1 : i]);
  const lid = facingDown([[ring]], top).toNonIndexed();
  positions.push(...lid.getAttribute('position').array);
  lid.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const signedArea = (ring: [number, number][]): number => {
  let sum = 0;
  for (let i = 1; i < ring.length; i++) sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  return sum / 2;
};

type SkyMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

// By day it is lighter outside than in the rooms: seen from them the sky and the garden are a little burnt out, as in a photo.
// What shines in the room from the windows shines much more than what one sees through them.
const OUTSIDE_LIGHT = 2.3;
const OUTSIDE_REFLECTED = 5;

/**
 * What is outside the windows: a plain sky, light at the horizon, with a few stars at night; under it the ground a house
 * stands on, or a haze far down for a flat, and before them the view there is (outside-view.ts). Drawn over the whole picture
 * behind everything, by where each pixel looks, whichever camera it is.
 */
function skyMesh(outside: Record<string, THREE.IUniform>): SkyMesh {
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      daylight: {value: 1},
      amount: {value: 1},
      grounded: {value: 0},
      groundY: {value: 0},
      aspect: {value: 1},
      eye: {value: new THREE.Vector3()},
      fromScreen: {value: new THREE.Matrix4()},
      studioIn: {value: new THREE.Color()},
      studioOut: {value: new THREE.Color()},
      htInside: {value: 0},
      htFilm: {value: 0},
      ...outside,
    },
    vertexShader: 'varying vec2 at;void main(){at=position.xy;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `
varying vec2 at;
uniform float daylight, amount, grounded, groundY, aspect;
uniform vec3 eye, studioIn, studioOut;
uniform mat4 fromScreen;
uniform float htInside,htFilm;
${OUTSIDE_VIEW_GLSL}
${FILM_GLSL}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
  vec4 far=fromScreen*vec4(at,1.,1.);
  vec3 look=normalize(far.xyz/far.w-eye);
  float up=look.y;
  vec3 horizon=mix(vec3(.026,.038,.082),vec3(.80,.89,.95),daylight);
  vec3 zenith=mix(vec3(.006,.011,.035),vec3(.22,.46,.76),daylight);
  vec3 sky=mix(horizon,zenith,pow(clamp(up,0.,1.),.55));
  // thin high clouds by day
  vec2 aloft=look.xz/max(up+.12,.05);
  float veil=noise(aloft*1.3)*.6+noise(aloft*3.1+7.)*.3+noise(aloft*7.+3.)*.1;
  sky=mix(sky,vec3(1.),smoothstep(.5,.95,veil)*.5*daylight*smoothstep(.02,.25,up));
  // stars at night: a few, faint
  vec2 grid=vec2(atan(look.z,look.x)*60.,up*70.);
  float star=step(.985,hash(floor(grid)))*exp(-dot(fract(grid)-.5,fract(grid)-.5)*60.);
  sky+=star*.5*(1.-daylight)*smoothstep(.05,.3,up);
  vec3 below=mix(vec3(.010,.015,.034),vec3(.58,.67,.73),daylight);
  vec3 haze=mix(horizon,below,smoothstep(0.,-.45,up));
  if(up<0.&&grounded>.5){
    float reach=(groundY-eye.y)/up;
    vec2 spot=eye.xz+look.xz*reach;
    float grass=noise(spot*.35)*.6+noise(spot*1.7)*.4;
    vec3 lawn=mix(vec3(.012,.020,.024),vec3(.24,.33,.17),daylight)*(.8+.4*grass);
    haze=mix(horizon,lawn,exp(-max(reach,0.)/26.));
  }
  vec3 outside=mix(haze,sky,smoothstep(-.012,.012,up));
  vec4 view=htOutside(look,eye,groundY,daylight);
  outside=outside*(1.-view.a)+view.rgb;
  if(htInside>0.){
    vec3 bright=outside*mix(1.,${OUTSIDE_LIGHT.toFixed(2)},daylight);
    // taken for the reflections (room-reflections.ts) it is developed as the home then is
    vec3 taken=NeutralToneMapping(outside*mix(1.,${OUTSIDE_REFLECTED.toFixed(1)},daylight));
    outside=mix(outside,htFilm>0.?htFilmed(bright):taken,htInside);
  }
  // the studio the home stands in seen from above: scene.ts backdrop
  vec2 p=(at*.5+.5-vec2(.5,.6))*vec2(aspect,1.)/(.5*max(aspect,1.));
  vec3 studio=mix(studioIn,studioOut,smoothstep(.1,1.4,length(p)));
  gl_FragColor=vec4(mix(studio,outside,amount),1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(hash(gl_FragCoord.xy)-.5)/255.;
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    material.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    material.uniforms.fromScreen.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    material.uniformsNeedUpdate = true;
  };
  mesh.frustumCulled = false;
  mesh.renderOrder = -1e3;
  mesh.raycast = () => {};
  return mesh;
}
