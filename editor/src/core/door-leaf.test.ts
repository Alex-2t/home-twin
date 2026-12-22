// The leaves of the doors with a door sensor (D-149): which leaf a door has, which way and how far it opens, what is in its way,
// and how the drawn leaf follows the sensor.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  DOOR_LEAF,
  clearForLeaf,
  doorHang,
  doorLeafKind,
  freeDegrees,
  leafAtRest,
  leafMoving,
  leafOutline,
  leafPivot,
  leafShown,
  saysItsSwing,
  sendLeaf,
} from './door-leaf.ts';
import type {Doorway} from './door-leaf.ts';
import {openingCoords, openingOut} from './geometry.ts';
import {planWalls} from './plan-scene.ts';
import {SWING, migrate} from './plan.ts';
import type {FurnitureItem, Opening, Outline, PlacedOpening, Plan, Point} from './types.ts';

const near = (actual: Point, expected: Point, message?: string): void => {
  const apart = Math.hypot(actual[0] - expected[0], actual[1] - expected[1]);
  assert.ok(apart < 1e-6, `${message ?? 'point'}: ${actual} is not ${expected}`);
};

// a doorway 0.8 m wide along x in a wall whose faces are 5 and 20 cm from its line; its room is north of it (y up)
const doorway: Doorway = {a: [1, 0], b: [1.8, 0], outOfRoom: [0, -1], faceInRoom: 0.05, faceBeyond: 0.2};
const door = (extra: Partial<Opening> = {}, width = 0.8) => ({
  kind: 'door' as const,
  a: [1, 0] as Point,
  b: [1 + width, 0] as Point,
  at: {room: 'r', edge: 0, s0: 1, s1: 1 + width, d: 0},
  ...extra,
});
const alwaysClear = (): boolean => true;

test('which leaf a door has: one, two in a wide doorway, panes that slide; none in a window or a garage door', () => {
  assert.equal(doorLeafKind(door()), 'one');
  assert.equal(doorLeafKind(door({swing: 2})), 'one');
  assert.equal(doorLeafKind(door({swing: 0}, 1.3)), 'two');
  assert.equal(doorLeafKind(door({leaf: false})), 'one', 'a sensor on it: there is a door');
  assert.equal(doorLeafKind(door({glass: true, swing: 0})), 'one');
  assert.equal(doorLeafKind(door({glass: true, leaf: false})), 'sliding', 'as the plan draws it (D-128)');
  assert.equal(doorLeafKind(door({glass: true}, 2.4)), 'sliding');
  assert.equal(doorLeafKind({...door(), kind: 'window'}), null);
  assert.equal(doorLeafKind(door({garage: true}, 2.5)), null);
});

test('a leaf turns about its hinges on the face of the wall it opens from', () => {
  for (const {hinge, out} of SWING) {
    const pivot = leafPivot(doorway, hinge, out);
    const face = out ? -0.2 : 0.05;
    const hingeX = hinge ? 1.8 : 1;
    near(pivot.at, [hingeX, face], 'the hinges');
    const shut = leafOutline(pivot, 0.8, 0);
    near(shut[1], [hinge ? 1 : 1.8, face], 'shut, its far end is at the other side of the doorway');
    const intoWall = out ? DOOR_LEAF.thickness : -DOOR_LEAF.thickness;
    near(shut[3], [hingeX, face + intoWall], 'and it stands in the wall');
    const square = leafOutline(pivot, 0.8, 90);
    near(square[1], [hingeX, face + (out ? -0.8 : 0.8)], 'square to the wall, into the side it opens to');
    // the leaf's thickness lies over the doorway, clear of the casing beside it
    near(square[3], [hingeX + (hinge ? -1 : 1) * DOOR_LEAF.thickness, face], 'the back of its hinge edge');
  }
});

test('a door the plan draws with a leaf opens as drawn, even with something in its way', () => {
  for (const [swing, {hinge, out}] of SWING.entries()) {
    const hang = doorHang(door({swing}), doorway, 4, alwaysClear);
    assert.deepEqual(hang, {hinge, out, openDegrees: DOOR_LEAF.openDegrees});
  }
  const blocked = doorHang(door({swing: 1}), doorway, 4, () => false);
  assert.deepEqual(blocked, {hinge: 1, out: false, openDegrees: DOOR_LEAF.leastOpenDegrees}, 'ajar at least');
  assert.equal(saysItsSwing(door({leaf: false})), false);
  assert.equal(saysItsSwing(door({}, 1.6)), false, 'a wide "door" of an old plan');
});

test('a door the plan draws with no leaf takes the way it opens furthest; of ways as good, a new door’s', () => {
  const noLeaf = door({leaf: false});
  assert.deepEqual(doorHang(noLeaf, doorway, 4, alwaysClear), {hinge: 0, out: false, openDegrees: 82});
  // the room's other corner is nearer
  assert.equal(doorHang(noLeaf, doorway, 2, alwaysClear).hinge, 1);
  // nothing may stand in the room: it opens out of it
  const roomTaken = (leaf: Outline): boolean => leaf[1][1] < 0;
  assert.equal(doorHang(noLeaf, doorway, 4, roomTaken).out, true);
});

test('a leaf stops at the first thing in its way, not beyond it', () => {
  const pivot = leafPivot(doorway, 0, false);
  const tipAt = (leaf: Outline): number => Math.atan2(leaf[1][1] - 0.05, leaf[1][0] - 1) * (180 / Math.PI);
  const stopped = freeDegrees(pivot, 0.8, leaf => tipAt(leaf) < 45 || tipAt(leaf) > 60);
  assert.ok(stopped < 45 && stopped >= DOOR_LEAF.leastOpenDegrees, `${stopped}`);
  assert.equal(freeDegrees(pivot, 0.8, alwaysClear), DOOR_LEAF.openDegrees);
});

// a room of 3 × 3 m with its door near the corner of the south wall
const homeWith = (furniture: Partial<FurnitureItem>[]): {plan: Plan; opening: PlacedOpening} => {
  const plan = migrate({
    rooms: [
      {
        id: 'r',
        name: 'Room',
        polygon: [
          [0, 0],
          [3, 0],
          [3, 3],
          [0, 3],
        ],
      },
    ],
    openings: [{id: 'o', kind: 'door', a: [0.3, 0], b: [1.1, 0], bottom: 0, top: 2.1, swing: 0}],
    furniture: furniture.map((item, index) => ({id: `f${index}`, rot: 0, ...item})),
  } as Parameters<typeof migrate>[0]);
  return {plan, opening: openingCoords(plan.rooms, plan.openings[0]) as PlacedOpening};
};
const opensIn = ({plan, opening}: ReturnType<typeof homeWith>): number => {
  const {g} = planWalls(plan);
  const way: Doorway = {
    a: opening.a,
    b: opening.b,
    outOfRoom: openingOut(plan.rooms, opening),
    faceInRoom: 0.05,
    faceBeyond: 0.2,
  };
  const {hinge, out} = doorHang(opening, way, 3, alwaysClear);
  return freeDegrees(leafPivot(way, hinge, out), 0.8, leaf =>
    clearForLeaf(leaf, opening, g, plan.rooms, plan.furniture),
  );
};

test('furniture as high as the leaf is in its way; a rug, a curtain and a cabinet over the door are not', () => {
  assert.equal(opensIn(homeWith([])), DOOR_LEAF.openDegrees);
  const wardrobe = {model: 'wardrobe', x: 0.9, y: 0.75, w: 0.5, d: 0.5, h: 2};
  assert.ok(opensIn(homeWith([wardrobe])) < DOOR_LEAF.openDegrees);
  assert.equal(opensIn(homeWith([{...wardrobe, model: 'rug', h: 0.02}])), DOOR_LEAF.openDegrees);
  assert.equal(opensIn(homeWith([{...wardrobe, model: 'curtains'}])), DOOR_LEAF.openDegrees);
  assert.equal(opensIn(homeWith([{...wardrobe, z: 2.15, h: 0.4}])), DOOR_LEAF.openDegrees, 'over the door');
});

test('a wall across its way stops a leaf', () => {
  const plan = migrate({
    rooms: [
      {
        id: 'r',
        name: 'Corridor',
        // 0.7 m deep: a leaf of 0.8 m does not open square to its wall
        polygon: [
          [0, 0],
          [3, 0],
          [3, 0.7],
          [0, 0.7],
        ],
      },
    ],
    openings: [{id: 'o', kind: 'door', a: [0.3, 0], b: [1.1, 0], bottom: 0, top: 2.1, swing: 0}],
  } as Parameters<typeof migrate>[0]);
  const opening = openingCoords(plan.rooms, plan.openings[0]) as PlacedOpening;
  const opens = opensIn({plan, opening});
  assert.ok(opens < 60 && opens > DOOR_LEAF.leastOpenDegrees, `${opens}`);
});

test('the drawn leaf follows the sensor: gently there, and back from halfway', () => {
  let motion = leafAtRest(false);
  assert.equal(leafShown(motion, 5000), 0);
  assert.equal(leafMoving(motion, 5000), false);
  motion = sendLeaf(motion, true, 1000);
  assert.equal(leafShown(motion, 1000), 0);
  assert.equal(leafShown(motion, 1000 + DOOR_LEAF.swingMs / 2), 0.5);
  assert.equal(leafMoving(motion, 1000 + DOOR_LEAF.swingMs / 2), true);
  assert.equal(sendLeaf(motion, true, 1200), motion, 'told the same again, it goes on');
  const halfway = 1000 + DOOR_LEAF.swingMs / 2;
  const back = sendLeaf(motion, false, halfway);
  assert.equal(leafShown(back, halfway), 0.5, 'it turns back from where it is');
  assert.equal(leafShown(back, halfway + DOOR_LEAF.swingMs), 0);
  // a tablet that drew no frame meanwhile finds it where it should be
  assert.equal(leafShown(motion, 60_000), 1);
  assert.equal(leafMoving(motion, 60_000), false);
});
