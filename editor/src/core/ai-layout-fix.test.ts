import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan} from './plan.ts';
import {layoutPlan} from './ai-layout-fix.ts';
import type {Plan} from './types.ts';

function sample(): Plan {
  return {
    ...emptyPlan(),
    rooms: [
      {
        id: 'a',
        name: 'Kitchen',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
      },
    ],
    furniture: [{id: 'a', model: 'sofa', x: 2, y: 2, w: 1, d: 1, h: 1, rot: 0}],
  };
}
test('a layout and its items move together without discarding local changes', () => {
  const base = sample(),
    local = sample(),
    fixed = sample();
  local.rooms[0].name = 'Dining room';
  local.furniture[0].h = 1.2;
  fixed.rooms[0].polygon[1][0] = 5;
  fixed.furniture[0].x = 2.5;
  const next = layoutPlan(local, base, fixed);
  assert.deepEqual(next?.rooms[0].polygon, fixed.rooms[0].polygon);
  assert.equal(next?.rooms[0].name, 'Dining room');
  assert.equal(next?.furniture[0].x, 2.5);
  assert.equal(next?.furniture[0].h, 1.2);
  assert.equal(local.furniture[0].x, 2);
  local.furniture[0].x = 1;
  assert.equal(layoutPlan(local, base, fixed), null);
  local.furniture = [];
  assert.equal(layoutPlan(local, base, fixed), null);
});
test('conflicting walls and disconnected devices block the whole proposal', () => {
  const base = sample(),
    local = sample(),
    fixed = sample();
  local.rooms[0].polygon[2][0] = 4.5;
  fixed.rooms[0].polygon[1][0] = 5;
  assert.equal(layoutPlan(local, base, fixed), null);
  const linked = sample();
  linked.devices.push({id: 'd', entity: 'cover.test', furn: 'a'});
  fixed.furniture = [];
  assert.equal(layoutPlan(linked, base, fixed), null);
});
