// A reading carried to a wall (sensor-carry.ts): what the plan's readings are once it is let go.
import test from 'node:test';
import assert from 'node:assert/strict';
import {columnOf, keptAt, withCarried} from './sensor-carry.ts';
import type {PlacedSensor} from '../core/sensors.ts';
import type {PlanSensor} from '../core/types.ts';

const reading = (id: string, room: string, more: Partial<PlanSensor> = {}): PlanSensor => ({
  id,
  entity: `sensor.${id}`,
  room,
  ...more,
});
const label = (id: string, x: number, scale = 1): PlacedSensor =>
  ({id, c: [x, 0.05], n: [0, 1], scale}) as unknown as PlacedSensor;

const row = [reading('a', 'kitchen'), reading('b', 'kitchen'), reading('c', 'hall')];
const spots = [label('a', 1), label('b', 2, 0.8), label('c', 5)];

test('a new reading goes last, the row it joins stays where it stands', () => {
  const after = withCarried(row, {sensor: reading('n', ''), room: 'kitchen', at: [3, 0]}, spots);
  assert.deepEqual(
    after.map(sensor => [sensor.id, sensor.room, sensor.at?.[0], sensor.sc]),
    [
      ['a', 'kitchen', 1, undefined],
      ['b', 'kitchen', 2, 0.8],
      ['c', 'hall', undefined, undefined],
      ['n', 'kitchen', 3, undefined],
    ],
  );
  assert.equal(row[0].at, undefined, 'the plan itself is not changed');
});

test('one moved to another room takes its column with it, and leaves the others in place', () => {
  const sensors = [
    ...row,
    reading('below', 'kitchen', {under: 'a'}),
    reading('lower', 'kitchen', {under: 'below'}),
  ];
  assert.deepEqual([...columnOf(sensors, 'a')], ['a', 'below', 'lower']);
  const after = withCarried(sensors, {sensor: sensors[0], room: 'hall', at: [6, 0]}, spots);
  assert.deepEqual(
    after.map(sensor => [sensor.id, sensor.room, sensor.at?.[0] ?? sensor.under]),
    [
      ['a', 'hall', 6],
      ['b', 'kitchen', 2],
      ['c', 'hall', 5],
      ['below', 'hall', 'a'],
      ['lower', 'hall', 'below'],
    ],
  );
});

test('hung below another reading it has no place of its own; carried off again it has', () => {
  const placed = [reading('a', 'kitchen', {at: [1, 0], sc: 0.7}), reading('c', 'hall', {at: [5, 0]})];
  const hung = withCarried(placed, {sensor: placed[0], room: 'hall', under: 'c'}, spots);
  assert.deepEqual(hung[0], reading('a', 'hall', {under: 'c'}));
  const off = withCarried(hung, {sensor: hung[0], room: 'kitchen', at: [2, 0]}, spots);
  assert.deepEqual(off[0], reading('a', 'kitchen', {at: [2, 0]}));
});

test('kept where its label stands: the point of the wall, and the squeeze only when there is one', () => {
  assert.deepEqual(keptAt(reading('a', 'hall', {sc: 0.5}), label('a', 1.23456)).sc, undefined);
  assert.equal(keptAt(reading('a', 'hall'), label('a', 1.23456)).at?.[0], 1.235);
});
