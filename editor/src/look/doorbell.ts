// A doorbell rang (a wish from a user's home, Facebook, 2026-12-15): the dashboard shows who is at the door, in a window
// over the 3D with the door's camera. A doorbell is Home Assistant's event entity of the doorbell class (its state is the
// time it last rang), or a binary sensor named as a doorbell's button (older integrations: Ring's "ding", Reolink's
// "visitor"), on while it is pressed. Only a ring heard while the dashboard is open counts: one from before it opened, or
// one older than RING_FRESH_MS (the tablet slept), shows nothing.

import type {HaEntityItem, HassEntityState} from '../core/types.ts';
import type {SecurityCamera} from './security.ts';

/** A ring older than this, when the dashboard hears of it, is not shown. */
export const RING_FRESH_MS = 60_000;

/** A binary sensor's name or id that tells a doorbell's button. */
const DOORBELL_NAME =
  /doorbell|door bell|\bding\b|visitor|klingel|sonnette|timbre|campanello|campainha|deurbel|dzwonek|dørklokke|ringeklokke|звонок|门铃/i;

/** A doorbell of Home Assistant: its entity, name, area and device (a doorbell's camera is of the same device). */
export interface Doorbell {
  entity: string;
  name: string;
  area: string | null;
  device?: string;
  /** 'event': an event entity, its state the time it rang; 'button': a binary sensor, on while pressed. */
  kind: 'event' | 'button';
}

/** The doorbells among Home Assistant's entities. */
export function doorbellsOf(entities: readonly HaEntityItem[]): Doorbell[] {
  const doorbells: Doorbell[] = [];
  for (const item of entities) {
    const kind = doorbellKind(item);
    if (!kind) continue;
    const doorbell: Doorbell = {entity: item.entity, name: item.name, area: item.area, kind};
    if (item.device) doorbell.device = item.device;
    doorbells.push(doorbell);
  }
  return doorbells;
}

/**
 * The doorbells that rang since the last look, by when each last rang (`heard`, kept between the looks: a doorbell seen
 * for the first time is only noted). → the doorbells to show, each once.
 */
export function newRings(
  doorbells: readonly Doorbell[],
  stateOf: (entity: string) => Pick<HassEntityState, 'state' | 'last_changed'> | null,
  heard: Map<string, string | null>,
  now: number,
): Doorbell[] {
  const rang: Doorbell[] = [];
  for (const doorbell of doorbells) {
    const ringAt = lastRing(doorbell, stateOf(doorbell.entity));
    const known = heard.has(doorbell.entity);
    const before = heard.get(doorbell.entity);
    heard.set(doorbell.entity, ringAt);
    if (!known || ringAt === null || ringAt === before) continue;
    const at = Date.parse(ringAt);
    if (Number.isFinite(at) && now - at <= RING_FRESH_MS) rang.push(doorbell);
  }
  return rang;
}

/** The camera that shows who is at a doorbell: of its own device, else in its room, else the one at the entrance. */
export function doorbellCamera(
  doorbell: Doorbell,
  cameras: readonly SecurityCamera[],
  roomOf: (area: string | null) => string | null,
): SecurityCamera | null {
  const ownDevice = doorbell.device ? cameras.find(camera => camera.device === doorbell.device) : undefined;
  if (ownDevice) return ownDevice;
  const room = roomOf(doorbell.area);
  const sameRoom = room ? cameras.find(camera => camera.room === room) : undefined;
  return sameRoom ?? cameras[0] ?? null;
}

function doorbellKind(item: HaEntityItem): Doorbell['kind'] | null {
  if (item.domain === 'event') return item.cls === 'doorbell' ? 'event' : null;
  if (item.domain !== 'binary_sensor') return null;
  // a door's or a window's own sensor is not a bell, whatever its name
  if (item.cls && ['door', 'window', 'garage_door', 'opening', 'lock'].includes(item.cls)) return null;
  return DOORBELL_NAME.test(item.entity) || DOORBELL_NAME.test(item.name) ? 'button' : null;
}

/** When a doorbell last rang (Home Assistant's time, as text); null: not known, or a button not pressed now. */
function lastRing(
  doorbell: Doorbell,
  state: Pick<HassEntityState, 'state' | 'last_changed'> | null,
): string | null {
  if (!state || ['unavailable', 'unknown'].includes(state.state)) return null;
  if (doorbell.kind === 'event') return state.state;
  return state.state === 'on' ? (state.last_changed ?? null) : null;
}
