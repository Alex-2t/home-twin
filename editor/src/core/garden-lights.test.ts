import assert from 'node:assert/strict';
import test from 'node:test';
import {Mesh, MeshBasicMaterial, PointLight, SpotLight} from 'three';
import {mockHA} from '../editor/ha.ts';
import {backyardModels} from './accessories.ts';
import {makeObject} from './furniture3d.ts';
import {gardenSources} from './garden-light-3d.ts';
import {dashboardLights, gardenEntity, gardenGeometry, gardenPower, gardenSetting} from './garden-lights.ts';
import {autoPlace} from './light-place.ts';
import {floorLightReserve} from './light-reserve.ts';
import {emptyPlan, addRoom} from './plan.ts';
import {switchScene} from './switches.ts';
import type {SwitchPower} from './switches.ts';
import type {FurnitureItem, HassEntityState} from './types.ts';

const entity = 'light.terrace';
function fixture(model: string): FurnitureItem {
  const {w, h, d} = backyardModels.find(entry => entry.id === model)!;
  return {model, id: model, x: 1, y: 2, w, h, d, rot: 0, displayEntity: entity};
}

test('garden fixtures shine from their lenses, following height, spread and rotation', () => {
  const furniture = ['lampPost', 'treeSpot', 'wallLantern', 'festoon'].map(fixture);
  const [post, spot, wall, string] = furniture;
  const [point] = gardenSources(post);
  assert.ok(point instanceof PointLight && point.position.y > 2 && point.position.y < post.h);
  const [up] = gardenSources({...spot, rot: 90});
  assert.ok(
    up instanceof SpotLight && up.target.position.y > up.position.y && up.target.position.x > up.position.x,
  );
  assert.equal(up.position.z, -spot.y);
  const [lower, upper] = gardenSources(wall);
  assert.ok(lower instanceof SpotLight && upper instanceof SpotLight);
  assert.equal(lower.position.y, 1.75);
  assert.ok(lower.target.position.y < lower.position.y && upper.target.position.y > upper.position.y);
  assert.ok(lower.target.position.z < lower.position.z);
  const [left, right] = gardenSources({...string, w: 6, rot: 90, z: 1});
  assert.ok(left instanceof PointLight && right instanceof PointLight);
  assert.ok(left.position.z - right.position.z > 2.8);
  assert.ok(left.position.y > 3);
  const lights = furniture.flatMap(gardenSources);
  assert.ok(lights.every(l => l.userData.fullIntensity > 0 && l.distance > 0));
  assert.deepEqual(floorLightReserve([{lights: [], openings: [], furniture}]).lamps, {
    SpotLight: 3,
    PointLight: 3,
    RectAreaLight: 0,
  });
});

test('a shared garden circuit is counted once per room and never auto-placed a second time', () => {
  const plan = emptyPlan();
  const room = addRoom(
    plan,
    [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
    'Terrace',
  );
  room.area = 'terrace';
  plan.lights = [{id: 'terrace', area: room.area, entity, points: [], segments: [], placed: false}];
  plan.furniture = [fixture('lampPost'), fixture('festoon')];
  assert.equal(autoPlace(plan), 0);
  assert.equal(dashboardLights(plan).length, 1);
  assert.equal(dashboardLights(plan)[0].room, room.id);
  assert.equal(plan.lights[0].placed, false);
  const geometry = gardenGeometry(plan);
  plan.furniture[0].x = 8;
  assert.notDeepEqual(gardenGeometry(plan), geometry);
  assert.deepEqual(
    dashboardLights(plan).map(l => l.room),
    [undefined, room.id],
  );
  plan.furniture[0].x = 1;
  Object.assign(plan.lights[0], {room: room.id, placed: true});
  assert.deepEqual(dashboardLights(plan), plan.lights);
});

test('only linked, available lights take supported settings, clamped to their own limits', () => {
  const state: HassEntityState = {
    state: 'off',
    attributes: {
      supported_color_modes: ['color_temp'],
      min_color_temp_kelvin: 2700,
      max_color_temp_kelvin: 5500,
    },
  };
  assert.deepEqual(gardenSetting(entity, state, 'temperature', '1800'), {
    entity_id: entity,
    color_temp_kelvin: 2700,
  });
  assert.deepEqual(gardenSetting(entity, state, 'brightness', '255'), {
    entity_id: entity,
    brightness_pct: 100,
  });
  assert.equal(gardenSetting(entity, state, 'color', '#ff0000'), null);
  for (const id of ['light.all', 'switch.terrace', 'sensor.battery', 'light.terrace,light.other']) {
    assert.equal(gardenEntity({...fixture('lampPost'), displayEntity: id}), undefined);
    assert.equal(gardenSetting(id, state, 'brightness', '40'), null);
  }
  for (const status of ['unavailable', 'unknown', ''])
    assert.equal(gardenSetting(entity, {...state, state: status}, 'brightness', '40'), null);
  assert.equal(
    gardenSetting(entity, {state: 'on', attributes: {supported_color_modes: ['onoff']}}, 'brightness', '30'),
    null,
  );
  assert.equal(gardenPower(null).ok, false);
});

test('demo commands and external changes drive brightness, colour and white on independent bulbs', async () => {
  const ha = mockHA({areas: {}, lights: []});
  const plan = emptyPlan();
  plan.furniture = [fixture('lampPost')];
  plan.lights = [{id: 'terrace', entity, on: false, points: [], segments: []}];
  ha._lightsFrom(() => plan.lights);
  const read = (): SwitchPower => switchScene(plan, [], ha.entity).power.get('lampPost')!;
  assert.equal(read().on, false);
  for (const [control, value] of [
    ['color', '#0080ff'],
    ['brightness', '50'],
  ]) {
    const data = gardenSetting(entity, ha.entity(entity), control, value);
    assert.ok(data);
    await ha.call('light', 'turn_on', data);
  }
  const blue = read();
  assert.equal(blue.lightColor, '#0080ff');
  assert.equal(blue.level, 128 / 255);
  const lamp = makeObject({...plan.furniture[0], power: blue});
  const other = makeObject({...plan.furniture[0], power: blue});
  function lens(group: typeof lamp): number {
    let color = 0;
    group.traverse(node => {
      if (node instanceof Mesh && node.material instanceof MeshBasicMaterial)
        color = node.material.color.getHex();
    });
    return color;
  }
  const initial = lens(lamp);
  assert.ok(initial > 0 && initial < 0x0080ff);
  await ha.call('light', 'turn_on', {entity_id: entity, color_temp_kelvin: 2200});
  lamp.userData.setPower(true, read());
  assert.ok(lens(lamp) > initial);
  assert.equal(lens(other), initial);
  await ha.call('light', 'turn_off', {entity_id: entity});
  assert.equal(read().on, false);
  lamp.userData.setPower(false, read());
  assert.equal(lens(lamp), 0);
});
