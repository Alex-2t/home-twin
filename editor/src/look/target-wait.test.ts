// − and + pressed faster than Home Assistant answers (look/target-wait.ts): every press counts, one command is sent.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SEND_AFTER_MS, SHOWN_MS, targetWait} from './target-wait.ts';
import {testClock} from './test-clock.ts';
import type {HassEntityState} from '../core/types.ts';

const RADIATOR = 'climate.radiator';

interface Fixture {
  clock: ReturnType<typeof testClock>;
  targets: ReturnType<typeof targetWait>;
  sent: number[];
  draws: () => number;
  /** What Home Assistant has; the panel's value is read over it. */
  ha: {state: HassEntityState};
  shown: () => number | undefined;
  press: (by: number) => void;
}

function fixture(): Fixture {
  const clock = testClock();
  const sent: number[] = [];
  let draws = 0;
  const targets = targetWait(() => {
    draws += 1;
  }, clock);
  const ha = {state: {state: 'heat', attributes: {temperature: 20}} as HassEntityState};
  const shown = (): number | undefined =>
    targets.over(RADIATOR, ha.state)?.attributes.temperature ?? undefined;
  const press = (by: number): void =>
    targets.ask(RADIATOR, {
      attribute: 'temperature',
      value: (shown() ?? 0) + by,
      step: 0.5,
      send: value => sent.push(value),
    });
  return {clock, targets, sent, draws: () => draws, ha, shown, press};
}
const at = (temperature: number): HassEntityState => ({state: 'heat', attributes: {temperature}});

test('six quick presses: each is shown at once, one command goes with the last', () => {
  const {clock, sent, ha, shown, press, draws} = fixture();
  for (let i = 1; i <= 6; i++) {
    press(0.5);
    assert.equal(shown(), 20 + i * 0.5);
    clock.advance(100);
  }
  assert.equal(draws(), 6);
  assert.deepEqual(sent, []);
  clock.advance(SEND_AFTER_MS);
  assert.deepEqual(sent, [23]);
  assert.equal(shown(), 23, 'Home Assistant has not answered yet');
  ha.state = at(23);
  assert.equal(shown(), 23);
  ha.state = at(19);
  assert.equal(shown(), 19, 'once answered, a change made elsewhere shows');
});

test('a press while an answer is on its way counts from the target asked for', () => {
  const {clock, sent, ha, shown, press} = fixture();
  press(1);
  clock.advance(SEND_AFTER_MS);
  press(1);
  ha.state = at(21); // the first command's answer comes after the second press
  assert.equal(shown(), 22);
  clock.advance(SEND_AFTER_MS);
  assert.deepEqual(sent, [21, 22]);
});

test('a device that does not take the target shows its own after a while, and one that rounds it at once', () => {
  const {clock, targets, ha, shown, press, draws} = fixture();
  press(1);
  clock.advance(SEND_AFTER_MS + SHOWN_MS);
  assert.equal(shown(), 20);
  assert.equal(draws(), 2, 'drawn again then');
  press(1);
  clock.advance(SEND_AFTER_MS);
  ha.state = at(21.2);
  assert.equal(shown(), 21.2);
  targets.stop();
});

test('turned off before the target went: it is not sent; the panel closed: it is', () => {
  const {clock, targets, sent, press} = fixture();
  press(1);
  targets.drop(RADIATOR);
  clock.advance(SEND_AFTER_MS);
  assert.deepEqual(sent, []);
  press(1);
  targets.stop();
  assert.deepEqual(sent, [21]);
  clock.advance(SEND_AFTER_MS + SHOWN_MS);
  assert.deepEqual(sent, [21], 'once');
});

test('a device unavailable or without that target stays as Home Assistant has it', () => {
  const {targets, press} = fixture();
  press(1);
  assert.equal(targets.over(RADIATOR, null), null);
  const off: HassEntityState = {state: 'off', attributes: {}};
  assert.equal(targets.over(RADIATOR, off), off);
  targets.drop(RADIATOR);
});
