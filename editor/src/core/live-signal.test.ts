// What an entity can show on a thing of the user's own: read from Home Assistant's states as they come.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveReading, signalProfile, valueText} from './live-signal.ts';
import type {HassAttributes, HassEntityState} from './types.ts';

const state = (value: string, attributes: Record<string, unknown> = {}): HassEntityState => ({
  state: value,
  attributes: attributes as HassAttributes,
});

test('a relay is only on or off; a sensor gives its number, its unit and its range', () => {
  assert.deepEqual(signalProfile('switch.lamp', state('on')), {onOff: true, values: []});
  assert.deepEqual(signalProfile('binary_sensor.door', state('off')), {onOff: true, values: []});
  const humidity = signalProfile(
    'sensor.bath',
    state('48.3', {unit_of_measurement: '%', device_class: 'humidity'}),
  );
  assert.deepEqual(humidity, {
    onOff: false,
    values: [{key: 'state', what: 'humidity', unit: '%', min: 0, max: 100, sample: '55%'}],
  });
});

test('a profile never has the reading itself: a sample of its width stands for it', () => {
  const energy = signalProfile(
    'sensor.meter',
    state('48231', {unit_of_measurement: 'kWh', device_class: 'energy'}),
  );
  assert.equal(energy?.values[0].sample, '12345 kWh');
  const power = signalProfile('sensor.washer', state('1840', {unit_of_measurement: 'W'}));
  assert.equal(power?.values[0].sample, '1.2 kW');
  const outside = signalProfile('sensor.street', state('-7.4', {unit_of_measurement: '°C'}));
  assert.equal(outside?.values[0].sample, '21.5°');
});

test('a dehumidifier gives both its humidities, a climate its temperatures between its own limits', () => {
  const dryer = signalProfile('humidifier.bath', state('on', {current_humidity: 61, humidity: 50}));
  assert.equal(dryer?.onOff, true);
  assert.deepEqual(
    dryer?.values.map(value => value.key),
    ['current_humidity', 'humidity'],
  );
  const heater = signalProfile(
    'climate.heater',
    state('heat', {current_temperature: 20.5, temperature: 23, min_temp: 5, max_temp: 35}),
  );
  assert.deepEqual([heater?.values[1].min, heater?.values[1].max], [5, 35]);
});

test('a light that dims gives its brightness, off as well', () => {
  const lamp = signalProfile('light.desk', state('off', {supported_color_modes: ['brightness']}));
  assert.deepEqual(
    lamp?.values.map(value => value.key),
    ['brightness'],
  );
  assert.deepEqual(signalProfile('light.desk', state('off', {supported_color_modes: ['onoff']}))?.values, []);
});

test('a text, a time, a button and an entity that is not there have no place on a thing', () => {
  assert.equal(signalProfile('sensor.mode', state('eco')), null);
  assert.equal(
    signalProfile('sensor.next', state('2026-12-24T10:00:00Z', {device_class: 'timestamp'})),
    null,
  );
  assert.equal(signalProfile('button.reset', state('unknown')), null);
  assert.equal(signalProfile('sensor.gone', null), null);
  // one that does not answer now is known by its unit
  assert.equal(
    signalProfile('sensor.asleep', state('unavailable', {unit_of_measurement: '%'}))?.values[0].sample,
    '55%',
  );
});

test('the reading now: short, dark while what is switched is off, none without an answer', () => {
  const power = liveReading('sensor.washer', state('1840', {unit_of_measurement: 'W'}));
  assert.equal(valueText(power!.values.state), '1.8 kW');
  assert.equal(power?.isShown, true);
  assert.equal(liveReading('humidifier.bath', state('off', {current_humidity: 61}))?.isShown, false);
  assert.equal(liveReading('sensor.washer', state('unavailable')), null);
  const lamp = liveReading('light.desk', state('on', {brightness: 128}));
  assert.equal(valueText(lamp!.values.brightness), '50%');
});

test('a sample is as wide as the largest reading its range allows', () => {
  const dust = state('9', {device_class: 'pm25', unit_of_measurement: 'µg/m³'});
  assert.equal(signalProfile('sensor.dust', dust)?.values[0].sample, '12 µg/m³');
});
