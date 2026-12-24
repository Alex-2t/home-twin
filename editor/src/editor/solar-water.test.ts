// What is lit on the collectors that heat water (solar-water.ts): the temperatures of the sensors chosen; a sensor that does not
// answer gives no number, not a zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import {waterReading} from './solar-water.ts';
import type {HassEntityState} from '../core/types.ts';

const stateOf = (state: string, attributes = {}): HassEntityState => ({
  state,
  attributes,
  last_changed: '2026-12-24T10:00:00Z',
});

const STATES: Record<string, HassEntityState> = {
  'sensor.tank': stateOf('54.2', {unit_of_measurement: '°C'}),
  'sensor.collector': stateOf('71', {unit_of_measurement: '°C'}),
  'sensor.cold_collector': stateOf('8', {unit_of_measurement: '°C'}),
  'sensor.gone': stateOf('unavailable'),
  'sensor.empty': stateOf(''),
  'water_heater.boiler': stateOf('eco', {current_temperature: 48, temperature: 60}),
  'water_heater.silent': stateOf('eco', {current_temperature: null}),
};
const ha = {entity: (id: string): HassEntityState | null => STATES[id] ?? null};
const blocks = [{at: [0, 0] as [number, number], rows: 1, perRow: 2, kind: 'plate' as const}];

test('the collectors tell the water’s temperature and their own, lit while they warm it', () => {
  assert.deepEqual(waterReading(ha, {blocks, water: 'sensor.tank', collector: 'sensor.collector'}), {
    value: '54°',
    unit: '',
    more: 'Collector 71°',
    isOn: true,
  });
  assert.equal(
    waterReading(ha, {blocks, water: 'sensor.tank', collector: 'sensor.cold_collector'})?.isOn,
    false,
  );
});

test('a water heater tells the temperature of its water, not the one it is set to', () => {
  assert.equal(waterReading(ha, {blocks, water: 'water_heater.boiler'})?.value, '48°');
});

test('one temperature alone says what it is of; with neither known nothing is lit', () => {
  const only = (solar: {water?: string; collector?: string}): Array<string | null | undefined> => {
    const reading = waterReading(ha, {blocks, ...solar});
    return [reading?.value, reading?.more];
  };
  assert.deepEqual(only({water: 'sensor.tank'}), ['54°', 'Water temperature']);
  assert.deepEqual(only({collector: 'sensor.collector'}), ['71°', 'Collector temperature']);
  assert.deepEqual(only({water: 'sensor.gone', collector: 'sensor.collector'}), [
    '71°',
    'Collector temperature',
  ]);
  for (const water of ['sensor.gone', 'sensor.empty', 'sensor.nowhere', 'water_heater.silent', undefined])
    assert.equal(waterReading(ha, {blocks, water}), null, `${water}`);
});
