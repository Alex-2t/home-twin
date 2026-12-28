// An outdoor room's own roof (core/roof-canopy.ts): where it stands beside the house's roof or a wall, its posts, and what the
// house's roof gives way of.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFromPolygon, init} from '@matthewjacobson/str8';
import {HOMES} from '../../demo/homes.ts';
import {migrate, splitRoom} from './plan.ts';
import {outdoorPartAt, outdoorParts, roofShapes} from './roof.ts';
import {canopyPitch, canopyTurned} from './roof-canopy.ts';
import {firstSkeleton, signedArea, type RoofPoint, type RoofShape, type SkeletonOf} from './roof-shape.ts';
import {storeysOf, withStoreyShown} from './storeys.ts';
import type {OwnRoof, Plan, PlanInput, Point, Room, RoofPlan} from './types.ts';

await init();

const skeletonOf: SkeletonOf = outlines => firstSkeleton(outlines, rings => buildFromPolygon(rings));

const RAIL = 1.1;
const CEILING = 2.6;
/** The room to stand under the roof's low side. */
const HEADROOM = 2.1;

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const HOUSE: Room = {id: 'house', name: 'Living', polygon: rect(0, 0, 10, 8)};
/** A balcony along the long wall, 2 m deep, with a railing on its three open sides. */
const BALCONY: Room = {
  id: 'balcony',
  name: 'Balcony',
  polygon: rect(3, -2, 7, 0),
  rail: [RAIL, RAIL, null, RAIL],
};

const planOf = (rooms: Room[]): Plan => migrate({rooms, openings: [], furniture: []});

/** The home's roof with this one over the outdoor room: the house's shape, and the room's own. */
function shapesOf(
  plan: Plan,
  room: string,
  own: OwnRoof,
  roof: RoofPlan = {form: 'gable'},
): {house: RoofShape[]; canopy: RoofShape} {
  const key = `${storeysOf(plan).find(({id}) => room.startsWith(`${id}/`))?.id ?? storeysOf(plan)[0].id}/${room.split('/').at(-1)}`;
  const shapes = roofShapes(plan, {...roof, own: {[key]: own}}, skeletonOf);
  const canopies = shapes.filter(shape => shape.canopy);
  assert.equal(canopies.length, 1);
  return {house: shapes.filter(shape => !shape.canopy), canopy: canopies[0]};
}
const heights = (points: RoofPoint[]): number[] => points.map(([, , height]) => height);
const isOver = ([x, y]: RoofPoint, [[x0, y0], , [x1, y1]]: Point[]): boolean =>
  x > x0 + 0.1 && x < x1 - 0.1 && y > y0 + 0.1 && y < y1 - 0.3;

test('a balcony’s own roof goes on from the house’s, down away from it, on posts at its open corners', () => {
  const {house, canopy} = shapesOf(planOf([HOUSE, BALCONY]), 'balcony', {form: 'shed'});
  const [plane] = canopy.planes;
  assert.deepEqual(plane.up.map(Math.round), [0, 1]);
  assert.ok(Math.max(...heights(plane.points)) <= CEILING + 0.05, 'no higher than the house’s wall');
  const posts = canopy.canopy?.posts ?? [];
  // two corners, and one between them: more than 3.6 m apart
  assert.equal(posts.length, 3);
  for (const {at, from, to} of posts) {
    assert.ok(at[1] < -1.9, 'none at the house’s wall');
    assert.equal(from, 0);
    assert.ok(to >= HEADROOM, 'room to stand under it');
  }
  // the house's eaves, their boards and gutters, end at the balcony
  for (const shape of house) {
    for (const {a, b} of [...shape.eaves, ...shape.rakes])
      assert.ok(!isOver([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0], BALCONY.polygon));
    for (const {points} of shape.planes) assert.ok(!points.some(point => isOver(point, BALCONY.polygon)));
  }
});

test('a steep one keeps the room to stand under it and rises over the eaves to the house’s slope', () => {
  const {house, canopy} = shapesOf(planOf([HOUSE, BALCONY]), 'balcony', {form: 'shed', pitch: 25});
  const [plane] = canopy.planes;
  const top = plane.points.reduce((highest, point) => (point[2] > highest[2] ? point : highest));
  assert.ok(top[1] > 0.3, 'over the house');
  const slope = Math.tan((35 * Math.PI) / 180);
  assert.ok(Math.abs(top[2] - (CEILING + 0.02 + (top[1] + 0.2) * slope)) < 0.02, 'to the very slope');
  for (const {to} of canopy.canopy?.posts ?? []) assert.ok(to >= HEADROOM);
  // closed at both ends over the house's eaves
  assert.equal(canopy.walls.length, 2);
  assert.ok(house.length);
});

test('a patio with walls up to the ceiling: its roof stands on them, with no posts', () => {
  const patio: Room = {id: 'patio', name: 'Patio', polygon: rect(3, -3, 7, 0)};
  const {canopy} = shapesOf(planOf([HOUSE, patio]), 'patio', {form: 'shed'});
  assert.equal(canopy.canopy?.posts.length, 0);
  // the walls' outer faces are 20 cm out: over them the roof is no lower than their tops
  for (const [, y, height] of canopy.planes[0].points)
    if (y < -3) assert.ok(height > CEILING - 0.3 * Math.tan((12 * Math.PI) / 180) - 0.01);
  assert.ok(canopy.walls.length >= 2, 'closed over the side walls');
});

test('a porch under an upper floor’s wall rises to that wall from the top of its own floor', () => {
  const porch: Room = {
    id: 'porch',
    name: 'Porch',
    polygon: rect(0, -2.5, 10, 0),
    rail: [RAIL, RAIL, null, RAIL],
  };
  const plan = migrate({
    rooms: [HOUSE],
    openings: [],
    furniture: [],
    storey: {id: 'up', name: 'Upper', level: 1},
    storeys: [
      {id: 'gr', name: 'Ground', level: 0, rooms: [HOUSE, porch], openings: [], furniture: [], lights: []},
    ],
  } as unknown as PlanInput);
  const {canopy} = shapesOf(plan, 'gr/porch', {form: 'shed'});
  const ground = -(CEILING + 0.22);
  const posts = canopy.canopy?.posts ?? [];
  assert.equal(posts.length, 4);
  for (const {from, to} of posts) {
    assert.ok(Math.abs(from - ground) < 0.001);
    assert.ok(to - from > CEILING - 0.05);
  }
  assert.ok(Math.max(...heights(canopy.planes[0].points)) - ground > CEILING + 0.3);
});

test('a flat one is level; a slope beside a flat house is covered with metal', () => {
  const plan = planOf([HOUSE, BALCONY]);
  const flat = shapesOf(plan, 'balcony', {form: 'flat'}, {form: 'flat', deck: 'gravel'}).canopy;
  assert.equal(new Set(heights(flat.planes[0].points)).size, 1);
  assert.deepEqual(flat.canopy?.look, {form: 'flat', deck: 'gravel'});
  assert.equal(
    shapesOf(plan, 'balcony', {form: 'shed'}, {form: 'flat'}).canopy.canopy?.look.covering,
    'metal',
  );
  const tiles = shapesOf(plan, 'balcony', {form: 'shed'}, {form: 'hip', covering: 'slate'}).canopy;
  assert.equal(tiles.canopy?.look.covering, 'slate');
});

test('turned by quarters it falls to each side in turn, and comes back', () => {
  const plan = planOf([HOUSE, BALCONY]);
  const key = `${storeysOf(plan)[0].id}/balcony`;
  let own: OwnRoof = {form: 'shed'};
  const ways: string[] = [];
  for (let turn = 0; turn < 5; turn++) {
    const roof: RoofPlan = {form: 'gable', own: {[key]: own}};
    const [part] = outdoorParts(plan, roof);
    assert.equal(part.covered, false);
    assert.ok(canopyPitch(part.place, own) >= 3);
    const canopy = roofShapes(plan, roof, skeletonOf).find(shape => shape.canopy);
    ways.push(canopy!.planes[0].up.map(value => Math.round(value) + 0).join());
    own = {...own, low: canopyTurned(part.place, own)};
  }
  assert.deepEqual(ways, ['0,1', '1,0', '0,-1', '-1,0', '0,1']);
});

test('a spot of the 3D is the balcony’s where it is its floor, its railing, its roof or the wall over it', () => {
  const kitchen: Room = {id: 'kitchen', name: 'Kitchen', polygon: BALCONY.polygon};
  const upstairs = {...HOUSE, id: 'bedroom', name: 'Bedroom'};
  const plan = migrate({
    storey: {id: 'up', name: 'Upper', level: 1},
    rooms: [upstairs, BALCONY],
    openings: [],
    furniture: [],
    storeys: [{...planOf([HOUSE, kitchen]), id: 'down', name: 'Ground', level: 0}],
  });
  const parts = outdoorParts(plan, {form: 'gable'});
  const roomAt = (point: Point, height: number): string | undefined =>
    outdoorPartAt(parts, point, height)?.room.id;
  assert.equal(roomAt([5, -1], 0), 'balcony', 'its floor');
  assert.equal(roomAt([5, -2.15], 0.6), 'balcony', 'its railing, outside its outline');
  assert.equal(roomAt([5, -2.4], CEILING), 'balcony', 'the eaves of its roof');
  assert.equal(roomAt([5, 0.05], 2), undefined, 'inside the bedroom');
  assert.equal(roomAt([5, -2.15], -1.5), undefined, 'the kitchen’s wall under it');
  assert.equal(roomAt([8.5, -0.1], 1), undefined, 'the house’s wall away from it');
  assert.equal(roomAt([5, 4], 5), undefined, 'the house’s roof');
});

test('every outdoor room of the typical homes can have a roof of its own, in both forms, beside any roof', async () => {
  let count = 0;
  for (const home of HOMES) {
    const {DEMO}: {DEMO: PlanInput} = await home.load();
    const plan = migrate(structuredClone(DEMO));
    const floors = storeysOf(plan);
    const top = floors.reduce((highest, floor) => (floor.level > highest.level ? floor : highest), floors[0]);
    const shown = withStoreyShown(plan, top.id);
    for (const form of ['gable', 'hip', 'shed', 'flat'] as const) {
      const bare = roofShapes(shown, {form}, skeletonOf).length;
      for (const {key} of outdoorParts(shown, {form})) {
        for (const own of [{form: 'shed'}, {form: 'shed', pitch: 30}, {form: 'flat'}] as OwnRoof[]) {
          const shapes = roofShapes(shown, {form, own: {[key]: own}}, skeletonOf);
          const canopy = shapes.at(-1);
          assert.ok(canopy?.canopy, `${home.id}, ${key}, ${form}: built`);
          assert.ok(shapes.length >= Math.min(bare, 1) + 1, `${home.id}: the house keeps its roof`);
          for (const {planes} of shapes) {
            assert.ok(planes.length);
            for (const {points} of planes) assert.ok(points.flat().every(Number.isFinite));
          }
          const outline = canopy.planes[0].points.map(([x, y]): Point => [x, y]);
          assert.ok(Math.abs(signedArea(outline)) > 1);
          count++;
        }
      }
    }
  }
  assert.ok(count >= 24, `outdoor rooms tried: ${count}`);
});

test('a flat or shed canopy ends at the open split across a terrace', () => {
  const terrace: Room = {...BALCONY, polygon: rect(0, -3, 10, 0)};
  const plan = planOf([HOUSE, terrace]);
  const split = splitRoom(plan, plan.rooms[1], [5, -3], [5, 0], {open: true, stay: [2, -1]});
  assert.ok(split);
  const [covered] = split;
  // A missing wall can be marked on both sides of the split or just the other one.
  for (const both of [true, false]) {
    if (!both) delete covered.wt;
    for (const form of ['flat', 'shed'] as const) {
      const {canopy} = shapesOf(plan, covered.id, {form});
      const xs = canopy.planes[0].points.map(([x]) => x);
      assert.equal(Math.max(...xs), 5);
      assert.ok(Math.min(...xs) < 0, 'the outside edge keeps its eaves');
      assert.ok(canopy.canopy?.posts.some(({at: [x]}) => x > 4.8 && x < 5));
      assert.ok(canopy.walls.every(wall => !wall.every(([x]) => x >= 5)));
    }
  }
});

test('both halves of a diagonal open split keep their roofs on their side as the house turns', () => {
  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const turn = ([x, y]: Point): Point => [
      Math.round(x * Math.cos(angle) - y * Math.sin(angle)),
      Math.round(x * Math.sin(angle) + y * Math.cos(angle)),
    ];
    const house = {...HOUSE, polygon: HOUSE.polygon.map(turn)};
    const terrace = {...BALCONY, polygon: rect(0, -3, 10, 0).map(turn)};
    const plan = planOf([house, terrace]);
    const from = turn([4, -3]);
    const to = turn([6, 0]);
    const halves = splitRoom(plan, plan.rooms[1], from, to, {open: true});
    assert.ok(halves);
    const side = ([x, y]: Point | RoofPoint): number =>
      (x - from[0]) * (to[1] - from[1]) - (y - from[1]) * (to[0] - from[0]);
    for (const room of halves) {
      const sign = Math.sign(room.polygon.reduce((sum, point) => sum + side(point), 0));
      for (const own of [{form: 'flat'}, {form: 'shed'}, {form: 'shed', low: turn([5, -1])}] as const) {
        const {canopy} = shapesOf(plan, room.id, own);
        const points = canopy.planes.flatMap(plane => plane.points);
        assert.ok(points.every(point => sign * side(point) >= -1e-6));
        assert.ok(points.filter(point => Math.abs(side(point)) < 1e-6).length >= 2);
        assert.ok(canopy.canopy?.posts.every(({at}) => sign * side(at) > 0));
      }
    }
  }
});
