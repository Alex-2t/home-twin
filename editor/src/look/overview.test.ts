// The room screen's lamp dimmer: which lamps have one and how bright they are (lampDim); the names of the Now chips.
import test from 'node:test';
import assert from 'node:assert/strict';
import {accusative, activeChips, lampDim} from './overview.ts';
import {setLang} from '../i18n/i18n.ts';
import type {HassAttributes} from '../core/types.ts';

const light = (state: string, attributes: HassAttributes) => ({state, attributes});

test('a light that can be dimmed reads its brightness in percent', () => {
  assert.equal(lampDim(light('on', {supported_color_modes: ['brightness'], brightness: 255})), 100);
  assert.equal(lampDim(light('on', {supported_color_modes: ['color_temp', 'hs'], brightness: 128})), 50);
  // the lowest brightness HA sends is still a lit lamp, not 0 %
  assert.equal(lampDim(light('on', {supported_color_modes: ['brightness'], brightness: 1})), 1);
});

test('an off light shows the brightness it comes back to', () => {
  assert.equal(lampDim(light('off', {supported_color_modes: ['brightness']}), 40), 40);
  assert.equal(lampDim(light('off', {supported_color_modes: ['brightness']})), 100);
  // on, but no brightness yet (HA's first report after a restart): the last one seen
  assert.equal(lampDim(light('on', {supported_color_modes: ['brightness']}), 70), 70);
});

test('a lamp that is only on or off has no dimmer', () => {
  assert.equal(lampDim(light('on', {supported_color_modes: ['onoff']})), null);
  // a switch.* relay has no color modes at all
  assert.equal(lampDim(light('on', {})), null);
  assert.equal(lampDim(null), null);
});

test('"Air out the {0}" in Russian: the noun and the adjectives before it take the case, what follows stays', () => {
  setLang('ru', {page: false});
  try {
    assert.equal(accusative('спальня'), 'спальню'); // allow-cyrillic: Russian grammar samples
    assert.equal(accusative('основная спальня'), 'основную спальню'); // allow-cyrillic: Russian grammar samples
    assert.equal(accusative('холл второго этажа'), 'холл второго этажа'); // allow-cyrillic: Russian grammar samples
    assert.equal(accusative('комната мии'), 'комнату мии'); // allow-cyrillic: Russian grammar samples
  } finally {
    setLang('en', {page: false});
  }
});

const named = (
  devices: Array<{on: boolean; mode?: string; thermostat?: boolean}>,
): Array<[string, number | null]> =>
  activeChips({acs: devices.map((device, i) => ({id: 'climate.' + i, room: 'r' + i, ...device}))}).map(
    chip => [chip.label, chip.count],
  );

test('Now: running air conditioners by their own name, with a thermostat among them the climate', () => {
  assert.deepEqual(named([{on: true, mode: 'cool'}]), [['Air conditioner', null]]);
  assert.deepEqual(
    named([
      {on: true, mode: 'cool'},
      {on: true, mode: 'dry'},
    ]),
    [['Air conditioners', 2]],
  );
  assert.deepEqual(named([{on: true, mode: 'heat', thermostat: true}]), [['Climate', null]]);
  assert.deepEqual(
    named([
      {on: true, mode: 'cool'},
      {on: true, mode: 'heat', thermostat: true},
    ]),
    [['Climate', 2]],
  );
  // a thermostat that is off names nothing
  assert.deepEqual(
    named([
      {on: true, mode: 'cool'},
      {on: false, thermostat: true},
    ]),
    [['Air conditioner', null]],
  );
});

test('Now: what the solar panels make, last and only while they make any', () => {
  const lights = [{id: 'l', room: 'r', on: true}];
  const chips = activeChips({lights, solar: '3.2 kW'});
  assert.deepEqual(
    chips.map(chip => [chip.key, chip.label, chip.count, chip.rooms]),
    [
      ['light', 'Lights', null, ['r']],
      ['solar', 'Solar: 3.2 kW', null, []],
    ],
  );
  assert.deepEqual(activeChips({solar: null}), []);
});
