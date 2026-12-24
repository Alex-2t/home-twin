// The way up a staircase (stairs.ts stairClimb), for the view from inside: every kind, however it is turned, is climbed evenly
// from the floor before its first step to the floor past its last one, over its steps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pointIn} from './geometry.ts';
import {outline} from './layout.ts';
import {stairClimb, stairSteps} from './stairs.ts';
import type {STAIR_MODELS} from './catalog.ts';
import type {FurnitureItem} from './types.ts';

const HEIGHT = 2.8;
// a staircase of each kind at a usual size, metres
const SIZES: Record<(typeof STAIR_MODELS)[number], {w: number; d: number}> = {
  stairs: {w: 0.9, d: 3.2},
  stairsL: {w: 2.2, d: 2.4},
  stairsU: {w: 2, d: 2.4},
  stairsSpiral: {w: 1.6, d: 1.6},
};
// how far the feet may be over or under the step they are on: the way rises evenly, the steps do not
const STEP_TOLERANCE = 0.25;
const HEAD_ROOM = 1.8;
const SAMPLES = 40;

for (const [model, size] of Object.entries(SIZES))
  for (const rot of [0, 90, 200])
    for (const mx of [false, true])
      test(`the way up: ${model}, turned ${rot}°${mx ? ', mirrored' : ''}`, () => {
        const item: FurnitureItem = {id: 's', model, x: 5, y: 4, rot, h: HEIGHT, ...size, mx};
        const climb = stairClimb(item);
        const steps = stairSteps(item);
        const first = climb[0];
        const last = climb[climb.length - 1];
        assert.equal(first.z, 0, 'from the floor');
        assert.ok(Math.abs(last.z - HEIGHT) < 1e-6, 'to the floor over it');
        const ground = outline(item).pts;
        // a spiral's foot is in under its landing
        if (model !== 'stairsSpiral') assert.ok(!pointIn(first.p, ground), 'it begins before the first step');
        assert.ok(!pointIn(last.p, ground), 'and ends past the last one');
        for (let i = 1; i < climb.length; i++) {
          const [a, b] = [climb[i - 1], climb[i]];
          assert.ok(b.z >= a.z - 1e-9, 'never down');
          for (let k = 0; k <= SAMPLES; k++) {
            const share = k / SAMPLES;
            const x = a.p[0] + (b.p[0] - a.p[0]) * share;
            const y = a.p[1] + (b.p[1] - a.p[1]) * share;
            const z = a.z + (b.z - a.z) * share;
            // what is over one's head is another turn of a spiral
            const under = steps.filter(step => step.under < z + HEAD_ROOM && pointIn([x, y], step.ring));
            if (!under.length) continue;
            const off = Math.min(...under.map(step => Math.abs(step.top - z)));
            assert.ok(
              off < STEP_TOLERANCE,
              `${off.toFixed(2)} m off the step at ${x.toFixed(2)}, ${y.toFixed(2)}`,
            );
          }
        }
      });
