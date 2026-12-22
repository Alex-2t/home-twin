import test from 'node:test';
import assert from 'node:assert/strict';
import {climateCommand, thermostatState} from './thermostat.ts';
import {activeClimate} from './thermostat-display.ts';

test('an off or missing thermostat cannot run on cached readings', () => {
  const attributes = {temperature: 21, current_temperature: 19, hvac_action: 'heating', fan_modes: ['high']};
  for (const state of ['off', 'unknown', 'unavailable']) {
    const view = thermostatState({state, attributes});
    assert.equal(activeClimate(view), false);
    assert.equal(climateCommand(view, 'temperature', 22), null);
    assert.equal(climateCommand(view, 'fan_mode', 'high'), null);
    assert.equal(climateCommand(view, 'power', 0)?.service, state === 'off' ? 'turn_on' : undefined);
  }
  for (const action of [
    'heating',
    'preheating',
    'cooling',
    'defrosting',
    'drying',
    'fan',
    'off',
    'idle',
    undefined,
  ]) {
    const view = thermostatState({state: 'auto', attributes: {hvac_action: action}});
    assert.equal(activeClimate(view), !!action && !['off', 'idle'].includes(action));
    assert.equal(view.temperature, undefined);
  }
});

test('one setpoint and two endpoints use different HA payloads, even if all three readings remain', () => {
  const attributes = {
    temperature: 22,
    target_temp_low: 18,
    target_temp_high: 25,
    min_temp: 12,
    max_temp: 28,
    target_temp_step: 0.5,
  };
  const band = thermostatState({state: 'heat_cool', attributes});
  assert.equal(band.temperature, undefined);
  assert.deepEqual(climateCommand(band, 'low', 19.4), {
    service: 'set_temperature',
    data: {target_temp_low: 19.5, target_temp_high: 25},
  });
  assert.deepEqual(climateCommand(band, 'high', 30)?.data, {target_temp_low: 18, target_temp_high: 28});
  assert.equal(climateCommand(band, 'low', 26), null);
  assert.equal(climateCommand(band, 'high', 17), null);
  assert.equal(climateCommand(band, 'temperature', 22), null);
  const heat = thermostatState({state: 'heat', attributes});
  assert.equal(climateCommand(heat, 'low', 17), null);
  assert.deepEqual(climateCommand(heat, 'temperature', 10)?.data, {temperature: 12});
  assert.equal(thermostatState({state: 'fan_only', attributes}).canTemperature, false);
  assert.equal(thermostatState({state: 'auto', attributes: {target_temp_low: 19}}).canRange, false);
  assert.equal(
    thermostatState({state: 'heat_cool', attributes: {target_temp_low: 25, target_temp_high: 18}}).canRange,
    false,
  );
});

test('only advertised features and choices work, with independent axes and power directions', () => {
  const attributes = {
    supported_features: 4 | 8 | 16 | 32 | 128 | 512,
    hvac_modes: ['off', 'heat', 'dry'],
    temperature: 23,
    humidity: 50,
    min_humidity: 35,
    max_humidity: 85,
    target_humidity_step: 5,
    fan_modes: ['low'],
    preset_modes: ['house'],
    swing_modes: ['vertical'],
    swing_horizontal_modes: ['on'],
  };
  const view = thermostatState({state: 'heat', attributes});
  for (const [field, value] of [
    ['hvac_mode', 'dry'],
    ['fan_mode', 'low'],
    ['preset_mode', 'house'],
    ['swing_mode', 'vertical'],
    ['swing_horizontal_mode', 'on'],
  ]) {
    assert.deepEqual(climateCommand(view, field, value), {service: 'set_' + field, data: {[field]: value}});
    assert.equal(climateCommand(view, field, 'unsupported'), null);
  }
  assert.equal(climateCommand(view, 'temperature', 22), null);
  assert.equal(climateCommand(view, 'power', 0)?.service, 'turn_off');
  assert.equal(climateCommand(thermostatState({state: 'off', attributes}), 'power', 0), null);
  assert.deepEqual(climateCommand(view, 'humidity', 58), {service: 'set_humidity', data: {humidity: 60}});
  assert.equal(climateCommand(view, 'humidity', NaN), null);
  const bare = thermostatState({state: 'heat', attributes: {...attributes, supported_features: 1}});
  assert.deepEqual(bare.fans, []);
  assert.deepEqual(bare.horizontals, []);
  assert.equal(climateCommand(bare, 'humidity', 60), null);
});

test('room and target can be zero, units and fractional steps follow HA', () => {
  const view = thermostatState({
    state: 'heat',
    attributes: {
      temperature_unit: '°F',
      current_temperature: 0,
      temperature: 0,
      min_temp: -5,
      max_temp: 90,
      target_temp_step: 0.25,
      current_humidity: 0,
    },
  });
  assert.equal(view.current, 0);
  assert.equal(view.currentHumidity, 0);
  assert.equal(view.unit, '°F');
  assert.deepEqual(climateCommand(view, 'temperature', 0.3)?.data, {temperature: 0.25});
});
