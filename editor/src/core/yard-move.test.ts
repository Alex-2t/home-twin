// What is moved by hand on the plot (yard-move.ts): the house in it, its sides, its patches. Nothing leaves the plot, and
// nothing else changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  draggedSideBox,
  gapsAround,
  houseFits,
  movedSide,
  movedYard,
  newPatch,
  patchAt,
  plotWay,
  slid,
  snappedWay,
} from './yard-move.ts';
import {bounds, resizeYard} from './yard-size.ts';
import {alongSide, validYard} from './yard.ts';
import type {Point, Vector, Yard} from './types.ts';

const HOUSE: Point[][] = [
  [
    [0, 0],
    [8, 0],
    [8, 6],
    [0, 6],
  ],
  [
    [8, 0],
    [12, 0],
    [12, 4],
    [8, 4],
  ],
];

function plot(): Yard {
  return {
    boundary: [
      [-5, -7],
      [17, -7],
      [17, 11],
      [-5, 11],
    ],
    surface: 'grass',
    height: 1.5,
    stonePosts: false,
    fences: ['slats', 'wood', 'none', 'mesh'],
    beds: [
      {
        surface: 'paving',
        polygon: [
          [2, -7],
          [4, -7],
          [4, 0],
          [2, 0],
        ],
      },
    ],
    plants: [{id: 'oak', model: 'oak', point: [14, 8], scale: 1, rotation: 30}],
    gates: [{kind: 'slide', edge: 0, at: 8, width: 3.6}],
  };
}

test('the house goes to its place in the plot: in its metres the plot moves the other way, whole', () => {
  const yard = plot();
  const next = movedYard(yard, [-1.3, 2]);
  assert.ok(validYard(next));
  assert.ok(houseFits(HOUSE, next));
  assert.deepEqual(bounds(next.boundary), {left: -6.3, right: 15.7, bottom: -5, top: 13});
  assert.deepEqual(next.plants[0], {...yard.plants[0], point: [12.7, 10]});
  assert.deepEqual(next.beds[0].polygon[0], [0.7, -5]);
  assert.deepEqual([next.gates, next.fences], [yard.gates, yard.fences]);
  const [gateX, gateY] = alongSide(yard, 0, 8);
  const [movedX, movedY] = alongSide(next, 0, 8);
  assert.ok(Math.abs(movedX - gateX + 1.3) < 1e-9 && movedY === gateY + 2);
  assert.deepEqual(yard, plot(), 'the plot as it was is not touched');
  const way = plotWay(yard, next);
  assert.ok(way && Math.abs(way[0] + 1.3) < 1e-9 && Math.abs(way[1] - 2) < 1e-9);
  assert.equal(plotWay(yard, plot()), null);
  assert.equal(plotWay(yard, resizeYard(yard, {left: -6, right: 17, bottom: -7, top: 11})!), null);
});

test('the house stops at the fence and slides along it', () => {
  const yard = plot();
  const fits = ([dx, dy]: Vector): boolean => houseFits(HOUSE, movedYard(yard, [-dx, -dy]));
  assert.deepEqual(slid([0, 0], [3, 2], fits), [3, 2]);
  assert.deepEqual(slid([0, 0], [30, 2], fits), [5, 2], 'the right side is five metres away');
  assert.deepEqual(slid([5, 2], [-30, -30], fits), [-5, -7]);
  // a slanted side: up to the centimetre, and never past it
  yard.boundary[2] = [13, 11];
  const place = slid([0, 0], [30, 0], fits);
  assert.ok(fits(place));
  assert.ok(!fits([place[0] + 0.02, place[1]]));
});

test('what stood at an odd place ends on a whole decimetre', () => {
  assert.deepEqual(snappedWay([4.87, 7], [1.04, 0.02]), [1.03, 0]);
});

test('a dragged side of a rectangle resizes it, the house and the other sides stay', () => {
  const yard = plot();
  const {boundary} = yard;
  const box = draggedSideBox(bounds(boundary), [boundary[1], boundary[2]], [3, 40]);
  assert.deepEqual(box, {left: -5, right: 20, bottom: -7, top: 11});
  const next = resizeYard(yard, box, bounds(HOUSE.flat()))!;
  assert.ok(validYard(next));
  assert.deepEqual(next.beds, yard.beds);
  assert.deepEqual(draggedSideBox(bounds(boundary), [boundary[0], boundary[1]], [3, -1]).bottom, -8);
});

test('a side of any outline goes straight across itself, its corners with it', () => {
  const yard = plot();
  yard.boundary[2] = [14, 11];
  const next = movedSide(yard, 3, [-2, 5]);
  assert.deepEqual(next.boundary, [
    [-7, -7],
    [17, -7],
    [14, 11],
    [-7, 11],
  ]);
  const slanted = movedSide(yard, 1, [1, 0]);
  const [[ax, ay], [bx, by]] = [slanted.boundary[1], slanted.boundary[2]];
  assert.ok(
    Math.abs(bx - ax + 3) < 1e-5 && Math.abs(by - ay - 18) < 1e-5,
    'it keeps its length and its slant',
  );
});

test('a dropped surface is a patch as large as there is room for; the one on top is found', () => {
  const yard = plot();
  const patch = newPatch(yard, 'deck', [-2, 3])!;
  assert.deepEqual(bounds(patch.polygon), {left: -3.5, right: -0.5, bottom: 1.5, top: 4.5});
  assert.deepEqual(bounds(newPatch(yard, 'deck', [-4, 3])!.polygon).left, -5);
  assert.equal(newPatch(yard, 'deck', [-4.9, 3]), null);
  yard.beds.push(newPatch(yard, 'sand', [3, -4])!);
  assert.ok(validYard(yard));
  assert.equal(patchAt(yard, [3, -4]), 1);
  assert.equal(patchAt(yard, [3, -1]), 0);
  assert.equal(patchAt(yard, [15, 0]), -1);
});

test('from the house to the fence on each side', () => {
  const yard = plot();
  const metres = gapsAround(bounds(HOUSE.flat()), yard.boundary).map(gap => gap.metres);
  assert.deepEqual(metres, [5, 5, 7, 5]);
  yard.boundary[2] = [13, 11];
  const slanted = gapsAround(bounds(HOUSE.flat()), yard.boundary)[1];
  assert.ok(slanted.metres > 2 && slanted.metres < 5);
});
