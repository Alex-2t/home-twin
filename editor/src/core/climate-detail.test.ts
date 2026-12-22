import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import devices from '../../demo/devices.ts';
import {boilerDimensions, boilerGlass, BOILER_CORNER} from './boiler-display.ts';
import {ClimateDetail, climateLevel, hasClimateDetail} from './climate-detail.ts';
import {makeObject, type Item3d} from './furniture3d.ts';
import {migrate} from './plan.ts';
import {planFurniture} from './plan-scene.ts';
import {switchScene} from './switches.ts';

test('the climate display uses its size on screen and never animates outside the camera', () => {
  const laptop = 800;
  assert.equal(climateLevel(19.99, true, laptop), 'small');
  assert.equal(climateLevel(20, true, laptop), 'static');
  assert.equal(climateLevel(100, true, laptop), 'static');
  assert.equal(climateLevel(101, true, laptop), 'full');
  assert.equal(climateLevel(480, false, laptop), 'hidden');
  // the same share of a bigger screen: the whole home's fireplace stays still, a room's burns
  const wallPanel = 1080;
  assert.equal(climateLevel(130, true, wallPanel), 'static');
  assert.equal(climateLevel(140, true, wallPanel), 'full');
});

function triangles(object: THREE.Object3D): number {
  let count = 0;
  object.traverseVisible(part => {
    if (part instanceof THREE.Mesh)
      count += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3;
  });
  return count;
}

test('all linked climate models have a light overview, keep their controls and stop animating on zoom out', async () => {
  const {DEMO, HA} = await devices();
  const plan = migrate({rooms: DEMO.rooms, furniture: DEMO.furniture, devices: DEMO.devices});
  const {power, heated} = switchScene(plan, [], id => HA.entities?.[id]);
  assert.deepEqual(heated, ['studio']);
  const items = planFurniture(plan, {open: new Map(), power}).filter(hasClimateDetail);
  assert.equal(items.length, 18);
  for (const item of items) {
    const detail = new ClimateDetail(item);
    const running = new Set<THREE.Object3D>();
    const apply = (object: THREE.Group, current: Item3d): void => {
      if (current.power?.on && object.userData.tickPower) running.add(object);
      else running.delete(object);
    };
    const show = (level: Parameters<ClimateDetail['show']>[0]): boolean =>
      detail.show(level, makeObject, apply, running);
    show('small');
    assert.equal(detail.full, undefined, item.id);
    assert.ok(triangles(detail.root) > 0, item.id);
    show('static');
    assert.equal(detail.full, undefined, item.id);
    const simple = triangles(detail.root);
    assert.equal(running.size, 0);
    show('full');
    const full = detail.full;
    assert.ok(full);
    assert.ok(simple < triangles(detail.root), item.id);
    const animated = running.size;
    assert.equal(show('full'), false);
    show('hidden');
    assert.equal(triangles(detail.root), 0);
    assert.equal(running.size, 0);
    detail.update({...item, power: {on: false, ok: true, icon: 'power'}});
    show('full');
    assert.equal(running.size, 0);
    assert.equal(detail.full, full);
    show('static');
    detail.update(item);
    show('full');
    assert.equal(running.size, animated);
    show('small');
    assert.equal(running.size, 0);
  }
});

test('heater light guides stay dormant at overview scale and pick up the latest position on zoom in', async () => {
  const {DEMO} = await devices();
  const plan = migrate({rooms: DEMO.rooms, furniture: DEMO.furniture});
  const running = new Set<THREE.Object3D>();
  const heaters = plan.furniture.filter(item =>
    ['radiator', 'convector', 'towelRail', 'gasBoiler'].includes(item.model),
  );
  assert.equal(heaters.length, 8);
  for (const item of heaters) {
    const reading = (position: number): Item3d => ({
      ...item,
      power: {ok: true, on: position > 0, icon: 'flame', valve: {position}},
    });
    const detail = new ClimateDetail(reading(0));
    const shown: number[] = [];
    function zoom(pixels: number): void {
      detail.show(
        climateLevel(pixels, true, 800),
        makeObject,
        (object, current) => {
          const power = current.power!;
          object.userData.setPower(power.on, power);
          shown.push(power.valve!.position!);
        },
        running,
      );
    }
    zoom(100);
    const body = detail.simple.children.find(child => child instanceof THREE.Mesh);
    assert.ok(body instanceof THREE.Mesh);
    const {position, color} = body.geometry.attributes;
    const unlit = color.array.slice();
    detail.update(reading(25));
    zoom(100);
    const simple = triangles(detail.root);
    const original = color.array.slice();
    assert.notDeepEqual(original, unlit);
    assert.equal(detail.full, undefined);
    zoom(320);
    const full = detail.full;
    assert.ok(triangles(detail.root) > simple);
    zoom(48);
    detail.update(reading(73));
    zoom(48);
    assert.equal(triangles(detail.root), simple);
    assert.deepEqual(shown, [25]);
    assert.notDeepEqual(color.array, original);
    if (item.model === 'towelRail' || item.model === 'gasBoiler') {
      detail.update(reading(0));
      zoom(48);
      assert.deepEqual(color.array, unlit);
      detail.update(reading(73));
    } else {
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < item.h - 0.001) assert.equal(color.getY(i), original[3 * i + 1]);
      }
    }
    zoom(320);
    assert.equal(detail.full, full);
    assert.deepEqual(shown, [25, 73]);
  }
});

test('boiler glass follows both returns and keeps the control on the flat part at catalog limits', () => {
  for (const variant of ['floor', 'wall']) {
    for (const [w, h, d] of [
      [0.3, 0.5, 0.2],
      [0.8, 0.5, 0.8],
      [0.3, 1.6, 0.2],
      [0.8, 1.6, 0.8],
    ]) {
      const {base, top, band, y, knob, knobX} = boilerDimensions(w, h, variant);
      assert.ok(y - band / 2 >= base + BOILER_CORNER);
      assert.ok(y + band / 2 <= top - BOILER_CORNER);
      assert.ok(knobX + knob < w / 2 - BOILER_CORNER);
      const {position, uv} = boilerGlass(w, d, band).attributes;
      const last = position.count / 2 - 1;
      assert.ok(position.getX(0) < -w / 2 && position.getX(last) > w / 2);
      assert.ok(position.getZ(0) < d / 2 - BOILER_CORNER);
      assert.ok(position.getZ(last) < d / 2 - BOILER_CORNER);
      for (let i = 1; i <= last; i++) assert.ok(uv.getX(i) > uv.getX(i - 1));
    }
  }
});

test('the small boiler keeps the glass dark and fills the line left to right even when mirrored', async () => {
  const {DEMO} = await devices();
  const plan = migrate({rooms: DEMO.rooms, furniture: DEMO.furniture});
  for (const item of plan.furniture.filter(f => f.model === 'gasBoiler')) {
    for (const mx of [true, false]) {
      const detail = new ClimateDetail({...item, mx});
      for (const percent of [25, 100, 0, 75]) {
        detail.update({
          ...item,
          mx,
          power: {ok: true, on: percent > 0, icon: 'flame', valve: {position: percent}},
        });
        detail.show('static', makeObject, () => assert.fail('the overview needs no dial'), new Set());
        const body = detail.simple.children.find(child => child instanceof THREE.Mesh);
        assert.ok(body instanceof THREE.Mesh);
        const {position, color} = body.geometry.attributes;
        const xs = [];
        for (let i = 0; i < position.count; i++) {
          if (position.getZ(i) > item.d / 2 + 0.004) xs.push(position.getX(i) * detail.simple.scale.x);
          else if (position.getZ(i) > item.d / 2 + 0.001) assert.ok(color.getX(i) < 0.1);
        }
        const span = item.w - 2 * BOILER_CORNER;
        assert.equal(xs.length, 4);
        assert.ok(Math.abs(Math.min(...xs) + span / 2) < 1e-6);
        assert.ok(Math.abs(Math.max(...xs) - span * (percent / 100 - 0.5)) < 1e-6);
      }
    }
  }
});
