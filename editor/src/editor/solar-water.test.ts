// The sign over the collectors that heat water (solar-water.ts): the temperatures of the sensors chosen; a sensor that does not
// answer gives no number, not a zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import {waterSignText} from './solar-water.ts';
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

test('the sign tells the water’s temperature and the collectors’, lit while they warm it', () => {
  assert.deepEqual(waterSignText(ha, {blocks, water: 'sensor.tank', collector: 'sensor.collector'}), {
    main: 'Water 54°',
    more: 'Collector 71°',
    isOn: true,
    picture: 'drop',
  });
  assert.equal(
    waterSignText(ha, {blocks, water: 'sensor.tank', collector: 'sensor.cold_collector'})?.isOn,
    false,
  );
});

test('a water heater tells the temperature of its water, not the one it is set to', () => {
  assert.equal(waterSignText(ha, {blocks, water: 'water_heater.boiler'})?.main, 'Water 48°');
});

test('with one of the two known the sign tells that one; with neither there is no sign', () => {
  assert.equal(waterSignText(ha, {blocks, collector: 'sensor.collector'})?.more, 'Collector 71°');
  assert.equal(waterSignText(ha, {blocks, water: 'sensor.gone', collector: 'sensor.collector'})?.main, null);
  for (const water of ['sensor.gone', 'sensor.empty', 'sensor.nowhere', 'water_heater.silent', undefined])
    assert.equal(waterSignText(ha, {blocks, water}), null, `${water}`);
});
