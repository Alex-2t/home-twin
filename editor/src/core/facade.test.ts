import assert from 'node:assert/strict';
import test from 'node:test';
import {Box3, SpotLight, Vector3} from 'three';
import {addRoom, emptyPlan, insertVertex, removeVertex} from './plan.ts';
import {readPlan} from './plan-file.ts';
import {addStorey, withStoreyShown} from './storeys.ts';
import {STOREY_SLAB} from './geometry.ts';
import {FACADES, validFacadeLights} from './facade-spec.ts';
import {aimAt, outerSide, facadeItems, placement, fitsFacade} from './facade.ts';
import {facadeSources} from './facade-3d.ts';
import {dashboardLights, gardenEntity, gardenSetting} from './garden-lights.ts';
import {makeObject} from './furniture3d.ts';
import type {Plan, FacadeLight, Point} from './types.ts';

function home(): Plan {
  const plan = emptyPlan();
  addRoom(
    plan,
    [
      [0, 0],
      [8, 0],
      [8, 4],
      [0, 4],
    ],
    'Living room',
  );
  return plan;
}

function mounted(plan: Plan, kind: string): FacadeLight {
  const light = placement(plan, {p: [5, -0.25], height: 1.8}, kind);
  assert.ok(light);
  light.id = 'front';
  plan.facadeLights = [light];
  return light;
}

test('each exterior fitting builds on a roofless house with finite local bounds and working sources', () => {
  assert.equal(Object.keys(FACADES).length, 10);
  for (const kind of Object.keys(FACADES)) {
    const plan = home();
    mounted(plan, kind);
    const [item] = facadeItems(plan);
    const group = makeObject(item);
    assert.ok(!group.userData.plainBox, kind);
    const box = new Box3().setFromObject(group, true);
    assert.ok(!box.isEmpty() && box.min.z >= -0.001 && box.max.z > 0.025 && box.min.y >= -0.01, kind);
    const sources = facadeSources(item);
    assert.ok(
      sources.length > 0 &&
        sources.every(
          light => light.position.toArray().every(Number.isFinite) && light.userData.fullIntensity > 0,
        ),
      kind,
    );
    const [x, z, from] = outerSide(item);
    const isOutside = ([atX, atY]: Point): boolean => atX * x - atY * z >= from;
    assert.ok(isOutside([5, -2]) && isOutside([item.x, item.y]) && !isOutside([5, 2]), kind);
  }
});

test('light follows its wall across resizing, a new corner, undoing the corner and a plan round trip', () => {
  const plan = home();
  const light = mounted(plan, 'cube');
  const room = plan.rooms[0];
  room.polygon[1] = [10, -1];
  room.polygon[0] = [0, -1];
  room.polygon[2] = [10, 4];
  room.wt = [0.42];
  const [item] = facadeItems(plan);
  assert.equal(item.x, 6.25);
  assert.ok(Math.abs(item.y + 1.373) < 1e-5);
  insertVertex(plan, room, 0, [3, -1]);
  assert.equal(light.edge, 1);
  assert.equal(facadeItems(plan)[0].x, item.x);
  removeVertex(plan, room, 1);
  assert.equal(light.edge, 0);
  const saved = readPlan(JSON.stringify(plan));
  assert.deepEqual(saved.facadeLights, plan.facadeLights);
  assert.equal(facadeItems(saved)[0].x, item.x);
});

test('reject gaps, railings, openings, overlapping fittings and partitions', () => {
  const plan = home();
  const room = plan.rooms[0];
  const target = {p: [5, -0.25] as [number, number], height: 1.7};
  room.rail = [1.1];
  assert.equal(placement(plan, target, 'coach'), null);
  delete room.rail;
  plan.openings.push({
    id: 'a',
    kind: 'window',
    at: {room: room.id, edge: 0, s0: 4, s1: 6, d: 0},
    bottom: 1,
    top: 2,
  });
  assert.equal(placement(plan, target, 'coach'), null);
  assert.ok(placement(plan, {...target, height: 2.35}, 'cube'));
  plan.openings = [];
  const light = mounted(plan, 'coach');
  assert.equal(placement(plan, target, 'cube'), null);
  assert.equal(fitsFacade(plan, {...light, id: 'another'}), false);
  plan.facadeLights = [];
  addRoom(
    plan,
    [
      [0, -3],
      [8, -3],
      [8, 0],
      [0, 0],
    ],
    'Kitchen',
  );
  assert.equal(placement(plan, {...target, p: [5, -0.05]}, 'spot'), null);
});

test('different floors use their own wall height and origin', () => {
  const plan = home();
  const light = mounted(plan, 'cylinder');
  const added = addStorey(plan, {level: 1, name: 'Upper'}, {outline: plan.rooms[0].polygon});
  const upper = withStoreyShown(added.plan, added.id);
  const offset = 2.6 + STOREY_SLAB;
  const lower = placement(upper, {p: [5, -0.25], height: 1.8 - offset}, 'cylinder', light);
  assert.equal(lower?.floor, light.floor);
  assert.equal(facadeItems(upper).length, 0);
  const [item] = facadeItems(upper, () => null, true);
  assert.ok(Math.abs((item.z ?? 0) + item.h / 2 + offset - 1.8) < 0.001);
});

test('aiming a twin head on the east side leaves the other head alone', () => {
  const plan = home();
  const light = placement(plan, {p: [8.25, 2], height: 2}, 'twin');
  assert.ok(light);
  plan.facadeLights = [light];
  const [item] = facadeItems(plan);
  assert.equal(item.rot, 90);
  assert.equal(aimAt(item, {p: [5, 0], height: 0}, true), null);
  const before = facadeSources(item)[0];
  Object.assign(light, aimAt(item, {p: [12, 3], height: 0}, true), {range: 14, spread: 44, intensity: 50});
  const [left, right] = facadeSources(item);
  assert.ok(left instanceof SpotLight && before instanceof SpotLight && right instanceof SpotLight);
  assert.ok(left.target.position.equals(before.target.position));
  assert.ok(light.tilt2! < 0 && light.yaw2! > 0);
  assert.ok(
    right.target.position
      .clone()
      .sub(right.position)
      .angleTo(new Vector3(12, 0, -3).sub(right.position)) < 0.02,
  );
  assert.equal(right.distance, 14);
  assert.equal(right.userData.fullIntensity, 23.5);
  assert.ok(Math.abs((right.angle * 360) / Math.PI - 44) < 0.001);
});

test('a facade relay is power only, a separate motion sensor never switches a lamp, RGB follows HA', () => {
  const plan = home();
  const light = mounted(plan, 'pir');
  light.motion = 'binary_sensor.porch';
  light.entity = 'switch.porch';
  const [item] = facadeItems(plan, id => ({state: id === light.motion ? 'on' : 'off', attributes: {}}));
  assert.equal(item.power?.motion, true);
  assert.equal(item.power?.on, false);
  assert.equal(gardenEntity(item), light.entity);
  assert.equal(dashboardLights({...plan, furniture: [item]})[0].entity, light.entity);
  assert.equal(
    gardenSetting(
      light.entity,
      {state: 'on', attributes: {supported_color_modes: ['rgb']}},
      'brightness',
      '45',
    ),
    null,
  );
  light.entity = 'light.front';
  const [rgb] = facadeItems(plan, () => ({
    state: 'on',
    attributes: {rgb_color: [1, 17, 255], brightness: 128},
  }));
  assert.equal(rgb.power?.lightColor, '#0111ff');
  assert.equal(rgb.power?.level, 128 / 255);
  assert.equal(facadeItems(plan)[0].power?.ok, false);
  assert.ok(validFacadeLights([light]));
  for (const invalid of [
    {entity: 'switch.all'},
    {entity: light.motion},
    {motion: light.entity},
    {edge: -1},
    {at: 1.5},
    {yaw: 'bad'},
  ]) {
    assert.throws(() => readPlan(JSON.stringify({...plan, facadeLights: [{...light, ...invalid}]})));
  }
  assert.ok(!validFacadeLights([light, light]));
});
