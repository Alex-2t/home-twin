import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leftIn, roundOrder, worthALook} from './home-round.ts';
import type {RoundRoom} from './home-round.ts';
import type {Point, RoomKind} from '../core/types.ts';

// A room 2 × 2 m at a place, with one lamp.
function room(id: string, kind: RoomKind, [x, y]: Point, given: Partial<RoundRoom> = {}): RoundRoom {
  const poly: Point[] = [
    [x, y],
    [x + 2, y],
    [x + 2, y + 2],
    [x, y + 2],
  ];
  return {
    id,
    kind,
    poly,
    floor: null,
    lamps: [{id: `${id} lamp`, on: true, status: 'available'}],
    dev: {contacts: []},
    ...given,
  };
}
const dark = {lamps: [{id: 'off', on: false, status: 'available'}]};
const window = (open: boolean): RoundRoom['dev'] => ({
  contacts: [{entity: 'binary_sensor.window', name: 'Window', open}],
});

test('left in a room: its lamps that are on and answer, its windows and doors that are open', () => {
  const gone = {id: 'gone', on: true, status: 'unavailable'};
  const kitchen = room('kitchen', 'kitchen', [0, 0], {dev: window(true)});
  kitchen.lamps.push(gone);
  assert.deepEqual(leftIn(kitchen), {lamps: ['kitchen lamp'], open: ['binary_sensor.window']});
  assert.equal(worthALook(room('hall', 'hall', [0, 0], {...dark, dev: window(true)})), true);
  assert.equal(worthALook(room('hall', 'hall', [0, 0], {...dark, dev: window(false)})), false);
});

test('the round begins in the living room, goes to the nearest room each time, and ends in the bedrooms', () => {
  const rooms = [
    room('bedroom', 'bed', [2, 0]),
    room('far', 'office', [20, 0]),
    room('kids', 'kids', [4, 0]),
    room('living', 'living', [8, 0]),
    room('kitchen', 'kitchen', [10, 0]),
    room('bath', 'bath', [6, 0], dark),
  ];
  assert.deepEqual(roundOrder(rooms, null), ['living', 'kitchen', 'far', 'kids', 'bedroom']);
});

test('floor by floor, the one shown first', () => {
  const rooms = [
    room('up|bedroom', 'bed', [0, 0], {floor: 'up'}),
    room('ground|hall', 'hall', [0, 0], {floor: 'ground'}),
    room('cellar|store', 'storage', [0, 0], {floor: 'cellar'}),
  ];
  const floors = ['cellar', 'ground', 'up'];
  assert.deepEqual(roundOrder(rooms, 'ground', floors), ['ground|hall', 'cellar|store', 'up|bedroom']);
});

test('nothing on and nothing open: no round', () => {
  assert.deepEqual(roundOrder([room('living', 'living', [0, 0], dark)], null), []);
});
