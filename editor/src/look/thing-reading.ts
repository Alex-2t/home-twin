// The reading of a thing in the 3D, large beside it, while the mouse is over the thing or just after a tap on it
// (editor/reading-tip.ts). A thing's own display is as small as the real one, and from across the home it cannot be read
// (core/live-places-3d.ts). What has a number to tell: a thing of the user's own linked to an entity, an appliance of the
// catalog placed for a climate device, a fan or a humidifier. An appliance behind a switch has no tip, and is outlined under
// the mouse as they are. Lamps have a tip of their own (lamp-tap.ts).
import {gardenEntity} from '../core/garden-lights.ts';
import {isLive, livePlaces, placeValue} from '../core/live-places.ts';
import {liveReading} from '../core/live-signal.ts';
import type {LiveReading, LiveValue} from '../core/live-signal.ts';
import type {Item3d} from '../core/furniture3d.ts';
import type {HassEntityState, PlanDevice, PlanSwitch} from '../core/types.ts';

/** A thing in the 3D that a Home Assistant entity tells of. */
export interface ReadingThing {
  item: Item3d;
  entity: string;
}

/** What a thing tells now: its number, or, with none to show, whether it is on; silent: Home Assistant does not answer. */
export type ThingReading = Pick<LiveValue, 'text' | 'unit'> | 'on' | 'off' | 'silent';

/** A rectangle of the canvas, in its pixels. */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A thing smaller than this on the screen is still found within it: about half a fingertip round its middle. */
export const LEAST_REACH_PX = 24;

const APPLIANCE_DOMAINS = ['climate', 'fan', 'humidifier'];
const domainOf = (entity: string): string => entity.split('.')[0];

/** What the things of the plan are linked by: the devices placed on them, and the switches that power them. */
export interface ThingLinks {
  devices: readonly PlanDevice[];
  switches?: readonly PlanSwitch[];
}

/** The furniture and the appliances of the plan that a Home Assistant entity tells of. */
export function readingThings(
  items: readonly Item3d[],
  {devices, switches = []}: ThingLinks,
): ReadingThing[] {
  return items.flatMap(item => {
    // a garden lamp is a lamp
    if (!isLive(item.parts) && gardenEntity(item)) return [];
    const device = devices.find(({furn, entity}) => {
      return furn === item.id && APPLIANCE_DOMAINS.includes(domainOf(entity));
    });
    const power = switches.find(({furn}) => furn === item.id);
    const entity = item.displayEntity ?? device?.entity ?? power?.entity;
    return entity ? [{item, entity}] : [];
  });
}

/** The number the thing's own display shows, or the entity's first one. */
function mainValue(thing: ReadingThing, reading: LiveReading): LiveValue | undefined {
  const places = livePlaces(thing.item.parts);
  const display = places.find(place => place.kind === 'digits') ?? places.find(place => place.kind === 'bar');
  if (display) return placeValue(display, reading);
  return Object.values(reading.values)[0];
}

/** What the thing tells now; null: nothing worth a tip (a catalog appliance with no number of its own). */
export function thingReading(
  thing: ReadingThing,
  state: HassEntityState | null | undefined,
): ThingReading | null {
  const isOwn = isLive(thing.item.parts);
  const reading = liveReading(thing.entity, state);
  if (!reading) return isOwn ? 'silent' : null;
  const value = mainValue(thing, reading);
  if (!value && !isOwn) return null;
  // its display is dark too
  if (!reading.isShown) return 'off';
  return value ? {text: value.text, unit: value.unit} : 'on';
}

const isWithin = (box: ScreenBox, x: number, y: number): boolean => {
  const reachX = Math.max(box.right - box.left, LEAST_REACH_PX) / 2;
  const reachY = Math.max(box.bottom - box.top, LEAST_REACH_PX) / 2;
  const [middleX, middleY] = middleOf(box);
  return Math.abs(x - middleX) <= reachX && Math.abs(y - middleY) <= reachY;
};

export const middleOf = (box: ScreenBox): [number, number] => [
  (box.left + box.right) / 2,
  (box.top + box.bottom) / 2,
];

export const isSmall = (box: ScreenBox): boolean =>
  box.right - box.left < LEAST_REACH_PX || box.bottom - box.top < LEAST_REACH_PX;

/** The things whose place on the canvas has the spot, the smallest first: a sensor on a cabinet before the cabinet. */
export function thingsAt<Thing extends {box: ScreenBox}>(
  things: readonly Thing[],
  x: number,
  y: number,
): Thing[] {
  const area = ({box}: Thing): number => (box.right - box.left) * (box.bottom - box.top);
  return things.filter(({box}) => isWithin(box, x, y)).sort((a, b) => area(a) - area(b));
}

const TIP_GAP_PX = 10;
const EDGE_PX = 8;

/** Where the tip's top left goes: over the thing, or under it with no room above; always within the canvas. */
export function tipPlace(
  box: ScreenBox,
  tip: {width: number; height: number},
  canvas: {width: number; height: number},
): [number, number] {
  const [middle] = middleOf(box);
  const above = box.top - TIP_GAP_PX - tip.height;
  const top = above >= EDGE_PX ? above : box.bottom + TIP_GAP_PX;
  const within = (at: number, size: number, whole: number): number =>
    Math.max(EDGE_PX, Math.min(whole - size - EDGE_PX, at));
  return [within(middle - tip.width / 2, tip.width, canvas.width), within(top, tip.height, canvas.height)];
}
