// The "Lights" step selects a room clicked that has no light to show (lamp-room.ts): on a first floor whose rooms were not
// linked to areas yet, a click on Bedroom 2 or the Kids room did nothing (the owner, 2026-12-12). The check runs on a made-up
// floor, and on every room of every floor of the demo homes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOMES} from '../../demo/homes.ts';
import {pointIn, segDist} from '../core/geometry.ts';
import {migrate} from '../core/plan.ts';
import {storeyAsPlan, storeysOf} from '../core/storeys.ts';
import {lightsWithNoRoom, pickedCell, roomUnder} from './lamp-room.ts';
import type {Outline, PlanLight, Point, Room} from '../core/types.ts';

const box = (x0: number, y0: number, x1: number, y1: number): Outline => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A made-up first floor: a bedroom with no area, a linked bathroom, a landing with a cupboard drawn over it, a shaft. */
function firstFloor(): Room[] {
  return [
    {id: 'bed', name: 'Bedroom 2', polygon: box(3.5, 3.3, 7.4, 6)},
    {id: 'bath', name: 'Bathroom', area: 'bathroom', polygon: box(0.6, 4.3, 3.5, 6)},
    {id: 'landing', name: 'Landing', polygon: box(0.6, 0.15, 3.5, 4.3)},
    {id: 'cupboard', name: 'Cupboard', polygon: box(0.6, 0.15, 1.45, 1)},
    {id: 'shaft', name: 'Shaft', solid: true, polygon: box(3.5, 0.15, 3.8, 0.45)},
  ] as Room[];
}

test('a room with no area clicked is picked, a cupboard over a room is the cupboard, a shaft is not picked', () => {
  const rooms = firstFloor();
  assert.equal(roomUnder(rooms, [5, 4.5])?.room, 'bed');
  assert.equal(roomUnder(rooms, [1, 0.5])?.room, 'cupboard');
  assert.equal(roomUnder(rooms, [2.5, 2])?.room, 'landing');
  assert.equal(roomUnder(rooms, [3.6, 0.3]), null);
  assert.equal(roomUnder(rooms, [20, 20]), null);
  assert.equal(pickedCell(rooms, {room: 'bed', z: false})?.room.id, 'bed');
  assert.equal(pickedCell(rooms, {room: 'gone', z: false}), null);
});

test('a picked room is offered the lights with no room: in no area first, then of an area no room is linked to', () => {
  const plan = {rooms: firstFloor()};
  const lights = [
    {id: 'mirror', area: 'bathroom', placed: true, room: 'bath', points: [], segments: []},
    {id: 'bath_spots', area: 'bathroom', placed: false, points: [], segments: []},
    {id: 'kids_ceiling', area: 'kids_room', placed: false, points: [], segments: []},
    {id: 'office', area: null, placed: false, points: [], segments: []},
    {id: 'bulb', area: null, placed: false, with: 'mirror', points: [], segments: []},
    {id: 'lamp_put_in_bed', area: null, placed: false, room: 'bed', points: [], segments: []},
  ] as PlanLight[];
  assert.deepEqual(
    lightsWithNoRoom(plan, lights).map(lamp => lamp.id),
    ['office', 'kids_ceiling'],
  );
});

/** A point well inside a room and in no other room: the grid point farthest from its outline. */
function innerPoint(room: Room, rooms: Room[]): Point | null {
  const xs = room.polygon.map(point => point[0]);
  const ys = room.polygon.map(point => point[1]);
  let best: Point | null = null;
  let bestDistance = -1;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.05)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.05) {
      const p: Point = [x, y];
      if (!pointIn(p, room.polygon)) continue;
      if (rooms.some(other => other !== room && pointIn(p, other.polygon))) continue;
      const edges = room.polygon.map((a, i) => segDist(p, a, room.polygon[(i + 1) % room.polygon.length])[0]);
      const distance = Math.min(...edges);
      if (distance > bestDistance) {
        bestDistance = distance;
        best = p;
      }
    }
  return best;
}

test('on every floor of the demo homes, a click inside each room picks that room', async () => {
  const wrong: string[] = [];
  for (const home of HOMES) {
    const demo = await home.load();
    const plan = migrate(structuredClone(demo.DEMO));
    for (const facts of storeysOf(plan)) {
      const floor = storeyAsPlan(plan, facts.id);
      for (const room of floor.rooms) {
        if (room.solid) continue;
        const p = innerPoint(room, floor.rooms);
        if (!p) continue; // wholly under other rooms: no spot of its own to click
        const picked = roomUnder(floor.rooms, p);
        if (picked?.room !== room.id) wrong.push(`${home.id}/${facts.id}: ${room.name} → ${picked?.room}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});
