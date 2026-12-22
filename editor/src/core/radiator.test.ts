import assert from 'node:assert/strict';
import test from 'node:test';
import {Mesh, ShaderMaterial} from 'three';
import {heatingSignalPower, heatingSources} from './radiator.ts';
import {switchScene, type SwitchPower} from './switches.ts';
import {emptyPlan} from './plan.ts';
import {readPlan} from './plan-file.ts';
import {makeObject} from './furniture3d.ts';
import type {PowerChange} from './power-looks.ts';
import type {FurnitureItem, HassEntityState, HaEntityItem} from './types.ts';

const radiator: FurnitureItem = {id: 'r', model: 'radiator', w: 1, h: 0.5, d: 0.1, rot: 0, x: 1, y: 1};
test('a chosen valve overrides the thermostat, including when it goes offline, until detached', () => {
  const plan = emptyPlan();
  plan.furniture = [{...radiator, displayEntity: 'switch.valve'}];
  plan.devices = [{id: 'thermostat', entity: 'climate.home', furn: 'r'}];
  const saved = readPlan(JSON.stringify(plan));
  assert.equal(saved.furniture[0].displayEntity, 'switch.valve');
  function read(state: string | null, action = 'heating'): SwitchPower | undefined {
    return switchScene(saved, [], id =>
      id === 'climate.home'
        ? {state: 'heat', attributes: {hvac_action: action}}
        : state
          ? {state, attributes: {}}
          : null,
    ).power.get('r');
  }
  assert.equal(read('off')?.on, false);
  assert.equal(read('on', 'idle')?.on, true);
  for (const state of ['unknown', 'unavailable', 'bad', null]) {
    assert.equal(read(state)?.ok, false);
    assert.equal(read(state)?.on, false);
  }
  delete saved.furniture[0].displayEntity;
  assert.equal(read('off')?.on, true);
  assert.equal(read('on', 'idle')?.on, false);
  saved.devices = [];
  assert.equal(read('on'), undefined);
});
test('opening, closing and percentage feedback respect closed and unavailable states', () => {
  for (const id of ['valve.zone', 'cover.zone']) {
    const read = (state: string, current_position?: number): SwitchPower =>
      heatingSignalPower(id, {state, attributes: {current_position}});
    assert.equal(read('closed', 64).on, false);
    assert.equal(read('closed', 64).valve, undefined);
    assert.equal(read('closed', 0).valve?.position, 0);
    assert.equal(read('closed').valve, undefined);
    assert.equal(read('open').on, true);
    assert.equal(read('open', 0).on, false);
    assert.equal(read('open', 72).valve?.position, 72);
    assert.equal(read('opening', 0).on, false);
    assert.deepEqual(read('closing', 21).valve, {motion: 'closing', position: 21});
    assert.equal(read('opening').valve?.motion, 'opening');
    assert.equal(read('unavailable', 100).ok, false);
  }
  for (const domain of ['number', 'sensor', 'input_number']) {
    const read = (state: string, unit = '%'): SwitchPower =>
      heatingSignalPower(domain + '.valve', {state, attributes: {unit_of_measurement: unit}});
    for (const invalid of ['unknown', '-1', '101', ' ', 'NaN']) assert.equal(read(invalid).ok, false);
    assert.equal(read('20', '°C').ok, false);
    assert.equal(read('0').on, false);
    assert.equal(read('40').valve?.position, 40);
  }
  for (const id of ['binary_sensor.contact', 'input_boolean.open'])
    assert.equal(heatingSignalPower(id, {state: 'on', attributes: {}}).on, true);
});
test('valves in the same area come first and relays without areas remain selectable', () => {
  const item = (
    domain: string,
    name: string,
    area: string | null,
    cls?: string,
    unit?: string,
  ): HaEntityItem => ({domain, name, area, entity: domain + '.' + name, cls, unit});
  const choices = heatingSources(
    [
      item('switch', 'relay', null),
      item('valve', 'zone', 'hall', 'water'),
      item('switch', 'valve', 'bed'),
      item('cover', 'blind', 'bed', 'blind'),
      item('valve', 'gas', 'bed', 'gas'),
      item('sensor', 'battery', 'bed', 'battery', '%'),
      item('sensor', 'position', null, undefined, '%'),
    ],
    'bed',
  );
  assert.deepEqual(
    choices.map(x => x.name),
    ['valve', 'zone', 'position', 'relay'],
  );
});
test('radiators, convectors and towel warmers update independently without requesting animation frames', () => {
  const state: HassEntityState = {state: 'on', attributes: {}};
  const power = heatingSignalPower('switch.open', state);
  for (const [model, v] of [
    ['radiator', 'sections'],
    ['radiator', 'panel'],
    ['convector', 'wall'],
    ['convector', 'floor'],
    ['towelRail', 'ladder'],
    ['towelRail', 'snake'],
  ]) {
    const make = (): [PowerChange, ShaderMaterial] => {
      const object = makeObject({...radiator, model, v, power});
      assert.equal(object.userData.tickPower, undefined);
      const guides: ShaderMaterial[] = [];
      object.traverse(part => {
        if (part instanceof Mesh && part.material instanceof ShaderMaterial && part.material.uniforms.fill) {
          guides.push(part.material);
          const pos = part.geometry.attributes.position;
          let height = 0;
          let depth = 0;
          for (let i = 0; i < pos.count; i++) {
            height = Math.max(height, pos.getY(i));
            depth = Math.max(depth, pos.getZ(i));
          }
          if (model === 'towelRail') {
            assert.ok(height > radiator.h - 0.03 && height <= radiator.h);
            assert.ok(depth > radiator.d / 2 - 0.01 && depth < radiator.d / 2);
          } else {
            assert.ok(height >= radiator.h && height < radiator.h + 0.001);
            assert.ok(depth >= radiator.d / 2 && depth < radiator.d / 2 + 0.001);
          }
        }
      });
      assert.equal(guides.length, 1);
      return [object.userData.setPower, guides[0]];
    };
    const [set, guide] = make();
    const [, other] = make();
    const {fill, missing} = guide.uniforms;
    set(true, power);
    assert.equal(fill.value, 1);
    assert.equal(other.uniforms.fill.value, 0);
    const version = guide.version;
    for (const position of [1, 20, 47, 99, 100]) {
      set(true, {...power, valve: {position}});
      assert.equal(fill.value, position / 100);
    }
    set(false, {...power, on: false});
    assert.equal(fill.value, 0);
    assert.equal(missing.value, false);
    set(false, {...power, on: false, ok: false});
    assert.equal(missing.value, true);
    assert.equal(fill.value, 0);
    set(true, power);
    assert.equal(missing.value, false);
    assert.equal(fill.value, 1);
    assert.equal(guide.version, version, 'only uniforms change');
  }
});

test('convector output overrides demand until detached, including when the sensor stops reporting', () => {
  const plan = emptyPlan();
  plan.furniture = [{...radiator, model: 'convector', displayEntity: 'sensor.output'}];
  plan.devices = [{id: 'thermostat', entity: 'climate.room', furn: 'r'}];
  const saved = readPlan(JSON.stringify(plan));
  function read(output: string, action: string): SwitchPower {
    return switchScene(saved, [], id =>
      id === 'sensor.output'
        ? {state: output, attributes: {unit_of_measurement: '%'}}
        : {state: 'heat', attributes: {hvac_action: action}},
    ).power.get('r')!;
  }
  assert.equal(read('45', 'idle').valve?.position, 45);
  assert.equal(read('0', 'heating').on, false);
  assert.equal(read('unavailable', 'heating').ok, false);
  delete saved.furniture[0].displayEntity;
  assert.equal(read('0', 'heating').on, true);
  assert.equal(read('0', 'preheating').on, true);
  assert.equal(read('0', 'idle').on, false);
  assert.equal(read('0', 'off').on, false);
});

test('a boiler distinguishes idle from off and gives a burner reading priority over the thermostat', () => {
  for (const v of ['wall', 'floor']) {
    const plan = emptyPlan();
    const boiler = {...radiator, model: 'gasBoiler', v};
    plan.furniture = [boiler];
    plan.devices = [{id: 'thermostat', entity: 'climate.home', furn: boiler.id}];
    function read(mode: string, action: string, burner = '0'): SwitchPower {
      const state: HassEntityState = {state: mode, attributes: {hvac_action: action}};
      return switchScene(plan, [], id =>
        id === 'climate.home' ? state : {state: burner, attributes: {unit_of_measurement: '%'}},
      ).power.get(boiler.id)!;
    }
    assert.equal(read('heat', 'heating').on, true);
    assert.equal(read('auto', 'preheating').on, true);
    assert.equal(read('auto', 'idle').standby, true);
    assert.equal(read('auto', 'idle').on, false);
    assert.equal(read('off', 'idle').standby, undefined);
    assert.equal(read('unavailable', 'idle').ok, false);
    boiler.displayEntity = 'sensor.modulation';
    assert.equal(read('heat', 'heating', '0').on, false);
    const partial = read('heat', 'idle', '42');
    assert.equal(partial.standby, undefined);
    assert.equal(partial.valve?.position, 42);
    assert.equal(read('heat', 'heating', 'unknown').ok, false);
    const object = makeObject({...boiler, power: partial});
    assert.equal(typeof object.userData.setPower, 'function');
    assert.equal(object.userData.tickPower, undefined);
  }
});
