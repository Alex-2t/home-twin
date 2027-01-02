// One floor of a home of several built by AI (core/floor-build.ts): the build's plan goes into its floor alone, lined up
// over the floor next to it (moved, turned when its drawing was), and what goes to the build and comes from it is placed
// between the two.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  alignOver,
  backPlace,
  floorOfBuild,
  floorSource,
  fromBuild,
  homeBuiltBy,
  placeAfter,
  placeOf,
  placedSpot,
  stairsToFloorBelow,
  toBuild,
  withFloorBuilt,
  withSheetFloors,
} from './floor-build.ts';
import {furnitureConflicts} from './layout.ts';
import {WHOLE_HOME_GAP_METRES, lowerStoreys} from './plan-scene.ts';
import {emptyPlan, migrate} from './plan.ts';
import {addStorey, shownStorey, storeyAsPlan, storeyRooms, storeysOf, withStoreyShown} from './storeys.ts';
import type {FurnitureItem, Plan, Room} from './types.ts';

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

const stairs = (id: string, x: number, y: number): FurnitureItem =>
  ({id, name: 'Stairs', model: 'stairs', x, y, w: 1, d: 3, rot: 0}) as unknown as FurnitureItem;

/** A house of two floors: the ground floor drawn (two rooms, 10 × 8 m), the upper floor empty and shown. */
function house(): {plan: Plan; upper: string} {
  const ground = migrate({
    ...emptyPlan(),
    name: 'Our house',
    rooms: [room('g1', 0, 0, 5, 8), room('g2', 5.1, 0, 10, 8)],
  });
  ground.scenes = {home: {'light:a': {action: 'on'}}};
  const {plan, id} = addStorey(ground, {name: 'Upper floor', level: 1});
  return {plan: withStoreyShown(plan, id), upper: id};
}

/** The build's plan of a floor as it reads one: wherever its own drawing put it. */
function built(x0: number, y0: number, wide = 10, deep = 8): Plan {
  const plan = migrate({
    ...emptyPlan(),
    name: 'From the build',
    rooms: [
      room('b1', x0, y0, x0 + wide / 2, y0 + deep),
      room('b2', x0 + wide / 2 + 0.1, y0, x0 + wide, y0 + deep),
    ],
  });
  plan.furniture = [
    {id: 'f1', name: 'Bed', x: x0 + 2, y: y0 + 3, w: 1.6, d: 2, rot: 0} as unknown as FurnitureItem,
  ];
  plan.sensors = [{id: 's1', entity: 'sensor.t', room: 'b1', at: [x0 + 1, y0]}];
  plan.view = {t: [x0 + 5, 0, -(y0 + 4)], theta: 0.5, phi: 0.8, fit: [12, 10]};
  return plan;
}

test('a build is a floor’s only in a home of several, by the floor’s own source, whichever floor is shown', () => {
  const {plan, upper} = house();
  assert.equal(floorOfBuild(plan, 'b-1'), null, 'no floor names it yet');
  plan.source = {build: 'b-1', round: 0};
  assert.equal(floorOfBuild(plan, 'b-1'), upper);
  const groundShown = withStoreyShown(plan, 'main');
  assert.equal(floorOfBuild(groundShown, 'b-1'), upper, 'the source went with its floor');
  assert.equal(groundShown.source, undefined, 'the ground floor has none of its own');
  assert.deepEqual(floorSource(groundShown, upper), {build: 'b-1', round: 0});
  const oneFloor = migrate({...emptyPlan(), rooms: [room('r', 0, 0, 3, 3)]});
  oneFloor.source = {build: 'b-1', round: 2};
  assert.equal(floorOfBuild(oneFloor, 'b-1'), null, 'a home of one floor: the build is the whole home');
});

test('a home is the free reading’s when one of its floors came from it, or from one floor of its sheet', () => {
  const {plan} = house();
  assert.equal(homeBuiltBy(plan, 'home-a'), false, 'no floor came from a build');
  plan.source = {build: 'home-a-f2', round: 0};
  const groundShown = withStoreyShown(plan, 'main');
  assert.equal(homeBuiltBy(groundShown, 'home-a'), true, 'the sheet’s floor, the other floor shown');
  assert.equal(homeBuiltBy(groundShown, 'home-a-f1'), true, 'another floor of the same sheet');
  assert.equal(homeBuiltBy(groundShown, 'home-b'), false);
  assert.equal(homeBuiltBy(groundShown, null), false);
});

test('the build’s plan goes into its floor alone: the other floor and what the home shares stay as they were', () => {
  const {plan, upper} = house();
  plan.source = {build: 'b-1', round: 0, shift: [1, 2]};
  const groundBefore = structuredClone(withStoreyShown(plan, 'main'));
  const home = withFloorBuilt(withStoreyShown(plan, 'main'), built(0, 0), upper);
  assert.equal(shownStorey(home).id, upper, 'the built floor is shown');
  assert.equal(shownStorey(home).name, 'Upper floor', 'its facts are the home’s');
  assert.deepEqual(
    home.rooms.map(r => r.id),
    ['b1', 'b2'],
  );
  assert.equal(home.furniture.length, 1);
  assert.deepEqual(home.source, {build: 'b-1', round: 0, shift: [1, 2]}, 'its source is the home’s');
  assert.equal(home.name, 'Our house');
  assert.deepEqual(home.scenes, groundBefore.scenes);
  const ground = withStoreyShown(home, 'main');
  assert.deepEqual(ground.rooms, groundBefore.rooms, 'the ground floor is untouched');
  assert.deepEqual(storeyRooms(home, 'main'), groundBefore.rooms);
});

test('a floor built again replaces what it had: nothing of the floor before is left on it', () => {
  const {plan, upper} = house();
  plan.rooms = [room('old', 0, 0, 2, 2)];
  plan.docArea = 40;
  plan.scaleBy = 'floor';
  const home = withFloorBuilt(plan, built(0, 0), upper);
  assert.deepEqual(
    home.rooms.map(r => r.id),
    ['b1', 'b2'],
  );
  assert.equal(home.docArea, undefined);
  assert.equal(home.scaleBy, undefined);
});

test('the build’s floor is lined up over the floor next to it: the same outline right on it', () => {
  const {plan} = house();
  const ground = withStoreyShown(plan, 'main');
  assert.deepEqual(alignOver(built(37.5, -12), ground), {shift: [-37.5, 12], turn: 0});
});

test('a smaller floor is lined up by the side that leaves it most over the floor under it', () => {
  // a ground floor of a house with an annexe: 10 × 8 and a 4 × 3 wing to the east
  const ground = migrate({...emptyPlan(), rooms: [room('g1', 0, 0, 10, 8), room('g2', 10.1, 0, 14, 3)]});
  // the upper floor is the main house only: 10 × 8
  const place = alignOver(built(50, 50), ground);
  assert.deepEqual(
    place,
    {shift: [-50, -50], turn: 0},
    'over the main house, not in the middle of the whole',
  );
});

test('a staircase on both floors lines them up when the outlines still overlap nearly as much', () => {
  const ground = migrate({...emptyPlan(), rooms: [room('g1', 0, 0, 10, 8)]});
  ground.furniture = [stairs('st', 2, 4)];
  const upper = migrate({...emptyPlan(), rooms: [room('u1', 20, 20, 29.6, 28)]});
  upper.furniture = [stairs('st2', 21.8, 24)];
  assert.deepEqual(alignOver(upper, ground), {shift: [-19.8, -20], turn: 0});
  // a staircase drawn cut short on one floor: its middle would push the floor 0.3 m past the walls under it
  upper.furniture = [stairs('st2', 22.3, 24.3)];
  assert.deepEqual(
    alignOver(upper, ground),
    {shift: [-20, -20], turn: 0},
    'the stairs choose only between the sides lined up one way and the other',
  );
  const far = migrate({...emptyPlan(), rooms: [room('u1', 20, 20, 30, 28)]});
  far.furniture = [stairs('st3', 28, 21)];
  assert.deepEqual(
    alignOver(far, ground),
    {shift: [-20, -20], turn: 0},
    'stairs that would push it off the floor under it are not',
  );
});

test('a floor with no staircase read is moved so the staircase from below comes up inside its hall', () => {
  const ground = migrate({...emptyPlan(), rooms: [room('g1', 0, 0, 10, 8)]});
  ground.furniture = [stairs('st', 4, 4)];
  // the upper floor, 7 × 6, smaller than the ground floor: a bedroom, a narrow hall, a bedroom
  const upper = migrate({
    ...emptyPlan(),
    rooms: [
      room('Bedroom', 20, 20, 22.9, 26),
      room('Hallway', 23, 20, 24.4, 26),
      room('Study', 24.5, 20, 27, 26),
    ],
  });
  // lined up by the middle, the stairwell would cut the wall between the bedroom and the hall
  assert.deepEqual(alignOver(upper, ground), {shift: [-19.7, -19], turn: 0});
  // no hall on the floor: lined up by its outline as before
  upper.rooms[1].name = 'Bedroom';
  assert.deepEqual(alignOver(upper, ground), {shift: [-18.5, -19], turn: 0});
});

test('a floor drawn turned a quarter is turned back over the floor under it; a square one is never turned', () => {
  const ground = migrate({...emptyPlan(), rooms: [room('g1', 0, 0, 12, 6)]});
  // the same floor drawn standing up: 6 wide, 12 deep
  const upright = migrate({...emptyPlan(), rooms: [room('u1', 30, 30, 36, 42)]});
  const place = alignOver(upright, ground);
  assert.equal(Math.abs(place.turn), Math.PI / 2);
  const shown = fromBuild(upright, place);
  const xs = shown.rooms[0].polygon.map(p => p[0]);
  const ys = shown.rooms[0].polygon.map(p => p[1]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [0, 12, 0, 6]);
  const square = migrate({...emptyPlan(), rooms: [room('s1', 0, 0, 8, 8)]});
  const squareUpper = migrate({...emptyPlan(), rooms: [room('s2', 40, 40, 48, 48)]});
  assert.equal(alignOver(squareUpper, square).turn, 0, 'as drawn when a turn is no better');
});

test('what the build sends comes in placed, and goes back to where the build put it', () => {
  const place = {shift: [-37.5, 12] as [number, number], turn: 0};
  const plan = built(37.5, -12);
  const shown = fromBuild(plan, place);
  assert.deepEqual(shown.rooms[0].polygon[0], [0, 0]);
  assert.deepEqual([shown.furniture[0].x, shown.furniture[0].y], [2, 3]);
  assert.deepEqual(shown.sensors[0].at, [1, 0]);
  assert.deepEqual(shown.view?.t, [5, 0, -4]);
  assert.deepEqual(plan.rooms[0].polygon[0], [37.5, -12], 'the build’s plan itself is left as it came');
  const sent = toBuild({...shown, storey: {id: 's1', name: 'Upper', level: 1}, storeys: []}, place);
  assert.deepEqual(sent.rooms, plan.rooms);
  assert.deepEqual(sent.furniture, plan.furniture);
  assert.deepEqual(sent.view, plan.view);
  assert.equal(sent.storey, undefined, 'the build is told one floor');
  assert.equal(sent.storeys, undefined);
});

test('a floor turned and moved goes back exactly: rooms, furniture and its turn, readings, the view', () => {
  const place = {shift: [4, -3] as [number, number], turn: Math.PI / 2};
  const plan = built(2, 1);
  const shown = fromBuild(plan, place);
  assert.deepEqual(shown.rooms[0].polygon[0], [3, -1], '(2, 1) turned a quarter is (−1, 2), then moved');
  assert.equal(shown.furniture[0].rot, 90);
  assert.equal(shown.view?.theta, +(0.5 + Math.PI / 2).toFixed(4));
  const sent = toBuild(shown, place);
  const near = (a: number[], b: number[]): void =>
    a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-3, `${a} ≈ ${b}`));
  sent.rooms.forEach((r, i) => r.polygon.forEach((p, j) => near(p, plan.rooms[i].polygon[j])));
  near([sent.furniture[0].x, sent.furniture[0].y], [plan.furniture[0].x, plan.furniture[0].y]);
  assert.equal(sent.furniture[0].rot % 360, 0);
  near(sent.sensors[0].at!, plan.sensors[0].at!);
  near(sent.view!.t, plan.view!.t);
});

test('a home of one floor goes and comes as it is', () => {
  const plan = built(3, 4);
  assert.equal(fromBuild(plan, placeOf(undefined)), plan);
  assert.deepEqual(toBuild(plan, placeOf({build: 'b', round: 0})), plan);
  const pin = {x: 1, y: 2, text: 'here'};
  assert.equal(placedSpot(pin, placeOf(undefined)), pin);
});

test('a pin is placed with its camera, and back', () => {
  const pin = {
    x: 1,
    y: 2,
    text: 'here',
    camera: {t: [1, 0, -2] as [number, number, number], theta: 0, phi: 1, fit: [4, 3] as [number, number]},
  };
  const place = {shift: [10, -5] as [number, number], turn: 0};
  const shown = placedSpot(pin, place);
  assert.deepEqual([shown.x, shown.y], [11, -3]);
  assert.deepEqual(shown.camera?.t, [11, 0, 3]);
  assert.deepEqual(placedSpot(shown, backPlace(place)), pin);
});

test('the editor moving or turning a built floor adds to where it stands, so it still goes back exactly', () => {
  const place = {shift: [4, -3] as [number, number], turn: Math.PI / 2};
  const plan = built(2, 1);
  // "Rotate plan" a quarter back round (5, 5), then "Move this floor" by (1, 2)
  const turned = placeAfter(place, {turn: -Math.PI / 2, pivot: [5, 5]});
  const after = placeAfter(turned, {move: [1, 2]});
  const corner = (p: Plan): number[] => p.rooms[0].polygon[0];
  const viaPlace = corner(fromBuild(plan, after));
  // the same by hand: place, turn round the pivot, move
  const [x, y] = corner(fromBuild(plan, place));
  const byHand = [5 + (y - 5) + 1, 5 - (x - 5) + 2];
  viaPlace.forEach((value, i) => assert.ok(Math.abs(value - byHand[i]) < 1e-3, `${viaPlace} ≈ ${byHand}`));
});

test('a staircase read on an upper floor’s plan goes down to the floor it rises from, or is the one there already', () => {
  const {plan, upper} = house();
  const withStairs = (p: Plan, id: string, x: number): Plan => ({
    ...p,
    furniture: [...p.furniture, stairs(id, x, 4)],
  });
  // the ground floor has none: the staircase read upstairs goes down to it, rising to the upper floor
  const moved = stairsToFloorBelow(withStairs(plan, 'up1', 3), upper);
  assert.equal(moved.furniture.filter(item => item.model === 'stairs').length, 0);
  const ground = storeyAsPlan(moved, 'main');
  assert.deepEqual(
    ground.furniture.map(item => [item.id, item.h]),
    [['up1', 2.82]],
  );
  // the ground floor has it there already: the one read upstairs is the same staircase, dropped
  const groundWith = withStoreyShown(withStairs(withStoreyShown(plan, 'main'), 'g1', 3.2), upper);
  const dropped = stairsToFloorBelow(withStairs(groundWith, 'up2', 3), upper);
  assert.equal(dropped.furniture.filter(item => item.model === 'stairs').length, 0);
  assert.deepEqual(
    storeyAsPlan(dropped, 'main').furniture.map(item => item.id),
    ['g1'],
  );
});

test('on the top floor a staircase read away from the one below is that one read another way: dropped, not through the roof', () => {
  const {plan, upper} = house();
  const withStairs = (p: Plan, id: string, x: number): Plan => ({
    ...p,
    furniture: [...p.furniture, stairs(id, x, 4)],
  });
  const groundWith = withStoreyShown(withStairs(withStoreyShown(plan, 'main'), 'g1', 1), upper);
  const settled = stairsToFloorBelow(withStairs(groundWith, 'up1', 8), upper);
  assert.equal(settled.furniture.filter(item => item.model === 'stairs').length, 0);
  assert.deepEqual(
    storeyAsPlan(settled, 'main').furniture.map(item => item.id),
    ['g1'],
  );
});

test('a staircase over two rooms (a hall and the cupboard under it) is in no wall; one out past the rooms is', () => {
  const plan = migrate({
    ...emptyPlan(),
    rooms: [room('hall', 0, 0, 3, 2), room('cupboard', 0, 2, 3, 3)],
    furniture: [stairs('st', 0.6, 1.5)],
  });
  assert.equal(furnitureConflicts(plan).get('st'), undefined);
  plan.furniture[0].y = 2;
  assert.match(furnitureConflicts(plan).get('st') ?? '', /wall/);
});

test('the whole home at once: the floor under the top one drawn whole, stacked under it or on the ground beside it; else a quiet block', () => {
  const {plan} = house();
  const ground = withStoreyShown(plan, 'main');
  ground.furniture.push(stairs('st', 2, 4), {
    id: 'sofa',
    model: 'sofa',
    x: 7,
    y: 4,
    w: 2,
    d: 0.9,
    h: 0.8,
    rot: 0,
  } as FurnitureItem);
  const upper = withStoreyShown(
    {
      ...ground,
      storeys: ground.storeys?.map(floor =>
        floor.level === 1 ? {...floor, rooms: [room('u1', 0, 0, 10, 8)]} : floor,
      ),
    },
    plan.storey!.id,
  );
  const [quiet] = lowerStoreys(upper);
  assert.equal(quiet.whole, undefined);
  const [whole] = lowerStoreys(upper, 'stacked');
  // stacked as the home is built: right under the top floor, at its own height
  assert.ok(quiet.y < 0);
  assert.equal(whole.y, quiet.y);
  assert.equal(whole.whole?.apart, undefined);
  // side by side: on the ground beside the top floor, its name before it
  const [apart] = lowerStoreys(upper, 'apart');
  assert.equal(apart.y, 0);
  assert.equal(apart.whole?.apart?.dx, -(10 + WHOLE_HOME_GAP_METRES));
  assert.equal(apart.whole?.apart?.label.x, 5 - (10 + WHOLE_HOME_GAP_METRES));
  assert.ok((apart.whole?.apart?.label.y ?? 0) < 0, 'its name before the home, on the ground');
  assert.deepEqual(
    whole.whole?.rooms.map(each => each.id),
    ['g1', 'g2'],
  );
  // the staircase is drawn as a staircase, the rest as the floor's furniture
  assert.deepEqual(
    whole.whole?.items.map(item => item.id),
    ['sofa'],
  );
  assert.deepEqual(
    whole.stairs.map(item => item.id),
    ['st'],
  );
});

// ---------- a sheet of several floors ----------

const byLabel = (level: number, label: string): {name: string} => ({name: label || `Level ${level}`});

test('a sheet of two floors makes a home of one floor a home of two, each floor named and bound to its build', () => {
  const home = withSheetFloors(
    emptyPlan(),
    [
      {id: 'home-a-f1', label: 'Ground Floor'},
      {id: 'home-a-f2', label: 'First Floor'},
    ],
    byLabel,
  );
  const floors = storeysOf(home)
    .map(floor => ({name: floor.name, level: floor.level}))
    .sort((one, other) => one.level - other.level);
  assert.deepEqual(floors, [
    {name: 'Ground Floor', level: 0},
    {name: 'First Floor', level: 1},
  ]);
  assert.equal(floorOfBuild(home, 'home-a-f1'), shownStorey(home).id);
  const upper = storeysOf(home).find(floor => floor.level === 1)!;
  assert.equal(floorOfBuild(home, 'home-a-f2'), upper.id);
  assert.equal(floorSource(home, upper.id)?.build, 'home-a-f2');
  // done once: the same builds again change nothing
  assert.equal(
    withSheetFloors(
      home,
      [
        {id: 'home-a-f1', label: 'Ground Floor'},
        {id: 'home-a-f2', label: ''},
      ],
      byLabel,
    ),
    home,
  );
});

test('a Danish basement (kælder) the sheet starts with goes below the ground', () => {
  const home = withSheetFloors(
    emptyPlan(),
    [
      {id: 'da-f1', label: 'Kælder'},
      {id: 'da-f2', label: 'Stueetage'},
    ],
    (level, label) => ({name: label}),
  );
  const levels = storeysOf(home)
    .map(floor => [floor.name, floor.level])
    .sort((one, other) => Number(one[1]) - Number(other[1]));
  assert.deepEqual(levels, [
    ['Kælder', -1],
    ['Stueetage', 0],
  ]);
});

test('a basement the sheet starts with goes below the ground; floors the home has already are those floors', () => {
  const twoFloors = addStorey(emptyPlan(), {name: 'Upstairs', level: 1, haFloor: 'up'}).plan;
  const home = withSheetFloors(
    twoFloors,
    [
      {id: 'b-f1', label: 'Basement'},
      {id: 'b-f2', label: 'Ground Floor'},
      {id: 'b-f3', label: 'First Floor'},
    ],
    (level, label) => (level === 1 ? {name: 'Upstairs', haFloor: 'up'} : {name: label}),
  );
  const floors = storeysOf(home)
    .map(floor => ({name: floor.name, level: floor.level, haFloor: floor.haFloor}))
    .sort((one, other) => one.level - other.level);
  assert.deepEqual(floors, [
    {name: 'Basement', level: -1, haFloor: undefined},
    {name: 'Ground Floor', level: 0, haFloor: undefined},
    {name: 'Upstairs', level: 1, haFloor: 'up'},
  ]);
  assert.equal(storeysOf(home).length, 3);
  assert.equal(floorOfBuild(home, 'b-f3'), storeysOf(twoFloors).find(floor => floor.level === 1)!.id);
});

test('the AI build gets metric dimensions without a display preference', () => {
  const saved = {...built(0, 0), units: 'ft'};
  const floor = toBuild(migrate(saved), placeOf({build: 'b', round: 0}));
  assert.equal('units' in floor, false);
  assert.deepEqual(floor.rooms, saved.rooms);
});
