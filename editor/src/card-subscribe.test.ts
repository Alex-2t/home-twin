// The card waits for the integration after Home Assistant starts (card-subscribe.ts): it asks again while our commands are
// unknown, and gives up on any other error, after the wait, or once the card is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationNotReady, subscribeWhenReady} from './card-subscribe.ts';
import type {RetryOptions} from './card-subscribe.ts';

const UNKNOWN_COMMAND = {code: 'unknown_command', message: 'Unknown command.'};
const INVALID_FORMAT = {code: 'invalid_format', message: 'extra keys not allowed'};

/** A clock that moves only when the code under test sleeps. */
function fakeTime(): Pick<RetryOptions, 'now' | 'sleep'> & {slept: number[]} {
  let time = 0;
  const slept: number[] = [];
  return {
    slept,
    now: () => time,
    sleep: async milliseconds => {
      slept.push(milliseconds);
      time += milliseconds;
    },
  };
}

/** A subscribe that fails with the given errors in turn, then answers 'subscribed'. */
function failingFirst(errors: unknown[]): {subscribe: () => Promise<string>; calls: () => number} {
  let calls = 0;
  return {
    calls: () => calls,
    subscribe: async () => {
      const error = errors[calls];
      calls++;
      if (error !== undefined) throw error;
      return 'subscribed';
    },
  };
}

test('an unknown command means the integration is not set up yet; other errors do not', () => {
  assert.equal(integrationNotReady(UNKNOWN_COMMAND), true);
  assert.equal(integrationNotReady(INVALID_FORMAT), false);
  assert.equal(integrationNotReady(new Error('connection lost')), false);
  assert.equal(integrationNotReady(null), false);
  assert.equal(integrationNotReady('unknown_command'), false);
});

test('asks again every few seconds until the integration answers', async () => {
  const time = fakeTime();
  const plan = failingFirst([UNKNOWN_COMMAND, UNKNOWN_COMMAND]);
  const result = await subscribeWhenReady(plan.subscribe, {
    ...time,
    retryMs: 3000,
    waitMs: 60_000,
    stopped: () => false,
  });
  assert.equal(result, 'subscribed');
  assert.equal(plan.calls(), 3);
  assert.deepEqual(time.slept, [3000, 3000]);
});

test('any other error is not waited for', async () => {
  const time = fakeTime();
  const plan = failingFirst([INVALID_FORMAT]);
  await assert.rejects(subscribeWhenReady(plan.subscribe, {...time, stopped: () => false}), INVALID_FORMAT);
  assert.equal(plan.calls(), 1);
  assert.deepEqual(time.slept, []);
});

test('gives up with the last error once the wait is over', async () => {
  const time = fakeTime();
  const plan = failingFirst(Array(100).fill(UNKNOWN_COMMAND));
  const waiting = subscribeWhenReady(plan.subscribe, {
    ...time,
    retryMs: 3000,
    waitMs: 10_000,
    stopped: () => false,
  });
  await assert.rejects(waiting, UNKNOWN_COMMAND);
  // asked at 0, 3, 6, 9 and 12 s; after the one at 12 s the 10 s wait is over
  assert.equal(plan.calls(), 5);
});

test('stops asking once the card is gone', async () => {
  const time = fakeTime();
  let gone = false;
  const plan = failingFirst(Array(100).fill(UNKNOWN_COMMAND));
  const subscribe = (): Promise<string> => {
    if (plan.calls() === 2) gone = true;
    return plan.subscribe();
  };
  await assert.rejects(subscribeWhenReady(subscribe, {...time, stopped: () => gone}), UNKNOWN_COMMAND);
  assert.equal(plan.calls(), 3);
});
