// Someone in a room: a room's motion, occupancy and presence sensors by its area (and its part's), whether one sees someone,
// and when the room last saw anyone.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {presenceSensors, roomsPresence, roomsWithSomeone} from './presence.ts';
import type {PresenceStateOf} from './presence.ts';
import type {HaEntityItem, Room} from './types.ts';

const sensor = (entity: string, area: string | null, cls: string | null = 'motion'): HaEntityItem => ({
  entity,
  name: entity,
  area,
  domain: entity.split('.')[0],
  cls,
});

const TEN = Date.parse('2026-12-20T10:00:00Z');
const TEN_FIVE = Date.parse('2026-12-20T10:05:00Z');

test('only binary sensors that see someone count: motion, occupancy, presence', () => {
  const entities = [
    sensor('binary_sensor.hall_motion', 'hall'),
    sensor('binary_sensor.desk', 'office', 'occupancy'),
    sensor('binary_sensor.bed', 'bedroom', 'presence'),
    sensor('binary_sensor.front_door', 'hall', 'door'),
    sensor('sensor.hall_motion_count', 'hall', 'motion'),
    sensor('binary_sensor.no_class', 'hall', null),
  ];
  assert.deepEqual(
    presenceSensors(entities).map(item => item.entity),
    ['binary_sensor.hall_motion', 'binary_sensor.desk', 'binary_sensor.bed'],
  );
});

test("a room is someone's when any of its sensors sees someone, by its area or its part's", () => {
  const rooms: Array<Pick<Room, 'id' | 'area' | 'zone'>> = [
    {id: 'hall', area: 'hall'},
    {id: 'kitchen', area: 'kitchen_area', zone: {a: [0, 0], b: [1, 0], area: 'dining', left: true}},
    {id: 'bath', area: 'bath'},
    {id: 'store'},
  ];
  const sensors = [
    sensor('binary_sensor.hall_a', 'hall'),
    sensor('binary_sensor.hall_b', 'hall'),
    sensor('binary_sensor.dining', 'dining'),
    sensor('binary_sensor.bath', 'bath'),
    sensor('binary_sensor.nowhere', null),
  ];
  const states: Record<string, {state: string; last_changed?: string}> = {
    'binary_sensor.hall_a': {state: 'off', last_changed: '2026-12-20T10:00:00Z'},
    'binary_sensor.hall_b': {state: 'on', last_changed: '2026-12-20T10:05:00Z'},
    'binary_sensor.dining': {state: 'off', last_changed: '2026-12-20T10:05:00Z'},
    'binary_sensor.bath': {state: 'unavailable'},
  };
  const stateOf: PresenceStateOf = entity => states[entity] ?? null;
  const list = roomsPresence(rooms, sensors, stateOf);
  assert.deepEqual(
    list.map(room => room.room),
    ['hall', 'kitchen', 'bath'],
    'a room with no sensors is left out',
  );
  const [hall, kitchen, bath] = list;
  assert.equal(hall.here, true);
  assert.equal(hall.lastSeen, null, 'someone is there now');
  assert.deepEqual(
    hall.sensors.map(reading => [reading.here, reading.since]),
    [
      [false, TEN],
      [true, TEN_FIVE],
    ],
  );
  assert.equal(kitchen.here, false);
  assert.equal(kitchen.lastSeen, TEN_FIVE, "the part's sensor counts for the room");
  assert.equal(bath.here, false);
  assert.equal(bath.lastSeen, null, 'a sensor not heard from says nothing');
  assert.equal(bath.sensors[0].here, null);
  assert.deepEqual(roomsWithSomeone(list), ['hall']);
});

test('the latest a sensor stopped seeing anyone is when the room last saw someone', () => {
  const sensors = [sensor('binary_sensor.a', 'living'), sensor('binary_sensor.b', 'living', 'occupancy')];
  const states: Record<string, {state: string; last_changed?: string}> = {
    'binary_sensor.a': {state: 'off', last_changed: '2026-12-20T10:05:00Z'},
    'binary_sensor.b': {state: 'off', last_changed: '2026-12-20T10:00:00Z'},
  };
  const [living] = roomsPresence([{id: 'living', area: 'living'}], sensors, entity => states[entity] ?? null);
  assert.equal(living.lastSeen, TEN_FIVE);
});
