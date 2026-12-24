// Where the light inside is worked out: which rooms share it, where its points stand, and whose light each place takes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {bounceLayout, pointSources, POINT_STEP_METRES} from './bounce-layout.ts';
import type {BounceLayout, LitRoom} from './bounce-layout.ts';
import type {Outline, Point} from './types.ts';

const HEIGHT = 2.7;
const box = (x0: number, y0: number, x1: number, y1: number): Outline => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const room = (polygon: Outline, open = false, strips: Outline[] = []): LitRoom => ({polygon, strips, open});

function laidOut(rooms: LitRoom[]): BounceLayout {
  const layout = bounceLayout(rooms, HEIGHT);
  assert.ok(layout);
  return layout;
}
function spaceAt({map}: BounceLayout, [x, y]: Point): number {
  const cellsAMetre = 20;
  const column = Math.floor((x - map.x0) * cellsAMetre);
  const row = Math.floor((y - map.y0) * cellsAMetre);
  return map.space[row * map.cols + column];
}

test('rooms with a wall between them have their light apart, rooms open to each other share it', () => {
  const apart = laidOut([room(box(0, 0, 4, 3)), room(box(4.12, 0, 7, 3))]);
  assert.deepEqual(
    apart.spaces.map(space => space.rooms),
    [[0], [1]],
  );
  const together = laidOut([room(box(0, 0, 4, 3)), room(box(4, 0, 7, 3))]);
  assert.deepEqual(
    together.spaces.map(space => space.rooms),
    [[0, 1]],
  );
});

test('rooms with no wall between them that do not stand flush share their light over the strip where the wall was', () => {
  const strip = box(4, 1, 4.12, 3);
  const layout = laidOut([room(box(0, 0, 4, 3), false, [strip]), room(box(4.12, 0, 7, 3))]);
  assert.deepEqual(
    layout.spaces.map(space => space.rooms),
    [[0, 1]],
  );
  assert.equal(spaceAt(layout, [4.06, 2]), 0);
});

test('a terrace does not share the light of the room it is open to', () => {
  const {spaces} = laidOut([room(box(0, 0, 4, 3)), room(box(4, 0, 7, 3), true)]);
  assert.deepEqual(
    spaces.map(space => [space.rooms, space.open]),
    [
      [[0], false],
      [[1], true],
    ],
  );
});

test('the points stand in the rooms, off the walls, the floor and the ceiling', () => {
  // an L: its box has a corner that is no part of it
  const corner: Outline = [
    [0, 0],
    [5, 0],
    [5, 2],
    [2, 2],
    [2, 5],
    [0, 5],
  ];
  const {points, heights} = laidOut([room(corner)]);
  assert.ok(points.length > 20);
  for (const {at} of points) {
    const [x, height, z] = at;
    const y = -z;
    assert.ok(x > 0.2 && y > 0.2 && x < 4.8 && y < 4.8, `${x}, ${y}`);
    assert.ok(x < 2 || y < 2, `${x}, ${y} is out of the room`);
    assert.ok(height >= 0.2 && height <= HEIGHT - 0.2);
  }
  assert.equal(heights.length, new Set(points.map(point => point.layer)).size);
});

test('a room no point of the grid falls into still has some', () => {
  const sliver: Outline = [
    [0, 0],
    [3, 2.9],
    [0, 0.1],
  ];
  const {points} = laidOut([room(sliver)]);
  assert.ok(points.length >= 3);
});

test("a wall's two faces take the light of the rooms they face", () => {
  const layout = laidOut([room(box(0, 0, 4, 3)), room(box(4.12, 0, 7, 3))]);
  assert.equal(spaceAt(layout, [4.02, 1.5]), 0);
  assert.equal(spaceAt(layout, [4.1, 1.5]), 1);
  assert.equal(spaceAt(layout, [-0.55, 1.5]), -1, 'far outside there is no light of a room');
});

test('a place in a wardrobe takes the light of the nearest good point of its own space', () => {
  const layout = laidOut([room(box(0, 0, 4, 3)), room(box(4.12, 0, 7, 3))]);
  const bad = layout.points.findIndex(({space, column, row, layer}) => !space && !column && !row && !layer);
  const sources = pointSources(layout, point => point !== bad);
  const taken = layout.points[sources[0]];
  assert.notEqual(sources[0], bad);
  assert.equal(taken.space, 0);
  assert.equal(taken.layer, 0, 'the same height first');
  assert.ok(Math.hypot(taken.column, taken.row) * POINT_STEP_METRES <= POINT_STEP_METRES);
  const none = pointSources(layout, point => layout.points[point].space === 1);
  assert.equal(none[0], -1, 'with no good point in the room there is no light from the next one');
});

test('a floor with no room has no light to work out', () => {
  assert.equal(bounceLayout([], HEIGHT), null);
  assert.equal(bounceLayout([room([[0, 0]])], HEIGHT), null);
});
