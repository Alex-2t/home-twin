// The "Link rooms" step asks about the room clicked (link-cells.ts): a cupboard of 0.8 m² clicked on a first floor was not
// asked about, the step jumped to the first room not linked yet (the owner, 2026-12-12). The check runs on a made-up floor
// with a small cupboard, and on every room of every floor of the demo homes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOMES} from '../../demo/homes.ts';
import {migrate} from '../core/plan.ts';
import {storeyAsPlan, storeysOf} from '../core/storeys.ts';
import {askedCell, walkedCells} from './link-cells.ts';
import type {Outline, Room} from '../core/types.ts';

const box = (x0: number, y0: number, x1: number, y1: number): Outline => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A made-up first floor: a bedroom not linked yet at the top, a linked bathroom, and a cupboard under 1 m² at the bottom. */
function firstFloor(): Room[] {
  return [
    {id: 'bed', name: 'Bedroom 2', polygon: box(3.5, 3.3, 7.4, 6)},
    {id: 'bath', name: 'Bathroom', area: 'bathroom', polygon: box(0.6, 4.3, 3.5, 6)},
    {id: 'cupboard', name: 'Cupboard', polygon: box(0.6, 0.15, 1.45, 1)},
    {id: 'shaft', name: 'Shaft', solid: true, polygon: box(1.5, 0.15, 1.8, 0.45)},
  ] as Room[];
}

test('a small cupboard clicked is the room asked about, not the first room left', () => {
  const rooms = firstFloor();
  assert.equal(askedCell(rooms, {id: 'cupboard', z: false})?.r.id, 'cupboard');
});

test('the walk still leaves out small rooms and shafts, and goes to the first room not linked', () => {
  const rooms = firstFloor();
  assert.deepEqual(
    walkedCells(rooms).map(cell => cell.r.id),
    ['bed', 'bath'],
  );
  assert.equal(askedCell(rooms, null)?.r.id, 'bed');
});

test('a shaft clicked is not asked about', () => {
  const rooms = firstFloor();
  assert.equal(askedCell(rooms, {id: 'shaft', z: false})?.r.id, 'bed');
});

test('on every floor of the demo homes, each room clicked is the one asked about', async () => {
  const wrong: string[] = [];
  for (const home of HOMES) {
    const demo = await home.load();
    const plan = migrate(structuredClone(demo.DEMO));
    for (const facts of storeysOf(plan)) {
      const floor = storeyAsPlan(plan, facts.id);
      for (const room of floor.rooms) {
        if (room.solid) continue;
        const asked = askedCell(floor.rooms, {id: room.id, z: false});
        if (asked?.r.id !== room.id) wrong.push(`${home.id}/${facts.id}: ${room.name} → ${asked?.r.name}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});
