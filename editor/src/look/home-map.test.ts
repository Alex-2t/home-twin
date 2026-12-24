// The plan beside the view from inside: every floor of every typical home fits its square, and a spot of the plan goes to the
// map and back; what is drawn is the floor's own rooms, and none of a plan's text gets into the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOMES} from '../../demo/homes.ts';
import {migrate} from '../core/plan.ts';
import {planWalls} from '../core/plan-scene.ts';
import {storeysOf, withStoreyShown} from '../core/storeys.ts';
import {floorOnMap, mapPath, mapSquare, pointOnMap, shareOnMap} from './home-map.ts';
import type {MapSquare, MappedFloor} from './home-map.ts';
import type {Outline, Plan, Room} from '../core/types.ts';

function mappedFloor(plan: Plan): MappedFloor {
  const {g, ops} = planWalls(plan);
  return {walls: g, rooms: plan.rooms, items: plan.furniture, openings: ops, below: null};
}

function squareOf(floor: MappedFloor): MapSquare {
  const square = mapSquare(floor.walls);
  assert.ok(square);
  return square;
}

for (const home of HOMES)
  test(`${home.id}: each floor fits its map, and a spot of it is found again`, async () => {
    const {DEMO} = await home.load();
    const whole = migrate(structuredClone(DEMO));
    for (const storey of storeysOf(whole)) {
      const plan = withStoreyShown(whole, storey.id);
      const floor = mappedFloor(plan);
      const square = squareOf(floor);
      for (const corner of plan.rooms.flatMap(room => room.polygon)) {
        const [across, down] = shareOnMap(square, corner);
        assert.ok(across > 0 && across < 1 && down > 0 && down < 1, `${storey.name}: ${corner}`);
        const [x, y] = pointOnMap(square, across, down);
        assert.ok(Math.hypot(x - corner[0], y - corner[1]) < 1e-9);
      }
      const drawn = floorOnMap(floor, square);
      const shapes = drawn.match(/class="map-(room|solid)"/g) ?? [];
      assert.equal(shapes.length, plan.rooms.length);
      assert.ok(!drawn.includes('NaN'));
    }
  });

test('where the wall between two rooms open to each other was, the map shows the floor of one of them', () => {
  const box = (x0: number, x1: number): Outline => [
    [x0, 0],
    [x1, 0],
    [x1, 3],
    [x0, 3],
  ];
  const kitchen: Room = {id: 'kitchen', name: 'Kitchen', polygon: box(0, 3), wt: [null, 0, null, null]};
  const living: Room = {id: 'living', name: 'Living room', polygon: box(3.1, 7)};
  const plan = migrate({
    version: 1,
    units: 'm',
    rooms: [kitchen, living],
    openings: [],
    furniture: [],
    lights: [],
  });
  const floor = mappedFloor(plan);
  const drawn = floorOnMap(floor, squareOf(floor));
  assert.match(drawn, /data-at="0" d="M[^Z]+ZM[^Z]*L3\.10 [^Z]+Z"/);
  assert.match(drawn, /data-at="1" d="M[^Z]+Z"/);
});

test('up on the plan is up on the map, and right is right', () => {
  const square: MapSquare = {left: 0, top: 10, side: 10};
  assert.deepEqual(shareOnMap(square, [2, 9]), [0.2, 0.1]);
  assert.equal(
    mapPath([
      [
        [0, 0],
        [1, 0],
        [1, 2],
      ],
    ]),
    'M0.00 0.00L1.00 0.00L1.00 -2.00Z',
  );
});

test('no floor, no map', () => {
  assert.equal(mapSquare({footprint: []}), null);
});

test('the names and ids of a plan are not put into the drawing', async () => {
  const {DEMO} = await HOMES[0].load();
  const floor = mappedFloor(migrate(structuredClone(DEMO)));
  const named = floor.rooms.map(room => ({...room, id: '"><img src=x>', name: '<b>'}));
  const drawn = floorOnMap({...floor, rooms: named}, squareOf(floor));
  assert.ok(!drawn.includes('<img') && !drawn.includes('<b>'));
});
