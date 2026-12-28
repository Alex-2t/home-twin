// What a floor under another leaves uncovered (overhang.ts), and how the 3D view's floors under the one shown take it
// (plan-scene.ts lowerStoreys): a plain mass under an upper floor reaching past the one below, no ceiling over a terrace.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {joined, openToSky, overhang} from './overhang.ts';
import {lowerStoreys} from './plan-scene.ts';
import {addStorey, shownStorey, withStoreyShown} from './storeys.ts';
import {emptyPlan, migrate} from './plan.ts';
import type {FurnitureItem, MultiPolygon, Plan, Room} from './types.ts';

const rect = (x0: number, y0: number, x1: number, y1: number): MultiPolygon => [
  [
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ],
  ],
];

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

/** Total area of a multipolygon's outer rings, metres² (the test shapes have no holes). */
function area(shape: MultiPolygon): number {
  let sum = 0;
  for (const polygon of shape) {
    const ring = polygon[0];
    let twice = 0;
    for (let i = 0; i + 1 < ring.length; i++)
      twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    sum += Math.abs(twice) / 2;
  }
  return sum;
}

test('the part of an upper floor past the floor under it is filled, reaching back to it with no gap', () => {
  const filler = overhang(rect(0, 0, 13, 8), rect(0, 0, 10, 8));
  assert.ok(Math.abs(area(filler) - 3 * 8) < 0.01, `area ${area(filler)}`);
  assert.equal(area(overhang(rect(0, 0, 10, 8), rect(0, 0, 13, 8))), 0, 'nothing over no floor');
});

test('two floors drawn a few centimetres apart are one wall over the other: no mass', () => {
  assert.deepEqual(overhang(rect(0.06, -0.05, 10.06, 7.95), rect(0, 0, 10, 8)), []);
});

test('a strip too narrow to be a part of the building is left out, a real piece beside it kept', () => {
  // 10 cm along one side (left out), a 2 × 3 m piece past another (kept)
  const over = joined(rect(0, 0, 10.1, 8), rect(-2, 2, 0, 5));
  const filler = overhang(over, rect(0, 0, 10, 8));
  assert.ok(Math.abs(area(filler) - 6) < 0.05, `area ${area(filler)}`);
});

test('a detached building reaching past no part of the floor below gets no mass under it', () => {
  const over = joined(rect(0, 0, 10, 8), rect(20, 0, 23, 8));
  assert.equal(area(overhang(over, rect(0, 0, 10, 8))), 0, 'nothing of the detached building');
});

test('a detached outbuilding on the ground floor gets no basement-sized block under it', () => {
  const ground = migrate({
    ...emptyPlan(),
    rooms: [room('house', 0, 0, 6, 8), room('workshop', 12, 0, 15, 6)],
  });
  const {plan, id} = addStorey(ground, {name: 'Basement', level: -1});
  const basement = withStoreyShown(plan, id);
  basement.rooms = [room('cellar', 1, 1, 5, 7)];
  const shownGround = withStoreyShown(basement, shownStorey(ground).id);
  const filler = lowerStoreys(shownGround)[0].filler ?? [];
  const xs = filler.flatMap(polygon => polygon.flatMap(ring => ring.map(([x]) => x)));
  assert.ok(area(filler) > 0, 'the house still stands on its mass past the cellar');
  assert.ok(
    xs.every(x => x < 10),
    `filler reaches x=${Math.max(...xs)}`,
  );
});

test('a room with a railing for a wall is open to the sky', () => {
  assert.equal(openToSky({...room('t', 0, 0, 4, 3), rail: [1.1, 0, 0, 0]}), true);
  assert.equal(openToSky(room('r', 0, 0, 4, 3)), false);
  assert.equal(openToSky({...room('s', 0, 0, 1, 1), solid: true, rail: [1.1]}), false);
});

/** Two floors: the lower one a room and a terrace beside it (a railing on its outer edges), a sofa on the terrace. */
function penthouse(upperWide: number, balcony = false): Plan {
  const lower = migrate({
    ...emptyPlan(),
    rooms: [room('in', 0, 0, 6, 8), {...room('terrace', 6.1, 0, 10, 8), rail: [1.1, 1.1, 1.1, 0]}],
  });
  lower.furniture.push({
    id: 'lounger',
    model: 'sofa',
    x: 8,
    y: 4,
    w: 2,
    d: 0.9,
    h: 0.8,
    rot: 0,
  } as FurnitureItem);
  const {plan, id} = addStorey(lower, {name: 'Upper', level: 1});
  const upper = withStoreyShown(plan, id);
  upper.rooms = balcony
    ? [room('up', 0, 0, 6, 8), {...room('balcony', -upperWide, 0, -0.1, 8), rail: [1.1, 0, 1.1, 1.1]}]
    : [room('up', -upperWide, 0, 6, 8)];
  return upper;
}

test('drawn as a block, a floor under the one shown keeps its terrace and what stands on it, with no ceiling over them', () => {
  const [block] = lowerStoreys(penthouse(0));
  assert.deepEqual(
    block.outdoor?.rooms.map(each => each.id),
    ['terrace'],
  );
  assert.deepEqual(
    block.outdoor?.items.map(item => item.id),
    ['lounger'],
  );
  assert.equal(block.filler, undefined, 'the upper floor stands on the lower one');
  // the wall between the room and the terrace is the house's front from the terrace: drawn, though a partition
  assert.ok((block.outdoor?.bands.length ?? 0) > 0);
  assert.ok(block.walls.interior.length >= (block.outdoor?.bands.length ?? 0));
  // the whole home drawn at once draws every room anyway
  assert.equal(lowerStoreys(penthouse(0), 'stacked')[0].outdoor, undefined);
});

test('an upper floor reaching past the one under it stands on the building mass there; side by side it does not', () => {
  const [block] = lowerStoreys(penthouse(3));
  // 3 m past the lower floor's outer wall, the whole depth of the floor with its outer walls (about 8.5 m)
  const filled = area(block.filler ?? []);
  assert.ok(filled > 3 * 8 && filled < 3 * 9, `area ${filled}`);
  assert.ok(lowerStoreys(penthouse(3), 'stacked')[0].filler);
  assert.equal(lowerStoreys(penthouse(3), 'apart')[0].filler, undefined);
});

test('a balcony reaching past the floor under it has nothing under it', () => {
  assert.equal(lowerStoreys(penthouse(2, true))[0].filler, undefined);
});

test('a one-storey wing beside the upper floor is told apart, so its ceiling can thin under its roof', () => {
  const garage = migrate({...emptyPlan(), rooms: [room('in', 0, 0, 6, 8), room('garage', 6.1, 0, 10, 8)]});
  const {plan, id} = addStorey(garage, {name: 'Upper', level: 1});
  const upper = withStoreyShown(plan, id);
  upper.rooms = [room('up', 0, 0, 6, 8)];
  const wing = area(lowerStoreys(upper)[0].wing ?? []);
  assert.ok(wing > 3.8 * 8 && wing < 4.5 * 9, `area ${wing}`);
  assert.equal(lowerStoreys(upper, 'stacked')[0].wing, undefined, 'the whole home has no ceilings');
  upper.rooms = [room('up', 0, 0, 10, 8)];
  assert.ok(area(lowerStoreys(upper)[0].wing ?? []) < 0.5, 'a floor over all of it');
});
