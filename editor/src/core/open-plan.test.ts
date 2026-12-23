import {test} from 'node:test';
import assert from 'node:assert/strict';
import {area, buildPlan2d, openingCoords, validate, wallsAt} from './geometry.ts';
import {
  closeOuterOpen,
  floorOutline,
  floorStrips,
  keepOpenPairs,
  openBorders,
  openPairs,
  openSpace,
  openSpans,
  putWall,
  removeWall,
  spaceOutline,
  walledSpans,
} from './open-plan.ts';
import {
  addOpening,
  holdOpenings,
  linkedEdges,
  mergeRooms,
  migrate,
  moveEdges,
  openingPlaces,
  snapshot,
  splitRoom,
  wallAt,
  wallInfo,
} from './plan.ts';
import {trimBoxes} from './trim.ts';
import {furnitureConflicts, snapToWall} from './layout.ts';
import type {EdgeRef, MultiPolygon, Outline, Plan, Point, Room} from './types.ts';

const rect = (x0: number, y0: number, x1: number, y1: number): Outline => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const planOf = (rooms: Record<string, Outline>, wall?: Plan['wall']): Plan =>
  migrate({rooms: Object.entries(rooms).map(([id, polygon]) => ({id, name: id, polygon})), wall});
const room = (plan: Plan, id: string): Room => plan.rooms.find(r => r.id === id)!;

const areaOf = (shape: MultiPolygon): number =>
  shape.reduce(
    (sum, rings) =>
      sum +
      rings.reduce(
        (total, ring, k) => total + (k ? -1 : 1) * Math.abs(area(ring.slice(0, -1) as Outline)),
        0,
      ),
    0,
  );
/** How much floor the plan's walls stand on, square metres. */
const wallArea = (plan: Plan): number => areaOf(wallsAt(buildPlan2d(plan.rooms, [])));
/** Whether a wall stands at a point. */
const isWallAt = (plan: Plan, [x, y]: Point): boolean =>
  wallsAt(buildPlan2d(plan.rooms, [])).some(rings => {
    const inside = rings.map(ring => {
      let hit = false;
      ring.forEach(([ax, ay], k) => {
        const [bx, by] = ring[(k + 1) % ring.length];
        if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) hit = !hit;
      });
      return hit;
    });
    return inside[0] && !inside.slice(1).some(Boolean);
  });
/** The side of a room that lies on a line x = at or y = at. */
const sideOn = (r: Room, axis: 'x' | 'y', at: number): number =>
  r.polygon.findIndex((p, k) => {
    const q = r.polygon[(k + 1) % r.polygon.length];
    const c = axis === 'x' ? 0 : 1;
    return Math.abs(p[c] - at) < 1e-6 && Math.abs(q[c] - at) < 1e-6;
  });
/** The stretch of wall of a room under a point of its side. */
function stretchAt(
  plan: Plan,
  r: Room,
  axis: 'x' | 'y',
  at: number,
  along: number,
): ReturnType<typeof wallAt> {
  const i = sideOn(r, axis, at);
  const c = axis === 'x' ? 1 : 0;
  const from = r.polygon[i][c];
  const to = r.polygon[(i + 1) % r.polygon.length][c];
  return wallAt(plan, r, i, (along - from) / (to - from));
}

// a hall along three rooms: the living room, the kitchen and a bath
const hallHome = (): Plan =>
  planOf({
    hall: rect(0, 0, 9, 2),
    living: rect(0, 2, 4, 6),
    kitchen: rect(4, 2, 7, 6),
    bath: rect(7, 2, 9, 6),
  });

test('the wall between two rooms goes and comes back, and nothing is left of it in the plan', () => {
  const plan = planOf({a: rect(0, 0, 3, 3), b: rect(3, 0, 6, 3)});
  const before = structuredClone(plan.rooms);
  const walls = wallArea(plan);
  removeWall(plan, stretchAt(plan, room(plan, 'a'), 'x', 3, 1));
  assert.ok(walls - wallArea(plan) > 0.25);
  assert.equal(plan.rooms.length, 2);
  assert.equal(stretchAt(plan, room(plan, 'a'), 'x', 3, 1).open, true);
  assert.equal(stretchAt(plan, room(plan, 'b'), 'x', 3, 1).open, true);
  putWall(plan, stretchAt(plan, room(plan, 'b'), 'x', 3, 1));
  assert.deepEqual(plan.rooms, before);
});

test('one room of three opens to the hall: only the wall between those two goes', () => {
  for (const from of ['hall', 'living']) {
    const plan = hallHome();
    removeWall(plan, stretchAt(plan, room(plan, from), 'y', 2, 2));
    assert.equal(isWallAt(plan, [2, 2]), false, `${from}: open to the living room`);
    assert.equal(isWallAt(plan, [5.5, 2]), true, `${from}: the kitchen keeps its wall`);
    assert.equal(isWallAt(plan, [8, 2]), true, `${from}: so does the bath`);
    assert.equal(room(plan, 'hall').wt, undefined, 'the long side has no mark of its own');
    assert.equal(room(plan, 'hall').polygon.length, 4);
    assert.equal(stretchAt(plan, room(plan, 'hall'), 'y', 2, 2).open, true);
    assert.equal(stretchAt(plan, room(plan, 'hall'), 'y', 2, 5.5).open, false);
    const side = sideOn(room(plan, 'hall'), 'y', 2);
    assert.equal(openSpans(plan, room(plan, 'hall'), side).length, 1);
    assert.equal(walledSpans(plan, room(plan, 'hall'), side).length, 1);
  }
});

test('two rooms side by side open to the hall and to each other: no post is left where the three meet', () => {
  const plan = hallHome();
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 5.5));
  removeWall(plan, stretchAt(plan, room(plan, 'living'), 'x', 4, 4));
  for (const p of [
    [2, 2],
    [5.5, 2],
    [4, 2.01],
    [4, 4],
  ] as Point[])
    assert.equal(isWallAt(plan, p), false, `${p}`);
  assert.equal(isWallAt(plan, [7, 4]), true);
  assert.equal(isWallAt(plan, [8, 2]), true);
  const side = sideOn(room(plan, 'hall'), 'y', 2);
  assert.equal(openSpans(plan, room(plan, 'hall'), side).length, 1, 'two openings side by side are one');
});

test('rooms that overlap by a part of both sides: only that part opens, between two new corners', () => {
  const plan = planOf({low: rect(0, 0, 5, 3), high: rect(3, 3, 8, 6)});
  removeWall(plan, stretchAt(plan, room(plan, 'low'), 'y', 3, 4));
  assert.equal(isWallAt(plan, [4, 3]), false);
  assert.equal(isWallAt(plan, [1.5, 3]), true, 'the outer wall of the lower room stays');
  assert.equal(isWallAt(plan, [6.5, 3]), true, 'and of the upper one');
  assert.deepEqual(validate(plan.rooms), []);
  assert.equal(closeOuterOpen(plan), 0);
  putWall(plan, stretchAt(plan, room(plan, 'high'), 'y', 3, 4));
  assert.equal(isWallAt(plan, [4, 3]), true);
  assert.ok(plan.rooms.every(r => !r.wt));
});

test('a wall between rooms with a gap: the rooms stand flush once it goes, and it comes back as thick', () => {
  const plan = planOf({a: rect(0, 0, 3, 3), b: rect(3.1, 0, 6, 3)}, {inner: 0.2});
  removeWall(plan, stretchAt(plan, room(plan, 'a'), 'x', 3, 1));
  const [a, b] = plan.rooms;
  const right = Math.max(...a.polygon.map(p => p[0]));
  const left = Math.min(...b.polygon.map(p => p[0]));
  assert.ok(Math.abs(right - left) < 1e-6, `${right} and ${left}`);
  putWall(plan, stretchAt(plan, a, 'x', right, 1));
  assert.ok(
    Math.abs(wallInfo(plan, a, sideOn(a, 'x', Math.max(...a.polygon.map(p => p[0])))).t - 0.2) < 1e-6,
  );
});

test('a door in the wall goes with it, the other doors stay', () => {
  const plan = hallHome();
  const hall = room(plan, 'hall');
  const side = sideOn(hall, 'y', 2);
  const length = 9;
  const along = (x: number): number => (hall.polygon[side][0] > 0 ? length - x : x);
  addOpening(plan, hall, side, along(2), 'door');
  addOpening(plan, hall, side, along(5.5), 'door');
  assert.equal(plan.openings.length, 2);
  removeWall(plan, stretchAt(plan, room(plan, 'living'), 'y', 2, 2));
  assert.equal(plan.openings.length, 1);
  const left = openingCoords(plan.rooms, plan.openings[0])!;
  assert.ok(Math.abs((left.a[0] + left.b[0]) / 2 - 5.5) < 0.2);
});

test('the wall put back between two of three open rooms leaves the third open', () => {
  const plan = hallHome();
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 5.5));
  putWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  assert.equal(isWallAt(plan, [2, 2]), true);
  assert.equal(isWallAt(plan, [5.5, 2]), false);
});

test('a side marked open along two rooms: the wall put back to one of them leaves the other open', () => {
  const plan = hallHome();
  const hall = room(plan, 'hall');
  hall.wt = hall.polygon.map(() => null);
  hall.wt[sideOn(hall, 'y', 2)] = 0; // a whole side marked, as a plan file may have it
  assert.equal(isWallAt(plan, [5.5, 2]), false);
  putWall(plan, stretchAt(plan, room(plan, 'kitchen'), 'y', 2, 5.5));
  assert.equal(isWallAt(plan, [2, 2]), false);
  assert.equal(isWallAt(plan, [5.5, 2]), true);
  assert.equal(isWallAt(plan, [8, 2]), false);
  assert.equal(hall.polygon.length, 4);
});

test('an outer side with no wall gets its wall back; between rooms it stays open', () => {
  const plan = planOf({a: rect(0, 0, 3, 3), b: rect(3, 0, 6, 3)});
  const a = room(plan, 'a');
  removeWall(plan, stretchAt(plan, a, 'x', 3, 1));
  a.wt ||= a.polygon.map(() => null);
  a.wt[sideOn(a, 'y', 0)] = 0;
  assert.equal(closeOuterOpen(plan), 1);
  assert.equal(isWallAt(plan, [3, 1.5]), false);
  assert.equal(isWallAt(plan, [1.5, 0]), true);
  plan.rooms = plan.rooms.filter(r => r !== a);
  closeOuterOpen(plan);
  assert.equal(isWallAt(plan, [3, 1.5]), true);
  assert.equal(room(plan, 'b').wt, undefined);
});

test('one of two rooms on an open side is deleted: its part gets an outer wall, the other stays open', () => {
  const plan = planOf({hall: rect(0, 0, 8, 2), a: rect(0, 2, 4, 5), b: rect(4, 2, 8, 5)});
  const hall = room(plan, 'hall');
  hall.wt = hall.polygon.map(() => null);
  hall.wt[sideOn(hall, 'y', 2)] = 0;
  assert.equal(closeOuterOpen(plan), 0);
  plan.rooms = plan.rooms.filter(r => r.id !== 'b');
  assert.equal(closeOuterOpen(plan), 1);
  assert.equal(isWallAt(plan, [2, 2]), false);
  assert.equal(isWallAt(plan, [6, 2]), true);
});

test('a room is split with no wall: two rooms flush, whatever the inner walls are, and opened walls stay open', () => {
  const plan = planOf({big: rect(0, 0, 8, 4), hall: rect(0, 4, 8, 6)}, {inner: 0.2});
  removeWall(plan, stretchAt(plan, room(plan, 'big'), 'y', 4, 4));
  const parts = splitRoom(plan, room(plan, 'big'), [5, 0], [5, 4], {open: true})!;
  assert.equal(parts[0].id, 'big', 'the larger part stays the room');
  assert.equal(plan.rooms.length, 3);
  assert.equal(isWallAt(plan, [5, 2]), false);
  assert.equal(isWallAt(plan, [2, 4]), false);
  assert.equal(isWallAt(plan, [6.5, 4]), false);
  assert.equal(closeOuterOpen(plan), 0);
  const total = plan.rooms.reduce((sum, r) => sum + Math.abs(area(r.polygon)), 0);
  assert.ok(Math.abs(total - 48) < 1e-6);
});

test('two rooms joined into one keep what was open to a third', () => {
  const plan = hallHome();
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  // marked on the living room's side, which grows to the kitchen's: the kitchen keeps its wall
  const joined = mergeRooms(plan, stretchAt(plan, room(plan, 'living'), 'x', 4, 4))!;
  assert.ok(joined);
  assert.equal(isWallAt(plan, [2, 2]), false);
  assert.equal(isWallAt(plan, [5.5, 2]), true);
  assert.equal(plan.rooms.length, 3);
});

test('a border dragged until a room reaches a new neighbour: there is a wall there', () => {
  const plan = hallHome();
  removeWall(plan, stretchAt(plan, room(plan, 'living'), 'y', 2, 2)); // the living room and the hall
  const before = openPairs(plan);
  assert.deepEqual([...before], ['hall|living']);
  // the hall's far part becomes a room of its own, and the living room grows past it
  const hall = room(plan, 'hall');
  splitRoom(plan, hall, [3, 0], [3, 2], {stay: [1, 1]});
  const afterSplit = openPairs(plan);
  assert.equal(afterSplit.size, 2, 'both parts of the hall are open to the living room');
  const other = plan.rooms.at(-1)!;
  afterSplit.delete([other.id, 'living'].sort().join('|'));
  keepOpenPairs(plan, afterSplit);
  assert.equal(isWallAt(plan, [1.5, 2]), false);
  assert.equal(isWallAt(plan, [3.6, 2]), true);
});

test('dragging the border of open rooms moves both, and it stays open', () => {
  const plan = planOf({a: rect(0, 0, 3, 3), b: rect(3, 0, 6, 3)});
  const a = room(plan, 'a');
  removeWall(plan, stretchAt(plan, a, 'x', 3, 1));
  const pairs = openPairs(plan);
  const i = sideOn(a, 'x', 3);
  moveEdges([[a, i], ...linkedEdges(plan, a, i)], snapshot(plan), [1, 0], 0.7);
  keepOpenPairs(plan, pairs);
  assert.equal(closeOuterOpen(plan), 0);
  assert.equal(isWallAt(plan, [3.7, 1.5]), false);
  assert.equal(Math.min(...room(plan, 'b').polygon.map(p => p[0])), 3.7);
});

test('the open space of a room: what is open to it, on through the rooms, but not past a wall of its own', () => {
  const plan = hallHome();
  const ids = (id: string): string[] =>
    openSpace(plan, room(plan, id))
      .map(r => r.id)
      .sort();
  assert.deepEqual(ids('living'), ['living']);
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  assert.deepEqual(ids('living'), ['hall', 'living']);
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 5.5));
  // the living room and the kitchen have a wall between them
  assert.deepEqual(ids('living'), ['hall', 'living']);
  assert.deepEqual(ids('hall'), ['hall', 'kitchen', 'living']);
  removeWall(plan, stretchAt(plan, room(plan, 'living'), 'x', 4, 4));
  assert.deepEqual(ids('kitchen'), ['hall', 'kitchen', 'living']);
  const outline = spaceOutline(plan, openSpace(plan, room(plan, 'kitchen')))!;
  assert.ok(Math.abs(areaOf(outline) - (18 + 28)) < 0.05, `${areaOf(outline)}`);
});

test('one floor over open rooms runs the same way in all of them; another floor lies along its own room', () => {
  const plan = hallHome();
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  const outlines = ['hall', 'living'].map(id => floorOutline(plan, room(plan, id), () => true));
  assert.deepEqual(outlines[0], outlines[1]);
  assert.equal(
    floorOutline(plan, room(plan, 'living'), () => false),
    room(plan, 'living').polygon,
  );
  assert.equal(
    floorOutline(plan, room(plan, 'bath'), () => true),
    room(plan, 'bath').polygon,
  );
});

test('a plan with open rooms is read back as it was saved', () => {
  const plan = hallHome();
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 2, 2));
  const again = migrate(JSON.parse(JSON.stringify(plan)));
  assert.deepEqual(again.rooms, plan.rooms);
});

test('two rooms open to a third, merged: one side with no wall, with no corner left where the two met', () => {
  const plan = planOf({all: rect(0, 0, 10, 6)});
  const all = room(plan, 'all');
  splitRoom(plan, all, [6, 0], [6, 6], {open: true});
  const wide = plan.rooms.find(r => r.polygon.some(([x]) => x === 0))!;
  splitRoom(plan, wide, [0, 3.5], [6, 3.5], {open: true});
  assert.equal(plan.rooms.length, 3);
  const top = plan.rooms.find(r => r.polygon.every(([x, y]) => x <= 6 && y >= 3.5))!;
  const edge = top.polygon.findIndex(([, y], i) => y === 3.5 && top.polygon[(i + 1) % 4][1] === 3.5);
  const merged = mergeRooms(plan, wallAt(plan, top, edge, 0.5));
  assert.equal(merged?.polygon.length, 4);
  assert.equal(isWallAt(plan, [6, 1]) || isWallAt(plan, [6, 3.5]) || isWallAt(plan, [6, 5]), false);
  assert.equal(openPairs(plan).size, 1);
});

test('two rooms that overlap by a part, a wall apart: the floor goes on where the wall was, in one of the two', () => {
  const plan = planOf({hall: rect(0, 0, 5, 3), living: rect(3, 3.1, 8, 6)}, {inner: 0.2});
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 3, 4));
  const strips = plan.rooms.map(r => floorStrips(plan, r));
  assert.deepEqual(
    strips.map(each => each.length),
    [1, 0],
    'given once',
  );
  const [strip] = strips[0];
  const across = strip.map(p => p[1]);
  const along = strip.map(p => p[0]);
  assert.deepEqual([Math.min(...along), Math.max(...along)], [3, 5]);
  assert.ok(Math.min(...across) <= 3 && Math.max(...across) >= 3.1 - 1e-9, `from face to face: ${across}`);
  assert.deepEqual(validate(plan.rooms), []);
});

test('rooms that stand flush, and rooms with a wall between, have no strip of floor between them', () => {
  const plan = planOf({kitchen: rect(0, 0, 3, 4), living: rect(3.1, 0, 8, 4)}, {inner: 0.2});
  assert.deepEqual(floorStrips(plan, plan.rooms[0]), []);
  removeWall(plan, stretchAt(plan, room(plan, 'kitchen'), 'x', 3, 2));
  assert.deepEqual(
    plan.rooms.flatMap(r => floorStrips(plan, r)),
    [],
  );
});

test('a wall dragged past a door until the door stands on an open border: the door goes; one that still fits moves back', () => {
  const home = (): Plan =>
    planOf({hall: rect(0, 0, 9, 2), living: rect(0, 2, 4, 6), kitchen: rect(4, 2, 9, 6)});
  const dragged = (door: number, metres: number): Plan => {
    const plan = home();
    removeWall(plan, stretchAt(plan, room(plan, 'living'), 'y', 2, 2));
    const kitchen = room(plan, 'kitchen');
    const side = sideOn(kitchen, 'y', 2);
    assert.ok(addOpening(plan, kitchen, side, door - 4, 'door'));
    const pairs = openPairs(plan);
    const before = snapshot(plan);
    const living = room(plan, 'living');
    const edge = sideOn(living, 'x', 4);
    const openings = openingPlaces(plan);
    const edges: EdgeRef[] = [[living, edge], ...linkedEdges(plan, living, edge)];
    moveEdges(edges, before, [1, 0], metres);
    holdOpenings(plan, before, openings, edges);
    keepOpenPairs(plan, pairs);
    return plan;
  };
  assert.equal(dragged(5, 2.5).openings.length, 0, 'the whole door is on the border now');
  const [door] = dragged(6, 1.8).openings;
  const plan = dragged(6, 1.8);
  const {a, b} = openingCoords(plan.rooms, door)!;
  assert.ok(Math.min(a[0], b[0]) >= 5.8 - 1e-6, `it stands in the wall that is left: ${a} ${b}`);
  assert.ok(Math.abs(Math.abs(b[0] - a[0]) - 0.8) < 1e-3, 'as wide as it was');
});

test('a strip narrower than a wall, open to its room: the wall behind the strip stays a wall', () => {
  const plan = planOf({living: rect(0, 0, 6, 4), bedroom: rect(0, 4, 6, 7)});
  splitRoom(plan, room(plan, 'living'), [0, 3.7], [6, 3.7], {open: true});
  const bedroom = room(plan, 'bedroom');
  assert.deepEqual(openSpans(plan, bedroom, sideOn(bedroom, 'y', 4)), []);
  assert.ok(isWallAt(plan, [3, 4]));
  assert.equal(openBorders(plan).length, 1);
});

test('a wall beside a slanted one goes: the room grows along its slanted side, and into no third room', () => {
  const plan = planOf(
    {
      kitchen: rect(0, 3.1, 4, 6),
      hall: [
        [0, 0],
        [4, 0],
        [4, 1],
        [0, 2],
      ],
      nook: [
        [4, 1],
        [4, 3],
        [0, 3],
        [0, 2],
      ],
    },
    {inner: 0.2},
  );
  removeWall(plan, stretchAt(plan, room(plan, 'kitchen'), 'y', 3.1, 2));
  assert.deepEqual(validate(plan.rooms), []);
  assert.ok(!isWallAt(plan, [2, 3.05]));
});

test('a wall put back in a plan with no thickness set is as thick as most of its walls between rooms', () => {
  const plan = planOf({
    hall: rect(0, 0, 9, 2),
    living: rect(0, 2.1, 4, 6),
    kitchen: rect(4.1, 2.1, 9, 6),
  });
  removeWall(plan, stretchAt(plan, room(plan, 'living'), 'x', 4, 4));
  const living = room(plan, 'living');
  const side = living.polygon.findIndex((_, k) => living.wt?.[k] === 0);
  putWall(plan, wallAt(plan, living, side, 0.5));
  assert.equal(living.wt, undefined);
  assert.ok(Math.abs(wallAt(plan, living, side, 0.5).gap - 0.1) < 1e-6);
});

test('a thing stands across an open border, but not across a wall the two rooms still have', () => {
  const plan = planOf({
    kitchen: rect(0, 0, 3, 3),
    living: [
      [3, 0],
      [7, 0],
      [7, 6],
      [0, 6],
      [0, 3],
      [3, 3],
    ],
  });
  const table = {id: 'table', model: 'table', x: 1.5, y: 3, w: 1.2, d: 0.8, h: 0.75, rot: 0};
  plan.furniture = [table];
  assert.ok(furnitureConflicts(plan).has('table'));
  removeWall(plan, stretchAt(plan, room(plan, 'kitchen'), 'x', 3, 1.5));
  assert.ok(furnitureConflicts(plan).has('table'), 'the wall under it stands');
  plan.furniture = [{...table, x: 3, y: 1.5}];
  assert.ok(!furnitureConflicts(plan).has('table'), 'no wall there any more');
});

test('a sofa slides along a wall on across an open border, not past a wall', () => {
  const xOf = (open: boolean): number => {
    const plan = planOf({all: rect(0, 0, 8, 4)});
    splitRoom(plan, plan.rooms[0], [3, 0], [3, 4], {open});
    const sofa = {id: 'sofa', model: 'sofa', x: 2, y: 0.5, w: 2.2, d: 0.9, h: 0.8, rot: 180};
    plan.furniture = [sofa];
    return snapToWall(plan, sofa, [3, 0.5]).x;
  };
  assert.equal(xOf(true), 3);
  assert.notEqual(xOf(false), 3);
});

test('two walls gone where three rooms meet: the third wall ends straight, its skirting with it', () => {
  const plan = planOf({
    hall: rect(3.6, 0, 5.2, 3),
    bathroom: rect(5.3, 0, 6.7, 3),
    kitchen: rect(3.6, 3.1, 6.7, 6),
  });
  removeWall(plan, stretchAt(plan, room(plan, 'bathroom'), 'x', 5.3, 1.5));
  removeWall(plan, stretchAt(plan, room(plan, 'hall'), 'y', 3, 4.4));
  const byBathroom = trimBoxes(plan.rooms, []).filter(({mp}) =>
    mp[0][0].every(([x, y]) => x > 5 && x < 6.66 && y > 2.9 && y < 3.2),
  );
  assert.equal(byBathroom.length, 2, 'on both its faces');
  for (const {mp} of byBathroom)
    for (const [x] of mp[0][0])
      assert.ok(isWallAt(plan, [Math.min(Math.max(x, 5.27), 6.6), 3.05]), `at ${x}`);
  // the end of the wall is one face from side to side, not a step
  assert.equal(isWallAt(plan, [5.3, 2.97]), isWallAt(plan, [5.3, 3.12]));
});
