// A finish's pattern set by hand (D-089): a change stays in the finish's range, the tile is written whole, and a value
// set back to the finish's own is left out, so the file stays as it was.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editPattern} from './finish-pattern.ts';
import {patternSpec, WALL_KINDS} from '../core/surfaces.ts';
import {finishInches, INCH, setUnits} from '../core/units.ts';

test('tile names and sizes follow the units, with decimal inches for narrow joints', () => {
  const tile = WALL_KINDS.tileWhite;
  assert.equal(tile.label, 'White tile 60×30');
  setUnits('ft');
  try {
    assert.equal(tile.label, 'White tile 23.62×11.81 in');
    assert.equal(WALL_KINDS.tilePanel.label, 'Tile up to 3 ft 11 in');
    const spec = patternSpec('wall', 'tileWhite');
    const pattern = editPattern({}, spec, {width: 12 * INCH});
    assert.deepEqual(pattern.tile, [0.3048, 0.3]);
    assert.equal(finishInches(pattern.tile![0]), 12);
    assert.equal(finishInches(0.002, true), 0.079);
    const joint = editPattern(pattern, spec, {joint: 0.125 * INCH}).joint;
    assert.equal(joint, 0.003175);
    assert.equal(finishInches(joint, true), 0.125);
  } finally {
    setUnits('auto');
  }
  assert.equal(tile.label, 'White tile 60×30');
});

test('pattern by hand: a size is kept in range and written with the other side', () => {
  const planks = patternSpec('floor', 'wood');
  assert.deepEqual(editPattern({}, planks, {width: 0.15}), {tile: [0.15, 1.2]});
  assert.deepEqual(editPattern({tile: [0.15, 1.2]}, planks, {height: 1.8}), {tile: [0.15, 1.8]});
  assert.deepEqual(editPattern({}, planks, {width: 5}), {tile: [0.4, 1.2]}, 'the widest plank offered');
  // one size only (stripes): the second number is the finish's own
  const stripes = patternSpec('wall', 'wallpaperStripe');
  assert.deepEqual(editPattern({}, stripes, {width: 0.05}), {tile: [0.05, 0.1]});
});

test("pattern by hand: the finish's own values are none", () => {
  const tiles = patternSpec('wall', 'tileSubway');
  assert.deepEqual(editPattern({}, tiles, {lay: 'bond'}), {}, 'subway tiles are offset already');
  assert.deepEqual(editPattern({}, tiles, {lay: 'grid'}), {lay: 'grid'});
  assert.deepEqual(editPattern({tile: [0.2, 0.075]}, tiles, {width: 0.15}), {}, 'back to 15 × 7.5');
  assert.deepEqual(editPattern({}, tiles, {joint: 0.002}), {});
  assert.deepEqual(editPattern({}, tiles, {joint: 0.004}), {joint: 0.004});
  assert.deepEqual(editPattern({}, tiles, {grout: '#101010'}), {grout: '#101010'});
  // a change the finish does not take is ignored
  assert.deepEqual(editPattern({}, patternSpec('wall', 'paintWarm'), {width: 0.2}), {});
});
