import test from 'node:test';
import assert from 'node:assert/strict';
import {mowerPass} from './mower.ts';
import type {FurnitureItem, Plan} from './types.ts';

// A 6 m by 4 m lawn; y grows downwards in the plan, and a mower turned 0° drives towards smaller y.
const LAWN: Plan['rooms'][number] = {
  id: 'lawn',
  name: 'Garden',
  floor: 'grass',
  polygon: [
    [0, 0],
    [6, 0],
    [6, 4],
    [0, 4],
  ],
};

const mower = (x: number, y: number, rot: number): FurnitureItem => ({
  id: 'mower',
  model: 'mower',
  x,
  y,
  w: 0.48,
  d: 0.65,
  h: 0.29,
  rot,
});

const plan = (furniture: FurnitureItem[]): Pick<Plan, 'rooms' | 'furniture'> => ({rooms: [LAWN], furniture});

test('mower: a mower in the middle of the lawn drives its pass', () => {
  const item = mower(3, 3, 0);
  assert.ok(mowerPass(plan([item]), item) > 1.5);
});

test('mower: one parked by the lawn edge drives off it into the lawn, not into the edge', () => {
  const facingIn = mower(3, 3.6, 0);
  assert.ok(mowerPass(plan([facingIn]), facingIn) > 1.5, 'parked by the edge, facing the lawn');
  const facingOut = mower(3, 3.6, 180);
  assert.equal(mowerPass(plan([facingOut]), facingOut), 0, 'facing the edge it stays put');
});

test('mower: a bench it drives towards stops it, one it drives away from does not', () => {
  const item = mower(3, 2, 0);
  const benchAhead: FurnitureItem = {...item, id: 'bench', model: 'bench', y: 0.9, w: 1.2, d: 0.4};
  assert.equal(mowerPass(plan([item, benchAhead]), item), 0);
  const benchBehind: FurnitureItem = {...benchAhead, y: 2.6};
  assert.ok(mowerPass(plan([item, benchBehind]), item) > 1);
});
