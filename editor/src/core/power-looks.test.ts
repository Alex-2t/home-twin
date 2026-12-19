// An item a switch powers shows it (D-147): every model a switch's kind may power has a look of its own for on and off, and
// an item no switch powers is built as it always was.
import test from 'node:test';
import assert from 'node:assert/strict';
import type * as THREE from 'three';
import {byId} from './catalog.ts';
import {makeObject} from './furniture3d.ts';
import type {Item3d} from './furniture3d.ts';
import {SWITCH_KINDS} from './switches.ts';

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

test('the kettle and the router are in the catalog, and an item no switch powers has no on-look', () => {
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
  assert.equal(shown(tvObject), off + 1, 'its picture');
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
