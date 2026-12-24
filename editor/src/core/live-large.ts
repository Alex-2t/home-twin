// The display of a user's own thing made large enough to be read in the 3D of a whole room. A real display is a few
// centimetres, and on a wall tablet a room opened takes about 150 pixels a metre: digits 2 cm high are 3 pixels there. So the
// thing's display is drawn larger than the real one, as large as the free part of the side it is on lets it, and where no
// digits that are read can stand, a bar shows the number instead. Used by the service that draws the models (the ai-build
// repository) on every drawing, whatever the model that drew it made of its display: it is measured here, not asked.
// Works without WebGL.
import * as THREE from 'three';
import {displaysFor, figuresHeight, sampleOf} from './live-digits.ts';
import type {Words} from './live-digits.ts';
import {livePlaces} from './live-places.ts';
import {LIMITS, buildItem, expand} from './parts.ts';
import type {LiveBar, LiveDigits, LivePlace, PartsItem, ProfilePart, Vec3} from './types.ts';

/** Figures this high are read in a room opened. */
export const READ_METRES = 0.045;
/** Smaller figures than this are not worth a larger display: a bar tells more. */
const LEAST_METRES = 0.025;
/** Figures this high are read at a glance from across the whole home; larger ones would only cover the thing. */
const LARGE_METRES = 0.12;
/** A display is made larger only for figures this many times as high: less is not worth covering the thing. */
const WORTH_TIMES = 1.15;
/** A panel may grow this many times in area to cover the old display whole. */
const MOST_GROWN_TIMES = 1.6;
/** The display goes off its old place, which stays there dark, only for figures this many times as high. */
const WORTH_MOVING_TIMES = 1.5;
/** How finely sizes and places are tried. */
const SIZE_STEP = 0.95;
const PLACE_STEP_METRES = 0.004;
/** The free edge between a display and what is round it; from the edge of the side it is on, also a share of that side. */
const EDGE_METRES = 0.004;
const EDGE_SHARE = 0.03;
/** The room round the digits on their display, and the bar under them, as shares of the figures' height. */
const PADDING = 0.14;
const BAR_HEIGHT = 0.16;
const BAR_GAP = 0.24;
/** A bar by itself: how much longer than high it is, and the least and the most high it is worth drawing. */
const BAR_TIMES = 5;
const LEAST_BAR_METRES = 0.008;
const MOST_BAR_METRES = 0.03;
/** A bar on its own panel, as shares of the panel's width and height. */
const ALONE_SHARES = [0.92, 0.7];
/** A light in the display's corner, as a share of the free edge there. */
const LIGHT_SHARE = 0.6;
/** What stands out of the side this much is in the way; what lies this much behind it is not on the side. */
const FLAT_METRES = 0.004;
/** Two places look the same way, and stand at one depth, when they are on one side of the thing. */
const SAME_SIDE = 0.99;
const SAME_SIDE_METRES = 0.02;
/** A groove or a seam this thin may go under the display. */
const THIN_METRES = 0.003;
/** The display's own panel. */
const PANEL = {color: '#0b0e13', rough: 0.2};
const PANEL_NAME = 'display';
const PANEL_METRES = 0.003;
const PANEL_ROUND = 0.12;
const CORNER_STEPS = 4;
/** Colours that glow on the panel where the display's own are too dark for it. */
const DIGITS_COLOUR = '#f2f7f6';
const BAR_COLOUR = '#35d0a5';
const DARK = 0.2;
/** A colour with less between its channels than this is a grey. */
const LEAST_HUE = 0.1;
const LIGHTER_STEP = 0.05;
/** A material of the thing at most this light is dark enough for the panel. */
const MOST_PANEL_LUMINANCE = 0.02;

/** A rectangle on the side the display is on, in metres from the display's middle. */
interface Rect {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/** A part of the thing as the side shows it. */
interface SidePart {
  rect: Rect;
  /** How far it stands out of the display's plane. */
  ahead: number;
}

const width = ({left, right}: Rect): number => right - left;
const height = ({bottom, top}: Rect): number => top - bottom;
const contains = (outer: Rect, inner: Rect, edge = 0): boolean =>
  inner.left >= outer.left + edge &&
  inner.right <= outer.right - edge &&
  inner.bottom >= outer.bottom + edge &&
  inner.top <= outer.top - edge;
const overlap = (one: Rect, other: Rect): boolean =>
  one.left < other.right && other.left < one.right && one.bottom < other.top && other.bottom < one.top;
const around = (one: Rect, other: Rect): Rect => ({
  left: Math.min(one.left, other.left),
  right: Math.max(one.right, other.right),
  bottom: Math.min(one.bottom, other.bottom),
  top: Math.max(one.top, other.top),
});
const rectAt = (x: number, y: number, [w, h]: [number, number]): Rect => ({
  left: x - w / 2,
  right: x + w / 2,
  bottom: y - h / 2,
  top: y + h / 2,
});

const round = (value: number): number => Number(value.toFixed(4)) + 0;
const luminance = (colour: string): number => {
  const {r, g, b} = new THREE.Color(colour);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** From the display's plane to the item: x along its lines, y up it, z out of the thing. */
function planeOf({at, tilt = [0, 0, 0]}: Pick<LiveDigits, 'at' | 'tilt'>): THREE.Matrix4 {
  const [x, y, z] = tilt.map(THREE.MathUtils.degToRad);
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z)).setPosition(...at);
}

/** The side a display is on: its parts, and the thing itself to be looked at. */
class Side {
  readonly plane: THREE.Matrix4;
  /** The parts seen on it. */
  private readonly parts: SidePart[] = [];
  /** The display now drawn, with all that is on it. */
  private readonly screen: Rect;
  private readonly thing: THREE.Group;

  constructor(item: PartsItem, shown: LiveDigits | LiveBar) {
    this.plane = planeOf(shown);
    this.thing = buildItem(item);
    this.thing.updateMatrixWorld(true);
    const toPlane = this.plane.clone().invert();
    for (const part of this.thing.children) {
      const {min, max} = this.boxOf(part, toPlane);
      if (max.z < -FLAT_METRES) continue;
      this.parts.push({rect: {left: min.x, right: max.x, bottom: min.y, top: max.y}, ahead: max.z});
    }
    const field = rectAt(0, 0, shown.size);
    const [screen] = this.parts
      .map(({rect}) => rect)
      .filter(rect => contains(rect, field))
      .sort((one, other) => width(one) * height(one) - width(other) * height(other));
    this.screen = screen ?? field;
    // what else is live on the side stays where it is, unless it is on the old display
    for (const place of livePlaces(item)) {
      const rect = this.rectOf(place);
      if (rect && !this.isOnScreen(place)) this.parts.push({rect, ahead: Infinity});
    }
  }

  /** Where a live place is on this side; null: it is on another one, or no flat place. */
  rectOf(place: LivePlace): Rect | null {
    if (place.kind === 'turn') return null;
    const turned = new THREE.Vector3(0, 0, 1).transformDirection(planeOf(place));
    const outward = new THREE.Vector3(0, 0, 1).transformDirection(this.plane);
    const {x, y, z} = new THREE.Vector3(...place.at).applyMatrix4(this.plane.clone().invert());
    const isHere = turned.dot(outward) > SAME_SIDE && Math.abs(z) < SAME_SIDE_METRES;
    return isHere ? rectAt(x, y, place.size) : null;
  }

  /** Whether a live place belongs to the display now drawn. */
  isOnScreen(place: LivePlace): boolean {
    const rect = this.rectOf(place);
    return !!rect && overlap(this.screen, rect);
  }

  private boxOf(part: THREE.Object3D, toPlane: THREE.Matrix4): THREE.Box3 {
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    part.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const {position} = (object.geometry as THREE.BufferGeometry).attributes;
      const matrix = toPlane.clone().multiply(object.matrixWorld);
      for (let index = 0; index < position.count; index++)
        box.expandByPoint(point.fromBufferAttribute(position, index).applyMatrix4(matrix));
    });
    return box;
  }

  /**
   * Whether a panel can stand there: on one part, off its edges, and over nothing but the old display and thin lines.
   * What lies behind that part is hidden by it.
   */
  private isFree(panel: Rect, wanted: Rect): boolean {
    const isBase = ({rect, ahead}: SidePart): boolean => {
      const edge = Math.max(EDGE_METRES, Math.min(width(rect), height(rect)) * EDGE_SHARE);
      return ahead <= FLAT_METRES && contains(rect, panel) && contains(rect, wanted, edge);
    };
    const front = Math.max(...this.parts.filter(isBase).map(({ahead}) => ahead));
    if (!Number.isFinite(front)) return false;
    // the old display may stand closer to something than a new one would
    const near = around(panel, {
      left: wanted.left - EDGE_METRES,
      right: wanted.right + EDGE_METRES,
      bottom: wanted.bottom - EDGE_METRES,
      top: wanted.top + EDGE_METRES,
    });
    return this.parts.every(part => {
      const {rect, ahead} = part;
      if (ahead <= front || !overlap(rect, near) || contains(rect, panel)) return true;
      const isOldDisplay =
        contains(panel, rect) && (contains(this.screen, rect) || contains(rect, this.screen));
      const isThin = ahead <= FLAT_METRES && Math.min(width(rect), height(rect)) <= THIN_METRES;
      return isOldDisplay || isThin;
    });
  }

  /** A panel that would leave a piece of the old display showing covers it whole, unless it grows out of measure by that. */
  private overScreen(panel: Rect): Rect {
    if (!overlap(panel, this.screen)) return panel;
    const both = around(panel, this.screen);
    return width(both) * height(both) <= width(panel) * height(panel) * MOST_GROWN_TIMES ? both : panel;
  }

  /** How far out of the plane the surface under the panel comes; null: it is not flat there. */
  private surfaceUnder(panel: Rect): number | null {
    const outward = new THREE.Vector3(0, 0, 1).transformDirection(this.plane);
    let nearest = -Infinity;
    let farthest = Infinity;
    for (const across of [0.02, 0.25, 0.5, 0.75, 0.98])
      for (const up of [0.02, 0.5, 0.98]) {
        const from = new THREE.Vector3(
          panel.left + across * width(panel),
          panel.bottom + up * height(panel),
          1,
        ).applyMatrix4(this.plane);
        const [hit] = new THREE.Raycaster(from, outward.clone().negate(), 0, 2).intersectObject(this.thing);
        if (!hit) return null;
        const ahead = 1 - hit.distance;
        nearest = Math.max(nearest, ahead);
        farthest = Math.min(farthest, ahead);
      }
    return nearest - farthest <= FLAT_METRES ? nearest : null;
  }

  /** The free place for a panel of this size that is nearest to where the display is, or that covers it; null: none. */
  place(size: [number, number], mustCover: boolean): {panel: Rect; ahead: number} | null {
    const spots: {panel: Rect; away: number}[] = [];
    const bounds = this.bounds();
    const middle = (bounds.left + bounds.right) / 2;
    for (let y = bounds.bottom + size[1] / 2; y <= bounds.top - size[1] / 2; y += PLACE_STEP_METRES)
      for (let x = bounds.left + size[0] / 2; x <= bounds.right - size[0] / 2; x += PLACE_STEP_METRES) {
        const wanted = rectAt(x, y, size);
        const panel = this.overScreen(wanted);
        if (mustCover && !contains(panel, this.screen)) continue;
        // near the old one, and rather in the middle of the side than a little off it
        if (this.isFree(panel, wanted)) spots.push({panel, away: Math.hypot(x, y) + Math.abs(x - middle)});
      }
    spots.sort((one, other) => one.away - other.away);
    for (const {panel} of spots) {
      const ahead = this.surfaceUnder(panel);
      if (ahead !== null) return {panel, ahead};
    }
    return null;
  }

  /** All of the side. */
  private bounds(): Rect {
    const rects = this.parts.filter(({ahead}) => ahead <= FLAT_METRES).map(({rect}) => rect);
    return {
      left: Math.min(...rects.map(({left}) => left)),
      right: Math.max(...rects.map(({right}) => right)),
      bottom: Math.min(...rects.map(({bottom}) => bottom)),
      top: Math.max(...rects.map(({top}) => top)),
    };
  }

  /** A point of the side in the item's own metres. */
  pointAt(x: number, y: number, ahead: number): Vec3 {
    const point = new THREE.Vector3(x, y, ahead).applyMatrix4(this.plane);
    return [round(point.x), round(point.y), round(point.z)];
  }

  dispose(): void {
    this.thing.traverse(object => {
      if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
    });
  }
}

/** A new display, on a side. */
interface Panel {
  panel: Rect;
  ahead: number;
  figures: number;
  /** The digits' field, [width, height]. */
  field: [number, number];
}

/** What a display is made for: the reading, whether a bar goes under it, and the least its figures are worth it at. */
interface Wanted {
  words: Words;
  hasBar: boolean;
  least: number;
}

function largestAt(side: Side, {words, hasBar, least}: Wanted, mustCover: boolean): Panel | null {
  for (let figures = LARGE_METRES; figures >= least; figures *= SIZE_STEP) {
    const padding = 2 * PADDING * figures;
    const bar = hasBar ? (BAR_GAP + BAR_HEIGHT) * figures : 0;
    for (const field of displaysFor(words, figures)) {
      const found = side.place([field[0] + padding, field[1] + padding + bar], mustCover);
      if (found) return {...found, figures, field};
    }
  }
  return null;
}

/** The largest display that fits on the side: in place of the old one, which it covers, or elsewhere if far larger there. */
function largestDisplay(side: Side, wanted: Wanted): Panel | null {
  const inPlace = largestAt(side, wanted, true);
  const least = inPlace ? inPlace.figures * WORTH_MOVING_TIMES : wanted.least;
  return largestAt(side, {...wanted, least}, false) ?? inPlace;
}

/** The largest bar that fits on the side by itself. */
function largestBar(side: Side): {panel: Rect; ahead: number} | null {
  for (let high = MOST_BAR_METRES; high >= LEAST_BAR_METRES; high *= SIZE_STEP) {
    const found = side.place([high * BAR_TIMES, high], false);
    if (found) return found;
  }
  return null;
}

/** The panel's rounded outline round its own middle. */
function outline({left, right, bottom, top}: Rect): [number, number][] {
  const [w, h] = [(right - left) / 2, (top - bottom) / 2];
  const corner = Math.min(w, h) * 2 * PANEL_ROUND;
  const corners: [number, number, number][] = [
    [w - corner, h - corner, 0],
    [corner - w, h - corner, 1],
    [corner - w, corner - h, 2],
    [w - corner, corner - h, 3],
  ];
  return corners.flatMap(([x, y, quarter]) =>
    Array.from({length: CORNER_STEPS + 1}, (_, step): [number, number] => {
      const angle = ((quarter + step / CORNER_STEPS) * Math.PI) / 2;
      return [round(x + corner * Math.cos(angle)), round(y + corner * Math.sin(angle))];
    }),
  );
}

/** The item with one more dark panel; null: it has as many parts, or colours, as an item may have. */
function withPanel(item: PartsItem, part: Omit<ProfilePart, 'mat'>): PartsItem | null {
  if (expand(item.parts).length >= LIMITS.parts) return null;
  const names = Object.keys(item.materials);
  const [dark] = names
    .filter(name => luminance(item.materials[name].color) < MOST_PANEL_LUMINANCE)
    .sort((one, other) => luminance(item.materials[one].color) - luminance(item.materials[other].color));
  const hasRoom = names.length < LIMITS.materials;
  if (!dark && !hasRoom) return null;
  const materials = dark ? item.materials : {...item.materials, [PANEL_NAME]: PANEL};
  return {...item, materials, parts: [...item.parts, {...part, mat: dark ?? PANEL_NAME}]};
}

/** What the reading's figures are high on the thing's display now, metres; null: it has no digits. */
export function figuresOf(item: PartsItem): number | null {
  const digits = livePlaces(item).find(place => place.kind === 'digits');
  return digits ? figuresHeight(digits, sampleOf(digits)) : null;
}

/** What the thing is to show, as its caller knows it. */
export interface ShownReading {
  /** How the reading is written: "55%"; none: as the thing's own digits have it. */
  sample?: string;
  /** Whether the number has two ends, for a bar to be filled between. */
  hasRange: boolean;
}

/** A colour seen on the dark panel: a dark one made lighter in its own hue, or another where it has none. */
function glowing(colour: string, instead: string): string {
  const own = new THREE.Color(colour);
  if (luminance(colour) >= DARK) return colour;
  if (Math.max(own.r, own.g, own.b) - Math.min(own.r, own.g, own.b) < LEAST_HUE) return instead;
  const white = new THREE.Color('#ffffff');
  let lighter = colour;
  for (let share = 0; luminance(lighter) < DARK; share += LIGHTER_STEP)
    lighter = `#${own.clone().lerp(white, share).getHexString()}`;
  return lighter;
}

/** The live places with the new display's: its digits, its bar, and what the old one had besides. */
function placesOnDisplay(
  side: Side,
  display: Panel,
  [digits, bar]: [LiveDigits, LiveBar | undefined],
  others: LivePlace[],
  hasTilt: Pick<LiveDigits, 'tilt'>,
): LivePlace[] {
  const {panel, ahead, figures, field} = display;
  const padding = PADDING * figures;
  const middle = (panel.left + panel.right) / 2;
  const front = ahead + PANEL_METRES / 2;
  const barHeight = BAR_HEIGHT * figures;
  const both = field[1] + (bar ? BAR_GAP * figures + barHeight : 0);
  const top = (panel.bottom + panel.top + both) / 2;
  const kept = others.flatMap((place): LivePlace[] => {
    const rect = side.rectOf(place);
    if (!rect || !overlap(rect, panel)) return [place];
    // a second number would lie over the first; a light moves to the corner
    if (place.kind !== 'light') return [];
    const size = place.size.map(length => Math.min(length, padding * LIGHT_SHARE)) as [number, number];
    const corner = side.pointAt(panel.right - padding * 0.6, panel.top - padding * 0.6, front);
    return [{...place, ...hasTilt, at: corner, size}];
  });
  const shown: LivePlace[] = [
    {
      ...digits,
      ...hasTilt,
      at: side.pointAt(middle, top - field[1] / 2, front),
      size: [round(field[0]), round(field[1])],
      color: glowing(digits.color, DIGITS_COLOUR),
    },
  ];
  if (bar)
    shown.push({
      ...bar,
      ...hasTilt,
      at: side.pointAt(middle, top - both + barHeight / 2, front),
      size: [round(width(panel) - 2 * padding), round(barHeight)],
      color: glowing(bar.color, BAR_COLOUR),
    });
  return [...shown, ...kept];
}

/**
 * The item with its display as large as is of use and as its side has room for: a dark panel with the digits, and the bar
 * under them when it has one. A thing with a bar alone gets digits too, where ones that are read in a room fit. Where they
 * do not, and the number has two ends, a bar as large as fits is added. As it was: when nothing better fits.
 */
export function enlargeDisplay(item: PartsItem, {sample, hasRange}: ShownReading): PartsItem {
  const places = livePlaces(item);
  const ownDigits = places.find(place => place.kind === 'digits');
  const firstBar = places.find(place => place.kind === 'bar');
  const shown = ownDigits ?? firstBar;
  if (!shown) return item;
  const {tilt, value} = shown;
  const digits: LiveDigits = ownDigits ?? {
    kind: 'digits',
    at: shown.at,
    size: shown.size,
    color: shown.color,
    ...(value ? {value} : {}),
  };
  const words = sampleOf(sample ? {sample} : digits);
  const figures = ownDigits ? figuresHeight(ownDigits, words) : 0;
  if (figures >= LARGE_METRES) return item;

  const side = new Side(item, shown);
  const isItsBar = (place: LivePlace): place is LiveBar => place.kind === 'bar' && side.isOnScreen(place);
  const ownBar = places.find(isItsBar);
  const least = ownDigits ? Math.max(LEAST_METRES, figures * WORTH_TIMES) : READ_METRES;
  const plain = largestDisplay(side, {words, hasBar: !!ownBar, least});
  // digits that are hard to read, or none that fit: the number is told by a bar as well
  const needsBar = !firstBar && hasRange && Math.max(figures, plain?.figures ?? 0) < READ_METRES;
  const withBar = plain && needsBar ? largestDisplay(side, {words, hasBar: true, least}) : null;
  const display = withBar ?? plain;
  const found = display ?? (needsBar ? largestBar(side) : null);
  side.dispose();
  if (!found) return item;

  const {panel, ahead} = found;
  const middle: [number, number] = [(panel.left + panel.right) / 2, (panel.bottom + panel.top) / 2];
  const hasTilt = tilt ? {tilt} : {};
  const drawn = withPanel(item, {
    kind: 'profile',
    points: outline(panel),
    depth: PANEL_METRES,
    at: side.pointAt(...middle, ahead),
    ...hasTilt,
  });
  if (!drawn) return item;
  const newBar: LiveBar = {
    kind: 'bar',
    at: digits.at,
    size: digits.size,
    color: digits.color,
    ...(value ? {value} : {}),
  };
  if (display) {
    const bar = ownBar ?? (withBar ? newBar : undefined);
    const others = places.filter(place => place !== ownDigits && place !== ownBar);
    const named = sample ? {...digits, sample} : digits;
    return {...drawn, live: placesOnDisplay(side, display, [named, bar], others, hasTilt)};
  }
  const added: LiveBar = {
    ...newBar,
    at: side.pointAt(...middle, ahead + PANEL_METRES / 2),
    size: [round(width(panel) * ALONE_SHARES[0]), round(height(panel) * ALONE_SHARES[1])],
    color: glowing(digits.color, BAR_COLOUR),
    ...hasTilt,
  };
  return {...drawn, live: [...places, added]};
}
