import test from 'node:test';
import assert from 'node:assert/strict';
import {rememberOwnCall, isOwnChange, holdOwnLamp, wasOwnBlink} from './own-changes.ts';

test("the editor's own calls are known by their context for a minute; an answer without one is nothing", () => {
  rememberOwnCall({context: {id: 'own-1'}}, 1000);
  rememberOwnCall(undefined, 1000);
  rememberOwnCall({response: {}}, 1000);
  assert.equal(isOwnChange('own-1'), true);
  assert.equal(isOwnChange('someone-else'), false);
  assert.equal(isOwnChange(null), false);
  rememberOwnCall({context: {id: 'own-2'}}, 1000 + 61e3);
  assert.equal(isOwnChange('own-1'), false);
  assert.equal(isOwnChange('own-2'), true);
});

test("a lamp blinking now is the editor's own change until its time is up, whatever its context", () => {
  holdOwnLamp('light.hall', 4000, 10_000);
  assert.equal(isOwnChange(undefined, 'light.hall', 12_000), true);
  assert.equal(isOwnChange('unknown', 'light.kitchen', 12_000), false);
  assert.equal(isOwnChange(undefined, 'light.hall', 15_000), false);
});

test("a lamp's blinks of this visit are known by their time, a little either side", () => {
  holdOwnLamp('light.porch', 4000, 100_000);
  assert.equal(wasOwnBlink('light.porch', 101_000), true);
  assert.equal(wasOwnBlink('light.porch', 105_500), true);
  assert.equal(wasOwnBlink('light.porch', 110_000), false);
  assert.equal(wasOwnBlink('light.other', 101_000), false);
});
