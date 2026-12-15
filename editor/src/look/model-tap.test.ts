// A tap on the 3D model opens a room; a drag, a pinch, a long press, the right button and a press closing a popover do not.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TAP_MOVE_PX, TAP_MS, modelTaps} from './model-tap.ts';
import type {ModelPointer} from './model-tap.ts';

function tapping(): {
  taps: ReturnType<typeof modelTaps>;
  tapped: [number, number][];
  wait: (ms: number) => void;
} {
  let time = 0;
  const tapped: [number, number][] = [];
  const taps = modelTaps(
    (x, y) => tapped.push([x, y]),
    () => time,
  );
  return {taps, tapped, wait: ms => (time += ms)};
}

const finger = (x: number, y: number, pointerId = 1, button = 0): ModelPointer => ({
  pointerId,
  clientX: x,
  clientY: y,
  button,
});

test('a press let go where it began is a tap, with where it was', () => {
  const {taps, tapped, wait} = tapping();
  taps.down(finger(100, 200), false);
  wait(120);
  taps.up(finger(102, 201));
  assert.deepEqual(tapped, [[102, 201]]);
});

test('a finger that moves turns the model: no tap', () => {
  const {taps, tapped, wait} = tapping();
  taps.down(finger(100, 200), false);
  wait(150);
  taps.up(finger(100 + TAP_MOVE_PX + 1, 200));
  assert.deepEqual(tapped, []);
});

test('a press held long is no tap', () => {
  const {taps, tapped, wait} = tapping();
  taps.down(finger(100, 200), false);
  wait(TAP_MS + 1);
  taps.up(finger(100, 200));
  assert.deepEqual(tapped, []);
});

test('two fingers pinch the model: neither of them taps', () => {
  const {taps, tapped, wait} = tapping();
  taps.down(finger(100, 200, 1), false);
  taps.down(finger(300, 200, 2), false);
  wait(100);
  taps.up(finger(300, 200, 2));
  taps.up(finger(100, 200, 1));
  assert.deepEqual(tapped, []);
  // the next press on its own is a tap again
  taps.down(finger(150, 150, 3), false);
  taps.up(finger(150, 150, 3));
  assert.deepEqual(tapped, [[150, 150]]);
});

test('the right button pans the model: no tap', () => {
  const {taps, tapped} = tapping();
  taps.down(finger(100, 200, 1, 2), false);
  taps.up(finger(100, 200, 1, 2));
  assert.deepEqual(tapped, []);
});

test('a press that closes a popover over the model does only that', () => {
  const {taps, tapped} = tapping();
  taps.down(finger(100, 200), true);
  taps.up(finger(100, 200));
  assert.deepEqual(tapped, []);
});

test('a pointer the browser took is no tap', () => {
  const {taps, tapped} = tapping();
  taps.down(finger(100, 200), false);
  taps.cancel(finger(100, 200));
  taps.up(finger(100, 200));
  assert.deepEqual(tapped, []);
});

test('a pointer that came down elsewhere and comes up on the model is no tap', () => {
  const {taps, tapped} = tapping();
  taps.up(finger(100, 200, 7));
  assert.deepEqual(tapped, []);
});
