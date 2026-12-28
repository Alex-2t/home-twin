import test from 'node:test';
import assert from 'node:assert/strict';
import {buildingAt, buildingsOf, roomCeiling, siteRoof} from './buildings.ts';
import {
  floorAboveBuilding,
  setBuilding,
  setBuildingHeight,
  setBuildingRoof,
  setFloorCeiling,
} from './building-edits.ts';
import {addOpening, emptyPlan, migrate, removeRoom} from './plan.ts';
import {readPlan} from './plan-file.ts';
import {lowerStoreys, lowerStoreysKey, planWalls, wallsKey} from './plan-scene.ts';
import {roofShapes, roofParts, roofKey} from './roof.ts';
import {OVER_WALLS} from './roof-shape.ts';
import {STOREY_SLAB} from './geometry.ts';
import {storeysOf, withStoreyShown} from './storeys.ts';
import type {Plan, Room} from './types.ts';

function room(id: string, x: number, width: number): Room {
  return {
    id,
    name: id,
    polygon: [
      [x, 0],
      [x + width, 0],
      [x + width, 6],
      [x, 6],
    ],
  };
}

function plot(): Plan {
  const plan = emptyPlan();
  plan.rooms = [room('garage', 11, 4), room('hall', 0, 4), room('study', 4.1, 4)];
  plan.roof = {form: 'shed', pitch: 15};
  return plan;
}

test('walls define connected buildings, stable across storey changes and repeated room ids', () => {
  const plan = plot();
  plan.storey = {id: 'main', name: 'Ground', level: 0};
  plan.storeys = [{...emptyPlan(), id: 'up', name: 'Up', level: 1, rooms: [room('garage', 0, 8.1)]}];
  const all = buildingsOf(plan);
  assert.equal(all.length, 2);
  assert.equal(all[0].floors.length, 2);
  assert.equal(all[1].floors.length, 1);
  assert.equal(buildingAt(all, [12, 3]), all[1]);
  assert.equal(buildingAt(all, [9, 3]), undefined);
  assert.equal(buildingAt(all, [1, 1]), all[0]);
  const top = withStoreyShown(plan, 'up');
  assert.deepEqual(
    buildingsOf(top).map(b => b.key),
    all.map(b => b.key),
  );
  assert.equal(plan.buildings, undefined);
  plan.rooms[0] = room('garage', 8.2, 4);
  assert.equal(buildingsOf(plan).length, 1);
});

test('upstairs opens the detached garage at ground level and keeps the lower part of the house closed', () => {
  const plan = plot();
  const [house, garage] = buildingsOf(plan);
  setBuilding(plan, house, {facade: '#335577'});
  setBuildingHeight(plan, garage, 3);
  const door = addOpening(plan, plan.rooms[0], 0, 2, 'door')!;
  const window = addOpening(plan, plan.rooms[1], 0, 2, 'window')!;
  plan.furniture.push(
    {id: 'vehicle', model: 'car', x: 13, y: 3, w: 2, d: 4, h: 1.5, rot: 0},
    {id: 'seat', model: 'sofa', x: 2, y: 3, w: 2, d: 1, h: 1, rot: 0},
  );
  const top = floorAboveBuilding(plan, house, 'Up')!;
  const parts = lowerStoreys(top);
  assert.equal(parts.length, 2);
  const open = parts.find(part => part.whole?.detached)!;
  const closed = parts.find(part => !part.whole)!;
  assert.equal(open.y, closed.y);
  assert.equal(open.y, -2.6 - STOREY_SLAB);
  assert.equal(open.under, false);
  assert.equal(closed.under, true);
  assert.equal(open.whole?.id, 'main');
  assert.deepEqual(
    open.whole?.rooms.map(room => room.id),
    ['garage'],
  );
  assert.deepEqual(
    open.whole?.items.map(item => item.id),
    ['vehicle'],
  );
  assert.deepEqual(
    open.openings.map(opening => opening.id),
    [door.id],
  );
  assert.deepEqual(
    closed.openings.map(opening => opening.id),
    [window.id],
  );
  assert.equal(closed.walls.footprint.length, 1);
  assert.ok(closed.walls.footprint.flat(2).every(([x]) => x < 10));
  assert.ok(
    open.walls.sides.some(side => side.bands.some(band => band.top === 3 && band.facade === '#335577')),
  );
  assert.deepEqual(lowerStoreys(withStoreyShown(top, 'main')), []);

  for (const layout of ['stacked', 'apart'] as const) {
    const floors = lowerStoreys(top, layout);
    assert.equal(floors.length, 1);
    assert.equal(floors[0].whole?.detached, undefined);
    assert.equal(floors[0].whole?.rooms.length, 3);
    assert.equal(floors[0].whole?.items.length, 2);
  }
  const raised = floorAboveBuilding(top, garage, 'Up')!;
  assert.equal(
    lowerStoreys(raised).some(part => part.whole),
    false,
  );
});

test('multiple single-storey buildings open together, even two floors below, without saved building settings', () => {
  const plan = plot();
  plan.rooms.push(room('shed', 20, 3), room('store', 23.1, 2));
  const upper = floorAboveBuilding(plan, buildingsOf(plan)[0], 'Up')!;
  const top = floorAboveBuilding(upper, buildingsOf(upper)[0], 'Attic')!;
  const open = lowerStoreys(top).filter(part => part.whole?.detached);
  assert.equal(open.length, 1);
  assert.equal(open[0].y, -2 * (2.6 + STOREY_SLAB));
  assert.deepEqual(
    open[0].whole?.rooms.map(room => room.id),
    ['garage', 'shed', 'store'],
  );
  assert.equal(open[0].walls.footprint.length, 2);
  assert.equal(
    lowerStoreys({...top, dwelling: 'flat'}).some(part => part.whole),
    false,
  );
});

test('independent roof, explicit no roof, and return to inheritance survive export', () => {
  const plan = plot();
  const [house, garage] = buildingsOf(plan);
  const before = roofKey(plan, plan.roof!);
  setBuildingRoof(plan, garage, {form: 'flat', deck: 'gravel'});
  assert.notEqual(roofKey(plan, plan.roof!), before);
  const shapes = roofShapes(plan, plan.roof!, () => null);
  assert.equal(shapes.length, 2);
  assert.ok(shapes[0].planes[0].slope > 0);
  assert.equal(shapes[1].planes[0].slope, 0);
  assert.equal(shapes[1].building?.look.deck, 'gravel');
  setBuildingRoof(plan, house, {form: 'gable'});
  assert.equal(buildingsOf(plan)[1].roof?.form, 'flat');
  setBuildingRoof(plan, house, null);
  assert.equal(plan.roof, undefined);
  assert.equal(siteRoof(plan)?.form, 'flat');
  assert.equal(roofShapes(plan, siteRoof(plan)!, () => null).length, 1);
  setBuildingRoof(plan, house, {form: 'flat'});
  setBuildingRoof(plan, garage, {form: 'hip'});
  assert.equal(siteRoof(plan)?.form, 'hip');
  setBuildingRoof(plan, garage, null);
  const copy = readPlan(JSON.stringify(plan));
  assert.equal(buildingsOf(copy)[1].roof, null);
  assert.equal(roofShapes(copy, copy.roof!, () => null).length, 1);
  setBuildingRoof(copy, garage, undefined);
  assert.deepEqual(buildingsOf(copy)[1].roof, copy.roof);
  setBuildingRoof(copy, house, {form: 'shed', pitch: 27});
  assert.equal(buildingsOf(copy)[1].roof?.pitch, 27);
});

test('wall heights move only the affected fittings and keep the garage roof on its own walls', () => {
  const plan = plot();
  const [house, garage] = buildingsOf(plan);
  for (const id of ['garage', 'hall'])
    plan.lights.push({id, room: id, form: 'ceiling', h: 2.58, points: [], segments: []});
  const door = addOpening(plan, plan.rooms[0], 0, 2, 'door')!;
  door.top = 2.5;
  const original = wallsKey(plan);
  setBuildingHeight(plan, garage, 3.2);
  assert.notEqual(wallsKey(plan), original);
  assert.deepEqual(
    plan.lights.map(l => l.h),
    [3.18, 2.58],
  );
  assert.equal(door.top, 3.1);
  setFloorCeiling(plan, 2.8);
  assert.deepEqual(
    plan.lights.map(l => l.h),
    [3.18, 2.78],
  );
  setBuilding(plan, house, {facade: '#aa7733'});
  setBuilding(plan, garage, {facade: '#556677', name: 'Workshop'});
  const walls = planWalls(plan).g;
  const bands = walls.sides.flatMap(s => s.bands);
  assert.ok(bands.some(b => b.facade === '#556677' && b.top === 3.2));
  assert.ok(bands.some(b => b.facade === '#aa7733' && b.top === 2.8));
  assert.equal(walls.openingSide[0], 'S');
  assert.equal(roofParts(plan, plan.roof!, buildingsOf(plan)[1])[0].top, 3.2 + OVER_WALLS);
  const copy = readPlan(JSON.stringify(plan));
  copy.rooms[0] = room('garage', 20, 10);
  assert.equal(buildingsOf(copy)[1].settings.name, 'Workshop');
  setBuildingHeight(copy, garage, undefined);
  assert.equal(roomCeiling(copy, 'garage'), 2.8);
  assert.equal(copy.lights[0].h, 2.78);
});

test('adding a storey over a garage uses the existing upper level, preserving house rooms and wall finishes', () => {
  const plan = plot();
  const [house, garage] = buildingsOf(plan);
  setBuildingHeight(plan, garage, 3);
  const top = floorAboveBuilding(plan, house, 'Up')!;
  assert.equal(storeysOf(plan).length, 1);
  assert.equal(storeysOf(top).length, 2);
  assert.equal(top.rooms.length, 1);
  const before = lowerStoreysKey(top);
  setBuilding(top, garage, {facade: '#556677'});
  assert.notEqual(lowerStoreysKey(top), before);
  const lower = lowerStoreys(top, 'stacked')[0];
  assert.equal(lower.walls.ceilings?.[0].height, 3);
  const garageTop = roofParts(top, top.roof!, buildingsOf(top)[1])[0].top;
  assert.ok(Math.abs(garageTop - (3 - 2.6 - STOREY_SLAB + OVER_WALLS)) < 1e-6);
  const both = floorAboveBuilding(top, buildingsOf(top)[1], 'Unused')!;
  assert.equal(storeysOf(both).length, 2);
  assert.equal(both.rooms.length, 2);
  assert.deepEqual(both.rooms[0], top.rooms[0]);
  assert.equal(buildingsOf(both)[1].floors.length, 2);
  assert.equal(roomCeiling(both, both.rooms[1].id), 3);
  assert.equal(roomCeiling(withStoreyShown(both, 'main'), 'garage'), 2.6);
});

test('file import rejects bad building settings and a saved plan recovers the sound fields', () => {
  const broken = {
    ...plot(),
    buildings: [
      {
        floor: 'main',
        room: 'garage',
        height: 100,
        facade: 'invalid',
        roof: {form: 'shed' as const, color: 'invalid'},
      },
    ],
  };
  assert.throws(() => readPlan(JSON.stringify(broken)));
  const saved = migrate(broken);
  assert.deepEqual(saved.buildings, [{floor: 'main', room: 'garage', roof: {form: 'shed'}}]);
});

test('removing the anchor preserves an adjacent room but releases a deleted building’s settings', () => {
  const plan = plot();
  const [house, garage] = buildingsOf(plan);
  setBuilding(plan, house, {name: 'Villa'});
  setBuildingRoof(plan, garage, {form: 'flat'});
  removeRoom(plan, 'hall');
  assert.equal(buildingsOf(plan)[0].settings.name, 'Villa');
  removeRoom(plan, 'garage');
  assert.equal(plan.buildings?.length, 1);
  plan.rooms.push(room('garage', 15, 4));
  assert.equal(buildingsOf(plan)[1].roof?.form, 'shed');
});

test('removing the house roof invalidates the scene even with an identical independent garage roof', () => {
  const plan = plot();
  const [main, garage] = buildingsOf(plan);
  setBuildingRoof(plan, garage, plan.roof);
  const before = roofKey(plan, siteRoof(plan));
  setBuildingRoof(plan, main, null);
  assert.notEqual(roofKey(plan, siteRoof(plan)), before);
  assert.equal(roofShapes(plan, siteRoof(plan)!, () => null).length, 1);
});
