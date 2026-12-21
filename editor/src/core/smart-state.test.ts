import test from 'node:test';
import assert from 'node:assert/strict';
import {smartState} from './smart-state.ts';
import type {HassEntityState} from './types.ts';

const entity = (state: string, attributes: HassEntityState['attributes'] = {}): HassEntityState => ({
  state,
  attributes,
});

test('smart state: a battery percentage fills the indicator, a plain number lights it whole', () => {
  assert.deepEqual(smartState(entity('54', {unit_of_measurement: '%'})), {
    on: true,
    ok: true,
    icon: 'power',
    level: 0.54,
  });
  assert.equal(smartState(entity('30')).level, 1);
  assert.equal(smartState(entity('0')).on, false);
});

test('smart state: active words light it; off, unknown and unavailable leave it dark', () => {
  assert.equal(smartState(entity('unlocked')).on, true);
  assert.equal(smartState(entity('locked')).on, false);
  assert.equal(smartState(entity('mowing')).mowing, true);
  assert.equal(smartState(entity('unavailable')).ok, false);
  assert.equal(smartState(entity('unknown')).on, false);
  assert.equal(smartState(null).on, false);
});

test('smart state: a heat pump’s climate entity runs while it heats or cools, not while it idles in its mode', () => {
  const modes = ['off', 'heat', 'cool', 'heat_cool', 'auto'];
  assert.equal(smartState(entity('heat', {hvac_modes: modes, hvac_action: 'heating'})).on, true);
  assert.equal(smartState(entity('cool', {hvac_modes: modes, hvac_action: 'cooling'})).on, true);
  assert.equal(smartState(entity('heat', {hvac_modes: modes, hvac_action: 'idle'})).on, false);
  assert.equal(smartState(entity('off', {hvac_modes: modes, hvac_action: 'off'})).on, false);
  assert.equal(
    smartState(entity('off', {hvac_modes: modes, hvac_action: 'heating'})).on,
    false,
    'off, its action not updated',
  );
  // one that does not say what it is doing: any mode but off
  assert.equal(smartState(entity('heat_cool', {hvac_modes: modes})).on, true);
  assert.equal(smartState(entity('off', {hvac_modes: modes})).on, false);
});
