// The demo HA layer behaves like HA: lamps are light / switch entities with turn_on / turn_off commands, a valve exposed as a cover moves and reports
// a cover state. “Preview” talks to them only via entity() and call(), so the real HA layer drops in without changes.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import devices from '../../demo/devices.ts';
import {mockHA} from './ha.ts';
import {COVER_TRAVEL_MS} from '../core/devices.ts';
import type {DemoHaData, PlanLight} from '../core/types.ts';

const base = (): DemoHaData => ({areas: {kitchen: 'Kitchen'}, lights: []});
// The plan's lamps with only the fields the demo reads.
const lamp = (fields: Partial<PlanLight>): PlanLight => fields as PlanLight;

test('demo lamps: entity state comes from the plan lamps; a light / switch command changes it and wakes subscribers', async () => {
  const ha = mockHA(base());
  const plan = [
    lamp({id: 'a', entity: 'light.kitchen_main', on: true}),
    lamp({id: 'b', entity: 'switch.relay_1', on: false}),
    lamp({id: 'c', entity: 'switch.relay_1', with: 'a', on: false}),
  ];
  ha._lightsFrom(() => plan);
  let woke = 0;
  ha.onState(() => woke++);
  assert.equal(ha.entity('light.kitchen_main')!.state, 'on');
  assert.equal(ha.entity('switch.relay_1')!.state, 'off');
  assert.equal(ha.entity('light.nope'), null);
  assert.equal(await ha.call('light', 'turn_off', {entity_id: 'light.kitchen_main'}), true);
  assert.equal(plan[0].on, false);
  assert.equal(await ha.call('switch', 'turn_on', {entity_id: 'switch.relay_1'}), true);
  assert.deepEqual([plan[1].on, plan[2].on], [true, true], 'all lamps of this entity');
  assert.equal(
    await ha.call('switch', 'turn_on', {entity_id: 'light.kitchen_main'}),
    false,
    'the domain must match the entity',
  );
  assert.equal(woke, 2);
});

test('demo valve-as-cover: closes with a cover command, state closed', async () => {
  const ha = mockHA({
    ...base(),
    entities: {'cover.water_valve': {state: 'open', attributes: {current_position: 100}}},
  });
  await ha.call('cover', 'close_cover', {entity_id: 'cover.water_valve'});
  assert.equal(ha.entity('cover.water_valve')!.state, 'closed');
});

test('demo curtains and blinds move like a motor: opening / closing at their pace, the position reported as they go, stop where they are', async () => {
  mock.timers.enable({apis: ['setInterval', 'Date']});
  try {
    const ha = mockHA({
      ...base(),
      entities: {
        'cover.curtain': {state: 'closed', attributes: {current_position: 0}},
        'cover.blind': {state: 'open', attributes: {current_position: 100}},
      },
      devices: [
        {entity: 'cover.curtain', name: 'Curtain', area: 'kitchen', domain: 'cover', cls: 'curtain'},
        {entity: 'cover.blind', name: 'Blind', area: 'kitchen', domain: 'cover', cls: 'blind'},
      ],
    });
    const curtain = () => ha.entity('cover.curtain')!;
    const blind = () => ha.entity('cover.blind')!;
    await ha.call('cover', 'open_cover', {entity_id: 'cover.curtain'});
    await ha.call('cover', 'close_cover', {entity_id: 'cover.blind'});
    assert.equal(curtain().state, 'opening');
    assert.equal(blind().state, 'closing');
    mock.timers.tick(COVER_TRAVEL_MS.curtains / 2);
    assert.equal(
      Math.round(curtain().attributes.current_position as number),
      50,
      'half way after half its travel',
    );
    assert.equal(Math.round(blind().attributes.current_position as number), 75, 'a blind is slower');
    await ha.call('cover', 'stop_cover', {entity_id: 'cover.blind'});
    assert.equal(blind().state, 'open', 'stopped part way: open, as HA says');
    mock.timers.tick(COVER_TRAVEL_MS.curtains / 2);
    assert.equal(curtain().state, 'open');
    assert.equal(curtain().attributes.current_position, 100);
    assert.equal(Math.round(blind().attributes.current_position as number), 75, 'a stopped blind stays');
  } finally {
    mock.timers.reset();
  }
});

test('demo air conditioner: the setpoint stays in its range; one without min_temp and max_temp gets the usual 7–35 °C', async () => {
  const ha = mockHA({
    ...base(),
    entities: {
      'climate.ranged': {state: 'cool', attributes: {temperature: 22, min_temp: 16, max_temp: 30}},
      'climate.bare': {state: 'cool', attributes: {temperature: 22, current_temperature: 24}},
    },
  });
  const setpoint = async (entity: string, temperature: number): Promise<number | undefined> => {
    await ha.call('climate', 'set_temperature', {entity_id: entity, temperature});
    return ha.entity(entity)!.attributes.temperature;
  };
  assert.equal(await setpoint('climate.ranged', 12), 16);
  assert.equal(await setpoint('climate.ranged', 25), 25);
  assert.equal(await setpoint('climate.bare', 23.5), 23.5);
  assert.equal(await setpoint('climate.bare', 50), 35);
  assert.equal(await setpoint('climate.bare', 2), 7);
});

test('day and night follow the sun: the demo by its weather profile, no weather — always day (D-068)', () => {
  const p = {low: 3, high: 11, sunrise: '07:05', sunset: '16:40', hours: Array<string>(24).fill('cloudy')};
  const at = (h: number, m = 0) => {
    const d = new Date(2026, 10, 9, h, m);
    return +d;
  };
  const ha = mockHA({...base(), weather: p});
  assert.equal(ha.sunDown(at(12)), false, 'noon');
  assert.equal(ha.sunDown(at(16, 39)), false, 'a minute before sunset');
  assert.equal(ha.sunDown(at(16, 41)), true, 'after sunset');
  assert.equal(ha.sunDown(at(3)), true, 'the small hours');
  assert.equal(ha.sunDown(at(7, 6)), false, 'after sunrise');
  assert.equal(mockHA(base()).sunDown(), false);
});

test('demo humidifier resumes after power cycling and waits when the target is met', async () => {
  const entity = 'humidifier.room';
  const ha = mockHA({
    ...base(),
    entities: {[entity]: {state: 'off', attributes: {action: 'off', humidity: 50, current_humidity: 46}}},
  });
  const command = async (service: string, expected: string, humidity?: number): Promise<void> => {
    await ha.call('humidifier', service, {entity_id: entity, humidity});
    assert.equal(ha.entity(entity)?.attributes.action, expected);
  };
  await command('turn_on', 'humidifying');
  await command('turn_off', 'off');
  await command('turn_on', 'humidifying');
  await command('set_humidity', 'idle', 46);
  await command('turn_off', 'off');
  await command('turn_on', 'idle');
  await command('set_humidity', 'humidifying', 47);
});

test('a dehumidifier changes mode only to an offered choice and waits above the measured humidity', async () => {
  const entity = 'humidifier.dry';
  const ha = mockHA({
    ...base(),
    entities: {
      [entity]: {
        state: 'on',
        attributes: {
          device_class: 'dehumidifier',
          current_humidity: 56,
          humidity: 50,
          mode: 'auto',
          available_modes: ['auto', 'sleep'],
          supported_features: 1,
        },
      },
    },
  });
  const change = (mode: string): Promise<boolean> =>
    ha.call('humidifier', 'set_mode', {entity_id: entity, mode});
  assert.equal(await change('sleep'), true);
  assert.equal(ha.entity(entity)?.attributes.action, 'drying');
  assert.equal(await change('boost'), false);
  assert.equal(ha.entity(entity)?.attributes.mode, 'sleep');
  await ha.call('humidifier', 'set_humidity', {entity_id: entity, humidity: 65});
  assert.equal(ha.entity(entity)?.attributes.action, 'idle');
  await ha.call('humidifier', 'turn_off', {entity_id: entity});
  assert.equal(await change('auto'), false);
  await ha.call('humidifier', 'turn_on', {entity_id: entity});
  assert.equal(ha.entity(entity)?.attributes.mode, 'sleep');
  assert.equal(ha.entity(entity)?.attributes.action, 'idle');
});

test('demo purifier accepts supported presets, direction and oscillation, manual speed clears a preset', async () => {
  const entity_id = 'fan.pure';
  const ha = mockHA({
    ...base(),
    entities: {
      [entity_id]: {state: 'on', attributes: {supported_features: 63, preset_modes: ['auto', 'sleep']}},
    },
  });
  assert.equal(await ha.call('fan', 'set_preset_mode', {entity_id, preset_mode: 'party'}), false);
  assert.ok(await ha.call('fan', 'set_preset_mode', {entity_id, preset_mode: 'sleep'}));
  assert.ok(await ha.call('fan', 'oscillate', {entity_id, oscillating: true}));
  assert.ok(await ha.call('fan', 'set_direction', {entity_id, direction: 'reverse'}));
  const state = ha.entity(entity_id)!.attributes;
  assert.equal(state.preset_mode, 'sleep');
  assert.equal(state.oscillating, true);
  assert.equal(state.direction, 'reverse');
  assert.ok(await ha.call('fan', 'set_percentage', {entity_id, percentage: 70}));
  assert.equal(state.preset_mode, undefined);
  assert.equal(state.percentage, 70);
});

test('demo thermostat changes action at both endpoints and restores mode on power up', async () => {
  const entity_id = 'climate.test';
  const ha = mockHA({
    ...base(),
    entities: {
      [entity_id]: {
        state: 'heat',
        attributes: {
          temperature: 22,
          current_temperature: 21,
          hvac_modes: ['off', 'heat', 'heat_cool', 'cool', 'fan_only', 'dry', 'auto'],
          target_temp_low: 19,
          target_temp_high: 24,
          humidity: 50,
          current_humidity: 45,
          fan_modes: ['high'],
          preset_modes: ['sleep'],
          swing_modes: ['vertical'],
          swing_horizontal_modes: ['on'],
        },
      },
    },
  });
  const act = async (
    service: string,
    data: Record<string, number | string> = {},
  ): Promise<string | undefined> => {
    await ha.call('climate', service, {entity_id, ...data});
    return ha.entity(entity_id)?.attributes.hvac_action;
  };
  assert.equal(await act('set_hvac_mode', {hvac_mode: 'heat_cool'}), 'idle');
  assert.equal(await act('set_temperature', {target_temp_low: 22, target_temp_high: 24}), 'heating');
  assert.equal(await act('set_temperature', {target_temp_low: 18, target_temp_high: 19}), 'cooling');
  assert.equal(await act('set_temperature', {target_temp_low: 22, target_temp_high: 19}), 'cooling');
  assert.equal(await act('turn_off'), 'off');
  assert.equal(await act('turn_on'), 'cooling');
  assert.equal(await act('set_hvac_mode', {hvac_mode: 'dry'}), 'idle');
  assert.equal(await act('set_humidity', {humidity: 40}), 'drying');
  assert.equal(await act('set_hvac_mode', {hvac_mode: 'fan_only'}), 'fan');
  for (const [field, value] of Object.entries({
    preset_mode: 'sleep',
    fan_mode: 'high',
    swing_mode: 'vertical',
    swing_horizontal_mode: 'on',
  })) {
    await act('set_' + field, {[field]: value});
    assert.equal(
      ha.entity(entity_id)?.attributes[
        field as 'preset_mode' | 'fan_mode' | 'swing_mode' | 'swing_horizontal_mode'
      ],
      value,
    );
  }
});

test('the studio thermostats drive their own relays and proportional valves', async () => {
  const {HA} = await devices();
  const ha = mockHA(HA);
  const relay = 'switch.radiator_sections';
  const valve = 'valve.radiator_panel';
  const sections = {entity_id: 'climate.radiator_sections'};
  const panel = {entity_id: 'climate.radiator_panel'};
  assert.equal(ha.entity(relay)?.state, 'on');
  assert.equal(ha.entity(valve)?.state, 'closed');
  assert.ok(await ha.call('climate', 'turn_off', sections));
  assert.equal(ha.entity(relay)?.state, 'off');
  assert.ok(await ha.call('climate', 'turn_on', panel));
  assert.equal(ha.entity(valve)?.state, 'open');
  assert.equal(ha.entity(valve)?.attributes.current_position, 50);
  for (const [temperature, position] of [
    [22, 25],
    [26, 100],
    [21, 0],
  ]) {
    assert.ok(await ha.call('climate', 'set_temperature', {...panel, temperature}));
    assert.equal(ha.entity(valve)?.attributes.current_position, position);
    assert.equal(ha.entity(valve)?.state, position ? 'open' : 'closed');
    assert.equal(ha.entity(relay)?.state, 'off');
  }
  assert.ok(await ha.call('climate', 'turn_on', sections));
  assert.equal(ha.entity(relay)?.state, 'on');
});

test('studio convectors, towel warmers and boilers report their own output and restore it on restart', async () => {
  const {HA} = await devices();
  const ha = mockHA(HA);
  for (const id of [
    'convector_wall',
    'convector_floor',
    'towelrail_ladder',
    'towelrail_snake',
    'gasboiler_wall',
    'gasboiler_floor',
  ]) {
    const entity_id = 'climate.' + id;
    const output = 'sensor.' + id;
    assert.equal(ha.entity(output)?.state, '50');
    assert.ok(await ha.call('climate', 'turn_off', {entity_id}));
    assert.equal(ha.entity(output)?.state, '0');
    assert.ok(await ha.call('climate', 'turn_on', {entity_id}));
    assert.equal(ha.entity(output)?.state, '50');
    for (const [temperature, percent] of [
      [22, 25],
      [26, 100],
      [21, 0],
    ]) {
      assert.ok(await ha.call('climate', 'set_temperature', {entity_id, temperature}));
      assert.equal(ha.entity(output)?.state, String(percent));
    }
  }
});
