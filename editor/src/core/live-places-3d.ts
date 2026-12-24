// The live places of an item from parts (live-places.ts) in 3D: digits and bars that glow on its surface, lights, and parts
// that turn. They stand on the thing in its own coordinates and are kept out of its merging, as an appliance's on-look is
// (power-looks.ts), so a new reading changes them in place. With nothing linked they are as in a thing that is off.
// What cannot be made out costs nothing (D-157): from across the home, from behind and off the screen the digits, the bar and
// the light are not drawn, a reading that comes meanwhile is only kept, and a fan's blades stand still. The digits are painted
// as they are drawn, so a display nobody has come near has no picture at all.
import * as THREE from 'three';
import {
  FIGURE_HEIGHT,
  UNDER_GAP,
  UNIT_GAP,
  digitsLayout,
  figuresHeight,
  sampleOf,
  tailOf,
} from './live-digits.ts';
import {barShare, livePlaces, placeValue} from './live-places.ts';
import {STATE_VALUE} from './live-signal.ts';
import {PowerLook} from './power-looks.ts';
import type {TextWidth} from './live-digits.ts';
import type {LiveReading, LiveValue} from './live-signal.ts';
import type {SwitchPower} from './switches.ts';
import type {LiveBar, LiveDigits, LiveLight, LivePlace, LiveTurn, PartsItem} from './types.ts';

/** How far a lit place stands off the surface it is on. */
const OFF_SURFACE_METRES = 0.0015;
/** A display's picture: its height, and the most it is wide, px. */
const DIGITS_PX = 128;
const MOST_DIGITS_PX = 1024;
/** Heavy strokes are still there when the digits are a few pixels high. */
const DIGITS_WEIGHT = 700;
const DIGITS_ANISOTROPY = 8;
const DIGITS_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
/** What a display shows while Home Assistant does not answer. */
const NO_READING: Pick<LiveValue, 'text' | 'unit'> = {text: '– –', unit: ''};
const NO_READING_OPACITY = 0.45;
/** A bar's empty part. */
const TRACK_OPACITY = 0.2;
/** A light while off: its colour, this dark. */
const UNLIT_SHARE = 0.22;
/** How far a light blooms, times its size, and between which sizes: seen from across the room, but not a lamp. */
const HALO_TIMES = 4;
const HALO_METRES: [number, number] = [0.06, 0.5];
const TURNS_PER_SECOND = 1.1;
/** The slowest a fan with a speed turns, as a share of its fastest. */
const SLOWEST_TURN = 0.3;
/** Seconds of one step at most: after the page was hidden the blades do not jump. */
const LONGEST_STEP_SECONDS = 0.1;
/** How full a bar is in a sample. */
const SAMPLE_SHARE = 0.55;
// The least that is drawn, in the screen's own pixels: a phone's fine screen shows digits a coarse one of its size does not.
/** Digits this high cannot be read; from the second height on they are at their brightest, so they do not jump out. */
const UNREADABLE_PX = 4;
const READABLE_PX = 5;
/** A bar's or a light's thinner side, and a glow. */
const LEAST_FACE_PX = 0.5;
const LEAST_HALO_PX = 3;

/** How a thing is seen in the view now. */
export interface PlacesView {
  /** From the thing's own coordinates to the camera's: x across the screen, y up it, z to the eye, metres. */
  toCamera: THREE.Matrix4;
  /** The screen's own pixels, not CSS ones. */
  pixelsPerMetre: number;
  /** On the screen, and not hidden. */
  isSeen: boolean;
  /** So large that its parts are seen turning (climate-detail.ts, the catalog's appliances). */
  isClose: boolean;
}

/** What the thing's entity tells. */
interface PlaceState {
  on: boolean;
  power?: SwitchPower;
}

/** One place, drawn. */
interface ShownPlace {
  /**
   * Shows the state as far as it can be made out in the view (null: all of it) and tells in a word what is drawn of it, the
   * same word for the same picture; '': nothing.
   */
  show(state: PlaceState, view: PlacesView | null): string;
  /** Turns, by so many seconds. */
  step?(seconds: number): void;
}

const noHit = (): void => {};
const rad = THREE.MathUtils.degToRad;

const glowing = (colour: string, opacity: number = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    color: colour,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

/** A place's own plane: x to its right and y up as one looks at it, z out of the surface. */
function planeOf(look: PowerLook, {at, tilt}: Pick<LiveDigits, 'at' | 'tilt'>): THREE.Group {
  const plane = new THREE.Group();
  plane.position.set(...at);
  if (tilt) plane.rotation.set(rad(tilt[0]), rad(tilt[1]), rad(tilt[2]));
  look.parts.add(plane);
  return plane;
}

/** A flat shape on a place's plane; its material goes with it. */
function flat(
  plane: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.MeshBasicMaterial,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = OFF_SURFACE_METRES;
  mesh.raycast = noHit;
  geometry.addEventListener('dispose', () => {
    material.map?.dispose();
    material.dispose();
  });
  plane.add(mesh);
  return mesh;
}

const faceToCamera = new THREE.Matrix4();
const stretch = new THREE.Matrix4();
/** How many pixels a metre of a place's plane takes, across it and up it; none from behind and off the screen. */
function pixelsOnFace(look: PowerLook, plane: THREE.Group, view: PlacesView | null): [number, number] {
  if (!view) return [Infinity, Infinity];
  if (!view.isSeen) return [0, 0];
  plane.updateMatrix();
  stretch.makeScale(...look.parts.scale.toArray());
  faceToCamera.multiplyMatrices(view.toCamera, stretch).multiply(plane.matrix);
  const [acrossX, acrossY, , , upX, upY] = faceToCamera.elements;
  // the plane's right and up go round against the clock only from its front
  if (acrossX * upY - acrossY * upX <= 0) return [0, 0];
  return [Math.hypot(acrossX, acrossY) * view.pixelsPerMetre, Math.hypot(upX, upY) * view.pixelsPerMetre];
}

/** The thinner side of a place on the screen, pixels. */
const thinnest = ([width, height]: [number, number], [across, up]: [number, number]): number =>
  Math.min(width * across, height * up);

/** Writes a reading, at the size the sample has: from 9 to 10 the digits neither shrink nor move their unit. */
function drawDigits(
  context: CanvasRenderingContext2D,
  value: Pick<LiveValue, 'text' | 'unit'>,
  sample: string,
): void {
  const {width, height} = context.canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#ffffff';
  // a degree sign is as high as the digits
  const isSign = value.unit === '°';
  const text = isSign ? value.text + value.unit : value.text;
  const unit = isSign ? '' : value.unit;
  const setSize = (size: number): void => {
    context.font = `${DIGITS_WEIGHT} ${size}px ${DIGITS_FONT}`;
  };
  // measured large: a browser rounds the widths of small text
  const widthOf: TextWidth = (words, size) => {
    setSize(DIGITS_PX);
    return (context.measureText(words).width * size) / DIGITS_PX;
  };
  const widest = widthOf(sample, 1) > widthOf(text, 1) ? sample : text;
  const {size, unitSize, isUnder} = digitsLayout({text: widest, unit}, [width, height], widthOf);
  const figures = size * FIGURE_HEIGHT;
  if (isUnder) {
    const total = figures + size * UNDER_GAP + unitSize * (FIGURE_HEIGHT + tailOf(unit));
    const baseline = (height - total) / 2 + figures;
    context.textAlign = 'center';
    setSize(size);
    context.fillText(text, width / 2, baseline);
    setSize(unitSize);
    context.fillText(unit, width / 2, baseline + size * UNDER_GAP + unitSize * FIGURE_HEIGHT);
    return;
  }
  const total = widthOf(text, size) + (unit ? widthOf(unit, unitSize) + size * UNIT_GAP : 0);
  const left = (width - total) / 2;
  const tail = Math.max(size * tailOf(text), unitSize * tailOf(unit));
  const baseline = (height - figures - tail) / 2 + figures;
  context.textAlign = 'left';
  setSize(size);
  context.fillText(text, left, baseline);
  if (!unit) return;
  context.textAlign = 'right';
  setSize(unitSize);
  context.fillText(unit, left + total, baseline);
}

function digitsLook(look: PowerLook, place: LiveDigits): ShownPlace {
  const [width, height] = place.size;
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const texture = canvas && new THREE.CanvasTexture(canvas);
  if (texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    // the view looks at a front from aside and above: without it the digits blur across
    texture.anisotropy = DIGITS_ANISOTROPY;
  }
  const material = glowing(place.color);
  material.map = texture;
  const plane = planeOf(look, place);
  const face = flat(plane, new THREE.PlaneGeometry(width, height), material);
  let reads: Pick<LiveValue, 'text' | 'unit'> = NO_READING;
  let painted: string | undefined;
  // painted only when it is about to be drawn: a reading that comes while nobody can read it costs nothing
  face.onBeforeRender = () => {
    const words = reads.text + ' ' + reads.unit;
    if (!canvas || !texture || words === painted) return;
    if (painted === undefined) {
      canvas.height = DIGITS_PX;
      canvas.width = Math.min(
        MOST_DIGITS_PX,
        Math.max(DIGITS_PX / 2, Math.round((DIGITS_PX * width) / height)),
      );
    }
    painted = words;
    const context = canvas.getContext('2d');
    if (!context) return;
    drawDigits(context, reads, sampleOf(place).text);
    texture.needsUpdate = true;
  };
  return {
    show({power}, view) {
      const reading = power?.live;
      const isAnswering = !!reading && !!power?.ok;
      // an entity that answers and has no number (a relay) leaves them dark
      const value = isAnswering ? placeValue(place, reading) : NO_READING;
      face.visible = !!power && !!value && (!isAnswering || reading.isShown);
      if (!face.visible || !value) return '';
      const pixels = figuresHeight(place, value) * Math.min(...pixelsOnFace(look, plane, view));
      face.visible = pixels > UNREADABLE_PX;
      if (!face.visible) return '';
      reads = value;
      const brightness = value === NO_READING ? NO_READING_OPACITY : 1;
      material.opacity = brightness * THREE.MathUtils.smoothstep(pixels, UNREADABLE_PX, READABLE_PX);
      return value.text + ' ' + value.unit;
    },
  };
}

function barLook(look: PowerLook, place: LiveBar): ShownPlace {
  const [width, height] = place.size;
  const rises = height > width;
  const plane = planeOf(look, place);
  const track = flat(plane, new THREE.PlaneGeometry(width, height), glowing(place.color, TRACK_OPACITY));
  // it grows from its left end, or from its bottom
  const geometry = new THREE.PlaneGeometry(width, height);
  geometry.translate(rises ? 0 : width / 2, rises ? height / 2 : 0, 0);
  const fill = flat(plane, geometry, glowing(place.color));
  fill.position.set(rises ? 0 : -width / 2, rises ? -height / 2 : 0, OFF_SURFACE_METRES * 1.5);
  return {
    show({power}, view) {
      const reading = power?.ok ? power.live : undefined;
      const value = reading?.isShown ? placeValue(place, reading) : undefined;
      const onFace = pixelsOnFace(look, plane, view);
      const share = value ? barShare(place, value) : 0;
      track.visible = !!value && thinnest(place.size, onFace) >= LEAST_FACE_PX;
      fill.visible = track.visible && share > 0;
      fill.scale[rises ? 'y' : 'x'] = Math.max(share, 0.001);
      return track.visible ? `bar ${share}` : '';
    },
  };
}

function lightLook(look: PowerLook, place: LiveLight): ShownPlace {
  const [width, height] = place.size;
  const lit = new THREE.Color(place.color);
  const unlit = place.off ? new THREE.Color(place.off) : lit.clone().multiplyScalar(UNLIT_SHARE);
  const shape = place.round ? new THREE.CircleGeometry(0.5, 28) : new THREE.PlaneGeometry(1, 1);
  shape.scale(width, height, 1);
  const plane = planeOf(look, place);
  const face = flat(plane, shape, glowing(place.color));
  const bloom = Math.min(HALO_METRES[1], Math.max(HALO_METRES[0], Math.max(width, height) * HALO_TIMES));
  const halo = look.halo([0, 0, OFF_SURFACE_METRES * 4], lit.getHex(), bloom, 0.6);
  plane.add(halo);
  return {
    show({on}, view) {
      face.visible = thinnest(place.size, pixelsOnFace(look, plane, view)) >= LEAST_FACE_PX;
      face.material.color.copy(on ? lit : unlit);
      // the glow is what tells from across the room that the thing is on: it stays as long as it is a few pixels
      const glow = !view ? Infinity : view.isSeen ? bloom * view.pixelsPerMetre : 0;
      halo.visible = on && glow >= LEAST_HALO_PX;
      return face.visible || halo.visible ? `light ${on}` : '';
    },
  };
}

/** Whether a built part (parts.ts buildItem) comes from one of these entries of the item's parts. */
function isFrom(object: THREE.Object3D, entries: number[]): boolean {
  const index = /^parts\[(\d+)\]/.exec(String(object.userData.path))?.[1];
  return index !== undefined && entries.includes(Number(index));
}

function turnLook(look: PowerLook, place: LiveTurn, built: THREE.Group, bake: Bake): ShownPlace {
  const pivot = new THREE.Group();
  pivot.position.set(...place.at);
  look.parts.add(pivot);
  const turning = new THREE.Group();
  for (const object of built.children.filter(child => isFrom(child, place.parts))) {
    object.position.sub(pivot.position);
    turning.add(object);
  }
  // they turn as one, so they are drawn as one: a mesh for each of their materials
  pivot.add(bake(turning));
  let speed = 1;
  return {
    show({power}) {
      const share = power?.live?.values.percentage;
      speed = share ? SLOWEST_TURN + (1 - SLOWEST_TURN) * Math.min(1, share.number / 100) : 1;
      return '';
    },
    step(seconds) {
      const turned = pivot.rotation[place.axis] + seconds * speed * TURNS_PER_SECOND * Math.PI * 2;
      pivot.rotation[place.axis] = turned % (Math.PI * 2);
    },
  };
}

function shownPlace(look: PowerLook, place: LivePlace, built: THREE.Group, bake: Bake): ShownPlace {
  if (place.kind === 'digits') return digitsLook(look, place);
  if (place.kind === 'bar') return barLook(look, place);
  if (place.kind === 'light') return lightLook(look, place);
  return turnLook(look, place, built, bake);
}

/** Merges a model's parts by their materials (furniture3d.ts). */
type Bake = (parts: THREE.Group) => THREE.Group;

/** The live places of one thing. */
export class LivePlaces {
  private readonly places: ShownPlace[];
  private state: PlaceState = {on: false};
  /** null: all is shown, however small (the catalog's picture, a thing's own window). */
  private view: PlacesView | null = null;
  private drawn = '';
  private isChanged = false;

  constructor(places: ShownPlace[]) {
    this.places = places;
    this.show();
  }

  private show(): void {
    const drawn = this.places.map(place => place.show(this.state, this.view)).join('|');
    if (drawn !== this.drawn) this.isChanged = true;
    this.drawn = drawn;
  }

  /** The thing's entity tells something new. */
  set(on: boolean, power?: SwitchPower): void {
    this.state = {on, power};
    this.show();
  }

  /** The view has moved, or the thing in it; null: show all of it. */
  see(view: PlacesView | null): void {
    this.view = view;
    this.show();
    // seen in the frame that asks
    this.isChanged = false;
  }

  /** Whether the picture has changed since it was asked last: a reading nobody can see changes nothing. */
  takeChange(): boolean {
    const {isChanged} = this;
    this.isChanged = false;
    return isChanged;
  }

  /** Whether it has parts that turn while it is on. */
  hasTurning(): boolean {
    return this.places.some(place => place.step);
  }

  /** Whether they are turning now, and are seen to. */
  isTurning(): boolean {
    return this.state.on && this.hasTurning() && (!this.view || (this.view.isSeen && this.view.isClose));
  }

  step(seconds: number): void {
    const time = Math.min(LONGEST_STEP_SECONDS, Math.max(0, seconds));
    for (const place of this.places) place.step?.(time);
  }
}

/**
 * Puts an item's live places on it; inner holds the built parts, before they are merged, and is stretched as the item is.
 * null: it has none.
 */
export function livePlacesOf(
  inner: THREE.Group,
  built: THREE.Group,
  item: PartsItem,
  bake: Bake,
): LivePlaces | null {
  const places = livePlaces(item);
  if (!places.length) return null;
  const look = new PowerLook(inner);
  // merged, the parts have the item's stretch in them; what stays apart keeps it on itself
  look.parts.scale.copy(inner.scale);
  return new LivePlaces(places.map(place => shownPlace(look, place, built, bake)));
}

/**
 * The state a thing is pictured in where nothing is linked to it (the catalog, its window): on, with its samples; with none
 * where what is linked has no numbers.
 */
export function samplePower(item: PartsItem, hasNumbers: boolean = true): SwitchPower {
  const values: LiveReading['values'] = {};
  if (!hasNumbers) return {on: true, ok: true, icon: 'power', live: {isShown: true, values}};
  for (const place of livePlaces(item)) {
    if (place.kind !== 'digits' && place.kind !== 'bar') continue;
    const key = place.value ?? STATE_VALUE;
    const known = values[key];
    const min = place.kind === 'bar' ? (place.min ?? 0) : (known?.min ?? 0);
    const max = place.kind === 'bar' ? (place.max ?? 100) : (known?.max ?? 100);
    const {text, unit} = place.kind === 'digits' ? sampleOf(place) : {text: '', unit: ''};
    values[key] = {
      number: min + SAMPLE_SHARE * (max - min),
      text: text || known?.text || '',
      unit: unit || known?.unit || '',
      min,
      max,
    };
  }
  return {on: true, ok: true, icon: 'power', live: {isShown: true, values}};
}
