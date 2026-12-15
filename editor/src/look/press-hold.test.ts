// The panel is not redrawn under a press: a redraw waits until the press is over, and comes once.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CLICK_WAIT_MS, LONGEST_HOLD_MS, pressHold} from './press-hold.ts';
import type {PressHold} from './press-hold.ts';
import {testClock} from './test-clock.ts';
import type {TestClock} from './test-clock.ts';

/** A hold with its redraws counted, as the panel redraws: skipped while held. */
function heldPanel(): {hold: PressHold; clock: TestClock; redraws: () => number; stateChanged: () => void} {
  const clock = testClock();
  let redraws = 0;
  const redraw = (): void => {
    if (hold.held()) {
      hold.defer();
      return;
    }
    redraws += 1;
  };
  const hold = pressHold(redraw, clock);
  return {hold, clock, redraws: () => redraws, stateChanged: redraw};
}

test('a state change during a tap waits for the click, then the panel is redrawn once', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.stateChanged();
  panel.stateChanged();
  assert.equal(panel.redraws(), 0, 'nothing is redrawn under the finger');
  panel.hold.up(1, false);
  panel.stateChanged();
  assert.equal(panel.redraws(), 0, 'between the pointer coming up and the click');
  panel.hold.click();
  assert.equal(panel.hold.held(), false);
  panel.clock.advance(0);
  assert.equal(panel.redraws(), 1, 'one redraw for all the changes');
});

test('with no state change during the press nothing extra is redrawn', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.hold.up(1, false);
  panel.hold.click();
  panel.clock.advance(1000);
  assert.equal(panel.redraws(), 0);
});

test('a press the browser takes to scroll lets go at once', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.stateChanged();
  panel.hold.up(1, true);
  assert.equal(panel.hold.held(), false);
  panel.clock.advance(0);
  assert.equal(panel.redraws(), 1);
});

test('a pointer that comes up with no click after it lets go a moment later', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.stateChanged();
  panel.hold.up(1, false);
  panel.clock.advance(CLICK_WAIT_MS - 1);
  assert.equal(panel.hold.held(), true);
  panel.clock.advance(1);
  assert.equal(panel.hold.held(), false);
  assert.equal(panel.redraws(), 1);
});

test('a pointer never seen coming up holds the panel no longer than the longest hold', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.stateChanged();
  panel.clock.advance(LONGEST_HOLD_MS - 1);
  assert.equal(panel.redraws(), 0);
  panel.clock.advance(1);
  assert.equal(panel.hold.held(), false);
  assert.equal(panel.redraws(), 1);
});

test('two fingers: the hold lasts until both are up', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.hold.down(2);
  panel.stateChanged();
  panel.hold.up(1, false);
  panel.hold.click();
  assert.equal(panel.hold.held(), true, 'the other finger is still down');
  panel.hold.up(2, false);
  panel.hold.click();
  panel.clock.advance(0);
  assert.equal(panel.redraws(), 1);
});

test('a pointer that went down off the controls does not hold the panel', () => {
  const panel = heldPanel();
  panel.hold.up(7, false);
  assert.equal(panel.hold.held(), false);
  panel.stateChanged();
  assert.equal(panel.redraws(), 1);
});

test('closing the panel drops the hold and the redraw that waited', () => {
  const panel = heldPanel();
  panel.hold.down(1);
  panel.stateChanged();
  panel.hold.stop();
  assert.equal(panel.hold.held(), false);
  panel.clock.advance(LONGEST_HOLD_MS);
  assert.equal(panel.redraws(), 0);
});
