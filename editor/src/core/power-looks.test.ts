// An item a switch powers shows it (D-147): every model a switch's kind may power has a look of its own for on and off, and
// an item no switch powers is built as it always was.
import test from 'node:test';
import assert from 'node:assert/strict';
import type * as THREE from 'three';
import {humidifierLabelGeometry} from './humidifier-label.ts';
import {byId} from './catalog.ts';
import type {PowerChange} from './power-looks.ts';
import {makeObject} from './furniture3d.ts';
import type {Item3d} from './furniture3d.ts';
import {SWITCH_KINDS} from './switches.ts';
import {thermostatState} from './thermostat.ts';
import {appliancePower} from './climate-models.ts';

const isMesh = (object: THREE.Object3D): object is THREE.Mesh => (object as THREE.Mesh).isMesh === true;

/** The models a switch's kind may power or put on the plan. */
const powered = [
  ...new Set(SWITCH_KINDS.flatMap(kind => [...kind.items, ...(kind.model ? [kind.model] : [])])),
];

/** An item of the catalog's size in each of its variants. */
function itemsOf(model: string, power?: Item3d['power']): Item3d[] {
  const entry = byId(model);
  assert.ok(entry, `${model} is in the catalog`);
  const variants = entry.vars?.map(variant => variant[0]) ?? [undefined];
  return variants.map(
    variant =>
      ({
        id: model,
        model,
        x: 0,
        y: 0,
        w: entry.w,
        d: entry.d,
        h: entry.h,
        ...(variant ? {v: variant} : {}),
        ...(power ? {power} : {}),
      }) as Item3d,
  );
}

/** What is shown of an object: its meshes and sprites that are visible, by kind. */
function shown(object: THREE.Object3D): number {
  let count = 0;
  object.traverseVisible(each => {
    if (isMesh(each) || (each as THREE.Sprite).isSprite) count += 1;
  });
  return count;
}

test('every model a switch may power has a look of its own for on and off', () => {
  const missing: string[] = [];
  for (const model of powered)
    for (const item of itemsOf(model, {on: false, ok: true, icon: 'power'})) {
      const object = makeObject(item);
      const setPower = object.userData.setPower as ((on: boolean) => void) | undefined;
      if (!setPower) {
        missing.push(`${model}:${item.v ?? ''}`);
        continue;
      }
      const off = shown(object);
      setPower(true);
      const tick = object.userData.tickPower as ((seconds: number) => void) | undefined;
      tick?.(0.05);
      tick?.(5);
      setPower(false);
      assert.equal(shown(object), off, `${model}: off again shows what it showed off`);
    }
  assert.deepEqual(missing, []);
});

test('the kettle is in the catalog, the router (no longer offered) is still drawn, and an item no switch powers has no on-look', () => {
  for (const model of ['kettle', 'router', 'tv', 'fan', 'humidifier', 'towelRail'])
    for (const item of itemsOf(model)) {
      const object = makeObject(item);
      assert.equal(object.userData.plainBox, undefined, `${model} is drawn as its model`);
      assert.equal(object.userData.setPower, undefined, `${model} with no switch`);
    }
});

test('what changes with the switch: a fan’s blades turn while on, a TV’s picture shows only while on', () => {
  const [fan] = itemsOf('fan', {on: true, ok: true, icon: 'fan'});
  const fanObject = makeObject(fan);
  assert.ok(fanObject.userData.tickPower, 'a fan moves while on');
  const [tv] = itemsOf('tv', {on: true, ok: true, icon: 'tv'});
  const tvObject = makeObject(tv);
  const off = shown(tvObject);
  (tvObject.userData.setPower as (on: boolean) => void)(true);
  assert.equal(shown(tvObject), off + 2, 'its picture and its glow');
});

/** Whether an object shows the glow of an appliance that is on. */
function glows(object: THREE.Object3D, colour = 0x3ddc84): boolean {
  let found = false;
  object.traverseVisible(each => {
    if (!isMesh(each)) return;
    const material = each.material as THREE.MeshBasicMaterial;
    if (material.color?.getHex() === colour) found = true;
  });
  return found;
}

test('radiators, convectors, towel warmers and boilers glow red, other switched appliances glow green and always-on devices stay unlit', () => {
  const alwaysOn = ['fridge', 'freezer', 'router', 'netRack', 'aquarium'];
  const glowingOff: string[] = [];
  const notGlowingOn: string[] = [];
  const alwaysOnGlowing: string[] = [];
  for (const model of powered)
    for (const item of itemsOf(model, {on: false, ok: true, icon: 'power'})) {
      const object = makeObject(item);
      const setPower = object.userData.setPower as (on: boolean) => void;
      const name = `${model}:${item.v ?? ''}`;
      const colour = ['radiator', 'convector', 'towelRail', 'gasBoiler'].includes(model)
        ? 0xff192c
        : 0x3ddc84;
      if (glows(object, colour)) glowingOff.push(name);
      setPower(true);
      const glowingOn = glows(object, colour);
      if (alwaysOn.includes(model) && glowingOn) alwaysOnGlowing.push(name);
      if (!alwaysOn.includes(model) && !glowingOn) notGlowingOn.push(name);
    }
  assert.deepEqual(glowingOff, [], 'no glow while off');
  assert.deepEqual(notGlowingOn, [], 'a glow while on');
  assert.deepEqual(alwaysOnGlowing, [], 'no glow for what is on day and night');
});

test('what is on for hours stands still, so the 3D is not drawn again and again for it; what runs a while moves', () => {
  const movesWhenOn = (model: string): boolean =>
    itemsOf(model, {on: true, ok: true, icon: 'power'}).some(item => !!makeObject(item).userData.tickPower);
  const steady = ['router', 'netRack', 'aquarium', 'fridge', 'freezer', 'tv', 'monitor', 'pcTower', 'coffee'];
  const heaters = ['towelRail', 'radiator', 'convector', 'waterHeater', 'gasBoiler'];
  assert.deepEqual([...steady, ...heaters].filter(movesWhenOn), []);
  const running = ['kettle', 'fan', 'washer', 'dryer', 'microwave', 'humidifier', 'fireplace'];
  assert.deepEqual(
    running.filter(model => !movesWhenOn(model)),
    [],
  );
});

test('a humidifier relights in place, keeping its ring during standby and reserving mist for humidification', () => {
  const [item] = itemsOf('humidifier', {on: false, ok: true, icon: 'droplet'});
  const object = makeObject(item);
  function show(
    state: string,
    action: string | undefined,
    humidity = 50,
  ): {green: number; mist: boolean; glow: boolean} {
    const power = appliancePower('humidifier.room', {
      state,
      attributes: {action, humidity, min_humidity: 30, max_humidity: 70},
    });
    object.userData.setPower(power.on, power);
    let green = 0;
    let mist = false;
    object.traverseVisible(part => {
      if (isMesh(part) && part.geometry.type === 'TorusGeometry')
        green = (part.material as THREE.MeshBasicMaterial).color.g;
      if ((part as THREE.Sprite).isSprite && part.position.y > item.h) mist = true;
    });
    return {green, mist, glow: glows(object)};
  }
  const active = show('on', 'humidifying');
  assert.ok(active.glow && active.mist);
  const off = show('off', 'humidifying');
  assert.ok(!off.glow && !off.mist);
  assert.deepEqual(show('on', 'humidifying'), active);
  for (const action of ['idle', 'off', 'drying', undefined]) {
    const waiting = show('on', action);
    assert.ok(waiting.glow && !waiting.mist && waiting.green > off.green);
  }
  assert.deepEqual(show('unavailable', 'humidifying'), off);
  assert.deepEqual(show('on', 'humidifying'), active);
  assert.ok(show('on', 'idle', 30).green < active.green);
  assert.ok(show('on', 'idle', 70).green > active.green);
});

test('the humidity label hugs both radii and the ink stays level across the shoulder', () => {
  for (const [diameter, height] of [
    [0.15, 0.2],
    [0.25, 0.35],
    [0.45, 0.7],
  ]) {
    const label = humidifierLabelGeometry(diameter, height);
    const positions = label.getAttribute('position');
    const uv = label.getAttribute('uv');
    const radius = diameter / 2;
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      const distance = Math.hypot(positions.getX(i), positions.getZ(i));
      const onTank = distance < radius;
      const clearance = distance - (onTank ? radius * 0.92 : radius);
      assert.ok(clearance > 0 && clearance < 0.002);
      assert.ok(onTank ? y >= height * 0.32 - 1e-6 : y <= height * 0.32 + 1e-6);
      assert.ok(Math.abs(uv.getY(i) - y / (height * 0.82)) < 1e-6);
    }
    label.computeBoundingBox();
    assert.ok(label.boundingBox!.max.z - label.boundingBox!.min.z > radius * 0.4);
    label.dispose();
  }
});

test('both hood styles and the wall fan follow speed and clear their intake when off', () => {
  for (const model of ['hood', 'extractor']) {
    for (const item of itemsOf(model, {on: true, ok: true, icon: 'fan'})) {
      const appliance = makeObject(item);
      const set = appliance.userData.setPower as PowerChange;
      const tick = appliance.userData.tickPower as (seconds: number) => void;
      const off = shown(appliance);
      const indicator = (): number => {
        let value = 0;
        appliance.traverseVisible(part => {
          if (!isMesh(part)) return;
          const material = part.material as THREE.MeshBasicMaterial;
          if (material.color?.getHex() === 0x58f5c3)
            value = model === 'hood' ? part.scale.x : part.geometry.drawRange.count;
        });
        return value;
      };
      set(true, {on: true, ok: true, icon: 'fan', speed: 0.5});
      tick(0.04);
      const half = indicator();
      assert.ok(half > 0);
      set(true, {on: true, ok: true, icon: 'fan', speed: 1});
      assert.equal(indicator(), 2 * half);
      set(false, {on: false, ok: true, icon: 'fan', speed: 1});
      assert.equal(shown(appliance), off);
      set(true);
      assert.ok(glows(appliance));
      assert.ok(shown(appliance) > off);
    }
  }
});

test('dehumidifier airflow follows reported drying, independent of mode, target and stale readings', () => {
  const [item] = itemsOf('dehumidifier', {on: false, ok: true, icon: 'droplet'});
  const object = makeObject(item);
  const streams: THREE.ShaderMaterial[] = [];
  const show = (state: string, action?: string, mode?: string): number => {
    const power = appliancePower('humidifier.dry', {
      state,
      attributes: {action, mode, humidity: 50, current_humidity: 60},
    });
    object.userData.setPower(power.on, power);
    streams.length = 0;
    object.traverseVisible(part => {
      if (!isMesh(part)) return;
      const material = part.material as THREE.ShaderMaterial;
      if (material.isShaderMaterial && material.uniforms.time) streams.push(material);
    });
    return streams.length;
  };
  assert.equal(show('on', 'drying', 'boost'), 1);
  const clock = streams[0].uniforms.time;
  object.userData.tickPower(0.05);
  const boost = clock.value;
  assert.ok(boost > 0);
  assert.equal(show('on', 'idle', 'boost'), 0);
  object.userData.tickPower(0.05);
  assert.equal(clock.value, boost);
  assert.equal(show('on'), 0);
  assert.equal(show('off', 'drying'), 0);
  const off = shown(object);
  assert.equal(show('unavailable', 'drying'), 0);
  assert.ok(shown(object) > off, 'the crossed drop remains visible without power');
  assert.equal(show('on', 'drying', 'sleep'), 1);
  object.userData.tickPower(0.05);
  assert.ok(clock.value > boost && clock.value < 2 * boost);
});

test('purifier blades reverse, the stream swings and the dial follows speed on the same model', () => {
  const [item] = itemsOf('purifier', {on: false, ok: true, icon: 'fan'});
  const object = makeObject(item);
  const show = (
    state: string,
    percentage: number,
    direction: string = 'forward',
    oscillating: boolean = false,
  ): void => {
    const power = appliancePower('fan.pure', {state, attributes: {percentage, direction, oscillating}});
    object.userData.setPower(power.on, power);
    object.userData.tickPower(0.05);
  };
  const parts: THREE.Mesh[] = [];
  object.traverse(part => {
    if (isMesh(part)) parts.push(part);
  });
  const flow = parts.find(part => (part.material as THREE.ShaderMaterial).isShaderMaterial)!;
  const ring = parts.find(part => part.geometry.type === 'RingGeometry')!;
  show('on', 30, 'forward', true);
  const rotor = parts.find(part => part.rotation.x === -Math.PI / 2 && part.rotation.z !== 0)!;
  assert.ok(rotor.rotation.z < 0);
  assert.ok(flow.visible && flow.rotation.z !== 0);
  const count = ring.geometry.drawRange.count;
  show('on', 60, 'reverse');
  assert.equal(ring.geometry.drawRange.count, count * 2);
  assert.equal(rotor.rotation.z, 0);
  assert.equal(flow.rotation.z, 0);
  for (const state of ['off', 'unavailable', 'on']) {
    show(state, state === 'on' ? 0 : 60);
    assert.equal(flow.visible, false);
    assert.equal(ring.visible, false);
    assert.equal(rotor.rotation.z, 0);
  }
});

test('a thermostat keeps its glass lit in standby and animates cooling even with the heater off', () => {
  const [item] = itemsOf('thermostat', {on: false, ok: true, icon: 'flame'});
  const object = makeObject(item);
  const show = (state: string, action?: string): number => {
    const entity = {state, attributes: {hvac_action: action, temperature: 18, current_temperature: 20}};
    const power = appliancePower('climate.room', entity);
    object.userData.setPower(power.on, {...power, thermostat: thermostatState(entity)});
    return shown(object);
  };
  const off = show('off', 'heating');
  const idle = show('heat', 'idle');
  assert.ok(idle > off);
  assert.equal(show('cool'), idle);
  const cooling = show('cool', 'cooling');
  assert.ok(cooling > idle);
  object.userData.tickPower(0.1);
  assert.equal(show('unavailable', 'cooling'), off);
  assert.equal(show('heat', 'heating'), cooling);
});
