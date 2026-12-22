import assert from 'node:assert/strict';
import test from 'node:test';
import {railSurface, RAIL_INSET} from './towel-rail.ts';

test('the inlay follows the front of every bend, including at the limits of the catalog', () => {
  for (const [w, h, d] of [
    [0.35, 0.4, 0.06],
    [0.5, 0.8, 0.1],
    [0.35, 0.96, 0.1],
    [0.8, 1.6, 0.15],
  ]) {
    const pipe = railSurface(w, h, d, true, 'pipe');
    const guide = railSurface(w, h, d, true, 'guide');
    assert.equal(guide.length, pipe.length);
    assert.equal(guide.start.y, RAIL_INSET);
    assert.ok(Math.abs(guide.end.y - h + RAIL_INSET) < 1e-6);
    const {position, uv} = guide.geometry.attributes;
    const metal = pipe.geometry.attributes.position;
    const columns = guide.geometry.parameters.widthSegments + 1;
    const bodyRow = (columns * pipe.geometry.parameters.heightSegments) / 2;
    const guideRow = (columns * guide.geometry.parameters.heightSegments) / 2;
    assert.equal(uv.getX(guideRow), 0);
    assert.equal(uv.getX(guideRow + columns - 1), 1);
    for (let col = 0; col < columns; col++) {
      const i = guideRow + col;
      const j = bodyRow + col;
      if (col) assert.ok(uv.getX(i) > uv.getX(i - 1));
      assert.equal(position.getX(i), metal.getX(j));
      assert.equal(position.getY(i), metal.getY(j));
      const gap = position.getZ(i) - metal.getZ(j);
      assert.ok(gap > 0 && gap < 0.001);
    }
  }
});
