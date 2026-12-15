// A lamp's command is awaited until Home Assistant shows the lamp as it was asked: nothing shown for a quick lamp, “Turning
// on…” for a slow one, “No response” for one that does not change or whose command was refused.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NO_RESPONSE_MS, NO_RESPONSE_SHOWN_MS, SLOW_AFTER_MS, deviceWait} from './device-wait.ts';
import {testClock} from './test-clock.ts';

const RELAY = 'switch.sonoff_a4b0016da9';

function waiting(): {
  wait: ReturnType<typeof deviceWait>;
  clock: ReturnType<typeof testClock>;
  draws: () => number;
} {
  const clock = testClock();
  let draws = 0;
  const wait = deviceWait(
    () => {
      draws += 1;
    },
    clock,
    clock.now,
  );
  return {wait, clock, draws: () => draws};
}

test('a lamp that answers quickly shows no wait and draws nothing extra', () => {
  const {wait, clock, draws} = waiting();
  wait.sent(RELAY, true);
  clock.advance(200);
  assert.equal(wait.of(RELAY, true), null);
  clock.advance(NO_RESPONSE_MS + NO_RESPONSE_SHOWN_MS);
  assert.equal(draws(), 0);
});

test('a slow lamp is “slow” after SLOW_AFTER_MS, and the wait ends when it is on', () => {
  const {wait, clock, draws} = waiting();
  wait.sent(RELAY, true);
  clock.advance(SLOW_AFTER_MS - 1);
  assert.deepEqual(wait.of(RELAY, false), {on: true, stage: 'sent', age: SLOW_AFTER_MS - 1});
  clock.advance(1);
  assert.deepEqual(wait.of(RELAY, false), {on: true, stage: 'slow', age: 0});
  assert.equal(draws(), 1);
  clock.advance(300);
  assert.deepEqual(wait.of(RELAY, false), {on: true, stage: 'slow', age: 300});
  clock.advance(800);
  assert.equal(wait.of(RELAY, true), null);
  clock.advance(NO_RESPONSE_MS + NO_RESPONSE_SHOWN_MS);
  assert.equal(draws(), 1);
});

test('a lamp that does not change is “silent” at NO_RESPONSE_MS, then the wait is gone', () => {
  const {wait, clock, draws} = waiting();
  wait.sent(RELAY, false);
  clock.advance(NO_RESPONSE_MS);
  assert.deepEqual(wait.of(RELAY, true), {on: false, stage: 'silent', age: 0});
  assert.equal(draws(), 2);
  clock.advance(NO_RESPONSE_SHOWN_MS);
  assert.equal(wait.of(RELAY, true), null);
  assert.equal(draws(), 3);
});

test('a command Home Assistant refused is “silent” at once', () => {
  const {wait, clock} = waiting();
  wait.sent(RELAY, true);
  clock.advance(50);
  wait.refused(RELAY);
  assert.deepEqual(wait.of(RELAY, false), {on: true, stage: 'silent', age: 0});
  clock.advance(NO_RESPONSE_SHOWN_MS);
  assert.equal(wait.of(RELAY, false), null);
});

test('a lamp that answers late ends “No response” at once', () => {
  const {wait, clock} = waiting();
  wait.sent(RELAY, true);
  clock.advance(NO_RESPONSE_MS + 500);
  assert.equal(wait.of(RELAY, true), null);
});

test('a lamp gone unavailable ends the wait: its tile says it is unavailable', () => {
  const {wait, clock} = waiting();
  wait.sent(RELAY, true);
  clock.advance(SLOW_AFTER_MS);
  assert.equal(wait.of(RELAY, null), null);
});

test('a tap again starts the wait over, for the state it asks now', () => {
  const {wait, clock} = waiting();
  wait.sent(RELAY, true);
  clock.advance(NO_RESPONSE_MS);
  wait.sent(RELAY, true);
  assert.deepEqual(wait.of(RELAY, false), {on: true, stage: 'sent', age: 0});
  clock.advance(SLOW_AFTER_MS);
  assert.deepEqual(wait.of(RELAY, false), {on: true, stage: 'slow', age: 0});
});

test('stop drops every wait and draws nothing', () => {
  const {wait, clock, draws} = waiting();
  wait.sent(RELAY, true);
  wait.sent('light.sol', false);
  wait.stop();
  clock.advance(NO_RESPONSE_MS + NO_RESPONSE_SHOWN_MS);
  assert.equal(draws(), 0);
  assert.equal(wait.of(RELAY, false), null);
});
