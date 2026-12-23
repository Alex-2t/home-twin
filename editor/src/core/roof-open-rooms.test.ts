// The roof beside a terrace left open (core/roof-open-rooms.ts): it covers the house's wall to the terrace and nothing of the
// terrace. A user's flat roof left that wall bare, with a slit into the rooms behind it (a report of 2026-12-23).
import test from 'node:test';
import assert from 'node:assert/strict';
import {migrate} from './plan.ts';
import {roofParts} from './roof.ts';
import {storeysOf} from './storeys.ts';
import type {Plan, Point, Room, RoofPlan} from './types.ts';

const room = (id: string, polygon: Point[], rail?: Room['rail']): Room => ({id, name: id, polygon, rail});

/** The corners of the flat roof's only part, its outline and its courtyards', to the centimetre, with `Terrace` left open. */
function roofCorners(rooms: Room[]): string[][] {
  const plan: Plan = migrate({rooms, openings: [], furniture: []});
  const floor = storeysOf(plan)[0].id;
  const roof: RoofPlan = {form: 'flat', rooms: {[`${floor}/Terrace`]: false}};
  const parts = roofParts(plan, roof);
  assert.equal(parts.length, 1);
  const corner = ([x, y]: Point): string => `${+x.toFixed(2)},${+y.toFixed(2)}`;
  return parts[0].rings.map(ring => ring.map(corner).sort());
}
const corners = (...points: string[]): string[] => points.sort();

/** An L-shaped house: a bedroom behind the terrace, a hall beside it. */
const BEDROOM: Point[] = [
  [0, 4],
  [5, 4],
  [5, 8],
  [0, 8],
];
const HALL: Point[] = [
  [5, 0],
  [11, 0],
  [11, 8],
  [5, 8],
];
const TERRACE: Point[] = [
  [0, 0],
  [5, 0],
  [5, 4],
  [0, 4],
];

test('the roof goes over the walls between the house and an open terrace, to their faces on the terrace', () => {
  const rooms = [room('Bedroom', BEDROOM), room('Hall', HALL), room('Terrace', TERRACE, [1, null, null, 1])];
  const outline = corners('-0.25,3.95', '4.95,3.95', '4.95,-0.25', '11.25,-0.25', '11.25,8.25', '-0.25,8.25');
  assert.deepEqual(roofCorners(rooms), [outline]);
  // the same rooms drawn the other way round
  const reversed = rooms.map(each => ({...each, polygon: [...each.polygon].reverse(), rail: undefined}));
  assert.deepEqual(roofCorners(reversed), [outline]);
});

test('rooms drawn with thick walls between them: the roof still ends at the walls’ faces', () => {
  const rooms = [
    room('Bedroom', [
      [0, 4.2],
      [4.8, 4.2],
      [4.8, 8],
      [0, 8],
    ]),
    room('Hall', HALL),
    room('Terrace', [
      [0, 0],
      [4.7, 0],
      [4.7, 3.9],
      [0, 3.9],
    ]),
  ];
  assert.deepEqual(roofCorners(rooms), [
    corners('-0.25,3.85', '4.65,3.85', '4.65,-0.25', '11.25,-0.25', '11.25,8.25', '-0.25,8.25'),
  ]);
});

test('a balcony on a long wall leaves the roof’s edge along that wall, with no notches at the balcony’s ends', () => {
  const rooms = [
    room('Living', [
      [0, 0],
      [8, 0],
      [8, 5],
      [0, 5],
    ]),
    room('Terrace', [
      [2, 5],
      [6, 5],
      [6, 6.5],
      [2, 6.5],
    ]),
  ];
  assert.deepEqual(roofCorners(rooms), [
    // under the balcony's wall the roof goes to the wall's face, 5 cm over the line between the rooms
    corners(
      '-0.25,-0.25',
      '8.25,-0.25',
      '8.25,5.25',
      '6.27,5.25',
      '6.27,5.05',
      '1.73,5.05',
      '1.73,5.25',
      '-0.25,5.25',
    ),
  ]);
});

test('a terrace round the house’s corner and a patio inside the house', () => {
  const roundCorner = [
    room('Living', [
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
    ]),
    room('Terrace', [
      [4, 0],
      [7, 0],
      [7, 6],
      [0, 6],
      [0, 3],
      [4, 3],
    ]),
  ];
  assert.deepEqual(roofCorners(roundCorner), [
    corners('-0.25,-0.25', '4.05,-0.25', '4.05,3.05', '-0.25,3.05'),
  ]);
  const patio = [
    room('North', [
      [0, 5],
      [9, 5],
      [9, 8],
      [0, 8],
    ]),
    room('South', [
      [0, 0],
      [9, 0],
      [9, 2],
      [0, 2],
    ]),
    room('West', [
      [0, 2],
      [3, 2],
      [3, 5],
      [0, 5],
    ]),
    room('East', [
      [6, 2],
      [9, 2],
      [9, 5],
      [6, 5],
    ]),
    room('Terrace', [
      [3, 2],
      [6, 2],
      [6, 5],
      [3, 5],
    ]),
  ];
  assert.deepEqual(roofCorners(patio), [
    corners('-0.25,-0.25', '9.25,-0.25', '9.25,8.25', '-0.25,8.25'),
    corners('3.05,2.05', '5.95,2.05', '5.95,4.95', '3.05,4.95'),
  ]);
});

test('a house at an angle: one outline, with no slit left along the slanting walls', () => {
  const turned = (polygon: Point[]): Point[] =>
    polygon.map(([x, y]): Point => [x * 0.866 - y * 0.5, x * 0.5 + y * 0.866]);
  const rooms = [
    room('Bedroom', turned(BEDROOM)),
    room('Hall', turned(HALL)),
    room('Terrace', turned(TERRACE)),
  ];
  assert.equal(roofCorners(rooms).length, 1);
});
