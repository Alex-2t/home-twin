import test from 'node:test';
import assert from 'node:assert/strict';
import {
  airSetting,
  appliancePower,
  fanOptions,
  humidityModes,
  humidityView,
  suggestedModel,
} from './climate-models.ts';
import {switchScene} from './switches.ts';
import {emptyPlan} from './plan.ts';

test('suggest a physical model independently of the control domain', () => {
  const device = {domain: 'fan', entity: 'fan.living', name: 'Air purifier', area: 'living'};
  assert.equal(suggestedModel(device), 'purifier');
  assert.equal(suggestedModel({...device, name: 'Bathroom exhaust'}), 'extractor');
  assert.equal(suggestedModel({...device, name: 'Supply ventilation'}), 'ventGrille');
  for (const name of ['Range hood', 'Dunst\u00adabzugs\u00adhaube', 'Afzuigkap', 'Okap', 'Coifa'])
    assert.equal(suggestedModel({...device, name}), 'hood', name);
  assert.equal(suggestedModel({...device, domain: 'humidifier', cls: 'dehumidifier'}), 'dehumidifier');
});

test('heating and mist stop at idle, even when the selected mode stays on', () => {
  const heat = 'climate.bath';
  const wet = 'humidifier.kitchen';
  const plan = emptyPlan();
  plan.devices = [
    {id: 'floor', entity: heat, floorRoom: 'bath'},
    {id: 'wet', entity: wet, furn: 'tank'},
  ];
  plan.furniture.push({id: 'tank', model: 'humidifier', x: 1, y: 1, w: 0.25, h: 0.35, d: 0.25, rot: 0});
  for (const running of [true, false]) {
    const scene = switchScene(plan, [], id =>
      id === heat
        ? {state: 'heat', attributes: {hvac_action: running ? 'heating' : 'idle'}}
        : {state: 'on', attributes: {action: running ? 'humidifying' : 'idle'}},
    );
    assert.deepEqual(scene.heated, running ? ['bath'] : []);
    assert.equal(scene.power.get('tank')?.on, true);
    assert.equal(scene.power.get('tank')?.humidity?.action, running ? 'humidifying' : 'idle');
  }
  for (const state of ['off', 'unknown', 'unavailable'])
    assert.equal(appliancePower(heat, {state, attributes: {hvac_action: 'heating'}}).on, false);
  assert.equal(appliancePower(heat, {state: 'heat', attributes: {}}).on, true);
  assert.equal(appliancePower(heat, {state: 'auto', attributes: {}}).on, false);
  assert.equal(appliancePower('fan.vent', {state: 'on', attributes: {percentage: 0}}).on, false);
});

test('show only adjustable values, with the device’s range and step', () => {
  const fan = {state: 'on', attributes: {percentage: 60, percentage_step: 10}};
  assert.equal(airSetting('fan.a', fan), null);
  assert.deepEqual(airSetting('fan.a', {...fan, attributes: {...fan.attributes, supported_features: 1}}), {
    key: 'percentage',
    value: 60,
    step: 10,
    min: 10,
    max: 100,
  });
  assert.deepEqual(
    airSetting('humidifier.a', {state: 'on', attributes: {humidity: 50, min_humidity: 30, max_humidity: 65}}),
    {key: 'humidity', value: 50, step: 1, min: 30, max: 65},
  );
});

test('humidity power survives standby and an old off action, stale actions cannot turn it on', () => {
  const entity = 'humidifier.room';
  for (const action of ['idle', 'off', 'drying', 'dehumidifying', 'humidifying', 'unknown', undefined]) {
    const attributes = {action, humidity: 50, current_humidity: 50};
    const power = appliancePower(entity, {state: 'on', attributes});
    assert.equal(power.on, true);
    const expected = action === 'off' ? 'idle' : action === 'dehumidifying' ? 'drying' : action;
    assert.equal(power.humidity?.action, !expected || expected === 'unknown' ? 'on' : expected);
    for (const state of ['off', 'unknown', 'unavailable', '']) {
      const stopped = appliancePower(entity, {state, attributes});
      assert.equal(stopped.on, false);
      assert.equal(stopped.ok, state === 'off');
      assert.deepEqual(stopped.humidity, {action: state === 'off' ? 'off' : 'unavailable'});
    }
  }
  assert.deepEqual(appliancePower(entity, null).humidity, {action: 'unavailable'});
});

test('the ring follows the target across the device range, independently of current humidity', () => {
  const entity = 'humidifier.room';
  const range = {min_humidity: 30, max_humidity: 70, current_humidity: 49, target_humidity_step: 5};
  for (const [humidity, level] of [
    [30, 0],
    [50, 0.5],
    [70, 1],
  ]) {
    const state = {state: 'on', attributes: {...range, humidity}};
    assert.deepEqual(appliancePower(entity, state).humidity, {
      action: 'on',
      target: humidity,
      current: 49,
      level,
    });
    assert.equal(airSetting(entity, state)?.step, 5);
  }
  for (const humidity of [NaN, Infinity, -1, 101, undefined]) {
    const state = {state: 'on', attributes: {humidity}};
    assert.deepEqual(appliancePower(entity, state).humidity, {action: 'on'});
    assert.equal(airSetting(entity, state), null);
  }
  const fixed = {state: 'on', attributes: {humidity: 45, min_humidity: 45, max_humidity: 45}};
  assert.equal(appliancePower(entity, fixed).humidity?.level, undefined);
});

test('drying has separate target, reading and mode, including a read-only or custom mode', () => {
  const attributes = {
    action: 'drying',
    mode: 'Laundry',
    current_humidity: 63,
    humidity: 45,
    available_modes: ['Laundry', 'eco'],
  };
  const state = {state: 'on', attributes};
  assert.deepEqual(humidityView(state), {
    action: 'drying',
    mode: 'Laundry',
    target: 45,
    level: 0.45,
    current: 63,
  });
  assert.deepEqual(humidityModes(state), []);
  const supported = {...attributes, supported_features: 1};
  assert.deepEqual(humidityModes({state: 'on', attributes: supported}), ['Laundry', 'eco']);
  for (const state of ['off', 'unavailable', 'unknown']) {
    assert.deepEqual(humidityModes({state, attributes: supported}), []);
    assert.deepEqual(humidityView({state, attributes: supported}), {
      action: state === 'off' ? 'off' : 'unavailable',
    });
  }
  assert.deepEqual(humidityView({state: 'on', attributes: {current_humidity: 0}}), {
    action: 'on',
    current: 0,
  });
  assert.deepEqual(humidityView({state: 'on', attributes: {current_humidity: 110, mode: '  '}}), {
    action: 'on',
  });
});

test('fan features gate commands independently of reported presets, rotation and speed', () => {
  const attributes = {
    preset_modes: ['auto', 'sleep'],
    preset_mode: 'auto',
    oscillating: true,
    direction: 'reverse',
    percentage: 60,
  };
  const state = {state: 'on', attributes};
  assert.deepEqual(fanOptions(state), {presets: [], oscillation: false, direction: false});
  assert.deepEqual(appliancePower('fan.pure', state).fan, {
    action: 'on',
    preset: 'auto',
    oscillating: true,
    direction: 'reverse',
  });
  for (const supported_features of [2, 4, 8, 63]) {
    const options = fanOptions({state: 'on', attributes: {...attributes, supported_features}});
    assert.equal(options.oscillation, !!(supported_features & 2));
    assert.equal(options.direction, !!(supported_features & 4));
    assert.deepEqual(options.presets, supported_features & 8 ? attributes.preset_modes : []);
  }
  for (const state of ['off', 'unknown', 'unavailable']) {
    const stale = {state, attributes: {...attributes, supported_features: 63}};
    assert.deepEqual(fanOptions(stale).presets, []);
    assert.deepEqual(appliancePower('fan.pure', stale).fan, {
      action: state === 'off' ? 'off' : 'unavailable',
    });
  }
  assert.equal(appliancePower('fan.pure', {state: 'on', attributes: {percentage: 0}}).fan?.action, 'idle');
});

test('only a valid PM2.5 measurement from the purifier belongs on the display', () => {
  const plan = emptyPlan();
  plan.furniture.push({id: 'air', model: 'purifier', w: 0.3, h: 0.6, d: 0.3, x: 1, y: 1, rot: 0});
  plan.devices.push({id: 'a', entity: 'fan.pure', furn: 'air'});
  const reading = (value: string, unit: string, state: string = 'on'): number | undefined =>
    switchScene(
      plan,
      [],
      id =>
        id === 'fan.pure' ? {state, attributes: {}} : {state: value, attributes: {unit_of_measurement: unit}},
      () => 'sensor.air',
    ).power.get('air')?.fan?.pm25;
  assert.equal(reading('0', 'µg/m³'), 0);
  assert.equal(reading('21.5', 'μg/m³'), 21.5);
  assert.equal(reading('21', 'ppm'), undefined);
  assert.equal(reading('21', 'µg/m³', 'off'), undefined);
  for (const value of ['', 'unavailable', 'unknown', '-1', 'Infinity'])
    assert.equal(reading(value, 'µg/m³'), undefined);
});
