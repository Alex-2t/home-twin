import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  validate,
  buildPlan2d,
  openingCoords,
  openingOut,
  wallsAt,
  area,
  labelPoint,
  pointIn as inside,
  segDist as sdist,
} from './geometry.ts';
import {
  migrate,
  emptyPlan,
  linkedEdges,
  moveEdges,
  holdOpenings,
  openingPlaces,
  snapshot,
  setEdgeLength,
  addRoom,
  wallInfo,
  setWallThickness,
  settleRoom,
  rotatePlan,
  cutChord,
  splitRoom,
  addCorner,
  besideOpenings,
  mergeRooms,
  scalePlan,
  wallAt,
  absorbRoom,
  zoneParts,
  setZone,
  moveZone,
  zoneFromEdge,
  dropLostZones,
  zonePartBeside,
  joinZonePart,
  addOpening,
  setOpeningWidth,
  openingGap,
  openingTop,
  turnDoor,
  addRoom as add2,
  hasOwnerWork,
} from './plan.ts';
import {checkItem} from './parts.ts';
import {
  snapToWall,
  furnitureConflicts,
  setRoomArea,
  splitDivision,
  autoPlaceLights,
  footRects,
  stackOf,
  snapLightPoint,
  stripOnWall,
  tuck,
} from './layout.ts';
import {sideWall, roomWall, bakeFinish, WALL_KINDS, floorKind, isFloorKind, isWallKind} from './surfaces.ts';
import type {
  EdgeRef,
  FurnitureItem,
  MultiPolygon,
  Outline,
  PartsItem,
  Plan,
  PlanCore,
  PlanLight,
  Point,
  Room,
  RoomZone,
  Segment,
  Vector,
  WallSnap,
} from './types.ts';

// Two rooms with a 10 cm wall and a door between them.
const two = () =>
  migrate({
    rooms: [
      {
        id: 'a',
        name: 'A',
        polygon: [
          [0, 0],
          [3, 0],
          [3, 4],
          [0, 4],
        ],
      },
      {
        id: 'b',
        name: 'B',
        polygon: [
          [3.1, 0],
          [6, 0],
          [6, 4],
          [3.1, 4],
        ],
      },
    ],
    openings: [{kind: 'door', a: [3.05, 1], b: [3.05, 1.8]}],
  });

test('the plan passes validation and builds walls', () => {
  const p = two();
  assert.deepEqual(validate(p.rooms), []);
  assert.equal(p.openings.length, 1);
  assert.ok(p.openings[0].at, 'the door is attached to a wall');
  const g = buildPlan2d(
    p.rooms,
    p.openings.map(o => openingCoords(p.rooms, o)!), // the door fits its wall
  );
  assert.ok(g.footprint.length && g.interior.length);
});
test('room overlap is reported', () => {
  const p = two();
  p.rooms[1].polygon[0] = [2.5, 0];
  p.rooms[1].polygon[3] = [2.5, 4];
  assert.match(validate(p.rooms)[0].text, /overlaps/);
});
test('a shared wall moves in both rooms', () => {
  const p = two();
  const a = p.rooms[0];
  const edges: EdgeRef[] = [[a, 1], ...linkedEdges(p, a, 1)];
  assert.equal(edges.length, 2);
  moveEdges(edges, snapshot(p), [1, 0], 0.5);
  assert.equal(a.polygon[1][0], 3.5);
  assert.equal(p.rooms[1].polygon[0][0], 3.6);
});
test("a facade drag takes the next room's part of the same outer wall; a plain one does not", () => {
  const p = two();
  const a = p.rooms[0];
  assert.deepEqual(linkedEdges(p, a, 0), []);
  const facade = linkedEdges(p, a, 0, {facade: true});
  assert.deepEqual(
    facade.map(([r, j]) => [r.id, j]),
    [['b', 0]],
  );
  // a wall between the rooms is not a facade: its other room's face is linked as before, nothing more
  assert.deepEqual(
    linkedEdges(p, a, 1, {facade: true}).map(([r, j]) => [r.id, j]),
    [['b', 3]],
  );
});
test('a wall drag leaves a door on another wall where it was (the walks of 12.12)', () => {
  const p = two();
  // the door measured from the corner the drag moves: a's right wall starts at the bottom corner
  p.openings[0].at = {room: 'a', edge: 1, s0: 1, s1: 1.8, d: 0.05};
  const before = openingCoords(p.rooms, p.openings[0])!;
  const a = p.rooms[0];
  const edges: EdgeRef[] = [[a, 0], ...linkedEdges(p, a, 0, {facade: true})];
  const orig = snapshot(p);
  const places = openingPlaces(p);
  moveEdges(edges, orig, [0, -1], 0.6);
  holdOpenings(p, orig, places, edges);
  const after = openingCoords(p.rooms, p.openings[0])!;
  for (const [now, was] of [
    [after.a, before.a],
    [after.b, before.b],
  ])
    assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) < 1e-6, `${now} stays at ${was}`);
  // the dragged wall's own openings go with it
  p.openings[0].at = {room: 'a', edge: 0, s0: 1, s1: 2, d: 0.05};
  const onWall = openingPlaces(p);
  const orig2 = snapshot(p);
  moveEdges(edges, orig2, [0, -1], 0.3);
  holdOpenings(p, orig2, onWall, edges);
  assert.deepEqual(p.openings[0].at, {room: 'a', edge: 0, s0: 1, s1: 2, d: 0.05});
});
test('edge length keeps the right angle', () => {
  const p = two();
  const a = p.rooms[0];
  setEdgeLength(p, a, 0, 2.5);
  assert.equal(a.polygon[1][0], 2.5);
  assert.equal(a.polygon[2][0], 2.5);
});
test('a garden thing stands on the ground beside a house, not in its wall', () => {
  const square: Outline = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ];
  const home = (more: Partial<Plan>, model: string, y: number): Plan => ({
    ...emptyPlan(),
    rooms: [{id: 'r', polygon: square}],
    furniture: [{id: 'f', model, x: 2, y, w: 0.46, d: 0.46, h: 1, rot: 0}],
    ...more,
  });
  const conflict = (more: Partial<Plan>, model: string, y: number): string | undefined =>
    furnitureConflicts(home(more, model, y)).get('f');
  assert.equal(conflict({dwelling: 'house'}, 'lampPost', -1.5), undefined, 'on the ground');
  assert.match(conflict({dwelling: 'house'}, 'lampPost', -0.4)!, /wall/, 'its edge in the outer wall');
  assert.match(conflict({dwelling: 'house'}, 'sofa', -1.5)!, /wall/, 'a sofa belongs in a room');
  assert.match(conflict({dwelling: 'flat'}, 'lampPost', -1.5)!, /wall/, 'no ground round a flat');
  const upstairs = {id: 'u', name: 'Upper floor', level: 1};
  assert.match(conflict({dwelling: 'house', storey: upstairs}, 'lampPost', -1.5)!, /wall/, 'nor upstairs');
});

test('furniture snaps back-first to a wall and detects overlap', () => {
  const p = two();
  const f: FurnitureItem = {id: 'w', model: 'wardrobe', w: 2, d: 0.6, h: 2.4, rot: 0, x: 0, y: 0};
  Object.assign(f, snapToWall(p, f, [1.5, 0.4]));
  assert.equal(f.rot, 180);
  assert.ok(Math.abs(f.y - 0.353) < 0.01);
  p.furniture.push(f, {...f, id: 'w2', x: f.x + 0.5});
  assert.match(furnitureConflicts(p).get('w2')!, /overlaps/);
});
test('a shower set in its shower or over a bath is no conflict; in a wardrobe it is', () => {
  const plan = two();
  const host: FurnitureItem = {id: 'host', model: 'shower', w: 0.9, d: 0.9, h: 2, rot: 0, x: 1, y: 1};
  const set: FurnitureItem = {
    id: 'set',
    model: 'showerColumn',
    w: 0.3,
    d: 0.15,
    h: 1.2,
    z: 0.4,
    rot: 0,
    x: 1,
    y: 0.65,
  };
  plan.furniture.push(host, set);
  for (const model of ['shower', 'walkIn', 'bath', 'bathFree']) {
    host.model = model;
    assert.equal(furnitureConflicts(plan).size, 0, model);
  }
  host.model = 'wardrobe';
  assert.match(furnitureConflicts(plan).get('set')!, /overlaps/);
  assert.match(furnitureConflicts(plan).get('host')!, /overlaps/);
});
// A chair drawn from parts as the AI build draws one: a seat 0.48 m high and a backrest along its back (its back 15 %).
const chairParts = (w: number, d: number, h: number): PartsItem => ({
  w,
  d,
  h,
  materials: {m: {color: '#777777'}},
  parts: [
    {kind: 'box', mat: 'm', size: [w, 0.48, d * 0.85], at: [0, 0, d * 0.075]},
    {kind: 'box', mat: 'm', size: [w, h, d * 0.12], at: [0, 0, -d / 2 + d * 0.06]},
  ],
});
test('a chair from parts at a table from parts is tucked under it when both say so, as catalog ones are', () => {
  const box = (w: number, d: number, h: number): PartsItem => ({
    w,
    d,
    h,
    materials: {m: {color: '#777777'}},
    parts: [{kind: 'box', mat: 'm', size: [w, h, d], at: [0, 0, 0]}],
  });
  const p = two();
  const table = {
    id: 't',
    model: 'parts',
    w: 1,
    d: 1,
    h: 0.75,
    rot: 0,
    x: 1.5,
    y: 1.5,
    parts: box(1, 1, 0.75),
  };
  // facing the table, pushed 12 cm under its edge (it used to stand backwards, its back half under the top); drawn as a chair
  // is, a seat and a backrest along its back: the editor checks the drawn parts at the top's height too
  const chair = {
    id: 'c',
    model: 'parts',
    w: 0.5,
    d: 0.5,
    h: 0.85,
    rot: 180,
    x: 1.5,
    y: 0.87,
    parts: chairParts(0.5, 0.5, 0.85),
  };
  p.furniture.push(table, chair);
  assert.match(furnitureConflicts(p).get('c')!, /overlaps/, 'without a word: overlapping');
  table.parts.table = true;
  chair.parts.under = 0.48;
  assert.equal(furnitureConflicts(p).size, 0, 'a seat at 0.48 m under a 0.75 m top: tucked');
  chair.parts.under = 0.8;
  assert.match(furnitureConflicts(p).get('c')!, /overlaps/, 'arms higher than the top: overlapping');
  assert.deepEqual(checkItem({...box(1, 1, 0.75), table: 'high'}), [
    'table must be true or a height in meters',
  ]);
});
test('a chair goes under a table only as far as a real one: its backrest stays out, and it stops short of a round table’s pedestal', () => {
  const p = two();
  const parts = (w: number, d: number, h: number, kind: 'box' | 'cyl'): PartsItem => ({
    w,
    d,
    h,
    materials: {m: {color: '#777777'}},
    parts: [
      kind === 'cyl'
        ? {kind, mat: 'm', r: w / 2, h: 0.04, at: [0, h - 0.04, 0]}
        : {kind, mat: 'm', size: [w, h, d], at: [0, 0, 0]},
    ],
  });
  const table = {
    id: 't',
    model: 'parts',
    w: 1,
    d: 1,
    h: 0.75,
    rot: 0,
    x: 1.2,
    y: 2.8,
    parts: {...parts(1, 1, 0.75, 'cyl'), table: true as const},
  };
  const chairAt = (id: string, x: number, y: number, rot: number): FurnitureItem => ({
    id,
    model: 'parts',
    w: 0.55,
    d: 0.55,
    h: 0.85,
    rot,
    x,
    y,
    parts: {...chairParts(0.55, 0.55, 0.85), under: 0.65},
  });
  // seated round it as the AI build seats chairs: facing it, 12 cm under its edge, at 30°, 150° and 270°
  const out = 0.5 + 0.275 - 0.12;
  p.furniture = [
    table,
    ...[30, 150, 270].map((angle, k) => {
      const a = (angle * Math.PI) / 180;
      // a chair faces (sin rot, -cos rot): towards the table's middle
      const rot = ((Math.atan2(-Math.cos(a), Math.sin(a)) * 180) / Math.PI + 360) % 360;
      return chairAt('s' + k, table.x + Math.cos(a) * out, table.y + Math.sin(a) * out, rot);
    }),
  ];
  assert.deepEqual([...furnitureConflicts(p)], [], 'three chairs seated round a round table');
  // the owner's AI build (home-mwnnah3k), moved into this room as a whole: a 1 m round table and a chair facing it 0.37 m from
  // its middle, its seat in the pedestal
  p.furniture = [
    {...table, x: 4.955 - 3.5, y: 4.942 - 2.5, rot: 346},
    chairAt('deep', 5.114 - 3.5, 5.273 - 2.5, 0),
    chairAt('ok', 5.426 - 3.5, 4.594 - 2.5, 270),
  ];
  const conflicts = furnitureConflicts(p);
  assert.match(conflicts.get('deep')!, /overlaps/, 'pushed into the pedestal');
  assert.ok(!conflicts.has('ok'), 'the next one, 19 cm under its edge, stays tucked');
  // a square table: a chair standing backwards with its backrest under the top
  p.furniture = [
    {...table, parts: {...parts(1, 1, 0.75, 'box'), table: true as const}},
    chairAt('back', table.x, table.y - 0.63, 0),
    chairAt('front', table.x, table.y + 0.63, 0),
  ];
  const square = furnitureConflicts(p);
  assert.match(square.get('back')!, /overlaps/, 'its backrest goes into the top');
  assert.ok(!square.has('front'), 'facing it, 12 cm under: tucked');
});
test('a tub chair whose drawn arms reach a round table’s top is not tucked under it, whatever height it says; at the edge it is clear', () => {
  const p = two();
  const table = {
    id: 't',
    model: 'parts',
    w: 1,
    d: 1,
    h: 0.75,
    rot: 0,
    x: 1.5,
    y: 1.5,
    parts: {
      w: 1,
      d: 1,
      h: 0.75,
      materials: {m: {color: '#222222'}},
      parts: [
        {kind: 'cyl', mat: 'm', r: 0.5, h: 0.04, at: [0, 0.71, 0]},
        {kind: 'cyl', mat: 'm', r: 0.05, h: 0.71, at: [0, 0, 0]},
      ],
      table: true,
    },
  } satisfies FurnitureItem;
  // the AI build's tub chair (home-mwong249): said to go under up to 0.65 m (an armchair's arms at 76 % of its height), its
  // arms drawn from 0.54 to 0.84 m along nearly all its depth, so they cross the top (0.71–0.75 m)
  const tubChair = (y: number): FurnitureItem => ({
    id: 'c',
    model: 'parts',
    w: 0.55,
    d: 0.55,
    h: 0.85,
    rot: 180,
    x: 1.5,
    y,
    parts: {
      w: 0.55,
      d: 0.55,
      h: 0.85,
      materials: {m: {color: '#5d6064'}},
      parts: [
        {kind: 'box', mat: 'm', size: [0.5, 0.12, 0.48], at: [0, 0.42, 0.03]},
        {kind: 'box', mat: 'm', size: [0.55, 0.3, 0.1], at: [0, 0.54, -0.17], tilt: [-6, 0, 0]},
        {kind: 'box', mat: 'm', size: [0.07, 0.3, 0.42], at: [-0.24, 0.54, -0.02]},
        {kind: 'box', mat: 'm', size: [0.07, 0.3, 0.42], at: [0.24, 0.54, -0.02]},
        {kind: 'cyl', mat: 'm', r: 0.02, h: 0.43, at: [-0.2, 0, 0.2]},
        {kind: 'cyl', mat: 'm', r: 0.02, h: 0.43, at: [0.2, 0, 0.2]},
      ],
      under: 0.65,
    },
  });
  // facing the table, its middle 0.52 m from the table's: its seat short of the pedestal and its backrest out, so the old
  // rule tucked it, while its arms are 0.08 m inside the top's edge
  p.furniture = [table, tubChair(1.5 - 0.52)];
  assert.match(furnitureConflicts(p).get('c') || '', /overlaps/, 'its arms in the top: overlapping');
  // at the top's edge, nothing of it over the top
  p.furniture = [table, tubChair(1.5 - 0.5 - 0.275 - 0.01)];
  assert.equal(furnitureConflicts(p).size, 0, 'at the edge: clear');
});
test('a radiator under the window goes under the top of a table standing at it; one reaching above the top does not', () => {
  const p = two();
  const table = {id: 't', model: 'diningTable', w: 1.2, d: 0.8, h: 0.75, rot: 0, x: 1.5, y: 0.6};
  const radiator = {id: 'r', model: 'radiator', w: 1, d: 0.1, h: 0.5, rot: 0, x: 1.5, y: 0.3};
  p.furniture.push(table, radiator);
  assert.equal(furnitureConflicts(p).size, 0, 'its top at 0.62 m under a 0.75 m top: tucked');
  radiator.h = 0.7;
  assert.match(furnitureConflicts(p).get('r')!, /overlaps/, 'its top at 0.82 m: overlapping');
  assert.equal(tuck(radiator, {...table, h: 0.9}), true, 'under a higher top');
});
test('furniture at a wall: snaps to the corner and the middle within snap (depends on zoom)', () => {
  const p = two();
  const b = {id: 'b', model: 'bed', w: 1.6, d: 2.1, h: 1, rot: 0, x: 0, y: 0};
  const at = (x: number, snap: number): WallSnap => snapToWall(p, b, [x, 0.4], false, snap);
  const lo = at(1, 0.25).x;
  assert.equal(at(lo + 0.15, 0.25).x, lo, 'zoomed out: pulled into the corner, as before');
  assert.ok(Math.abs(at(lo + 0.15, 0.03).x - lo - 0.15) < 0.026, 'zoomed in: stays where it was put');
  const c = at(1.6, 0.25);
  assert.ok(c.mid && Math.abs(c.x - 1.5) < 1e-3, 'near the middle of the wall: centered');
  assert.ok(!at(1.6, 0.03).mid);
});
test('a point on a straight wall (a cut ended there) is no corner: furniture and a strip go along the whole wall', () => {
  type Corner = [number, number];
  const room = (polygon: Corner[]): ReturnType<typeof emptyPlan> => ({
    ...emptyPlan(),
    rooms: [{id: 'r', name: 'R', polygon}],
  });
  const whole = room([
    [0, 0],
    [4.6, 0],
    [4.6, 3.2],
    [0, 3.2],
  ]);
  // the same room, its top wall split at 1.9 and 2.3 (a 40 cm piece), its left one at 1.5
  const split = room([
    [0, 0],
    [4.6, 0],
    [4.6, 3.2],
    [2.3, 3.2],
    [1.9, 3.2],
    [0, 3.2],
    [0, 1.5],
  ]);
  const sofa = {id: 's', model: 'sofa', w: 2.2, d: 0.95, h: 0.85, rot: 0, x: 0, y: 0};
  for (const x of [0.5, 1.4, 1.9, 2.1, 2.6, 4]) {
    const p: Point = [x, 2.6];
    assert.deepEqual(snapToWall(split, sofa, p), snapToWall(whole, sofa, p), `the sofa dropped at x = ${x}`);
  }
  assert.deepEqual(stripOnWall(split, [2.1, 3]), stripOnWall(whole, [2.1, 3]));
});
test('kitchen modules: flush with a neighbor along the wall; a wall-hung one conflicts only if it overlaps in height too', () => {
  const p = two();
  const a = {id: 'a', model: 'kitchenBase', w: 1.2, d: 0.6, h: 0.9, rot: 0, x: 0, y: 0};
  Object.assign(a, snapToWall(p, a, [1.2, 0.4], false, 0.03));
  p.furniture.push(a);
  const s = {id: 's', model: 'kitchenSink', w: 0.6, d: 0.6, h: 0.9, rot: 0, x: 0, y: 0};
  const r = snapToWall(p, s, [a.x + 0.92, 0.4], false, 0.05);
  assert.ok(Math.abs(r.x - (a.x + 0.9)) < 0.004 && r.edge, 'snaps flush on the right');
  const tall = {id: 't', model: 'fridge', w: 0.6, d: 0.65, h: 1.85, rot: 0, x: a.x, y: a.y};
  const up: FurnitureItem = {id: 'u', model: 'kitchenWall', w: 1.2, d: 0.35, h: 0.7, rot: 0, x: a.x, y: a.y};
  p.furniture.push(up);
  assert.ok(!furnitureConflicts(p).has('u'), 'wall cabinets above base cabinets are fine');
  p.furniture = [tall, up];
  assert.ok(furnitureConflicts(p).has('u'), 'wall cabinets below the top of the fridge overlap');
  up.z = 1.9;
  assert.ok(!furnitureConflicts(p).has('u'), 'raised above the fridge: fine');
});
test('corner sofa is L-shaped on the plan: a table in the recess does not overlap; curtains at a window are centered and conflict with nothing', () => {
  const p = migrate({
    rooms: [
      {
        id: 'r',
        name: 'R',
        polygon: [
          [0, 0],
          [5, 0],
          [5, 4],
          [0, 4],
        ],
      },
    ],
    openings: [{kind: 'window', a: [1.5, 4], b: [3.5, 4]}],
  });
  const sc: FurnitureItem = {id: 's', model: 'sofaCorner', w: 2.7, d: 1.65, h: 0.85, rot: 0, x: 2, y: 1.2};
  const tc = {id: 't', model: 'tableCoffee', w: 0.8, d: 0.5, h: 0.42, rot: 0, x: 2.6, y: 0.8};
  assert.equal(footRects(sc).length, 2);
  p.furniture = [sc, tc];
  assert.equal(furnitureConflicts(p).size, 0, 'the recess is free');
  tc.x = 1;
  assert.ok(furnitureConflicts(p).has('t'), 'on the chaise: overlaps');
  sc.mx = true;
  assert.ok(!furnitureConflicts(p).has('t'), 'mirrored: the chaise is on the right');
  const cu = {id: 'c', model: 'curtains', w: 2, d: 0.14, h: 2.55, rot: 0, x: 0, y: 0};
  const r = snapToWall(p, cu, [2.55, 3.8], false, 0.1);
  assert.ok(
    Math.abs(r.x - 2.5) < 1e-3 && Math.abs(r.win! - 2) < 1e-6,
    'centered on the window, the window width is known',
  );
  Object.assign(cu, r);
  p.furniture = [cu, {id: 'b', model: 'bed', w: 1.6, d: 2.1, h: 1, rot: 180, x: 2.5, y: 2.9}];
  assert.ok(
    !furnitureConflicts(p).has('c') && !furnitureConflicts(p).has('b'),
    'a bed by a window with curtains is fine',
  );
});
test('U-shaped sofa: three arms, the table inside is free; a rug under furniture does not conflict', () => {
  const p = migrate({
    rooms: [
      {
        id: 'r',
        name: 'R',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 5],
          [0, 5],
        ],
      },
    ],
    openings: [],
  });
  const u = {id: 'u', model: 'sofaU', w: 3.4, d: 1.7, h: 0.85, rot: 0, x: 3, y: 1.2};
  const t = {id: 't', model: 'tableCoffee', w: 1, d: 0.55, h: 0.42, rot: 0, x: 3, y: 0.8};
  assert.equal(footRects(u).length, 3);
  p.furniture = [u, t, {id: 'g', model: 'rug', w: 2.5, d: 2, h: 0.012, rot: 0, x: 3, y: 1.5}];
  assert.equal(furnitureConflicts(p).size, 0);
  t.x = 1.6;
  assert.ok(furnitureConflicts(p).has('t'), 'on the left chaise: overlaps');
});
test('door: conflicts only on the leaf side; an air conditioner above the door does not', () => {
  const p = two();
  const F = (id: string, model: string, x: number, o: Partial<FurnitureItem> = {}): FurnitureItem => ({
    id,
    model,
    w: 0.5,
    d: 0.4,
    h: 0.5,
    rot: 0,
    x,
    y: 1.4,
    ...o,
  });
  p.furniture = [F('l', 'nightstand', 2.5), F('r', 'nightstand', 3.6)];
  const c = furnitureConflicts(p);
  assert.equal(
    [c.has('l'), c.has('r')].filter(Boolean).length,
    1,
    '45 cm from the door it conflicts on one side only',
  );
  p.furniture = [F('a', 'aircon', 2.84, {w: 0.8, d: 0.22, h: 0.29, z: 2.15, rot: 270})];
  assert.ok(!furnitureConflicts(p).has('a'));
});
test('wall finish: by name, per room, per edge; the edge follows corners and splits; edge map', () => {
  const p = two();
  const [a, b] = p.rooms;
  b.name = 'Bathroom';
  assert.equal(roomWall(a).k, 'paintWarm');
  assert.equal(roomWall(b).k, 'tileWhite', 'bathroom: tiles');
  a.wall = 'paintSage';
  a.wf = a.polygon.map((_, i) => (i === 2 ? {k: 'brickRed'} : null));
  assert.equal(sideWall(a, 0).k, 'paintSage');
  assert.ok(sideWall(a, 2).own && sideWall(a, 2).k === 'brickRed');
  addCorner(p, a, 0, 0.5);
  assert.equal(a.wf.length, a.polygon.length);
  assert.equal(a.wf[4]?.k, 'brickRed', 'brick stays on the same edge after a new corner');
  const f = bakeFinish(p.rooms)!;
  const [x0, y0, sx, sy] = f.box;
  const W = f.tex.image.width;
  // the maps are filled in (a texture made from data)
  const map = f.tex.image.data!;
  const at = (x: number, y: number): number =>
    map[(Math.floor((y - y0) * sy * f.tex.image.height) * W + Math.floor((x - x0) * sx * W)) * 4];
  const tab = f.tab.image.data!;
  const stacks = f.stk.image.data!;
  const col = (stack: number): string => {
    const id = stacks[stack * 4];
    return [tab[id * 4], tab[id * 4 + 1], tab[id * 4 + 2]].join(',');
  }; // the stack's lowest finish
  assert.equal(
    col(at(1.5, 4 - 0.14)),
    WALL_KINDS.brickRed.base.join(','),
    'brick along the top wall of room A',
  );
  assert.equal(col(at(1.5, 0.14)), WALL_KINDS.paintSage.base.join(','), 'sage along the bottom one');
  assert.equal(col(at(4.5, 0.14)), WALL_KINDS.tileWhite.base.join(','), 'tiles in the bathroom');
  assert.equal(at(1.5, 2), 0, 'no finish in the middle of the room');
});
test('finish keys from a file: only the kinds themselves, not keys every object has', () => {
  const p = two();
  const [a, b] = p.rooms;
  b.name = 'Bathroom';
  const guessedFloor = floorKind(a);
  Object.assign(a, {
    floor: 'toString',
    wall: 'constructor',
    wf: a.polygon.map(() => ({k: 'hasOwnProperty'})),
  });
  assert.equal(floorKind(a), guessedFloor, 'an unknown floor is guessed from the name');
  assert.equal(roomWall(a).k, 'paintWarm', 'an unknown wall is guessed from the name');
  assert.equal(sideWall(a, 0).own, false, 'an unknown side finish is as the room');
  b.floor = 'woodDark';
  b.wall = 'brickRed';
  assert.equal(isFloorKind(b.floor), true);
  assert.equal(isWallKind(b.wall), true);
});
test('under a desk: a chair and a mobile pedestal slide in, a monitor stands on the desk, a loft bed goes above the desk', () => {
  const p = two();
  const desk = {id: 'd', model: 'desk', w: 1.2, d: 0.6, h: 0.75, rot: 0, x: 1.5, y: 0.4};
  const F = (
    id: string,
    model: string,
    w: number,
    d: number,
    h: number,
    x: number,
    y: number,
    o: Partial<FurnitureItem> = {},
  ): FurnitureItem => ({id, model, w, d, h, rot: 0, x, y, ...o});
  p.furniture = [
    desk,
    F('c', 'chairDesk', 0.62, 0.62, 1.05, 1.3, 0.6),
    F('t', 'pedestal', 0.4, 0.5, 0.58, 1.95, 0.4),
    F('m', 'monitor', 0.62, 0.2, 0.45, 1.3, 0.2),
  ];
  assert.equal(furnitureConflicts(p).size, 0, 'chair and pedestal under the desk, monitor on the desk');
  p.furniture = [desk, F('w', 'dresser', 0.6, 0.45, 0.85, 1.5, 0.5)];
  assert.ok(furnitureConflicts(p).has('w'), 'a dresser does not slide under a desk');
  p.furniture = [desk, F('l', 'loftBed', 2.05, 1, 0.55, 1.1, 0.6)];
  assert.ok(!furnitureConflicts(p).has('l'), 'loft bed above the desk');
});
test('a new room is counterclockwise', () => {
  const p = two();
  const r = addRoom(p, [
    [0, 5],
    [0, 8],
    [3, 8],
    [3, 5],
  ]);
  assert.equal(r.polygon[1][0], 3);
});

// ---------- wall thickness ----------
const mpA = (mp: MultiPolygon): number =>
  mp.reduce(
    (s, [o, ...h]) =>
      s + Math.abs(area(o.slice(0, -1))) - h.reduce((t, r) => t + Math.abs(area(r.slice(0, -1))), 0),
    0,
  );
const pair = (): PlanCore => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  add2(p, [
    [0, 0],
    [3, 0],
    [3, 3],
    [0, 3],
  ]);
  add2(p, [
    [3, 0],
    [6, 0],
    [6, 3],
    [3, 3],
  ]);
  return p;
};
test('shared wall: 10 cm when flush, a 20 cm thickness pushes both rooms apart equally', () => {
  const p = pair();
  const A = p.rooms[0];
  const i = A.polygon.findIndex((v, k) => v[0] === 3 && A.polygon[(k + 1) % 4][0] === 3);
  const w = wallInfo(p, A, i);
  assert.equal(w.interior, true);
  assert.ok(Math.abs(w.t - 0.1) < 1e-6);
  setWallThickness(p, w, 0.2);
  const w2 = wallInfo(p, A, i);
  assert.ok(Math.abs(w2.t - 0.2) < 1e-6, `${w2.t}`);
  assert.ok(Math.abs(Math.max(...A.polygon.map(v => v[0])) - 2.95) < 1e-6);
  assert.ok(Math.abs(Math.min(...p.rooms[1].polygon.map(v => v[0])) - 3.05) < 1e-6);
});
test('a thicker exterior wall adds wall area, rooms stay the same', () => {
  const p = pair();
  const A = p.rooms[0];
  const before = JSON.stringify(A.polygon);
  const w0 = mpA(wallsAt(buildPlan2d(p.rooms, [])));
  const i = A.polygon.findIndex((v, k) => v[1] === 0 && A.polygon[(k + 1) % 4][1] === 0);
  setWallThickness(p, wallInfo(p, A, i), 0.64);
  assert.equal(JSON.stringify(A.polygon), before);
  assert.ok(Math.abs(wallInfo(p, A, i).t - 0.64) < 1e-6);
  assert.ok(mpA(wallsAt(buildPlan2d(p.rooms, []))) > w0 + 0.9, 'walls grew by ~3 m × 0.34 m');
});
test('an overlapping new room backs off to a 12 cm partition', () => {
  const p = pair();
  p.wall = {inner: 0.12};
  p.rooms.pop();
  const B = add2(p, [
    [2.97, 0],
    [6, 0],
    [6, 3],
    [2.97, 3],
  ]);
  settleRoom(p, B);
  assert.ok(Math.abs(Math.min(...B.polygon.map(v => v[0])) - 3.02) < 1e-6, JSON.stringify(B.polygon));
  assert.equal(validate(p.rooms).length, 0);
});
test('rotating the whole plan by 90°: same areas and thicknesses, furniture rotated', () => {
  const p = pair();
  p.furniture.push({id: 'f', model: 'bed', x: 1, y: 1, w: 1.6, d: 2, h: 1, rot: 0});
  const a0 = p.rooms.map(r => Math.abs(area(r.polygon)));
  rotatePlan(p, [3, 1.5], Math.PI / 2);
  assert.deepEqual(
    p.rooms.map(r => +Math.abs(area(r.polygon)).toFixed(4)),
    a0.map(a => +a.toFixed(4)),
  );
  assert.equal(p.furniture[0].rot, 90);
  assert.ok(Math.abs(p.furniture[0].x - 3.5) < 1e-6 && Math.abs(p.furniture[0].y + 0.5) < 1e-6);
  assert.equal(validate(p.rooms).length, 0);
});
test('new room: an edge almost in line with the neighboring one (23 cm) snaps into line', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  add2(p, [
    [0, 0],
    [2.3, 0],
    [2.3, 4.2],
    [0, 4.2],
  ]);
  const B = add2(p, [
    [2.4, 1],
    [5, 1],
    [5, 3.97],
    [2.4, 3.97],
  ]);
  const adj = settleRoom(p, B);
  assert.ok(Math.abs(Math.max(...B.polygon.map(v => v[1])) - 4.2) < 1e-6, JSON.stringify(B.polygon));
  assert.equal(adj.filter(x => x.kind === 'align').length, 1);
  assert.ok(Math.abs(adj[0].d - 0.23) < 1e-6);
  // the bottom of the second room is 1 m higher: that is not “almost”, left alone
  assert.ok(Math.abs(Math.min(...B.polygon.map(v => v[1])) - 1) < 1e-6);
});
test('split a room with a line: two flush rooms, a 10 cm partition, areas add up', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const A = add2(p, [
    [0, 0],
    [6, 0],
    [6, 3],
    [0, 3],
  ]);
  const ch = cutChord(A, [2, 1.5], [0, 1]);
  assert.deepEqual(ch, [
    [2, 0],
    [2, 3],
  ]);
  const [a, b] = splitRoom(p, A, ...ch!)!;
  assert.equal(p.rooms.length, 2);
  assert.deepEqual(
    [Math.abs(area(a.polygon)), Math.abs(area(b.polygon))].sort((x, y) => x - y),
    [6, 12],
  );
  assert.equal(validate(p.rooms).length, 0);
  const i = a.polygon.findIndex((v, k) => v[0] === 2 && a.polygon[(k + 1) % a.polygon.length][0] === 2);
  const w = wallInfo(p, a, i);
  assert.equal(w.interior, true);
  assert.ok(Math.abs(w.t - 0.1) < 1e-6);
});
test('add a corner and drag half the wall: a right-angle step, the other half stays put', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const A = add2(p, [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ]);
  const top = A.polygon.findIndex((v, k) => v[1] === 3 && A.polygon[(k + 1) % 4][1] === 3);
  const k = addCorner(p, A, top, 0.5);
  assert.equal(validate(p.rooms).length, 0, 'a double point is not an error');
  // the half after the double point: edge k → k+1 (zero length), then k+1 → k+2
  const half = k + 1;
  const edges: EdgeRef[] = [[A, half], ...linkedEdges(p, A, half)];
  assert.equal(edges.length, 1, 'the other half is not linked');
  moveEdges(edges, snapshot(p), [0, 1], -1);
  assert.equal(validate(p.rooms).length, 0);
  assert.ok(Math.abs(Math.abs(area(A.polygon)) - 10) < 1e-6, '4×3 minus 2×1');
});
test('merge two rooms: a window and a door of the room that goes stay where they are', () => {
  const plan: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const kitchen = add2(
    plan,
    [
      [0, 0],
      [6, 0],
      [6, 3],
      [0, 3],
    ],
    'Kitchen',
  );
  const livingRoom = add2(
    plan,
    [
      [0, 3.1],
      [6, 3.1],
      [6, 8],
      [0, 8],
    ],
    'Living room',
  );
  addOpening(plan, kitchen, 0, 2, 'window');
  addOpening(plan, kitchen, 1, 1.5, 'door');
  const placesBefore = plan.openings.map(opening => openingCoords(plan.rooms, opening)!);
  const merged = mergeRooms(plan, wallInfo(plan, kitchen, 2), livingRoom);
  assert.equal(merged?.id, livingRoom.id);
  plan.openings.forEach((opening, i) => {
    const place = openingCoords(plan.rooms, opening)!;
    const middle = (c: {a: Point; b: Point}): Point => [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
    const [x, y] = middle(place);
    const [wasX, wasY] = middle(placesBefore[i]);
    assert.ok(Math.hypot(x - wasX, y - wasY) < 0.02, `${opening.kind} moved to ${x}, ${y}`);
  });
});

test('merge two rooms across a shared wall: one L-shaped room, named after the larger one', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const big = add2(
    p,
    [
      [4, 0],
      [6, 0],
      [6, 6],
      [4, 6],
    ],
    'Hallway',
  );
  const small = add2(
    p,
    [
      [0, 0],
      [3.9, 0],
      [3.9, 2],
      [0, 2],
    ],
    'Piece',
  );
  const i = small.polygon.findIndex(
    (v, k) => Math.abs(v[0] - 3.9) < 1e-9 && Math.abs(small.polygon[(k + 1) % 4][0] - 3.9) < 1e-9,
  );
  const r = mergeRooms(p, wallInfo(p, small, i));
  assert.ok(r);
  assert.equal(p.rooms.length, 1);
  assert.equal(r.name, 'Hallway');
  assert.ok(Math.abs(Math.abs(area(r.polygon)) - (12 + 7.8 + 0.2)) < 1e-6, String(area(r.polygon)));
  assert.equal(r.polygon.length, 6);
  assert.equal(validate(p.rooms).length, 0);
});
test('fit the plan to the photo scale: area scales by k², the wall between rooms stays the same', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const A = add2(p, [
    [0, 0],
    [12, 0],
    [12, 9],
    [0, 9],
  ]);
  const B = add2(p, [
    [12, 0],
    [20, 0],
    [20, 9],
    [12, 9],
  ]);
  scalePlan(p, [0, 0], 1 / 3);
  assert.ok(Math.abs(Math.abs(area(A.polygon)) - 12) < 1e-6);
  const i = A.polygon.findIndex((v, k) => v[0] === 4 && A.polygon[(k + 1) % 4][0] === 4);
  assert.ok(Math.abs(wallInfo(p, A, i).t - 0.1) < 1e-6);
});
test('wall segment: on a wall with two neighbors “Remove wall” joins only the one under the cursor', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const A = add2(
    p,
    [
      [0, 0],
      [6, 0],
      [6, 3],
      [0, 3],
    ],
    'Bottom',
  );
  add2(
    p,
    [
      [0, 3],
      [3, 3],
      [3, 6],
      [0, 6],
    ],
    'Left',
  );
  add2(
    p,
    [
      [3, 3],
      [6, 3],
      [6, 6],
      [3, 6],
    ],
    'Right',
  );
  const i = A.polygon.findIndex((v, k) => v[1] === 3 && A.polygon[(k + 1) % 4][1] === 3);
  assert.equal(new Set(wallInfo(p, A, i).B.map(([r]) => r)).size, 2, 'the whole wall borders two rooms');
  const tLeft = A.polygon[i][0] > A.polygon[(i + 1) % 4][0] ? 0.75 : 0.25;
  const w = wallAt(p, A, i, tLeft);
  assert.equal(w.neighbor!.name, 'Left');
  const r = mergeRooms(p, w);
  assert.ok(r);
  assert.equal(p.rooms.length, 2);
  assert.equal(validate(p.rooms).length, 0);
});
test('deleting an enclosed strip gives its area to a neighbor, no hole', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  add2(
    p,
    [
      [0, 3.3],
      [5, 3.3],
      [5, 6],
      [0, 6],
    ],
    'Top',
  );
  const s = add2(
    p,
    [
      [0, 3],
      [5, 3],
      [5, 3.3],
      [0, 3.3],
    ],
    'Strip',
  );
  add2(
    p,
    [
      [0, 0],
      [5, 0],
      [5, 3],
      [0, 3],
    ],
    'Bottom',
  );
  // a full-width strip touches exterior walls only at its ends (90% of its boundary is neighbors): it also goes to a neighbor, the apartment is not torn in half
  assert.ok(absorbRoom(p, s));
  assert.equal(p.rooms.length, 2);
  assert.equal(validate(p.rooms).length, 0);
  // a balcony (one shared wall out of four) is not a “leftover piece”: it is deleted as usual
  const b: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  add2(
    b,
    [
      [0, 0],
      [5, 0],
      [5, 4],
      [0, 4],
    ],
    'Room',
  );
  const bal = add2(
    b,
    [
      [0, 4],
      [5, 4],
      [5, 5.2],
      [0, 5.2],
    ],
    'Balcony',
  );
  assert.equal(absorbRoom(b, bal), null);
  const q: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  add2(
    q,
    [
      [0, 0],
      [2, 0],
      [2, 5],
      [0, 5],
    ],
    'L',
  );
  add2(
    q,
    [
      [3, 0],
      [5, 0],
      [5, 5],
      [3, 5],
    ],
    'R',
  );
  add2(
    q,
    [
      [2, 3],
      [3, 3],
      [3, 5],
      [2, 5],
    ],
    'T',
  );
  add2(
    q,
    [
      [2, 0],
      [3, 0],
      [3, 2.7],
      [2, 2.7],
    ],
    'B',
  );
  const mid = add2(
    q,
    [
      [2, 2.7],
      [3, 2.7],
      [3, 3],
      [2, 3],
    ],
    'Middle',
  );
  const r = absorbRoom(q, mid);
  assert.ok(r);
  assert.equal(q.rooms.length, 4);
  assert.equal(validate(q.rooms).length, 0);
});
test('a room deleted gives its area to its neighbour even when it is the larger one: the neighbour stays', () => {
  // a hall in the middle, smaller rooms all round it: the hall was kept for being larger, and the neighbour went instead
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const square = (x0: number, y0: number, x1: number, y1: number): Outline => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const hall = add2(p, square(2, 2, 6, 6), 'Hall');
  add2(p, square(0, 0.5, 8, 2), 'South');
  add2(p, square(6, 2, 8, 6), 'East');
  add2(p, square(0, 6, 8, 7.5), 'North');
  add2(p, square(0, 2, 2, 6), 'West');
  const to = absorbRoom(p, hall);
  assert.ok(to);
  assert.notEqual(to.name, 'Hall');
  assert.equal(p.rooms.length, 4);
  assert.ok(!p.rooms.some(room => room.id === hall.id));
  assert.ok(p.rooms.includes(to));
});
test('a wall does not “see” a neighbor through a narrow room between them', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const top = add2(
    p,
    [
      [0, 1],
      [3, 1],
      [3, 4],
      [0, 4],
    ],
    'Hallway',
  );
  add2(
    p,
    [
      [0, 0.62],
      [3, 0.62],
      [3, 0.9],
      [0, 0.9],
    ],
    'Narrow',
  );
  add2(
    p,
    [
      [0, -2],
      [3, -2],
      [3, 0.52],
      [0, 0.52],
    ],
    'Bottom',
  );
  const i = top.polygon.findIndex((v, k) => v[1] === 1 && top.polygon[(k + 1) % 4][1] === 1);
  const names = linkedEdges(p, top, i).map(([r]) => r.name);
  assert.deepEqual(names, ['Narrow']);
  assert.equal(wallAt(p, top, i, 0.5).neighbor!.name, 'Narrow');
});
test('a solid room (shaft) stays wall mass: walls grow by exactly its area', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  add2(
    p,
    [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
    'Kitchen',
  );
  const sh = add2(
    p,
    [
      [4, 3],
      [4.8, 3],
      [4.8, 4],
      [4, 4],
    ],
    'Shaft',
  );
  const w0 = mpA(wallsAt(buildPlan2d(p.rooms, [])));
  sh.solid = true;
  const w1 = mpA(wallsAt(buildPlan2d(p.rooms, [])));
  assert.ok(w1 - w0 > 0.5 && w1 - w0 < 0.8 + 0.01, `${w0} → ${w1}`);
});
test('window and door: placed at the click point, never overlap each other or extend past the wall', () => {
  const p = pair();
  const A = p.rooms[0];
  const B = p.rooms[1];
  const bot = A.polygon.findIndex((v, k) => v[1] === 0 && A.polygon[(k + 1) % 4][1] === 0);
  const mid = A.polygon.findIndex((v, k) => v[0] === 3 && A.polygon[(k + 1) % 4][0] === 3);
  const sAt = (x: number): number => (A.polygon[bot][0] < x ? x - A.polygon[bot][0] : A.polygon[bot][0] - x);
  // a 140 cm window centered on the click; right at a corner it shifts to fit
  const w = addOpening(p, A, bot, sAt(1.5), 'window', {outer: true});
  assert.ok(w);
  assert.equal(+(w.at.s1 - w.at.s0).toFixed(3), 1.4);
  const w2 = addOpening(p, A, bot, sAt(2.9), 'window', {outer: true});
  assert.ok(w2);
  assert.ok(
    Math.min(w2.at.s0, w2.at.s1) >= Math.max(w.at.s0, w.at.s1) - 1e-6 ||
      Math.max(w2.at.s0, w2.at.s1) <= Math.min(w.at.s0, w.at.s1) + 1e-6,
    'no overlap',
  );
  assert.ok(w2.at.s1 - w2.at.s0 < 1.4, 'shrank to the free space');
  // a window's top is the usual 2.40 m, under a ceiling lower than that 10 cm under it; a door's is its own
  assert.equal(w.top, 2.4);
  assert.equal(openingTop({wall: {height: 2.3}}, 'window'), 2.2);
  assert.equal(openingTop({wall: {height: 2.3}}, 'door'), 2.1);
  // a click on an existing opening does nothing
  assert.equal(addOpening(p, A, bot, sAt(1.5), 'window', {outer: true}), null);
  // a door between rooms: 80 cm; a second opening cannot take the same spot from the neighbor's side of the wall
  const d = addOpening(p, A, mid, 1.5, 'door');
  assert.ok(d);
  assert.equal(+(d.at.s1 - d.at.s0).toFixed(3), 0.8);
  const j = B.polygon.findIndex((v, k) => v[0] === 3 && B.polygon[(k + 1) % 4][0] === 3);
  const back = B.polygon[j][1] < B.polygon[(j + 1) % 4][1] ? 1.5 : 1.5;
  assert.equal(addOpening(p, B, j, back, 'door'), null);
  // width: the center stays put, it never grows beyond the free space
  setOpeningWidth(p, d, 0.9);
  assert.equal(+(d.at.s1 - d.at.s0).toFixed(3), 0.9);
  assert.equal(+((d.at.s0 + d.at.s1) / 2).toFixed(3), 1.5);
  setOpeningWidth(p, d, 10);
  const g = openingGap(p, d)!;
  assert.ok(Math.abs(d.at.s1 - d.at.s0 - (g[1] - g[0])) < 1e-6);
  // the door leaf cycles through 4 positions
  const s0 = d.swing;
  turnDoor(d);
  turnDoor(d);
  turnDoor(d);
  turnDoor(d);
  assert.equal(d.swing, s0);
  // splitting a room keeps every opening, and each has an id
  splitRoom(p, A, [1.5, 0], [1.5, 3]);
  assert.equal(p.openings.filter(o => openingCoords(p.rooms, o)).length, p.openings.length);
  assert.ok(migrate(p).openings.every(o => o.id));
});
test('name and HA area: lights are not placed by themselves; auto-placed ones are removed on change; a repeated name becomes “Bedroom 2”', () => {
  const p = pair();
  const [A, B] = p.rooms;
  const lamp = (id: string, area: string): PlanLight => ({
    id,
    area,
    kind: 'point',
    h: 2.5,
    placed: false,
    points: [],
    segments: [],
    room: null,
  });
  p.lights = [lamp('k1', 'kitchen'), lamp('k2', 'kitchen'), lamp('b1', 'bedroom')];
  setRoomArea(p, A, 'kitchen', 'Kitchen');
  assert.equal(A.name, 'Kitchen');
  assert.equal(A.area, 'kitchen');
  assert.ok(
    p.lights.every(l => !l.placed),
    'lights were not placed by themselves',
  );
  // the kitchen lights were auto-placed, then one was moved by hand; the room turned out to be a bedroom
  autoPlaceLights(p, a => (a === 'kitchen' ? A : null));
  const moved = p.lights[1];
  delete moved.auto;
  setRoomArea(p, A, 'bedroom', 'Bedroom');
  assert.equal(p.lights[0].placed, false);
  assert.equal(moved.placed, true);
  assert.equal(p.lights[2].placed, false);
  // a plain name without an area; a repeat gets a number
  setRoomArea(p, B, null, 'Bedroom');
  assert.equal(B.name, 'Bedroom 2');
  assert.equal(B.area, undefined);
});
test('two areas in a room: the boundary divides it, moves, and is recomputed when the room is edited', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const r = add2(
    p,
    [
      [0, 0],
      [6, 0],
      [6, 4],
      [0, 4],
    ],
    'Kitchen-living room',
  );
  const zp = setZone(r, [
    [2, 0],
    [2, 4],
  ]);
  assert.ok(zp);
  const A = (x: Outline): number => Math.abs(area(x));
  assert.ok(Math.abs(A(zp.zone) + A(zp.main) - 24) < 1e-6);
  assert.ok([8, 16].includes(Math.round(A(zp.zone))));
  const z0 = {...r.zone!};
  const was = Math.round(A(zp.zone));
  assert.ok(moveZone(r, z0, 1));
  const z1 = zoneParts(r)!;
  assert.ok(Math.abs(A(z1.zone) - was) > 3.9, 'the boundary moved by 1 m');
  assert.equal(moveZone(r, z0, -10), false, 'not beyond the room over the main part');
  assert.deepEqual(zoneParts(r)!.ch, z1.ch, 'the boundary stays where it was');
  // dragged back over the zone's own part to under 30 cm of it: no division; out again in the same drag: back, link kept
  r.zone = {...z0, area: 'kitchen'};
  const linked = {...r.zone};
  assert.ok(moveZone(r, linked, 1.8));
  assert.equal(r.zone, undefined, 'the zone part would be 20 cm: the division is gone');
  assert.ok(moveZone(r, linked, 1));
  // read afresh: the assertion above narrowed r.zone to undefined
  const back = (r as {zone?: RoomZone}).zone;
  assert.equal(back?.area, 'kitchen', 'dragged out again: the division and its link come back');
  r.zone = {...z0};
  // the room was narrowed: the boundary still divides it
  r.polygon = [
    [0, 0],
    [5, 0],
    [5, 4],
    [0, 4],
  ];
  assert.ok(zoneParts(r));
  // the boundary ended up outside: no division
  r.polygon = [
    [4, 0],
    [6, 0],
    [6, 4],
    [4, 4],
  ];
  r.zone = {...z0};
  assert.equal(zoneParts(r), null);
  // when the drag ends, a division that no longer crosses its room goes, with its part's link
  const other = add2(
    p,
    [
      [10, 0],
      [12, 0],
      [12, 4],
      [10, 4],
    ],
    'Hall',
  );
  setZone(other, [
    [11, 0],
    [11, 4],
  ]);
  r.zone = {...z0, area: 'kitchen'};
  assert.deepEqual(dropLostZones(p), [r.id]);
  assert.equal(r.zone, undefined);
  assert.ok(other.zone, 'a division that still crosses its room stays');
});
test('dragging a region edge: the strip cut off along the edge is the second part', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const r = add2(
    p,
    [
      [0, 0],
      [6, 0],
      [6, 4],
      [0, 4],
    ],
    'Kitchen-living room',
  );
  const top = r.polygon.findIndex((v, k) => v[1] === 4 && r.polygon[(k + 1) % 4][1] === 4);
  assert.ok(zoneFromEdge(r, top, 1.5));
  const zp = zoneParts(r)!;
  assert.ok(Math.abs(Math.abs(area(zp.zone)) - 9) < 1e-6, 'a 6×1.5 strip along the top edge');
  assert.ok(zp.zone.every(q => q[1] >= 2.5 - 1e-6));
  assert.equal(zoneFromEdge(r, top, 0.1), true);
  assert.equal(r.zone, undefined, 'under 30 cm: no division');
  assert.equal(zoneFromEdge(r, top, 3.9), false, 'the second part would be narrower than 30 cm: not allowed');
});

/** A hall along the bottom (4 × 1.4 m), a kitchen and a bathroom above it, the bathroom's door into the hall; all linked. */
function hallWithBathroom(): {p: PlanCore; hall: Room; kitchen: Room; bath: Room; bottom: number} {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const hall = add2(p, box(0, 0, 4, 1.4), 'Hall');
  const kitchen = add2(p, box(0, 1.4, 2, 5), 'Kitchen');
  const bath = add2(p, box(2, 1.4, 4, 5), 'Bathroom');
  hall.area = 'hall';
  kitchen.area = 'kitchen';
  bath.area = 'bath';
  const bottom = bath.polygon.findIndex((v, k) => v[1] === 1.4 && bath.polygon[(k + 1) % 4][1] === 1.4);
  addOpening(p, bath, bottom, 1, 'door');
  return {p, hall, kitchen, bath, bottom};
}

test("a bathroom's part said to be the hall joins the hall: a wall where the division was, the door through it", () => {
  const {p, hall, bath, bottom} = hallWithBathroom();
  // the plan drew the hall's nook into the bathroom: its lower 1.6 m divided off
  assert.ok(zoneFromEdge(bath, bottom, 1.6));
  assert.ok(zonePartBeside(p, bath, hall));
  const joined = joinZonePart(p, bath, hall);
  assert.ok(joined);
  assert.equal(joined.id, hall.id, 'the hall keeps its id');
  assert.equal(p.rooms.length, 3);
  const bathNow = p.rooms.find(r => r.id === bath.id)!;
  const hallNow = p.rooms.find(r => r.id === hall.id)!;
  assert.deepEqual(
    [bathNow.name, bathNow.area, hallNow.name, hallNow.area],
    ['Bathroom', 'bath', 'Hall', 'hall'],
  );
  assert.equal(bathNow.zone, undefined);
  assert.ok(
    bathNow.polygon.every(q => q[1] > 2.9),
    'the bathroom starts at the division',
  );
  assert.ok(Math.abs(area(hallNow.polygon)) > 4 * 1.4 + 2 * 1.5, 'the hall took the nook');
  assert.equal(validate(p.rooms).length, 0);
  const onOldWall = p.openings.filter(o => {
    const c = openingCoords(p.rooms, o);
    return c && Math.abs((c.a[1] + c.b[1]) / 2 - 1.4) < 0.05;
  });
  assert.deepEqual(onOldWall, [], 'the door between the nook and the hall went with its wall');
  const door = p.openings.find(o => o.at.room === bath.id && o.kind === 'door');
  assert.ok(door, 'the bathroom has a door into the hall again');
  const ends = openingCoords(p.rooms, door)!;
  assert.ok(Math.abs((ends.a[0] + ends.b[0]) / 2 - 3) < 0.05, 'where the old door was');
  assert.ok(Math.abs(door.at.s1 - door.at.s0 - 0.8) < 1e-6, 'of the usual width');
});

test('a part with no wall to that room does not join it, and the plan stays as it was', () => {
  const {p, hall, bath} = hallWithBathroom();
  const top = bath.polygon.findIndex((v, k) => v[1] === 5 && bath.polygon[(k + 1) % 4][1] === 5);
  assert.ok(zoneFromEdge(bath, top, 1.2));
  const before = JSON.stringify(p);
  assert.equal(zonePartBeside(p, bath, hall), false);
  assert.equal(joinZonePart(p, bath, hall), null);
  assert.equal(JSON.stringify(p), before);
});

test('splitting can carve out a 10 × 10 cm column', () => {
  const p: PlanCore = {rooms: [], openings: [], furniture: [], lights: []};
  const r = add2(p, [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ]);
  const first = splitRoom(p, r, [0.1, 0], [0.1, 2]);
  assert.ok(first);
  const strip = first.find(r => Math.abs(area(r.polygon)) < 0.21)!;
  const second = splitRoom(p, strip, [0, 0.1], [0.1, 0.1]);
  assert.ok(second);
  assert.ok(second.some(r => Math.abs(Math.abs(area(r.polygon)) - 0.01) < 1e-8));
});

// How far a point is from the nearest edge of an outline and its holes.
const clear = (p: Outline, q: Point, holes: Outline[] = []): number =>
  Math.min(...[p, ...holes].flatMap(g => g.map((a, i) => sdist(q, g[(i + g.length - 1) % g.length], a)[0])));
test('room label: centered in a simple room; in an L-shaped room or one with a shaft, in the roomy part, not in a wall', () => {
  assert.deepEqual(
    labelPoint([
      [0, 0],
      [6, 0],
      [6, 2],
      [0, 2],
    ]),
    [3, 1],
  );
  // L: the wide part on the left, a narrow tail at the top right; the vertex average lies near the inner corner
  const L: Outline = [
    [0, 0],
    [4, 0],
    [4, 1],
    [1.2, 1],
    [1.2, 4],
    [0, 4],
  ];
  const q = labelPoint(L);
  assert.ok(inside(q, L) && clear(L, q) > 0.5, `L: ${q}`);
  // a 1×1 shaft in the middle of a 4×3 room: the label is neither on the shaft nor right next to it
  const R: Outline = [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ];
  const S: Outline = [
    [1.5, 1],
    [2.5, 1],
    [2.5, 2],
    [1.5, 2],
  ];
  const w = labelPoint(R, [S]);
  assert.ok(!inside(w, S) && clear(R, w, [S]) > 0.4, `shaft: ${w}`);
});
test('stacked: wall cabinets above base cabinets get a switcher in the panel; a sofa on a rug and side-by-side nightstands do not', () => {
  const p = two();
  const base = {id: 'b', model: 'kitchenBase', w: 1.2, d: 0.6, h: 0.9, rot: 0, x: 1.5, y: 0.35};
  const up = {id: 'u', model: 'kitchenWall', w: 1.2, d: 0.35, h: 0.7, rot: 0, x: 1.5, y: 0.23};
  const mw = {id: 'm', model: 'microwave', w: 0.5, d: 0.38, h: 0.3, rot: 0, x: 1.2, y: 0.3};
  const n1 = {id: 'n1', model: 'nightstand', w: 0.5, d: 0.4, h: 0.55, rot: 0, x: 0.5, y: 3};
  const n2 = {id: 'n2', model: 'nightstand', w: 0.5, d: 0.4, h: 0.55, rot: 0, x: 1, y: 3};
  p.furniture = [
    up,
    base,
    mw,
    n1,
    n2,
    {id: 'r', model: 'rug', w: 2, d: 1.4, h: 0.012, rot: 0, x: 1.5, y: 2.5},
    {id: 's', model: 'sofa', w: 2, d: 0.9, h: 0.8, rot: 0, x: 1.5, y: 2.5},
  ];
  assert.deepEqual(
    stackOf(p, up).map(f => f.id),
    ['b', 'm', 'u'],
    'bottom to top: base cabinets, a microwave on the countertop, wall cabinets',
  );
  assert.deepEqual(
    stackOf(p, p.furniture[6]).map(f => f.id),
    ['s'],
    'a rug under the sofa does not count',
  );
  assert.deepEqual(
    stackOf(p, n1).map(f => f.id),
    ['n1'],
    'side by side at the same height is not stacked',
  );
});
test('a chair and a table snap to a wall only when almost touching; a wardrobe snaps from afar, as before', () => {
  const p = two();
  const ch = {id: 'c', model: 'chairCushion', w: 0.45, d: 0.52, h: 0.85, rot: 30, x: 0, y: 0};
  const wd = {id: 'w', model: 'wardrobe', w: 1, d: 0.6, h: 2, rot: 0, x: 0, y: 0};
  let r = snapToWall(p, ch, [1.5, 0.05 + 0.26 + 0.4], false);
  assert.equal(r.rot, 30, '40 cm from the wall: stays as it was');
  assert.ok(!r.wall);
  r = snapToWall(p, ch, [1.5, 0.05 + 0.26 + 0.05], false);
  assert.ok(r.wall, 'almost touching: snaps to the wall');
  r = snapToWall(p, wd, [1.5, 0.05 + 0.3 + 0.4], false);
  assert.ok(r.wall, 'a wardrobe is pulled to the wall even from 40 cm');
});
test('a light near the room center: pulled to the center within 12 px on screen, but no farther than 25 cm', () => {
  const p = two();
  const L: Pick<PlanLight, 'points'> = {points: [[0, 0]]};
  const c: Point = [1.5, 2]; // center of the 3×4 room A
  const far = snapLightPoint(p, L, [1.5 + 0.2, 2], {tol: 8 / 40}); // zoomed out (40 px/m): 12 px = 30 cm → capped at 25 cm
  assert.deepEqual(far.p, c, 'zoomed out: pulled in from 20 cm off center');
  const near = snapLightPoint(p, L, [1.5 + 0.2, 2], {tol: 8 / 200}); // zoomed in (200 px/m): 12 px = 6 cm
  assert.notDeepEqual(near.p, c, 'zoomed in: stays where it was put');
  assert.deepEqual(
    snapLightPoint(p, L, [1.5 + 0.3, 2], {tol: 8 / 20}).p.map(v => +v.toFixed(2)),
    [1.8, 2],
    'beyond 25 cm: not pulled even when zoomed out',
  );
});

test('a door in the middle of a thick wall opens to the side its room is on, whatever the order of its ends (homes check, D-061)', () => {
  // living room and balcony 25 cm apart: the door sits 12.5 cm from the living room's edge
  const bothWays: Segment[] = [
    [
      [0.9, -0.125],
      [1.6, -0.125],
    ],
    [
      [1.6, -0.125],
      [0.9, -0.125],
    ],
  ];
  for (const ends of bothWays) {
    const p = migrate({
      rooms: [
        {
          id: 'liv',
          name: 'Living room',
          polygon: [
            [0, 0],
            [4, 0],
            [4, 4],
            [0, 4],
          ],
        },
        {
          id: 'bal',
          name: 'Balcony',
          polygon: [
            [0, -1.25],
            [4, -1.25],
            [4, -0.25],
            [0, -0.25],
          ],
        },
      ],
      openings: [{kind: 'door', a: ends[0], b: ends[1]}],
      furniture: [{id: 'c', model: 'patioChair', x: 1.2, y: -0.75, rot: 0, w: 0.56, d: 0.58, h: 0.82}],
    });
    const o = p.openings[0];
    assert.equal(o.at.room, 'liv');
    const n = openingOut(p.rooms, openingCoords(p.rooms, o)!);
    assert.ok(n[1] < 0, 'outward points to the balcony');
    assert.equal(furnitureConflicts(p).size, 0, 'the chair on the balcony is not in the leaf’s way');
  }
});

test("a plan the app saved by itself on opening — lights from HA, none placed — is not the owner's work to continue", () => {
  const light = {id: 'l1', entity: 'light.l1', name: 'Plinth light', placed: false, points: [], segments: []};
  const opened = {rooms: [], openings: [], furniture: [], lights: [light], sensors: [], devices: []};
  assert.equal(hasOwnerWork(opened as never), false);
  assert.equal(hasOwnerWork({...opened, lights: [{...light, placed: true}]} as never), true);
  assert.equal(hasOwnerWork({...opened, rooms: [{id: 'r1'}]} as never), true);
  assert.equal(hasOwnerWork({...opened, furniture: [{id: 'f1'}]} as never), true);
});

test('two rooms merged across a slanted wall: no side of a millimetre is left where it was', () => {
  for (const wall of [undefined, {inner: 0.2}]) {
    const plan = migrate({
      rooms: [
        {
          id: 'whole',
          name: 'Whole',
          polygon: [
            [0, 0],
            [6, 0],
            [6, 4],
            [0, 4],
          ],
        },
      ],
      wall,
    });
    const [kept, added] = splitRoom(plan, plan.rooms[0], [2, 0], [4, 4])!;
    // the outer walls stay on their lines, whatever the angle of the wall between
    const levels = [...kept.polygon, ...added.polygon].map(p => p[1]);
    assert.ok(
      levels.every(y => y === 0 || y === 4),
      `${levels}`,
    );
    const merged = mergeRooms(plan, wallAt(plan, added, added.polygon.length - 1, 0.5))!;
    assert.deepEqual(validate(plan.rooms), []);
    assert.ok(Math.abs(Math.abs(area(merged.polygon)) - 24) < 0.02);
    if (!wall) assert.equal(merged.polygon.length, 4);
  }
});
test('two rooms merged whose outer walls are 3 cm out of line: one straight wall, and none of the next room taken', () => {
  const plan = migrate({
    rooms: [
      {
        id: 'left',
        name: 'Left',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 5],
          [0, 5],
        ],
        wt: [null, null, null, 0.4],
      },
      {
        id: 'right',
        name: 'Right',
        polygon: [
          [4, 0.03],
          [6, 0.03],
          [6, 5],
          [4, 5],
        ],
      },
      {
        id: 'top',
        name: 'Top',
        polygon: [
          [0, 5],
          [6, 5],
          [6, 8],
          [0, 8],
        ],
      },
    ],
  });
  const side = plan.rooms[0].polygon.findIndex(p => p[0] === 4 && p[1] === 0);
  const merged = mergeRooms(plan, wallAt(plan, plan.rooms[0], side, 0.5))!;
  assert.deepEqual(validate(plan.rooms), []);
  assert.equal(merged.polygon.length, 4, 'the step is gone, and no wall has turned');
  const isSquare = merged.polygon.every((p, k) => {
    const q = merged.polygon[(k + 1) % 4];
    return p[0] === q[0] || p[1] === q[1];
  });
  assert.ok(isSquare, JSON.stringify(merged.polygon));
  assert.ok(merged.wt?.includes(0.4), 'the outer wall is as thick as it was');
});
test('a cut that would end in a window moves to beside it; one clear of the openings stays', () => {
  const plan = migrate({
    rooms: [
      {
        id: 'whole',
        name: 'Whole',
        polygon: [
          [0, 0],
          [10, 0],
          [10, 4],
          [0, 4],
        ],
      },
    ],
  });
  const [whole] = plan.rooms;
  const window = addOpening(plan, whole, 0, 5, 'window')!;
  window.at = {...window.at, s0: 4, s1: 6};
  const upright: Vector = [0, 1];
  assert.deepEqual(besideOpenings(plan, whole, [2, 1], upright), [2, 1]);
  const left = besideOpenings(plan, whole, [4.6, 1], upright);
  assert.ok(Math.abs(left[0] - 3.95) < 1e-9, `half a wall from its left end: ${left}`);
  const right = besideOpenings(plan, whole, [5.6, 1], upright);
  assert.ok(Math.abs(right[0] - 6.05) < 1e-9, `half a wall from its right end: ${right}`);
  assert.deepEqual(besideOpenings(plan, whole, [5, 2], [1, 0]), [5, 2], 'along the window');
  const [kept, added] = splitRoom(plan, whole, [right[0], 0], [right[0], 4], {open: true})!;
  assert.ok(kept && added);
  const {a, b} = openingCoords(plan.rooms, plan.openings[0])!;
  assert.ok(Math.abs(Math.abs(b[0] - a[0]) - 2) < 1e-6, 'the window is whole');
});
test('a room of two areas split along its border: each room is linked to the area it was', () => {
  for (const left of [true, false]) {
    const plan = migrate({
      rooms: [
        {
          id: 'whole',
          name: 'Living room',
          area: 'living',
          polygon: [
            [0, 0],
            [8, 0],
            [8, 4],
            [0, 4],
          ],
          zone: {a: [3, 0], b: [3, 4], area: 'kitchen', left},
        },
      ],
    });
    const [whole] = plan.rooms;
    const division = zoneParts(whole)!;
    const rooms = splitRoom(plan, whole, [3, 0], [3, 4], {open: true})!;
    splitDivision(plan, rooms, division, id => id.toUpperCase());
    const kitchen = plan.rooms.find(r => r.area === 'kitchen')!;
    const living = plan.rooms.find(r => r.area === 'living')!;
    assert.equal(kitchen.name, 'KITCHEN');
    assert.equal(living.name, 'Living room');
    assert.equal(Math.min(...kitchen.polygon.map(p => p[0])), left ? 0 : 3);
    assert.ok(!kitchen.zone && !living.zone);
  }
});
