// The signs over the solar panels and over the collectors (solar-sign.ts): of two in one place on the screen one goes up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {liftOver, type SignBox} from './solar-sign.ts';

const box = (x: number, y: number): SignBox => ({x, y, width: 100, height: 40});

test('two signs clear of each other stay where they are', () => {
  assert.equal(liftOver(box(0, 0), box(110, 5)), 0);
  assert.equal(liftOver(box(0, 60), box(20, 0)), 0, 'one well over the other');
});

test('of two that would overlap the higher one goes up, just clear of the other, and the lower one stays', () => {
  const low = box(0, 0);
  const high = box(30, 10);
  assert.equal(liftOver(low, high), 0);
  const lift = liftOver(high, low);
  assert.equal(high.y + lift, low.y + low.height + 4);
});

test('of two at the same height only one goes up', () => {
  const lifts = [liftOver(box(0, 0), box(30, 0)), liftOver(box(30, 0), box(0, 0))];
  assert.equal(lifts.filter(lift => lift > 0).length, 1);
});
