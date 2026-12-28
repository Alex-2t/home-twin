import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan} from '../core/plan.ts';
import {floorAboveBuilding, setBuilding} from '../core/building-edits.ts';
import {ceilingOf, STOREY_SLAB} from '../core/geometry.ts';
import {autoPlace} from '../core/light-place.ts';
import {shownStorey, withStoreyShown} from '../core/storeys.ts';
import type {Plan, PlanLight, Room} from '../core/types.ts';
import {buildingBounds, BuildingScope} from './building-scope.ts';

function room(id: string, x: number, size: number): Room {
  return {
    id,
    area: id,
    name: id,
    polygon: [
      [x, 0],
      [x + size, 0],
      [x + size, size],
      [x, size],
    ],
  };
}

function plot(): Plan {
  const plan = emptyPlan();
  plan.dwelling = 'house';
  plan.rooms = [room('hall', 0, 5), room('garage', 8, 3)];
  return plan;
}

function lamp(area: string): PlanLight {
  return {id: area, entity: 'light.' + area, area, name: 'Ceiling light', points: [], segments: []};
}

test('one flat keeps one toolbar even while its rooms are separated', () => {
  const scope = new BuildingScope();
  const flat = plot();
  flat.dwelling = 'flat';
  scope.sync(flat);
  assert.equal(scope.multiple, false);
  assert.deepEqual(scope.floorChoices(flat), []);
  assert.equal(scope.room('hall'), true);
  assert.equal(scope.area(null), true);
  flat.rooms.length = 1;
  scope.sync(flat);
  assert.equal(scope.multiple, false);
  assert.equal(scope.all.length, 1);
});

test('the last building standing loses the filter, and undo restores the whole plot', () => {
  const scope = new BuildingScope();
  const plan = plot();
  scope.sync(plan);
  assert.equal(scope.multiple, true);
  scope.choose(scope.all[1].key);
  assert.equal(scope.room('hall'), false);
  setBuilding(plan, scope.active!, {name: 'Workshop'});
  scope.sync(plan);
  assert.equal(scope.active?.settings.name, 'Workshop');
  const before = structuredClone(plan);
  plan.rooms.pop();
  scope.sync(plan);
  assert.equal(scope.active, undefined);
  assert.equal(scope.multiple, false);
  assert.equal(scope.room('hall'), true);
  scope.sync(before);
  assert.equal(scope.multiple, true);
  assert.equal(scope.active, undefined);
});

test('floor choices follow the selected building, including adding and undoing a second floor', () => {
  const scope = new BuildingScope();
  const plan = plot();
  scope.sync(plan);
  assert.deepEqual(scope.floorChoices(plan), []);

  const site = floorAboveBuilding(plan, scope.all[0], 'Up')!;
  scope.sync(site);
  const [house, garage] = scope.all;
  const levels = [shownStorey(site).id, 'main'];
  assert.deepEqual(
    scope.floorChoices(site).map(floor => floor.id),
    levels,
  );
  scope.choose(garage.key);
  assert.deepEqual(scope.floorChoices(site), []);
  assert.equal(scope.interiorFloor(site).id, 'main');

  const raised = floorAboveBuilding(site, garage, 'Up')!;
  scope.sync(raised);
  assert.equal(scope.active?.key, garage.key);
  assert.deepEqual(
    scope.floorChoices(raised).map(floor => floor.id),
    levels,
  );
  scope.sync(site);
  assert.deepEqual(scope.floorChoices(site), []);
  scope.choose(house.key);
  assert.deepEqual(
    scope.floorChoices(site).map(floor => floor.id),
    levels,
  );
});

test('a building keeps its own floor when the outside view uses the highest storey', () => {
  const scope = new BuildingScope();
  const plan = plot();
  scope.sync(plan);
  const top = floorAboveBuilding(plan, scope.all[0], 'Up')!;
  scope.sync(top);
  const upper = shownStorey(top).id;
  const [house, garage] = scope.all;
  scope.choose(house.key);
  scope.remember(upper);
  scope.choose(garage.key);
  assert.equal(scope.interiorFloor(top).id, 'main');
  assert.equal(scope.light(lamp('garage'), 'main'), true);
  assert.equal(scope.light(lamp('hall'), 'main'), false);
  const [bottom, ceiling] = buildingBounds(top, garage);
  assert.equal(bottom, -ceilingOf(plan) - STOREY_SLAB);
  assert.ok(Math.abs(ceiling + STOREY_SLAB) < 1e-9);
  const ground = withStoreyShown(top, 'main');
  scope.sync(ground);
  assert.equal(scope.active?.key, garage.key);
  assert.equal(scope.room('garage'), true);
  scope.remember('main');
  scope.choose(house.key);
  assert.equal(scope.interiorFloor(ground).id, upper);
  const single = withStoreyShown(top, 'main');
  single.rooms.pop();
  scope.sync(single);
  assert.equal(scope.multiple, false);
});

test('placed items follow their physical location and unassigned entities are available on the whole plot', () => {
  const scope = new BuildingScope();
  const plan = plot();
  scope.sync(plan);
  scope.choose(scope.all[1].key);
  assert.ok(scope.point([9, 1], 'hall'));
  assert.ok(!scope.point([2, 2], 'garage'));
  assert.ok(scope.point(null, 'garage'));
  assert.ok(!scope.area(undefined));
  assert.ok(scope.light({...lamp('hall'), placed: true, room: 'garage'}));
  assert.ok(!scope.light({...lamp('garage'), placed: true, room: 'hall'}));
  scope.choose();
  assert.ok(scope.area(undefined));
  assert.ok(scope.point([2, 2]));
});

test('auto-place leaves lamps in other buildings untouched', () => {
  const scope = new BuildingScope();
  const plan = plot();
  plan.lights = [lamp('hall'), lamp('garage')];
  scope.sync(plan);
  scope.choose(scope.all[1].key);
  assert.equal(
    autoPlace(plan, light => scope.light(light)),
    1,
  );
  assert.deepEqual(plan.lights[0], lamp('hall'));
  assert.equal(plan.lights[1].room, 'garage');
  scope.choose();
  assert.equal(autoPlace(plan), 1);
});

test('a neighbouring building can be picked only while visible on the current floor', () => {
  const scope = new BuildingScope();
  const plan = plot();
  scope.sync(plan);
  const [house, garage] = scope.all;
  assert.equal(scope.neighbourAt([2, 2]), undefined);
  scope.choose(garage.key);
  assert.deepEqual(scope.neighbours, [house]);
  assert.equal(scope.neighbourAt([2, 2]), house);
  assert.equal(scope.neighbourAt([9, 1]), undefined);
  assert.equal(scope.neighbourAt([6, 1]), undefined);
  scope.choose(house.key);
  assert.equal(scope.neighbourAt([9, 1]), garage);

  const upper = floorAboveBuilding(plan, house, 'Up')!;
  scope.sync(upper);
  assert.equal(scope.active?.key, house.key);
  assert.deepEqual(scope.neighbours, []);
  assert.equal(scope.neighbourAt([9, 1]), undefined);
  scope.sync(withStoreyShown(upper, 'main'));
  assert.equal(scope.neighbourAt([9, 1])?.key, garage.key);
  scope.choose();
  assert.deepEqual(scope.neighbours, []);
  assert.equal(scope.neighbourAt([9, 1]), undefined);
});
