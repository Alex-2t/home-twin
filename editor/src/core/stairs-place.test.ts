// Where a staircase goes (core/stairs-place.ts): a new one along a wall of the hall, over no door; a dragged one keeps its turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import {furnitureConflicts} from './layout.ts';
import {migrate} from './plan.ts';
import {placeNewStairs, roomsForStairs, snapKeepingTurn} from './stairs-place.ts';
import type {FurnitureItem, Plan, Point, Room} from './types.ts';

const room = (id: string, polygon: Point[]): Room => ({id, name: id, polygon});

/** A hall of 3 × 5 m with the front door in the middle of its south wall, and a living room of 7 × 5 m beside it. */
function house(): Plan {
  return migrate({
    rooms: [
      room('hall', [
        [0, 0],
        [3, 0],
        [3, 5],
        [0, 5],
      ]),
      room('living', [
        [3, 0],
        [10, 0],
        [10, 5],
        [3, 5],
      ]),
    ],
    openings: [{id: 'front', kind: 'door', at: {room: 'hall', edge: 0, s0: 1.05, s1: 1.95, d: 0}}],
    furniture: [],
  });
}

const stairs = (): FurnitureItem => ({id: 'st', model: 'stairs', x: 0, y: 0, w: 0.9, d: 3.2, h: 2.8, rot: 0});

test('a new staircase goes along a wall of the hall, into a corner, over no door and in no wall', () => {
  const plan = house();
  const item = stairs();
  const hall = plan.rooms.find(each => each.id === 'hall')!;
  const living = plan.rooms.find(each => each.id === 'living')!;
  const place = placeNewStairs(plan, item, [hall, living]);
  assert.ok(place, 'a place is found');
  const placed: FurnitureItem = {...item, ...place};
  // in the hall, its long side along the 5 m wall
  assert.ok(placed.x > 0 && placed.x < 3 && placed.y > 0 && placed.y < 5);
  assert.equal(placed.rot % 180, 0);
  assert.equal(furnitureConflicts({...plan, furniture: [placed]}).get('st'), undefined);
  // flush in a corner: against a side wall and an end wall
  const nearSide = Math.min(placed.x - 0.45, 3 - placed.x - 0.45);
  const nearEnd = Math.min(placed.y - 1.6, 5 - placed.y - 1.6);
  assert.ok(nearSide < 0.06, `against a side wall: ${nearSide}`);
  assert.ok(nearEnd < 0.06, `into a corner: ${nearEnd}`);
});

test('no place in a room too small: the next room is tried, then none', () => {
  const plan = house();
  const hall = plan.rooms.find(each => each.id === 'hall')!;
  const living = plan.rooms.find(each => each.id === 'living')!;
  const long: FurnitureItem = {...stairs(), d: 5.5};
  const place = placeNewStairs(plan, long, [hall, living]);
  assert.ok(place && place.x > 3, 'in the living room, the hall too short for it');
  assert.equal(placeNewStairs(plan, {...stairs(), d: 8}, [hall, living]), null);
});

test('a dragged staircase keeps its turn and slides flush against the walls near it, two in a corner', () => {
  const plan = house();
  const item: FurnitureItem = {...stairs(), rot: 90, x: 1.8, y: 0.62};
  // turned a quarter: its 3.2 m runs along x; 12 cm off the south wall and 8 cm off the west one
  const snapped = snapKeepingTurn(plan, item, [1.73, 0.62], 0.2);
  assert.equal(item.rot, 90);
  assert.ok(Math.abs(snapped.y - (0.05 + 0.45 + 0.003)) < 1e-3, `flush with the south wall: ${snapped.y}`);
  assert.ok(Math.abs(snapped.x - (0.05 + 1.6 + 0.003)) < 1e-3, `flush with the west wall: ${snapped.x}`);
  assert.equal(snapped.walls.length, 2);
  // far from every wall: where it was dragged
  const free = snapKeepingTurn(plan, item, [6.5, 2.5], 0.2);
  assert.deepEqual([free.x, free.y, free.walls.length], [6.5, 2.5, 0]);
  // dragged 25 cm into the living room's east wall, further than `snap` (its middle still in the room): pushed back out, flush
  const intoWall = snapKeepingTurn(plan, item, [8.6, 2.5], 0.2);
  assert.ok(
    Math.abs(intoWall.x - (10 - 0.05 - 1.6 - 0.003)) < 1e-3,
    `flush with the east wall: ${intoWall.x}`,
  );
});

test('rooms without names: the staircase is looked for first in the room most doors open from, not the largest', () => {
  const plan = migrate({
    rooms: [
      room('Room 1', [
        [0, 0],
        [8, 0],
        [8, 6],
        [0, 6],
      ]),
      room('Room 2', [
        [8, 0],
        [11, 0],
        [11, 6],
        [8, 6],
      ]),
      room('Room 3', [
        [11, 0],
        [16, 0],
        [16, 6],
        [11, 6],
      ]),
    ],
    openings: [
      {id: 'front', kind: 'door', at: {room: 'Room 2', edge: 0, s0: 1, s1: 1.9, d: 0}},
      {id: 'left', kind: 'door', at: {room: 'Room 2', edge: 3, s0: 2, s1: 2.9, d: 0}},
      {id: 'right', kind: 'door', at: {room: 'Room 2', edge: 1, s0: 2, s1: 2.9, d: 0}},
      {id: 'window', kind: 'window', at: {room: 'Room 1', edge: 0, s0: 2, s1: 4, d: 0}},
    ],
    furniture: [],
  });
  assert.deepEqual(
    roomsForStairs(plan).map(each => each.id),
    ['Room 2', 'Room 1', 'Room 3'],
  );
  // a room named as a hall comes first all the same
  plan.rooms[2].name = 'Hallway';
  assert.equal(roomsForStairs(plan)[0].id, 'Room 3');
});
