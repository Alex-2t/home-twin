import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planPinch} from './plan-pinch.ts';

test('one finger is the editor’s: no pinch, no step', () => {
  const pinch = planPinch();
  assert.equal(pinch.down(1, 100, 100, true), false);
  assert.equal(pinch.owns(1), false);
  assert.equal(pinch.move(1, 140, 100), null);
  pinch.up(1);
  assert.equal(pinch.active(), false);
});

test('a second finger begins a pinch that owns both fingers', () => {
  const pinch = planPinch();
  pinch.down(1, 100, 100, true);
  assert.equal(pinch.down(2, 200, 100, false), true);
  assert.equal(pinch.active(), true);
  assert.equal(pinch.owns(1), true);
  assert.equal(pinch.owns(2), true);
});

test('fingers spread apart zoom in about their midpoint', () => {
  const pinch = planPinch();
  pinch.down(1, 100, 100, true);
  pinch.down(2, 200, 100, false);
  pinch.move(1, 50, 100);
  const step = pinch.move(2, 250, 100);
  assert.ok(step);
  assert.equal(step.x, 150);
  assert.equal(step.y, 100);
  // 150 px apart after the first finger's move, 200 px after the second's
  assert.ok(Math.abs(step.k - 200 / 150) < 1e-9);
});

test('fingers moved together move the plan with no zoom', () => {
  const pinch = planPinch();
  pinch.down(1, 100, 100, true);
  pinch.down(2, 200, 100, false);
  const first = pinch.move(1, 100, 140);
  const second = pinch.move(2, 200, 140);
  assert.ok(first && second);
  assert.equal(first.dy + second.dy, 40);
  // one finger at a time: the span changes and comes back, so the zoom comes back to where it was
  assert.ok(Math.abs(first.k * second.k - 1) < 1e-9);
});

test('the finger left after the pinch moves the plan, with no jump', () => {
  const pinch = planPinch();
  pinch.down(1, 100, 100, true);
  pinch.down(2, 200, 100, false);
  pinch.up(2);
  assert.equal(pinch.owns(1), true);
  const step = pinch.move(1, 110, 100);
  assert.ok(step);
  assert.equal(step.dx, 10);
  assert.equal(step.k, 1);
  pinch.up(1);
  assert.equal(pinch.active(), false);
  assert.equal(pinch.owns(1), false);
});

test('a third finger does not begin the pinch again', () => {
  const pinch = planPinch();
  pinch.down(1, 100, 100, true);
  pinch.down(2, 200, 100, false);
  assert.equal(pinch.down(3, 300, 100, false), false);
  assert.equal(pinch.owns(3), true);
});

test('the first finger of a new touch forgets fingers whose lift was missed', () => {
  const pinch = planPinch();
  pinch.down(1, 100, 100, true);
  pinch.down(2, 200, 100, false);
  // both lifts were missed (the page lost the pointers)
  assert.equal(pinch.down(5, 100, 100, true), false);
  assert.equal(pinch.active(), false);
  assert.equal(pinch.owns(5), false);
});
