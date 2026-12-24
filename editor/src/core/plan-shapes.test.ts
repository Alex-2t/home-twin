import test from 'node:test';
import assert from 'node:assert/strict';
import type * as THREE from 'three';
import {prism} from './plan-shapes.ts';

type Square = [number, number][][];
const square = (x: number, side: number): Square => [
  [
    [x, 0],
    [x + side, 0],
    [x + side, side],
    [x, side],
    [x, 0],
  ],
];

/** The triangles of a part, each by its corners with their normals, in an order of their own. */
function trianglesOf(geometry: THREE.BufferGeometry, materialIndex: number): string[] {
  const {position, normal} = geometry.attributes;
  const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;
  const cornerAt = (i: number): string =>
    [position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i)]
      .map(round)
      .join(' ');
  return geometry.groups
    .filter(group => group.materialIndex === materialIndex)
    .flatMap(({start, count}) =>
      Array.from({length: count / 3}, (_, i) => [0, 1, 2].map(k => cornerAt(start + i * 3 + k)).join(' | ')),
    )
    .sort();
}

test('a wall in several pieces is drawn in two goes, its lids and its sides, with the triangles of the pieces', () => {
  const pieces = [square(0, 1), square(3, 0.5), square(5, 2)];
  const whole = prism(pieces, 0.9, 2.1);
  assert.ok(whole);
  assert.deepEqual(
    whole.groups.map(({materialIndex}) => materialIndex),
    [0, 1],
  );
  const [lids, sides] = whole.groups;
  assert.equal(lids.start, 0);
  assert.equal(sides.start, lids.count);
  assert.equal(lids.count + sides.count, whole.attributes.position.count);
  for (const materialIndex of [0, 1]) {
    const apart = pieces.flatMap(piece => {
      const one = prism([piece], 0.9, 2.1);
      assert.ok(one);
      return trianglesOf(one, materialIndex);
    });
    assert.deepEqual(trianglesOf(whole, materialIndex), apart.sort());
  }
});
