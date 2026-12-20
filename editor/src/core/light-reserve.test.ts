import {test} from 'node:test';
import assert from 'node:assert/strict';
import {floorLightReserve} from './light-reserve.ts';
import type {PlanLight} from './types.ts';

test('the lighting reserve uses the largest floor per type, with the same spot and strip limits as the renderer', () => {
  const lamp: PlanLight = {
    id: 'row',
    room: 'kitchen',
    placed: true,
    h: 2.4,
    form: 'spots',
    points: [
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    segments: [],
  };
  const strip: PlanLight = {
    ...lamp,
    id: 'strip',
    form: 'strip',
    segments: [
      [
        [0, 0],
        [1, 0],
      ],
      [
        [1, 0],
        [1, 0.1],
      ],
      [
        [1, 0.1],
        [2, 0.1],
      ],
    ],
  };
  const at = {room: 'kitchen', edge: 1, s0: 0, s1: 1, d: 0};
  const result = floorLightReserve([
    {
      lights: [lamp, strip, {...lamp, id: 'side', with: 'strip'}],
      openings: [{id: 'window', kind: 'window', at}],
    },
    {
      lights: [
        {
          ...lamp,
          points: [
            [0, 0],
            [0, 1],
          ],
        },
        {...lamp, form: 'ceiling'},
        {...strip, placed: false},
      ],
      openings: [],
    },
  ]);
  assert.deepEqual(result, {lamps: {PointLight: 1, RectAreaLight: 4, SpotLight: 2}, windows: 1});
});
