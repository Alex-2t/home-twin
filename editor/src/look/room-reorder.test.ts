// The rooms' drag (room-reorder.ts): where a room lands, how the others make way, where it settles, and the order it leaves.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clampOffset, dropIndex, makeWay, moved, settleOffset} from './room-reorder.ts';
import type {Extent} from './room-reorder.ts';

// five chips of the strip, 94 px wide with 6 px between them
const CHIPS: Extent[] = [0, 100, 200, 300, 400].map(start => ({start, end: start + 94}));
// rows of the "Rooms" card, no gap, the second one taller (a long name wraps)
const ROWS: Extent[] = [
  {start: 0, end: 50},
  {start: 50, end: 120},
  {start: 120, end: 170},
];

test('a room lands after every room whose centre its own centre has passed', () => {
  assert.equal(dropIndex(CHIPS, 1, 0), 1, 'not moved');
  assert.equal(dropIndex(CHIPS, 1, 90), 1, 'not yet past the next centre');
  assert.equal(dropIndex(CHIPS, 1, 110), 2, 'past the next centre');
  assert.equal(dropIndex(CHIPS, 1, 999), 4, 'beyond the end');
  assert.equal(dropIndex(CHIPS, 3, -999), 0, 'before the first');
  assert.equal(dropIndex(ROWS, 0, 80), 1, 'past the taller row');
  // held as far as it goes (clampOffset), its centre is on the last room's or the first one's
  assert.equal(dropIndex(CHIPS, 1, clampOffset(CHIPS, 1, 999)), 4, 'the last place is reached');
  assert.equal(dropIndex(CHIPS, 3, clampOffset(CHIPS, 3, -999)), 0, 'the first place is reached');
});

test('the rooms between the old place and the new one move aside by the dragged room, toward its old place', () => {
  const asides = (extents: Extent[], from: number, to: number): number[] =>
    extents.map((_, i) => (i === from ? 0 : makeWay(extents, i, from, to)));
  assert.deepEqual(asides(CHIPS, 1, 3), [0, 0, -100, -100, 0]);
  assert.deepEqual(asides(CHIPS, 3, 0), [100, 100, 100, 0, 0]);
  assert.deepEqual(asides(CHIPS, 2, 2), [0, 0, 0, 0, 0]);
  assert.deepEqual(asides(ROWS, 0, 2), [0, -50, -50], 'a row makes way by the dragged row');
});

test('a dropped room settles where its new place begins or ends, whatever the sizes between', () => {
  assert.equal(settleOffset(CHIPS, 1, 3), 200);
  assert.equal(settleOffset(CHIPS, 3, 0), -300);
  assert.equal(
    settleOffset(ROWS, 0, 2),
    120,
    'below the tall row: the dragged row ends where the last one ended',
  );
  assert.equal(settleOffset(ROWS, 2, 0), -120);
  assert.equal(settleOffset(ROWS, 1, 1), 0);
});

test('a dragged room goes no further than the first place or the last', () => {
  assert.equal(clampOffset(CHIPS, 1, -500), -100);
  assert.equal(clampOffset(CHIPS, 1, 500), 300);
  assert.equal(clampOffset(CHIPS, 1, 42), 42);
});

test('the new order takes the room out and puts it back at its new place', () => {
  assert.deepEqual(moved(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moved(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moved(['a', 'b'], 1, 1), ['a', 'b']);
});

test('what the drag takes for a room is what the strip and the "Rooms" card are drawn with', () => {
  // the rows were renamed once and could no longer be reordered: nothing else fails then, the drag just finds no room
  const look = readFileSync(new URL('../editor/look.ts', import.meta.url), 'utf8');
  const items = [...look.matchAll(/item: '\.([\w-]+)\[data-room\]'/g)].map(([, name]) => name);
  assert.equal(items.length, 2, 'the strip and the card');
  for (const name of items)
    assert.match(look, new RegExp(`<button class="${name}[^>]* data-room=`), `.${name} is in the markup`);
});
