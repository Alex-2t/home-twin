// A lamp lights what is beside it as its shade's face would, not as a point (scene.ts SHADE_RADIUS). The falloff is swapped
// into three.js's shader text: a three.js whose text changed is caught here, instead of the evening's walls burning white
// again unseen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {shadeFalloff} from './scene.ts';

test('point and spot lights fall off as from a shade', () => {
  assert.ok(shadeFalloff());
});
