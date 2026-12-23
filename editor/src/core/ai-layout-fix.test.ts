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
/** The sample with a door in the kitchen's lower wall, from `at` metres along it, 0.9 m wide. */
function withDoor(at: number): Plan {
  const plan = sample();
  plan.furniture = [
    {id: 'console', model: 'console', x: 1.2, y: 0.3, w: 1, d: 0.4, h: 0.8, rot: 0},
    {id: 'sofa', model: 'sofa', x: 1.6, y: 0.6, w: 1.2, d: 0.9, h: 0.8, rot: 0},
  ];
  plan.openings = [
    {id: 'door', kind: 'door', bottom: 0, top: 2.1, at: {room: 'a', edge: 0, s0: at, s1: at + 0.9, d: 0}},
  ] as Plan['openings'];
  return plan;
}
test('a thing already in the way in several ways does not stop a fix that frees one of them', () => {
  const next = layoutPlan(withDoor(0.8), withDoor(0.8), withDoor(3));
  assert.equal(
    next?.openings[0].at.s0,
    3,
    'the door moved away; the console still overlaps the sofa, as before',
  );
});
test('what stands in the way in the AI’s own version too does not stop it; what the owner put there does', () => {
  const fixed = withDoor(0.8);
  assert.equal(layoutPlan(withDoor(3), withDoor(3), fixed)?.openings[0].at.s0, 0.8);
  const local = withDoor(3);
  local.furniture = [
    ...local.furniture,
    {id: 'mine', model: 'console', x: 0.8, y: 1.0, w: 0.4, d: 0.3, h: 0.8, rot: 0},
  ];
  assert.equal(
    layoutPlan(local, withDoor(3), fixed),
    null,
    'the door would open into the owner’s own console',
  );
});
