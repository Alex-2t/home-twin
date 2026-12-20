// A tap near a lamp's fitting in the open room finds that lamp; one further off, another room's lamp, a lamp not placed or
// part of another fixture, are not found.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LAMP_REACH_PX, lampTipSpot, lampUnder, lampsOnScreen} from './lamp-tap.ts';
import type {LampOnScreen, ToScreen} from './lamp-tap.ts';
import type {PlanLight} from '../core/types.ts';

// A plain view from above: a metre is 100 pixels, the height draws nothing.
const fromAbove: ToScreen = ([x, y]) => [x * 100, y * 100];

function lamp(id: string, extra: Partial<PlanLight> = {}): PlanLight {
  return {id, room: 'living', placed: true, h: 2.7, points: [[1, 1]], segments: [], ...extra};
}

test("only the open room's placed lamps with a height can be tapped", () => {
  const lights: PlanLight[] = [
    lamp('ceiling'),
    lamp('kitchen', {room: 'kitchen'}),
    lamp('not placed', {placed: false}),
    lamp('part of ceiling', {with: 'ceiling'}),
    lamp('skipped', {skip: true}),
    lamp('no height', {h: undefined}),
    lamp('strip', {
      points: [],
      segments: [
        [
          [0, 3],
          [4, 3],
        ],
      ],
    }),
  ];
  const lamps = lampsOnScreen(lights, 'living', fromAbove);
  assert.deepEqual(
    lamps.map(found => found.id),
    ['ceiling', 'strip'],
  );
  assert.deepEqual(lamps[1].segments, [
    [
      [0, 300],
      [400, 300],
    ],
  ]);
});

test('a spot behind the camera is left out', () => {
  const behind: ToScreen = ([x]) => (x > 2 ? null : [x * 100, 0]);
  const lights = [
    lamp('spots', {
      points: [
        [1, 0],
        [3, 0],
      ],
    }),
  ];
  assert.deepEqual(lampsOnScreen(lights, 'living', behind)[0].points, [[100, 0]]);
});

test('a tap finds the nearest lamp within reach, by its points or the pieces of its line', () => {
  const lamps: LampOnScreen[] = [
    {id: 'pendant', points: [[100, 100]], segments: []},
    {id: 'floor lamp', points: [[130, 100]], segments: []},
    {
      id: 'strip',
      points: [],
      segments: [
        [
          [0, 300],
          [400, 300],
        ],
      ],
    },
  ];
  assert.equal(lampUnder(lamps, [104, 100]), 'pendant');
  assert.equal(lampUnder(lamps, [122, 100]), 'floor lamp', 'the nearer of two');
  assert.equal(lampUnder(lamps, [250, 290]), 'strip', 'beside the middle of a line');
  assert.equal(lampUnder(lamps, [100, 100 + LAMP_REACH_PX + 1]), null, 'just out of reach');
  assert.equal(lampUnder(lamps, [420, 300 + LAMP_REACH_PX]), null, 'past the end of a line');
  assert.equal(lampUnder([], [0, 0]), null);
});

test("a lamp's tip sits over the spot of its fitting nearest the pointer", () => {
  const spots: LampOnScreen = {
    id: 'spots',
    points: [
      [5, 6],
      [50, 6],
    ],
    segments: [],
  };
  assert.deepEqual(lampTipSpot(spots, [45, 10]), [50, 6], 'the nearer of two spots');
  const strip: LampOnScreen = {
    id: 'strip',
    points: [],
    segments: [
      [
        [0, 300],
        [400, 300],
      ],
    ],
  };
  assert.deepEqual(lampTipSpot(strip, [320, 310]), [320, 300], 'by the finger, not at the middle');
  assert.deepEqual(lampTipSpot(strip, [500, 300]), [400, 300], 'at the end nearest');
  assert.equal(lampTipSpot({id: 'nothing', points: [], segments: []}, [0, 0]), null);
});
