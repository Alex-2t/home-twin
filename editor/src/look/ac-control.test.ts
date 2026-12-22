// The remote's dial: where on the arc a pointer is → the setpoint (ac-control.ts dialValue).
import test from 'node:test';
import assert from 'node:assert/strict';
import {thermostatState} from '../core/thermostat.ts';
import {climateColor, dialValue, renderAC} from './ac-control.ts';

const RANGE = {min: 16, max: 30, step: 0.5};
// a point on the dial's circle at an angle, degrees clockwise from the right
const at = (degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180;
  return [92 * Math.cos(radians), 92 * Math.sin(radians)];
};

test('the arc runs from the lowest setpoint at the bottom left to the highest at the bottom right', () => {
  assert.equal(dialValue(...at(135), RANGE), 16);
  assert.equal(dialValue(...at(270), RANGE), 23); // the top — the middle of the range
  assert.equal(dialValue(...at(45), RANGE), 30);
});

test('a point in the gap at the bottom goes to the nearer end', () => {
  assert.equal(dialValue(...at(100), RANGE), 16);
  assert.equal(dialValue(...at(80), RANGE), 30);
});

test('the setpoint is rounded to the step', () => {
  const value = dialValue(...at(200), RANGE);
  assert.equal((value * 2) % 1, 0);
  assert.ok(value > 16 && value < 23);
  assert.equal(dialValue(...at(270), {min: 5, max: 35, step: 1}), 20);
});

test('only the reported climate controls appear, integration names stay plain text', () => {
  const device = {id: 'climate.hall', name: 'Hall'};
  const markup = renderAC(
    device,
    thermostatState({
      state: 'heat_cool',
      attributes: {
        target_temp_low: 18,
        target_temp_high: 24,
        preset_modes: ['<custom>'],
        humidity: 50,
        swing_horizontal_modes: ['on'],
      },
    }),
  );
  for (const field of ['low', 'high', 'humidity', 'preset_mode', 'swing_horizontal_mode'])
    assert.ok(markup.includes('data-ac-field="' + field + '"'));
  assert.doesNotMatch(markup, /data-ac-dial|<custom>|data-ac-field="fan_mode"|data-ac-field="swing_mode"/);
  assert.match(markup, /&lt;custom&gt;/);
  const simple = renderAC(
    device,
    thermostatState({state: 'heat', attributes: {temperature: 70, temperature_unit: '°F'}}),
  );
  assert.match(simple, /data-ac-dial/);
  assert.match(simple, /70 °F/);
  assert.doesNotMatch(simple, /<select|type="range"/);
});

test('a device has the colour of what it is doing, and none while it waits or is off', () => {
  const colorOf = (state: string, hvac_action?: string): string | null =>
    climateColor(thermostatState({state, attributes: {hvac_modes: ['off', 'heat', 'cool'], hvac_action}}));
  const heating = colorOf('heat', 'heating');
  assert.ok(heating);
  assert.equal(colorOf('heat'), heating); // no action reported: the mode tells
  assert.notEqual(colorOf('cool', 'cooling'), heating);
  assert.equal(colorOf('heat', 'idle'), null);
  assert.equal(colorOf('off', 'off'), null);
});
