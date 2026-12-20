import assert from 'node:assert/strict';
import test from 'node:test';
import {Mesh} from 'three';
import {HOMES} from '../../demo/homes.ts';
import {applyScheme, schemes} from './interior.ts';
import {smartModels} from './accessories.ts';
import {switchScene} from './switches.ts';
import {setDetail} from './model-detail.ts';
import {makeObject} from './furniture3d.ts';
import {FurnitureModels} from './furniture-models.ts';
import {planFurniture} from './plan-scene.ts';
import {readPlan} from './plan-file.ts';
import {validPrint} from './wall-art.ts';
import {FLOOR_KINDS, WALL_KINDS} from './surfaces.ts';
import {emptyPlan} from './plan.ts';
import type {FurnitureItem} from './types.ts';

const item: FurnitureItem = {model: 'picture', id: 'a', x: 1, y: 2, rot: 0, w: 0.7, h: 0.9, d: 0.03};

test('frames carry local RGB pixels through plan files without external references', () => {
  const printRGB = btoa('abc'.repeat(128 * 128));
  assert.equal(validPrint('https://example.org/'), false);
  const plan = emptyPlan();
  plan.furniture = [{...item, printRGB}];
  const file = readPlan(JSON.stringify(plan));
  assert.equal(file.furniture[0].printRGB, printRGB);
  assert.throws(() => readPlan(JSON.stringify({...plan, furniture: [{...item, printRGB: 'abcd'}]})));
  let found = false;
  makeObject(file.furniture[0]).traverse(part => {
    if (part instanceof Mesh && part.material.userData.wallPrint) {
      assert.deepEqual([...part.material.map.image.data.slice(0, 4)], [97, 98, 99, 255]);
      found = true;
    }
  });
  assert.ok(found);
});

test('orthographic levels share buffers and restore the original triangles', () => {
  const cache = new FurnitureModels();
  const model = cache.acquire({...item, model: 'pottedPlant', v: 'ficus', w: 0.8, h: 1.6, d: 0.8});
  const counts = [200, 80, 30, 200].map(scale => {
    setDetail(model, scale);
    let count = 0;
    model.traverse(part => {
      if (part instanceof Mesh) {
        const geometry = part.geometry;
        const range = geometry.drawRange;
        count += Math.min(range.count, geometry.index?.count ?? geometry.attributes.position.count);
        if (Number.isFinite(range.count)) assert.ok(range.start + range.count <= geometry.index.count);
      }
    });
    return count;
  });
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > 0);
  assert.equal(counts[0], counts[3]);
  cache.release(model);
});

test('read-only models display an entity without a switch, idle on loss and change without rebuilding', () => {
  for (const entry of smartModels) {
    const device = {
      ...item,
      model: entry.id,
      w: entry.w,
      h: entry.h,
      d: entry.d,
      displayEntity: 'sensor.test',
    };
    const power = switchScene({furniture: [device]}, [], () => ({
      state: '38',
      attributes: {unit_of_measurement: '%'},
    })).power.get(item.id);
    assert.equal(power?.level, 0.38);
    assert.equal(switchScene({furniture: [device]}, [], () => null).power.get(item.id)?.ok, false);
    const model = makeObject({...device, power});
    assert.ok(!model.userData.plainBox);
    model.userData.setPower(true);
    model.userData.setLevel(0.38);
    model.userData.tickPower?.(0.05);
    model.userData.setPower(false);
    const plan = emptyPlan();
    plan.furniture = [device];
    assert.equal(readPlan(JSON.stringify(plan)).furniture[0].displayEntity, device.displayEntity);
  }
});

test('one interior edit reaches both floors, keeping device links, locations and wall overrides', async () => {
  const home = HOMES.find(h => h.id === 'family-house')!;
  const original = (await home.load()).DEMO;
  for (const scheme of schemes) {
    const plan = readPlan(JSON.stringify(original));
    assert.ok(WALL_KINDS[scheme.wall] && FLOOR_KINDS[scheme.floor]);
    const before = structuredClone([plan, ...(plan.storeys ?? [])]);
    applyScheme(plan, scheme);
    for (const [i, floor] of [plan, ...(plan.storeys ?? [])].entries()) {
      assert.ok(floor.rooms.some(room => room.floor === scheme.floor));
      assert.deepEqual(floor.devices, before[i].devices);
      assert.deepEqual(
        floor.rooms.map(r => [r.polygon, r.wf, r.wp]),
        before[i].rooms.map(r => [r.polygon, r.wf, r.wp]),
      );
      const slots = (items: FurnitureItem[]) =>
        items.map(o => [o.id, o.model, o.x, o.y, o.rot, o.w, o.h, o.d]);
      assert.deepEqual(slots(floor.furniture), slots(before[i].furniture));
    }
    const first = structuredClone(plan);
    applyScheme(plan, scheme);
    assert.deepEqual(plan, first);
  }
});

test('a mowing pass stops short of obstacles, respects rotation and is limited to lawns', () => {
  const plan = emptyPlan();
  const mower = {
    ...item,
    id: 'm',
    model: 'mower',
    displayEntity: 'lawn_mower.back',
    x: 2,
    y: 2,
    w: 0.5,
    d: 0.6,
    h: 0.3,
    rot: 90,
  };
  plan.rooms = [
    {
      id: 'yard',
      floor: 'grass',
      polygon: [
        [0, 0],
        [8, 0],
        [8, 4],
        [0, 4],
      ],
    },
  ];
  plan.furniture = [mower];
  const draw = (state = 'mowing') =>
    planFurniture(plan, {open: new Map(), ...switchScene(plan, [], () => ({state, attributes: {}}))})[0];
  assert.equal(draw().passLength, 3);
  assert.equal(draw('docked').passLength, undefined);
  const model = makeObject(draw());
  model.userData.setPass(3);
  model.userData.tickPower(0.1);
  assert.ok(model.children[0].position.z > 0);
  model.userData.setPass(0);
  assert.equal(model.children[0].position.z, 0);
  assert.equal(model.userData.tickPower, undefined);
  plan.furniture.push({...item, x: 4, y: 2});
  assert.ok(draw().passLength! > 0 && draw().passLength! < 1.3);
  mower.rot = 0;
  assert.ok(draw().passLength! <= 1.6);
  plan.rooms[0].floor = 'woodLight';
  assert.equal(draw().passLength, 0);
});

test('a triptych bakes three crops into one print mesh', () => {
  const model = makeObject({...item, v: 'triptych', w: 1.62});
  const panels: Mesh[] = [];
  model.traverse(o => {
    if (o instanceof Mesh && o.material.userData.wallPrint) panels.push(o);
  });
  assert.equal(panels.length, 1);
  const uv = panels[0].geometry.attributes.uv;
  assert.deepEqual(
    [...new Set(Array.from({length: uv.count}, (_, i) => Math.round(uv.getX(i) * 3)))].sort(),
    [0, 1, 2, 3],
  );
});
