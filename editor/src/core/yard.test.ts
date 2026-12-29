import {bounds, draggedBox, rectangular, resizeYard, sizedBox, straightenYard} from './yard-size.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3, InstancedMesh, Mesh, Raycaster, ShaderMaterial, ShadowMaterial, Vector3} from 'three';
import {readPlan} from './plan-file.ts';
import {emptyPlan, migrate, hasOwnerWork} from './plan.ts';
import {landscaping} from './accessories.ts';
import {yardModel} from './yard-3d.ts';
import {GROUND_Y, yardBackdrop, yardGround} from './yard-ground.ts';
import {
  thingFits,
  nearestPlace,
  validYard,
  yardIssue,
  fenceHeight,
  stonePosts,
  setFenceHeight,
  setStonePosts,
  newGate,
  draggedGate,
  gardenGroups,
  yardModels,
  sideLength,
  alongSide,
  splitSide,
  joinSides,
  gatePosition,
  yardItems,
  plantModel,
  OWN_MODEL,
  gates,
  gateTravel,
  fences,
  surfaces,
  rampHeight,
} from './yard.ts';
import {makeObject} from './furniture3d.ts';
import {furnitureKey} from './furniture-models.ts';
import type {PartsItem, Point, Yard, YardGate, YardPlant} from './types.ts';

function plot(): Yard {
  return {
    boundary: [
      [-4, -5],
      [16, -5],
      [16, 10],
      [-4, 10],
    ],
    surface: 'grass',
    height: 1.6,
    stonePosts: true,
    fences: ['slats', 'wood', 'brick', 'mesh'],
    gates: [
      {kind: 'slide', edge: 0, at: 14, width: 4},
      {kind: 'wicket', edge: 0, at: 4, width: 1.2},
    ],
    beds: [
      {
        polygon: [
          [0, -5],
          [2, -5],
          [2, -1],
          [0, -1],
        ],
        surface: 'paving',
      },
    ],
    plants: [{id: 'a', point: [-2, 0], scale: 1, rotation: 12, model: 'pine'}],
  };
}

test('shared plot, gate and plants survive a plan file, old plans stay bare', () => {
  const plan = emptyPlan();
  assert.equal(readPlan(JSON.stringify(plan)).yard, undefined);
  plan.yard = plot();
  assert.ok(hasOwnerWork(plan));
  assert.deepEqual(readPlan(JSON.stringify(plan)).yard, plan.yard);
  const position = alongSide(plan.yard, 0, 14);
  splitSide(plan.yard, 0, 9);
  assert.ok(validYard(plan.yard));
  const moved = plan.yard.gates[0];
  assert.deepEqual(alongSide(plan.yard, moved.edge, moved.at), position);
  assert.equal(sideLength(plan.yard, 1), 11);
  joinSides(plan.yard, 1);
  assert.deepEqual(plan.yard, plot());
});
test('reject crossed boundaries, gates too close, misplaced beds and unsafe links', () => {
  const edits: ((yard: Yard) => void)[] = [
    y => y.boundary.reverse().splice(1, 2, [0, -9], [7, 14]),
    y => (y.gates[1].at = 12),
    y => (y.gates[0].entity = 'switch.open'),
    y => (y.gates[0].at = 20),
    y => (y.plants[0].scale = Infinity),
    y => (y.plants[0].point = [50, 50]),
    y => (y.beds[0].polygon[0] = [-6, -5]),
    y => y.fences.pop(),
    y => splitSide(y, 0, 14),
  ];
  for (const edit of edits) {
    const yard = plot();
    edit(yard);
    assert.equal(validYard(yard), false, String(edit));
    assert.throws(() => readPlan(JSON.stringify({...emptyPlan(), yard})));
    assert.equal(migrate({...emptyPlan(), yard}).yard, undefined);
  }
});
test('a ramp bed slopes from the yard down to its low edge and is checked', () => {
  const polygon: Point[] = [
    [0, 0],
    [10, 0],
    [10, 3],
    [0, 3],
  ];
  const bed = {
    polygon,
    surface: 'paving',
    ramp: {edge: 1, drop: 2.8},
  };
  const yard = plot();
  yard.beds = [bed];
  assert.ok(validYard(yard));
  assert.ok(Math.abs(rampHeight(bed.polygon, bed.ramp, [10, 1.5]) + 2.8) < 1e-6, 'low edge at -drop');
  assert.ok(Math.abs(rampHeight(bed.polygon, bed.ramp, [0, 0])) < 1e-6, 'high side at the yard');
  assert.ok(Math.abs(rampHeight(bed.polygon, bed.ramp, [5, 1.5]) + 1.4) < 1e-6, 'half way down');
  for (const bad of [
    {edge: 4, drop: 2},
    {edge: -1, drop: 2},
    {edge: 1, drop: 9},
    {edge: 1.5, drop: 2},
    {edge: 1},
  ])
    assert.equal(validYard({...yard, beds: [{...bed, ramp: bad as never}]}), false, JSON.stringify(bad));
});
test('a low view stops at the plot edge but a view down the ramp reaches the garage', () => {
  const yard = plot();
  yard.beds[0].ramp = {edge: 2, drop: 2.8};
  const lot = yardModel(yard);
  const background = yardBackdrop(new ShaderMaterial());
  const grid = new ShaderMaterial();
  const ground = yardGround(yard.boundary, 100, background, grid, new ShadowMaterial());
  ground.group.updateMatrixWorld(true);
  lot.group.updateMatrixWorld(true);
  const cover = ground.group.children.find(child => child instanceof Mesh && child.material === background);
  const lines = ground.group.children.find(child => child instanceof Mesh && child.material === grid);
  assert.ok(cover instanceof Mesh && lines instanceof Mesh);
  assert.ok(cover.material.depthWrite && cover.renderOrder < lines.renderOrder);
  assert.equal(cover.geometry, lines.geometry);
  // The backdrop has picking turned off in the view. Cast against its actual triangles here.
  const surface = new Mesh(cover.geometry, background);
  surface.position.copy(cover.position);
  surface.updateMatrixWorld(true);
  const low = new Raycaster(new Vector3(1, 1, 20), new Vector3(0, -0.2, -1).normalize());
  assert.ok(low.intersectObject(surface).length, 'the basement is hidden below the fence');
  const edge = new Raycaster(new Vector3(1, 0.1, 6), new Vector3(0, -0.25, -1).normalize());
  assert.equal(edge.intersectObject(ground.group)[0].point.z, 5, 'the rim closes the gap above the grid');
  const down = new Raycaster(new Vector3(1, 5, 3), new Vector3(0, -1, 0));
  assert.equal(down.intersectObject(surface).length, 0);
  assert.equal(down.intersectObject(ground.group).length, 0);
  assert.ok(Math.abs(down.intersectObject(lot.group)[0].point.y + 1.42) < 1e-5, 'halfway down the drive');
  ground.dispose();
  lot.dispose();
});

test('the ground follows a concave boundary in either direction, at the level of the yard', () => {
  const outline: Point[] = [
    [30, 5],
    [40, 5],
    [40, 9],
    [34, 9],
    [34, 15],
    [30, 15],
  ];
  for (const ring of [outline, [...outline].reverse()]) {
    const ground = yardGround(
      ring,
      100,
      yardBackdrop(new ShaderMaterial()),
      new ShaderMaterial(),
      new ShadowMaterial(),
    );
    ground.group.position.y = -2.82;
    ground.group.updateMatrixWorld(true);
    const heightAt = (x: number, y: number): number | undefined =>
      new Raycaster(new Vector3(x, 0, -y), new Vector3(0, -1, 0)).intersectObject(ground.group)[0]?.point.y;
    assert.equal(heightAt(32, 12), undefined);
    assert.equal(heightAt(38, 7), undefined);
    const outside = heightAt(38, 12);
    assert.ok(outside !== undefined && Math.abs(outside - (-2.82 + GROUND_Y)) < 1e-6);
    ground.dispose();
  }
});

test('a cover reports travel, a contact reports endpoints and a missing entity has no position', () => {
  const gate: YardGate = {...plot().gates[0], open: 30};
  assert.equal(
    gatePosition(gate, () => null),
    30,
  );
  gate.entity = 'cover.drive';
  assert.equal(
    gatePosition(gate, () => ({state: 'opening', attributes: {current_position: 42}})),
    42,
  );
  assert.equal(
    gatePosition(gate, () => null),
    null,
  );
  gate.entity = 'binary_sensor.side';
  assert.equal(
    gatePosition(gate, () => ({state: 'off', attributes: {}})),
    0,
  );
  assert.equal(
    gatePosition(gate, () => ({state: 'on', attributes: {}})),
    100,
  );
});
test('all four gate mechanisms clear the passage in 3D and can close again', () => {
  for (const kind of Object.keys(gates)) {
    const yard = plot();
    yard.gates = [{kind, edge: 0, at: 8, width: 3}];
    const model = yardModel(yard);
    const blocked = (): boolean => {
      model.group.updateMatrixWorld(true);
      const ray = new Raycaster(
        new Vector3(3.45, kind === 'boom' ? 0.98 : 0.12, 6),
        new Vector3(0, 0, -1),
        0,
        2,
      );
      return ray.intersectObject(model.group, true).some(h => h.object instanceof InstancedMesh);
    };
    model.aim([0], true);
    assert.ok(blocked(), kind);
    model.aim([100], false);
    for (let i = 0; i < 30; i++) model.step(i * 70, false);
    assert.ok(!blocked(), kind);
    model.aim([null], false);
    assert.equal(model.step(2300, false), false);
    model.aim([0], false);
    model.step(2400, true);
    assert.ok(blocked(), kind);
    model.dispose();
  }
});
test('a sliding gate by a corner opens the other way, and its leaf and rail never pass the corner', () => {
  const yard = plot();
  const gate: YardGate = {kind: 'slide', edge: 0, at: 17.8, width: 3.6};
  yard.gates = [gate];
  assert.deepEqual([gateTravel(yard, gate).direction, gateTravel(yard, gate).canTurn], [-1, false]);
  gate.at = 2.2;
  gate.reverse = true;
  assert.deepEqual([gateTravel(yard, gate).direction, gateTravel(yard, gate).canTurn], [1, false]);
  gate.at = 10;
  assert.deepEqual([gateTravel(yard, gate).direction, gateTravel(yard, gate).canTurn], [-1, true]);
  // another opening beside it is no place for the leaf either
  yard.gates.push({kind: 'wicket', edge: 0, at: 7, width: 1.1});
  assert.equal(gateTravel(yard, gate).direction, 1);
  // wherever it stands, also on a side too short for its leaf, shut and open, all of it is over the plot
  const {left, right} = bounds(yard.boundary);
  for (const [at, width] of [
    [17.8, 3.6],
    [2.2, 3.6],
    [10, 9],
    [6, 10],
  ]) {
    yard.gates = [{kind: 'slide', edge: 0, at, width}];
    const model = yardModel(yard);
    for (const open of [0, 40, 100]) {
      model.aim([open], true);
      model.group.updateMatrixWorld(true);
      const box = new Box3().setFromObject(model.group);
      const POST_METRES = 0.17;
      assert.ok(box.min.x > left - POST_METRES && box.max.x < right + POST_METRES, `${at} ${width} ${open}`);
    }
    model.dispose();
  }
});
test('seven ground finishes, five fences and posts have bounded draw calls', () => {
  for (const [i, surface] of Object.keys(surfaces).entries()) {
    const yard = plot();
    yard.surface = surface;
    yard.fences.fill(Object.keys(fences)[i % 6]);
    const model = yardModel(yard);
    const box = new Box3().setFromObject(model.group);
    assert.ok(box.max.toArray().every(Number.isFinite));
    assert.ok(model.group.children.length < 18);
    model.dispose();
  }
});
test('all twenty landscape models are available on the plot with stable variations and a linked fountain', () => {
  const plan = emptyPlan();
  const yard = plot();
  plan.yard = yard;
  yard.plants = landscaping.map(entry => ({...yard.plants[0], id: entry.id, model: entry.id}));
  yard.plants.find(p => p.model === 'fountain')!.entity = 'switch.pump';
  const items = yardItems(plan, () => ({state: 'on', attributes: {}}));
  assert.equal(items.length, 20);
  assert.equal(items.find(it => it.model === 'fountain')?.power?.on, true);
  const pine = items.find(item => item.model === 'pine')!;
  assert.notEqual(furnitureKey({...pine, id: 'a'}), furnitureKey({...pine, id: 'b'}));
  assert.equal(furnitureKey(pine), furnitureKey({...pine, x: 12}));
});

test('width and length resize a rectangle around its centre and keep the drive at the house', () => {
  const yard = plot();
  const box = bounds(yard.boundary);
  const house = {left: 0, right: 12, bottom: -1, top: 6};
  const next = resizeYard(yard, sizedBox(box, 24.5, 24.5), house)!;
  assert.ok(validYard(next));
  assert.deepEqual(bounds(next.boundary), {left: -6.25, right: 18.25, bottom: -9.75, top: 14.75});
  assert.deepEqual(next.beds[0].polygon, [
    [0, -9.75],
    [2, -9.75],
    [2, -1],
    [0, -1],
  ]);
  assert.deepEqual(alongSide(next, 0, next.gates[1].at), [0, -9.75]);
  assert.equal(next.gates[0].width, 4);
  assert.equal(next.plants[0].scale, 1);
  assert.deepEqual(yard, plot());
  assert.equal(resizeYard(yard, sizedBox(box, 10, 15), house), null);
});

test('a dragged corner keeps right angles, while resizing a custom outline keeps the extra corners', () => {
  const yard = plot();
  const box = bounds(yard.boundary);
  const next = resizeYard(yard, draggedBox(box, yard.boundary[0], [-6, -7]))!;
  assert.ok(rectangular(next.boundary));
  assert.ok(validYard(next));
  assert.deepEqual(next.boundary, [
    [-6, -7],
    [16, -7],
    [16, 10],
    [-6, 10],
  ]);
  assert.equal(resizeYard(yard, draggedBox(box, yard.boundary[1], [-7, 0])), null);
  splitSide(yard, 2, 10);
  yard.boundary[3][1] += 2;
  const custom = resizeYard(yard, sizedBox(bounds(yard.boundary), 30, 20))!;
  assert.ok(!rectangular(custom.boundary));
  assert.ok(validYard(custom));
  assert.equal(custom.boundary.length, 5);
  assert.deepEqual(custom.fences, yard.fences);
  assert.equal(custom.gates[0].at, 21);
});

test('straightening a hand-drawn plot keeps the same fence order and gate links', () => {
  const yard = plot();
  yard.boundary[2] = [14, 9];
  yard.gates[0].entity = 'cover.drive';
  const straight = straightenYard(yard);
  assert.ok(rectangular(straight.boundary));
  assert.ok(validYard(straight));
  assert.deepEqual(straight.boundary, plot().boundary);
  assert.deepEqual(straight.gates, yard.gates);
  assert.deepEqual(straight.fences, yard.fences);
  assert.ok(!rectangular(yard.boundary));
});

test('new gates fit a free stretch without moving or relinking their neighbours', () => {
  const yard = plot();
  yard.gates[0].entity = 'cover.drive';
  const original = structuredClone(yard);
  const gate = newGate(yard, 'swing')!;
  assert.equal(gate.edge, 0);
  assert.equal(gate.width, 3.6);
  assert.deepEqual(yard, original);
  yard.gates.push(gate);
  assert.ok(validYard(yard));
  yard.fences[0] = 'none';
  const wicket = newGate(yard, 'wicket')!;
  assert.equal(wicket.edge, 1);
  assert.equal(wicket.width, 1.1);
  yard.gates.push(wicket);
  assert.ok(validYard(yard));
});

test('short sides take a smaller opening and a full plot gets no extra gate', () => {
  const yard: Yard = {
    ...plot(),
    plants: [],
    beds: [],
    gates: [],
    boundary: [
      [0, 0],
      [1.4, 0],
      [1.4, 1.4],
      [0, 1.4],
    ],
  };
  for (let i = 0; i < 4; i++) {
    const gate = newGate(yard, 'slide')!;
    assert.equal(gate.width, 0.68);
    assert.equal(gate.edge, i);
    yard.gates.push(gate);
    assert.ok(validYard(yard));
  }
  assert.equal(newGate(yard, 'boom'), null);
  yard.gates[0].width += 0.01;
  assert.ok(!validYard(yard));
});

test('dragging between sides preserves the gate and snaps clear of corners and neighbours', () => {
  const yard = plot();
  const gate = yard.gates[0];
  gate.entity = 'cover.drive';
  gate.reverse = true;
  const original = structuredClone(gate);
  assert.deepEqual(draggedGate(yard, 0, [10, -5]), {edge: 0, at: 14});
  Object.assign(gate, draggedGate(yard, 0, [3, 9.8]));
  assert.deepEqual(gate, {...original, edge: 2, at: 13});
  assert.ok(validYard(yard));
  Object.assign(gate, draggedGate(yard, 0, [16, 10]));
  assert.equal(gate.edge, 2);
  assert.equal(gate.at, 2.36);
  Object.assign(gate, draggedGate(yard, 0, [16, 9]));
  assert.equal(gate.edge, 1);
  assert.ok(validYard(yard));
  Object.assign(gate, draggedGate(yard, 0, [0, -5]));
  assert.equal(gate.edge, 0);
  assert.ok(Math.abs(gate.at - 6.96) < 1e-8);
  assert.ok(validYard(yard));
});

test('a blocked or short side cannot absorb a gate and angled fences use the projected centre', () => {
  const yard = plot();
  yard.gates.push({kind: 'swing', edge: 1, at: 7.5, width: 10});
  assert.equal(draggedGate(yard, 0, [16, 1]), null);
  yard.boundary.splice(2, 0, [16, 6], [13, 10]);
  yard.fences.push('slats');
  assert.deepEqual(draggedGate(yard, 0, [14.5, 8]), {edge: 2, at: 2.5});
  yard.gates[0].width = 5;
  assert.equal(draggedGate(yard, 0, [14.5, 8]), null);
});

test('a garden thing stands inside the fence whole, a plant by its middle', () => {
  const yard = plot();
  const ring: [number, number][] = [
    [0, 0],
    [20, 0],
    [20, 12],
    [0, 12],
  ];
  const thing = (model: string, point: [number, number], more: Partial<YardPlant> = {}): YardPlant => ({
    id: model,
    model,
    point,
    rotation: 0,
    scale: 1,
    ...more,
  });
  const {w, d} = plantModel({model: 'pool'})!;
  assert.ok(yard.boundary.length === 4 && w > d);
  assert.ok(thingFits(thing('pool', [w / 2, 6]), ring), 'it may touch the fence');
  assert.ok(!thingFits(thing('pool', [w / 2 - 0.1, 6]), ring));
  assert.ok(thingFits(thing('pool', [d / 2, 6], {rotation: 90}), ring), 'its turned sides count');
  assert.ok(!thingFits(thing('pool', [w / 2, 6], {scale: 1.2}), ring), 'and its size');
  assert.ok(thingFits(thing('spruce', [0.05, 6]), ring), 'a tree leans over the fence');
  assert.ok(!thingFits(thing('spruce', [-0.05, 6]), ring));
  const round = plantModel({model: 'roundPool'})!;
  const corner = round.w / 2 - 0.05;
  assert.ok(!thingFits(thing('roundPool', [corner, corner]), ring));

  const [x, y] = nearestPlace(thing('pool', [0.4, 6]), ring);
  assert.ok(Math.abs(x - w / 2) < 0.06 && Math.abs(y - 6) < 0.01, 'straight away from the fence');
  const inCorner = thing('pool', [0.1, 0.1]);
  assert.ok(thingFits({...inCorner, point: nearestPlace(inCorner, ring)}, ring));
  const tooLarge = thing('pool', [10, 6], {scale: 3});
  assert.deepEqual(
    nearestPlace(
      tooLarge,
      ring.map(([a, b]) => [a / 2, b / 2]),
    ),
    [10, 6],
    'no place at all',
  );
  assert.deepEqual(nearestPlace(thing('pool', [10, 6]), ring), [10, 6]);
});

test('garden groups contain distinct models that survive saving, scaling and turning on the plot', () => {
  const plan = emptyPlan();
  const yard = plot();
  plan.yard = yard;
  const ids = Object.values(gardenGroups).flat();
  assert.equal(yardModels.size, ids.length);
  for (const id of [
    'pool',
    'roundPool',
    'gardenBench',
    'slatBench',
    'picnicSet',
    'gazebo',
    'grill',
    'sunLounger',
  ])
    assert.ok(yardModels.get(id), id);
  yard.plants = ids.map(model => ({id: model, model, scale: 1.25, rotation: 90, point: [2, 3]}));
  const restored = readPlan(JSON.stringify(plan));
  const items = yardItems(restored, () => null);
  assert.equal(items.length, ids.length);
  for (const item of items) {
    const entry = yardModels.get(item.model)!;
    assert.equal(item.rot, 90);
    assert.equal(item.w, entry.w * 1.25);
    assert.equal(item.d, entry.d * 1.25);
    assert.equal(item.h, entry.h * 1.25);
    if (!gardenGroups.planting.includes(item.model)) {
      const object = makeObject(item);
      assert.ok(!object.userData.plainBox, item.model);
      if (item.model === 'roundPool') assert.equal(object.userData.waterMotion, true);
    }
  }
});

const swing: PartsItem = {
  w: 1.8,
  d: 1.2,
  h: 1.7,
  materials: {wood: {color: '#8a5a33'}},
  parts: [
    {kind: 'box', mat: 'wood', size: [1.8, 0.1, 1.2], at: [0, 1.6, 0]},
    {kind: 'box', mat: 'wood', size: [1.4, 0.1, 0.5], at: [0, 0.4, 0]},
  ],
};

test("a model of the user's own on the plot carries itself: saved, drawn and scaled with no catalog of models", () => {
  const plan = emptyPlan();
  const yard = plot();
  plan.yard = yard;
  const plant: YardPlant = {
    id: 'swing',
    model: OWN_MODEL,
    parts: swing,
    name: 'Our swing',
    point: [2, 3],
    scale: 1.5,
    rotation: 90,
  };
  yard.plants = [plant];
  const restored = readPlan(JSON.stringify(plan));
  assert.deepEqual(restored.yard?.plants, [plant]);
  assert.equal(plantModel(plant)?.name, 'Our swing');
  const [item] = yardItems(restored, () => null);
  assert.deepEqual(item.parts, swing);
  assert.equal(item.w, swing.w * 1.5);
  const object = makeObject(item);
  assert.ok(!object.userData.plainBox);
  const top = new Box3().setFromObject(object).max.y;
  assert.ok(Math.abs(top - swing.h * 1.5) < 0.01, `${top}`);
});

test("a model of the user's own that cannot be drawn is no part of a plot", () => {
  const yard = plot();
  const plant: YardPlant = {id: 'swing', model: OWN_MODEL, point: [2, 3], scale: 1, rotation: 0};
  yard.plants = [plant];
  assert.equal(validYard(yard), false);
  plant.parts = {...swing, parts: []};
  assert.equal(validYard(yard), false);
  plant.parts = swing;
  assert.ok(validYard(yard));
});

test("a thing of the user's own on the plot shows its entity in its live places; one with none shows nothing", () => {
  const thing: PartsItem = {
    w: 1,
    d: 1,
    h: 1,
    materials: {body: {color: '#ffffff'}},
    parts: [{kind: 'box', mat: 'body', size: [1, 1, 1], at: [0, 0, 0]}],
    live: [{kind: 'digits', at: [0, 0.5, 0.5], size: [0.4, 0.2], color: '#30ff70'}],
  };
  const plan = emptyPlan();
  const plant: YardPlant = {id: 'a', model: 'parts', point: [0, 0], scale: 1, rotation: 0, parts: thing};
  plan.yard = {plants: [{...plant, entity: 'sensor.pool'}]} as unknown as Yard;
  const read = () => ({state: '26.4', attributes: {unit_of_measurement: '°C'}});
  assert.equal(yardItems(plan, read)[0].power?.live?.values.state.text, '26.4');
  plan.yard.plants = [{...plant, entity: 'sensor.pool', parts: {...thing, live: undefined}}];
  assert.equal(yardItems(plan, read)[0].power, undefined);
});

test('an old plot has one fence setting until a side changes, then each property can be reset independently', () => {
  const yard = plot();
  assert.equal(fenceHeight(yard, 2), 1.6);
  assert.equal(stonePosts(yard, 2), true);
  setFenceHeight(yard, 2, 2.4);
  setStonePosts(yard, 0, false);
  assert.deepEqual(yard.sideHeights, [1.6, 1.6, 2.4, 1.6]);
  assert.deepEqual(yard.sideStonePosts, [false, true, true, true]);
  assert.equal(stonePosts(yard, 0), false);
  const plan = {...emptyPlan(), yard};
  assert.deepEqual(readPlan(JSON.stringify(plan)).yard, yard);
  setFenceHeight(yard, null, 0.4);
  assert.equal(yard.sideHeights, undefined);
  assert.equal(fenceHeight(yard, 2), 0.4);
  assert.equal(stonePosts(yard, 0), false);
  setStonePosts(yard, null, false);
  assert.equal(yard.sideStonePosts, undefined);
  assert.equal(stonePosts(yard, 2), false);
  setFenceHeight(yard, 1, 3);
  setFenceHeight(yard, 1, 0.4);
  assert.equal(yard.sideHeights, undefined);
  assert.equal(yard.fences[2], 'brick');
});

test('side settings follow the boundary through a split, a join across the first corner, resize and straightening', () => {
  const yard = plot();
  yard.gates = [];
  yard.beds = [];
  yard.plants = [];
  setFenceHeight(yard, 3, 2.5);
  setStonePosts(yard, 3, false);
  splitSide(yard, 3, 7);
  assert.deepEqual(yard.sideHeights, [1.6, 1.6, 1.6, 2.5, 2.5]);
  assert.deepEqual(yard.sideStonePosts, [true, true, true, false, false]);
  joinSides(yard, 0);
  assert.deepEqual(yard.sideHeights, [1.6, 1.6, 2.5, 2.5]);
  assert.deepEqual(yard.sideStonePosts, [true, true, false, false]);
  const resized = resizeYard(yard, sizedBox(bounds(yard.boundary), 25, 22))!;
  const straight = straightenYard(resized);
  assert.ok(validYard(straight));
  assert.deepEqual(straight.sideHeights, yard.sideHeights);
  assert.deepEqual(straight.sideStonePosts, yard.sideStonePosts);
});

test('bad side settings are rejected in files and mended without losing the garden in a stored home', () => {
  for (const settings of [
    {sideHeights: [1]},
    {sideHeights: [2, 3.01, 2, 2]},
    {sideHeights: [0.39, 1, 1, 1]},
    {sideStonePosts: [true, true, false]},
    {sideStonePosts: [false, false, 1, true]},
  ]) {
    const plan = {...emptyPlan(), yard: Object.assign(plot(), settings)};
    assert.equal(validYard(plan.yard), false);
    assert.throws(() => readPlan(JSON.stringify(plan)));
    assert.deepEqual(migrate(plan).yard, plot());
  }
});

test('plot validation identifies the item preventing a change', () => {
  const yard = plot();
  assert.equal(yardIssue(yard), null);
  yard.gates[1].at = 0;
  assert.deepEqual(yardIssue(yard), {kind: 'gate', index: 1});
  yard.plants[0].point = [20, 20];
  assert.deepEqual(yardIssue(yard), {kind: 'plant', index: 0});
  yard.beds[0].polygon[0] = [20, 20];
  assert.deepEqual(yardIssue(yard), {kind: 'bed', index: 0});
  yard.boundary[1] = yard.boundary[0];
  assert.deepEqual(yardIssue(yard), {kind: 'boundary'});
});

test('a corner uses the taller adjoining fence and a stone post if either side needs one, ignoring absent panels', () => {
  const yard = plot();
  yard.stonePosts = false;
  setFenceHeight(yard, 0, 2.5);
  setStonePosts(yard, 1, true);
  const top = (x: number, z: number): number => {
    const model = yardModel(yard);
    model.group.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(x, 4, z), new Vector3(0, -1, 0));
    const hit = ray.intersectObject(model.group, true).find(h => h.object instanceof InstancedMesh);
    model.dispose();
    return hit?.point.y ?? 0;
  };
  assert.ok(top(16.12, 5) > 2.5, 'wide stone cap on the high corner');
  assert.ok(top(16.12, -10) < 1.7, 'the other corner is shorter');
  assert.ok(top(-4.12, 5) < 0.1, 'no stone cap on the slim post');
  assert.ok(top(10, 5 - 0.24) > 2.4, 'the gate follows the taller side');
  yard.fences[0] = 'none';
  assert.ok(top(16.12, 5) < 1.7, 'the open side does not raise the shared post');
});
