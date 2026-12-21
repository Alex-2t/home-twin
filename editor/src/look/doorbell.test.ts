// A doorbell rang: which entities are doorbells, a ring heard while the dashboard is open (once, and only a fresh one), and
// the camera that shows the door.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RING_FRESH_MS, doorbellCamera, doorbellsOf, newRings} from './doorbell.ts';
import type {Doorbell} from './doorbell.ts';
import type {SecurityCamera} from './security.ts';
import type {HaEntityItem} from '../core/types.ts';

const item = (entity: string, extra: Partial<HaEntityItem> = {}): HaEntityItem => ({
  entity,
  name: entity,
  area: null,
  domain: entity.split('.')[0],
  ...extra,
});

test("doorbells: an event entity of the doorbell class, or a binary sensor named as a doorbell's button", () => {
  const entities = [
    item('event.front_door_ding', {cls: 'doorbell', device: 'ring'}),
    item('event.remote_button', {cls: 'button'}),
    item('binary_sensor.front_visitor'),
    item('binary_sensor.g4_doorbell'),
    item('binary_sensor.front_door', {cls: 'door'}),
    item('binary_sensor.hall_motion', {cls: 'motion'}),
    item('sensor.doorbell_battery', {cls: 'battery'}),
  ];
  assert.deepEqual(
    doorbellsOf(entities).map(doorbell => [doorbell.entity, doorbell.kind, doorbell.device ?? null]),
    [
      ['event.front_door_ding', 'event', 'ring'],
      ['binary_sensor.front_visitor', 'button', null],
      ['binary_sensor.g4_doorbell', 'button', null],
    ],
  );
});

test("doorbells: a button named as a doorbell's in Danish", () => {
  const entities = [
    item('binary_sensor.dorklokke', {name: 'Dørklokke'}),
    item('binary_sensor.ringeklokke_hoveddor', {name: 'Ringeklokke hoveddør'}),
    item('binary_sensor.hoveddor', {name: 'Hoveddør', cls: 'door'}),
  ];
  assert.deepEqual(
    doorbellsOf(entities).map(doorbell => doorbell.entity),
    ['binary_sensor.dorklokke', 'binary_sensor.ringeklokke_hoveddor'],
  );
});

test('a ring shows once, only when heard while the dashboard is open, and only a fresh one', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const bell: Doorbell = {entity: 'event.front', name: 'Front door', area: 'hall', kind: 'event'};
  const states: Record<string, {state: string; last_changed?: string}> = {
    'event.front': {state: '2026-12-20T11:00:00.000Z'},
  };
  const stateOf = (entity: string): {state: string} | null => states[entity] ?? null;
  const heard = new Map<string, string | null>();
  assert.deepEqual(newRings([bell], stateOf, heard, now), [], 'a ring from before the dashboard opened');
  states['event.front'] = {state: '2026-12-20T11:59:50.000Z'};
  assert.deepEqual(
    newRings([bell], stateOf, heard, now).map(doorbell => doorbell.entity),
    ['event.front'],
  );
  assert.deepEqual(newRings([bell], stateOf, heard, now), [], 'the same ring once');
  states['event.front'] = {state: new Date(now - RING_FRESH_MS - 1000).toISOString()};
  assert.deepEqual(newRings([bell], stateOf, heard, now), [], 'heard late: the tablet slept');
  states['event.front'] = {state: 'unavailable'};
  assert.deepEqual(newRings([bell], stateOf, heard, now), []);
});

test('a button rings each time it is pressed: on, off, on again', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const bell: Doorbell = {entity: 'binary_sensor.visitor', name: 'Visitor', area: null, kind: 'button'};
  let state: {state: string; last_changed?: string} = {state: 'off', last_changed: '2026-12-20T10:00:00Z'};
  const heard = new Map<string, string | null>();
  const look = (): string[] => newRings([bell], () => state, heard, now).map(doorbell => doorbell.entity);
  assert.deepEqual(look(), []);
  state = {state: 'on', last_changed: '2026-12-20T11:59:58Z'};
  assert.deepEqual(look(), ['binary_sensor.visitor']);
  assert.deepEqual(look(), [], 'held down: still the same ring');
  state = {state: 'off', last_changed: '2026-12-20T11:59:59Z'};
  assert.deepEqual(look(), []);
  state = {state: 'on', last_changed: '2026-12-20T11:59:59.500Z'};
  assert.deepEqual(look(), ['binary_sensor.visitor']);
});

test("the door's camera: of the doorbell's device, else in its room, else the entrance one", () => {
  const camera = (entity: string, room: string | null, device?: string): SecurityCamera => ({
    entity,
    name: entity,
    room,
    ok: true,
    picture: null,
    ...(device ? {device} : {}),
  });
  const entrance = camera('camera.hall', 'hall');
  const garden = camera('camera.garden', 'garden');
  const doorbellCam = camera('camera.doorbell', null, 'ring');
  const roomOf = (area: string | null): string | null => area;
  const bell = (extra: Partial<Doorbell>): Doorbell => ({
    entity: 'event.bell',
    name: 'Bell',
    area: null,
    kind: 'event',
    ...extra,
  });
  assert.equal(
    doorbellCamera(bell({device: 'ring', area: 'garden'}), [entrance, garden, doorbellCam], roomOf),
    doorbellCam,
  );
  assert.equal(doorbellCamera(bell({area: 'garden'}), [entrance, garden], roomOf), garden);
  assert.equal(doorbellCamera(bell({}), [entrance, garden], roomOf), entrance);
  assert.equal(doorbellCamera(bell({}), [], roomOf), null);
});
