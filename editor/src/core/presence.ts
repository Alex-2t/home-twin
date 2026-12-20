// Someone in a room (a wish from a user's home, Facebook, 2026-12-15; Homescape, PadSpan and Easy Floorplan show it too): a
// motion, occupancy or presence sensor of Home Assistant in a room's area that sees someone makes the room's floor glow in
// the 3D, and the panel says where someone is and when the room last saw anyone. A sensor counts for the rooms of its area:
// a room linked to the area, and a room's part (a zone) linked to it.

import type {HaEntityItem, HaLayer, HassEntityState, Room} from './types.ts';

/** The binary sensors' classes that see someone in a room. */
export const PRESENCE_CLASSES: ReadonlySet<string> = new Set(['motion', 'occupancy', 'presence']);

/** One of a room's presence sensors as Home Assistant has it now. */
export interface PresenceReading {
  entity: string;
  name: string;
  /** Sees someone now; null: Home Assistant does not hear from it (unavailable, unknown). */
  here: boolean | null;
  /** When its state last changed, ms; null: not known (the examples' sensors). */
  since: number | null;
}

/** A room with presence sensors: whether someone is in it, and each of its sensors. */
export interface RoomPresence {
  room: string;
  here: boolean;
  /** When someone was last seen there: the latest a sensor stopped seeing anyone, ms; null: not known, or someone is there. */
  lastSeen: number | null;
  sensors: PresenceReading[];
}

/** The state of an entity as Home Assistant has it; null: no such entity. */
export type PresenceStateOf = (entity: string) => Pick<HassEntityState, 'state' | 'last_changed'> | null;

/** Home Assistant's binary sensors that see someone in a room. */
export function presenceSensors(entities: readonly HaEntityItem[]): HaEntityItem[] {
  return entities.filter(item => item.domain === 'binary_sensor' && PRESENCE_CLASSES.has(item.cls ?? ''));
}

/** Each room that has presence sensors in its area, in the plan's order; a room with none is left out. */
export function roomsPresence(
  rooms: ReadonlyArray<Pick<Room, 'id' | 'area' | 'zone'>>,
  sensors: readonly HaEntityItem[],
  stateOf: PresenceStateOf,
): RoomPresence[] {
  const out: RoomPresence[] = [];
  for (const room of rooms) {
    const areas = roomAreas(room);
    const own = sensors.filter(sensor => sensor.area !== null && areas.includes(sensor.area));
    if (!own.length) continue;
    const readings = own.map(sensor => readingOf(sensor, stateOf(sensor.entity)));
    const here = readings.some(reading => reading.here === true);
    out.push({room: room.id, here, lastSeen: here ? null : lastSeenOf(readings), sensors: readings});
  }
  return out;
}

/** The rooms someone is in now, by id. */
export function roomsWithSomeone(list: readonly RoomPresence[]): string[] {
  return list.filter(presence => presence.here).map(presence => presence.room);
}

/** The rooms someone is in now, by Home Assistant's sensors; none without Home Assistant. */
export function roomsWithSomeoneNow(
  rooms: ReadonlyArray<Pick<Room, 'id' | 'area' | 'zone'>>,
  ha: Pick<HaLayer, 'entities' | 'entity'> | null | undefined,
): string[] {
  if (!ha) return [];
  const sensors = presenceSensors(ha.entities());
  if (!sensors.length) return [];
  return roomsWithSomeone(roomsPresence(rooms, sensors, entity => ha.entity(entity)));
}

/** The areas whose sensors count for a room: its own, and its part's. */
function roomAreas(room: Pick<Room, 'area' | 'zone'>): string[] {
  const areas: string[] = [];
  if (room.area) areas.push(room.area);
  if (room.zone?.area) areas.push(room.zone.area);
  return areas;
}

function readingOf(
  sensor: HaEntityItem,
  state: Pick<HassEntityState, 'state' | 'last_changed'> | null,
): PresenceReading {
  const value = state?.state;
  const here = value === 'on' ? true : value === 'off' ? false : null;
  const changed = state?.last_changed ? Date.parse(state.last_changed) : NaN;
  return {entity: sensor.entity, name: sensor.name, here, since: Number.isFinite(changed) ? changed : null};
}

/** The latest a sensor of the room stopped seeing anyone; null: none of them says when. */
function lastSeenOf(readings: readonly PresenceReading[]): number | null {
  const ends: number[] = [];
  for (const reading of readings)
    if (reading.here === false && reading.since !== null) ends.push(reading.since);
  return ends.length ? Math.max(...ends) : null;
}
