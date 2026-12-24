// Walking inside the homes (the view from inside, "Step inside"), in every typical home and on each of its floors
// (demo/homes.ts): every room has a place to stand in, one gets from room to room through the doorways and never through a
// wall, and each staircase begins and ends on the free floor of the two floors it joins — checked against the plan's own
// shapes, not the grid the way is found on.
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOMES} from '../../demo/homes.ts';
import {isStairs} from './catalog.ts';
import {CELL_M} from './floor-grid.ts';
import {pointIn, wallsAt} from './geometry.ts';
import {outline} from './layout.ts';
import {migrate} from './plan.ts';
import {planWalls} from './plan-scene.ts';
import {stairClimb} from './stairs.ts';
import {storeyBelow, storeyFurniture, storeysOf, withStoreyShown} from './storeys.ts';
import {
  BLOCKED,
  FREE,
  clearestLook,
  seesFar,
  sightOutline,
  standingNear,
  standingPlace,
  stepOnFloor,
  walkMap,
  wayTo,
} from './walk-map.ts';
import type {WalkMap} from './walk-map.ts';
import type {FurnitureItem, MultiPolygon, Plan, Point} from './types.ts';

const SAMPLE_METRES = 0.03;
// the height of the walls one must not walk through: over the sills and the railings
const WAIST_METRES = 1.2;
// from this close to a staircase's end the floor is walked on to it
const FOOT_NEAR_METRES = 0.35;
// one frame's step by the keys, and how many of them
const STEP_METRES = 0.04;
const WANDER_STEPS = 4000;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

interface Floor {
  name: string;
  plan: Plan;
  map: WalkMap;
  walls: MultiPolygon;
  stairsBelow: FurnitureItem[];
}

function floorsOf(home: Plan): Floor[] {
  return storeysOf(home).map(storey => {
    const plan = withStoreyShown(home, storey.id);
    const under = storeyBelow(home, storey.id);
    const stairsBelow = under ? storeyFurniture(home, under.id).filter(isStairs) : [];
    const {g, ops} = planWalls(plan);
    const map = walkMap(
      {
        rooms: plan.rooms,
        furniture: plan.furniture,
        lights: plan.lights,
        openings: ops,
        wells: stairsBelow.map(item => outline(item).pts),
      },
      g,
    );
    assert.ok(map, `${storey.name}: there is a floor to walk on`);
    return {name: storey.name, plan, map, walls: wallsAt(g, WAIST_METRES), stairsBelow};
  });
}

function samples(way: Point[]): Point[] {
  const points: Point[] = [];
  for (let i = 1; i < way.length; i++) {
    const [ax, ay] = way[i - 1];
    const [bx, by] = way[i];
    const count = Math.ceil(Math.hypot(bx - ax, by - ay) / SAMPLE_METRES) || 1;
    for (let k = 0; k <= count; k++)
      points.push([ax + ((bx - ax) * k) / count, ay + ((by - ay) * k) / count]);
  }
  return points;
}

const inWalls = (p: Point, walls: MultiPolygon): boolean =>
  walls.some(([ring, ...holes]) => pointIn(p, ring) && !holes.some(hole => pointIn(p, hole)));

for (const home of HOMES)
  test(`walking inside: ${home.id}`, async () => {
    const {DEMO} = await home.load();
    for (const {name, plan, map, walls, stairsBelow} of floorsOf(migrate(structuredClone(DEMO)))) {
      const rooms = plan.rooms.filter(room => !room.solid);
      const places = rooms.map(room => {
        const place = standingPlace(map, room.polygon, [0, 1]);
        assert.ok(place, `${name}, ${room.name}: a place to stand`);
        assert.ok(pointIn(place.p, room.polygon), `${name}, ${room.name}: in the room`);
        assert.ok(!inWalls(place.p, walls), `${name}, ${room.name}: not in a wall`);
        // put down by the little man at its corner, one stands in it too
        const near = standingNear(map, room.polygon, room.polygon[0], [0, 1]);
        assert.ok(near && pointIn(near.p, room.polygon) && !inWalls(near.p, walls), `${name}, ${room.name}`);
        return {room, place};
      });
      const start = places[0];
      const unreached: string[] = [];
      for (const {room, place} of places) {
        const way = wayTo(map, start.place.p, place.p);
        if (!way) unreached.push(room.name ?? room.id);
        else
          for (const p of samples(way))
            assert.ok(!inWalls(p, walls), `${name}, to ${room.name}: through a wall at ${p}`);
      }
      assert.deepEqual(unreached, [], `${name}: rooms there is no way to`);
      // its own staircases from their foot, those of the floor under it from their top
      const own = plan.furniture.filter(isStairs).map(item => stairClimb(item)[0].p);
      const fromBelow = stairsBelow.map(item => stairClimb(item).at(-1)!.p);
      for (const end of [...own, ...fromBelow]) {
        const way = wayTo(map, start.place.p, end);
        const reached = way?.at(-1);
        assert.ok(reached, `${name}: a way to the staircase`);
        const apart = Math.hypot(reached[0] - end[0], reached[1] - end[1]);
        assert.ok(apart < FOOT_NEAR_METRES, `${name}: ${apart.toFixed(2)} m short of the staircase`);
      }
      // wandering by the keys, bumping into everything
      let at = start.place.p;
      let heading = 0;
      for (let step = 0; step < WANDER_STEPS; step++) {
        const to = stepOnFloor(map, at, [Math.cos(heading) * STEP_METRES, Math.sin(heading) * STEP_METRES]);
        // something is in the way: another way, by an angle that comes to every direction in time
        if (to === at) heading += GOLDEN_ANGLE;
        at = to;
        assert.ok(!inWalls(at, walls), `${name}: stepped into a wall at ${at}`);
      }
    }
  });

// a room 4 × 3 m with a wardrobe along its left wall and a bed in the middle, and a door in its right wall to another room
const ROOMS: Plan = migrate({
  rooms: [
    {
      id: 'a',
      name: 'A',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ],
    },
    {
      id: 'b',
      name: 'B',
      polygon: [
        [4.1, 0],
        [7, 0],
        [7, 3],
        [4.1, 3],
      ],
    },
  ],
  openings: [{id: 'door', kind: 'door', a: [4.05, 1], b: [4.05, 1.9], bottom: 0, top: 2.1}],
  furniture: [
    {id: 'wardrobe', model: 'wardrobe', x: 0.3, y: 1.5, rot: 90, w: 3, d: 0.6, h: 2.2},
    {id: 'table', model: 'coffeeTable', x: 2.2, y: 1.5, rot: 0, w: 1, d: 0.6, h: 0.4},
  ],
});

test('a way goes through the door and round the table; one looks away from the wardrobe', () => {
  const [{map}] = floorsOf(ROOMS);
  const way = wayTo(map, [1.2, 1.5], [6, 0.5]);
  assert.ok(way);
  assert.ok(
    samples(way).some(([x, y]) => Math.abs(x - 4.05) < 0.05 && y > 1 && y < 1.9),
    'through the door',
  );
  const table = [
    [1.7, 1.2],
    [2.7, 1.2],
    [2.7, 1.8],
    [1.7, 1.8],
  ] as Point[];
  assert.ok(!samples(way).some(p => pointIn(p, table)), 'round the table');
  const ends = way.at(-1)!;
  assert.ok(Math.hypot(ends[0] - 6, ends[1] - 0.5) < 0.1, 'to the spot asked for');

  const {yaw} = clearestLook(map, [1.2, 1.5], Math.PI);
  assert.ok(Math.cos(yaw) > 0, 'not at the wardrobe before the nose');
  assert.ok(seesFar(map, [1.2, 1.5], Math.PI) < 0.8, 'which is this near');
});

test('a spot in a wall or outside is walked up to, not into', () => {
  const [{map, walls}] = floorsOf(ROOMS);
  for (const target of [
    [2, 3.05],
    [2, 3.6],
    [0.3, 1.5],
  ] as Point[]) {
    const end = wayTo(map, [1.2, 1.5], target)?.at(-1);
    assert.ok(end && !inWalls(end, walls) && pointIn(end, ROOMS.rooms[0].polygon), `${target}`);
  }
});

test('what one sees is drawn up to the walls, never through one, and no farther than asked', async () => {
  const reach = 5;
  const half = 0.6;
  for (const home of HOMES) {
    const {DEMO} = await home.load();
    for (const {name, plan, map, walls} of floorsOf(migrate(structuredClone(DEMO))))
      for (const room of plan.rooms.filter(({solid}) => !solid)) {
        const place = standingPlace(map, room.polygon, [1, 0]);
        if (!place) continue;
        const [from, ...ends] = sightOutline(map, place.p, {yaw: place.yaw, half, reach});
        assert.deepEqual(from, place.p);
        for (const end of ends) {
          const apart = Math.hypot(end[0] - from[0], end[1] - from[1]);
          assert.ok(apart <= reach + 1e-9);
          const crossed = samples([from, end]).some(point => inWalls(point, walls));
          assert.ok(!crossed, `${home.id}, ${name}, ${room.id}: seen through a wall`);
        }
      }
  }
});

test('along a wall one goes evenly: neither off it nor to a stop', () => {
  const cells = 80;
  const count = cells * cells;
  const ground = new Uint8Array(count).fill(FREE);
  // the wall: everything under y = 1
  ground.fill(BLOCKED, 0, cells * (1 / CELL_M));
  const map: WalkMap = {
    x0: 0,
    y0: 0,
    cols: cells,
    rows: cells,
    ground,
    free: ground.map(kind => (kind === FREE ? 1 : 0)),
    standable: ground.map(kind => (kind === FREE ? 1 : 0)),
    weight: new Float32Array(count).fill(1),
    room: new Int16Array(count),
    part: new Int32Array(count),
  };
  for (const degrees of [10, 25, 38, 45, 52, 65]) {
    const into = (-degrees * Math.PI) / 180;
    const move: Point = [Math.cos(into) * STEP_METRES, Math.sin(into) * STEP_METRES];
    let at: Point = [0.5, 1.01];
    // up to the wall first
    for (let i = 0; i < 5; i++) at = stepOnFloor(map, at, move);
    const [from] = at;
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const to = stepOnFloor(map, at, move);
      assert.ok(
        Math.abs(to[1] - at[1]) < 0.0015,
        `into it at ${degrees}°: ${to[1] - at[1]} m off it at a step`,
      );
      at = to;
    }
    const share = (at[0] - from) / (steps * move[0]);
    assert.ok(share > 0.97 && share < 1.03, `into it at ${degrees}°: ${share} of the way along`);
  }
});
