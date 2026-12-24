// The outline round the thing pointed at (highlight.ts): when it asks for a frame. What it draws needs WebGL and is looked at
// in the browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE from 'three';
import {Highlight} from './highlight.ts';

const FRAME_MS = 16;
const nothing = (): THREE.Object3D[] => [];
const made = (): Highlight => new Highlight({} as THREE.WebGLRenderer);

/** Steps frame by frame until the outline asks for no more; how many frames it asked for. */
function framesAsked(highlight: Highlight, from: number): number {
  let frames = 0;
  while (highlight.step(from + frames * FRAME_MS, false)) frames += 1;
  return frames;
}

test('an outline comes in a few frames, then asks for none while it stays', () => {
  const highlight = made();
  assert.equal(highlight.step(1000, false), false);
  highlight.show('fan', nothing);
  const frames = framesAsked(highlight, 1016);
  assert.ok(frames > 3 && frames < 15, String(frames));
  assert.equal(highlight.isOn(), true);
  highlight.show('fan', nothing); // the mouse moves over the same thing
  assert.equal(highlight.step(5000, false), false);
});

test('it goes in a few frames, the last of them without it', () => {
  const highlight = made();
  highlight.show('fan', nothing);
  framesAsked(highlight, 1000);
  highlight.show(null, nothing);
  assert.equal(highlight.isOn(), true);
  assert.ok(framesAsked(highlight, 2000) > 3);
  assert.equal(highlight.isOn(), false);
});

test('with reduced motion it is there and gone at once', () => {
  const highlight = made();
  highlight.show('fan', nothing);
  assert.equal(highlight.step(1000, true), true);
  assert.equal(highlight.step(1016, true), false);
  highlight.show(null, nothing);
  assert.equal(highlight.step(1032, true), true);
  assert.equal(highlight.isOn(), false);
});
