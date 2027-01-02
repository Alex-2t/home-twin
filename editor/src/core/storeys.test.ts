// A home of several floors (core/storeys.ts): floors are added, shown, renamed and taken away, each keeping its own lists,
// and a new floor can start from the outline of the one below.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {area, joinGrown} from './geometry.ts';
import {emptyPlan, hasOwnerWork, migrate} from './plan.ts';
import {
  addStorey,
  allRooms,
  anyRooms,
  boxOf,
  cardFloor,
  fitOver,
  floorNamed,
  haFloorAt,
  haFloorOrder,
  hasStoreys,
  lightOnStorey,
  areaOnStorey,
  nextLevel,
  removeStorey,
  sameHome,
  shownStorey,
  storeyAreas,
  storeyAsPlan,
  storeyBelow,
  storeyLights,
  storeyOutline,
  storeyRooms,
  storeysOf,
  withStoreyFacts,
  withStoreyShown,
} from './storeys.ts';
import type {Outline, Plan, Room} from './types.ts';

const room = (id: string, x0: number, y0: number, x1: number, y1: number): Room => ({
  id,
  name: id,
  polygon: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
});

/** A flat of two rooms side by side, with a partition of 10 cm between them, and a lamp. */
function groundFloor(): Plan {
  const plan = migrate({...emptyPlan(), rooms: [room('r1', 0, 0, 4, 5), room('r2', 4.1, 0, 8, 5)]});
  plan.lights = [
    {id: 'light.hall', name: 'Hall', placed: true, room: 'r1', x: 1, y: 1},
  ] as unknown as Plan['lights'];
  return plan;
}

test('a plan of one floor has none to switch; a floor added keeps its own empty lists and is not shown yet', () => {
  const plan = groundFloor();
  assert.equal(hasStoreys(plan), false);
  assert.deepEqual(
    storeysOf(plan).map(storey => storey.name),
    ['Ground floor'],
  );
  const {plan: two, id} = addStorey(
    plan,
    {name: 'First floor', level: 1},
    {first: {name: 'Ground', level: 0}},
  );
  assert.equal(hasStoreys(two), true);
  assert.deepEqual(
    storeysOf(two).map(storey => [storey.name, storey.level]),
    [
      ['First floor', 1],
      ['Ground', 0],
    ],
  );
  assert.equal(shownStorey(two).name, 'Ground');
  assert.equal(two.rooms.length, 2, 'the floor shown is untouched');
  assert.deepEqual(storeyRooms(two, id), []);
  assert.equal(nextLevel(two), 2);
  assert.equal(nextLevel(two, true), -1);
});

test('showing a floor swaps its lists with the plan’s, and showing the first again brings everything back', () => {
  const {plan: two, id} = addStorey(groundFloor(), {name: 'First floor', level: 1});
  const upstairs = withStoreyShown(two, id);
  assert.equal(shownStorey(upstairs).id, id);
  assert.equal(upstairs.rooms.length, 0);
  assert.equal(upstairs.lights.length, 0);
  upstairs.rooms.push(room('u1', 0, 0, 3, 3));
  const back = withStoreyShown(upstairs, 'main');
  assert.deepEqual(
    back.rooms.map(r => r.id),
    ['r1', 'r2'],
  );
  assert.equal(back.lights.length, 1);
  assert.deepEqual(
    storeyRooms(back, id).map(r => r.id),
    ['u1'],
  );
  // the shared parts stay the plan's
  assert.equal(back.id, two.id);
  assert.equal(withStoreyShown(back, 'nowhere'), back);
});

test('a floor read as a plan of its own, for the card; renamed; taken away, the nearest one shown', () => {
  const {plan: two, id} = addStorey(groundFloor(), {name: 'First floor', level: 1});
  const upstairs = storeyAsPlan(two, id);
  assert.deepEqual(upstairs.rooms, []);
  assert.equal(upstairs.storey?.id, id);
  assert.equal(storeyAsPlan(two, 'main'), two);
  const renamed = withStoreyFacts(two, id, {name: 'Attic', haFloor: 'attic'});
  assert.equal(storeysOf(renamed)[0].name, 'Attic');
  assert.equal(storeysOf(renamed)[0].haFloor, 'attic');
  assert.equal(storeyBelow(renamed, id)?.id, 'main');
  assert.equal(storeyBelow(renamed, 'main'), null);
  // the floor shown taken away: the other one is shown; the last one left makes a home of one floor again
  const shown = withStoreyShown(renamed, id);
  const left = removeStorey(shown, id);
  assert.equal(hasStoreys(left), false);
  assert.deepEqual(
    left.rooms.map(r => r.id),
    ['r1', 'r2'],
  );
  assert.equal(left.storeys, undefined);
  assert.equal(left.storey?.id, 'main', 'the floor left keeps its id (its photo, its setup)');
});

test('a new floor can start from the outline of the floor below: the rooms joined across their partition', () => {
  const below = groundFloor();
  const outline = storeyOutline(below.rooms);
  assert.ok(outline);
  assert.equal(outline.length, 4, 'one rectangle, the partition gone');
  assert.ok(area(outline) > 0, 'counterclockwise');
  assert.ok(Math.abs(Math.abs(area(outline)) - 8 * 5) < 0.01, `${area(outline)}`);
  const {plan: two, id} = addStorey(below, {name: 'First floor', level: 1}, {outline});
  const upstairs = withStoreyShown(two, id);
  assert.equal(upstairs.rooms.length, 1);
  assert.equal(upstairs.onboarding?.steps.rect, 'confirmed');
  assert.equal(storeyOutline([]), null);
});

test('the first floor taken away: the floor left is a home of one floor that keeps its own id', () => {
  const {plan: two, id} = addStorey(groundFloor(), {name: 'First floor', level: 1});
  const left = removeStorey(two, 'main');
  assert.equal(hasStoreys(left), false);
  assert.equal(shownStorey(left).id, id);
  assert.equal(shownStorey(left).name, 'First floor');
  assert.equal(left.rooms.length, 0);
});

test('each floor has its own walls and home view: a new floor starts with the walls of the floor shown', () => {
  const ground = groundFloor();
  ground.wall = {...ground.wall, height: 2.9};
  ground.view = {t: [1, 1, 1], theta: 0.5, phi: 1, fit: [4, 3]} as unknown as Plan['view'];
  const {plan: two, id} = addStorey(ground, {name: 'Attic', level: 1});
  const upstairs = withStoreyShown(two, id);
  assert.equal(upstairs.wall?.height, 2.9, 'the walls of the floor it was added from');
  assert.equal(upstairs.view, undefined, 'its own view: none yet');
  upstairs.wall = {...upstairs.wall, height: 2.3};
  const back = withStoreyShown(upstairs, 'main');
  assert.equal(back.wall?.height, 2.9);
  assert.ok(back.view);
  assert.equal(withStoreyShown(back, id).wall?.height, 2.3);
});

test('the names step offers a floor its own Home Assistant areas, never one linked on another floor', () => {
  const ground = groundFloor();
  ground.rooms[0].area = 'hall';
  const areas = [
    {area_id: 'hall', floor_id: 'ground'},
    {area_id: 'kitchen', floor_id: 'ground'},
    {area_id: 'bedroom', floor_id: 'first'},
    {area_id: 'garden', floor_id: null},
  ];
  assert.equal(storeyAreas(ground, areas).length, 4, 'a home of one floor: all');
  const {plan: two, id} = addStorey(ground, {name: 'First floor', level: 1, haFloor: 'first'});
  assert.deepEqual(
    storeyAreas(withStoreyShown(two, id), areas).map(area => area.area_id),
    ['bedroom', 'garden'],
  );
  const unlinked = withStoreyFacts(withStoreyShown(two, id), id, {haFloor: undefined});
  assert.deepEqual(
    storeyAreas(unlinked, areas).map(area => area.area_id),
    ['kitchen', 'bedroom', 'garden'],
    'no Home Assistant floor: all but the one linked downstairs',
  );
});

test('a floor is offered its own lamps: by its rooms’ areas, and an area on no floor yet only once every floor is drawn', () => {
  const ground = groundFloor();
  ground.rooms[0].area = 'hall';
  const {plan: two, id} = addStorey(ground, {name: 'First floor', level: 1});
  const bedroomLamp = {id: 'light.bed', area: 'bedroom'};
  const hallLamp = {id: 'light.hall2', area: 'hall'};
  const loose = {id: 'light.loose', area: null};
  assert.equal(lightOnStorey(two, hallLamp), true, 'its area is here');
  assert.equal(
    lightOnStorey(two, bedroomLamp),
    false,
    'the floor upstairs is not drawn yet: it may be there',
  );
  assert.equal(lightOnStorey(two, loose), true);
  const upstairs = withStoreyShown(two, id);
  assert.equal(lightOnStorey(upstairs, hallLamp), false, 'its area is downstairs');
  assert.equal(lightOnStorey(upstairs, {id: 'light.hall', area: null}), false, 'placed downstairs');
  assert.equal(
    lightOnStorey(upstairs, bedroomLamp),
    true,
    'every other floor is drawn: an area on no floor is offered',
  );
  upstairs.rooms.push(room('u1', 0, 0, 3, 3));
  upstairs.rooms[0].area = 'bedroom';
  assert.equal(lightOnStorey(withStoreyShown(upstairs, 'main'), bedroomLamp), false, 'its area is upstairs');
});

test('another floor’s area is that floor’s: by the rooms linked to it, else by its Home Assistant floor', () => {
  const ground = groundFloor();
  ground.rooms[0].area = 'hall';
  assert.equal(areaOnStorey(ground, 'bedroom'), true, 'a home of one floor: every area');
  const {plan: two, id} = addStorey(withStoreyFacts(ground, 'main', {haFloor: 'ground'}), {
    name: 'First floor',
    level: 1,
    haFloor: 'first',
  });
  const floorOf = (area: string): string | null =>
    ({hall: 'ground', kitchen: 'ground', bedroom: 'first', garden: null})[area] ?? null;
  assert.equal(areaOnStorey(two, 'hall', floorOf), true, 'linked to a room here');
  assert.equal(areaOnStorey(two, 'kitchen', floorOf), true, 'on this floor in Home Assistant, no room yet');
  assert.equal(areaOnStorey(two, 'bedroom', floorOf), false, 'upstairs in Home Assistant');
  assert.equal(areaOnStorey(two, null, floorOf), true, 'no area: every floor');
  const upstairs = withStoreyShown(two, id);
  assert.equal(areaOnStorey(upstairs, 'hall', floorOf), false, 'linked to a room downstairs');
  assert.equal(areaOnStorey(upstairs, 'kitchen', floorOf), false, 'downstairs in Home Assistant');
  assert.equal(areaOnStorey(upstairs, 'bedroom', floorOf), true);
  assert.equal(
    areaOnStorey(upstairs, 'garden', floorOf),
    true,
    'on no Home Assistant floor, every other floor drawn: here too',
  );
});

test('a home whose floor shown is empty is still work to continue; the card opens on the entrance floor', () => {
  const {plan: two, id} = addStorey(groundFloor(), {name: 'First floor', level: 1});
  const upstairs = withStoreyShown(two, id);
  assert.equal(upstairs.rooms.length, 0);
  assert.equal(anyRooms(upstairs), true);
  assert.equal(
    hasOwnerWork(upstairs),
    true,
    'the next floor to set up shown: the home is not thrown away on the next visit',
  );
  assert.equal(allRooms(upstairs).length, 2);
  assert.equal(cardFloor(upstairs), 'main');
  const basement = addStorey(groundFloor(), {name: 'Basement', level: -1}).plan;
  const emptyGround = withStoreyShown(basement, storeysOf(basement)[1].id);
  emptyGround.rooms.push(room('b1', 0, 0, 3, 3));
  const swapped = withStoreyShown(emptyGround, 'main');
  swapped.rooms = [];
  assert.equal(
    cardFloor(swapped),
    storeysOf(swapped)[1].id,
    'the entrance floor empty: the nearest floor with rooms',
  );
  // both floors drawn, the view saved upstairs only: the card opens upstairs, as "Save view" says
  const drawn = withStoreyShown(two, id);
  drawn.rooms.push(room('u1', 0, 0, 3, 3));
  drawn.view = {t: [2, 0, 2], theta: 0.6, phi: 0.9, fit: [8, 6]};
  assert.equal(cardFloor(withStoreyShown(drawn, 'main')), id);
});

test('Home Assistant’s floors are found by their order: levels from 0, from 1, with a basement; none is guessed without levels', () => {
  const floor = (floor_id: string, level: number | null) => ({floor_id, name: floor_id, level});
  // the ground floor counted as 1: it is still the entrance floor
  const fromOne = [floor('up', 2), floor('ground', 1)];
  assert.equal(haFloorAt(fromOne, 0)?.floor_id, 'ground');
  assert.equal(haFloorAt(fromOne, 1)?.floor_id, 'up');
  assert.equal(haFloorAt(fromOne, 2), null);
  // a basement under the ground floor, a second one under it
  const deep = [floor('ground', 0), floor('cellar', -1), floor('vault', -2), floor('up', 1)];
  assert.deepEqual(
    haFloorOrder(deep).below.map(one => one.floor_id),
    ['cellar', 'vault'],
  );
  assert.equal(haFloorAt(deep, -1)?.floor_id, 'cellar');
  assert.equal(haFloorAt(deep, 0)?.floor_id, 'ground');
  // no levels: Home Assistant does not say which floor is which, so none is guessed; they still count as floors
  const bare = [floor('downstairs', null), floor('upstairs', null)];
  assert.equal(haFloorAt(bare, 0), null);
  assert.equal(haFloorOrder(bare).unplaced.length, 2);
  assert.equal(haFloorAt([floor('attic', null), floor('ground', 0)], 0)?.floor_id, 'ground');
  assert.equal(haFloorAt([floor('attic', null), floor('ground', 0)], 1), null);
});

test('a floor traced over a photo takes the size and place of the floor next to it when their proportions agree', () => {
  const next = boxOf([room('a', 0, 0, 10, 8)]);
  // drawn over a photo at any size and anywhere: the same proportions
  const own = boxOf([room('b', 100, 50, 105.1, 54)]);
  assert.ok(next && own);
  const fit = fitOver(own, next);
  assert.ok(fit);
  assert.ok(Math.abs(fit.scale - 1.98) < 0.02);
  // its middle lands on the middle of the floor next to it
  assert.ok(Math.abs(102.55 + fit.move[0] - 5) < 1e-9);
  assert.ok(Math.abs(52 + fit.move[1] - 4) < 1e-9);
  // a floor over a part of the house: a shape of its own
  const part = boxOf([room('c', 0, 0, 5, 8)]);
  assert.ok(part);
  assert.equal(fitOver(part, next), null);
  assert.equal(boxOf([]), null);
});

test('a card set to a floor finds it by name, by its Home Assistant floor or by id; each floor has its own lamps', () => {
  const added = addStorey(groundFloor(), {name: 'Upstairs', level: 1, haFloor: 'first_floor'});
  const home = added.plan;
  assert.equal(floorNamed(home, 'upstairs'), added.id);
  assert.equal(floorNamed(home, 'First_Floor'), added.id);
  assert.equal(floorNamed(home, added.id), added.id);
  assert.equal(floorNamed(home, 'Attic'), null);
  assert.equal(floorNamed(home, undefined), null);
  // a home of one floor has none to pick
  assert.equal(floorNamed(groundFloor(), 'Ground floor'), null);
  // the lamps of a floor not shown are read from where it is kept
  const upstairs = withStoreyShown(home, added.id);
  upstairs.lights = [{...groundFloor().lights[0], id: 'lamp'}];
  const back = withStoreyShown(upstairs, 'main');
  assert.deepEqual(
    storeyLights(back, added.id).map(light => light.id),
    ['lamp'],
  );
  assert.deepEqual(storeyLights(back, 'main'), back.lights);
});

test('rooms 10 cm apart whose grown corners meet a hair apart join into one floor (the union no longer breaks)', () => {
  const box = (x0: number, y0: number, x1: number, y1: number): Outline => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  // a two-floor example's upper floor: unrounded, polygon-clipping threw "Unable to find segment" and the plan drew nothing
  const rooms = [
    box(0, 0, 4, 4.9),
    box(2.1, 5, 4, 9),
    box(4.1, 3.7, 7.4, 9),
    box(4.1, 0, 7.4, 3.6),
    box(0, 5, 2, 9),
    box(7.5, 0, 10.8, 4.9),
    box(7.5, 5, 10.8, 9),
  ];
  const joined = joinGrown(rooms, 0.15);
  assert.equal(joined.length, 1, 'one floor');
  assert.equal(joined[0].length, 1, 'no holes');
});

test('the same home whichever floor is shown, and through JSON with its keys in another order', () => {
  const plan = emptyPlan();
  plan.rooms = [
    {
      id: 'hall',
      name: 'Hall',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ],
    },
  ] as typeof plan.rooms;
  const {plan: ground, id: upper} = addStorey(plan, {name: 'Upper floor', level: 1});
  const two = withStoreyShown(ground, upper);
  assert.notEqual(shownStorey(ground).id, shownStorey(two).id);
  assert.ok(sameHome(two, ground), 'only another floor is shown');
  assert.ok(sameHome(two, {...ground, units: 'm'}), 'an older editor saved the same home');
  const reversed = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(ground))).reverse());
  assert.ok(sameHome(two, reversed), 'only the keys go in another order');
  const moved = structuredClone(ground);
  moved.rooms[0].polygon[1][0] = 5;
  assert.ok(!sameHome(two, moved), 'a room changed on the floor not shown');
  assert.ok(!sameHome(two, withStoreyFacts(two, upper, {name: 'Attic'})), 'a floor renamed');
  assert.ok(!sameHome(two, null));
  assert.ok(sameHome(null, undefined), 'no plan is no plan');
});
