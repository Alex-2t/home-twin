// A thing's display made large enough for the 3D of a whole room: where it goes, what it leaves alone, and what stands there
// when no digits fit.

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {READ_METRES, enlargeDisplay, figuresOf} from './live-large.ts';
import {settleLivePlaces} from './live-settle.ts';
import {LIMITS, expand, validateItem} from './parts.ts';
import type {LivePlace, Part, PartsItem, Vec3} from './types.ts';

const READING = {sample: '55%', hasRange: true};

/** A white box with a small dark screen on its front, right of the middle, and digits 2 cm high on it. */
const SCREEN: Part = {kind: 'box', mat: 'dark', size: [0.05, 0.03, 0.002], at: [0.1, 0.4, 0.1]};
const DIGITS: LivePlace = {kind: 'digits', at: [0.1, 0.415, 0.101], size: [0.04, 0.02], color: '#ffffff'};
function device(
  parts: Part[] = [],
  live: LivePlace[] = [DIGITS],
  [w, h]: [number, number] = [0.35, 0.6],
): PartsItem {
  return {
    w,
    d: 0.2,
    h,
    materials: {body: {color: '#f4f4f2'}, dark: {color: '#08090c'}},
    parts: [{kind: 'box', mat: 'body', size: [w, h, 0.2], at: [0, 0, 0]}, SCREEN, ...parts],
    live,
  };
}

function digitsOf(item: PartsItem): {at: Vec3; size: [number, number]} {
  const digits = item.live?.find(place => place.kind === 'digits');
  assert.ok(digits && digits.kind === 'digits');
  return digits;
}

test('small digits become ones read in a room, on a dark panel of the thing that covers its old screen', () => {
  const small = device();
  assert.ok(figuresOf(small)! < READ_METRES);
  const large = enlargeDisplay(small, READING);
  assert.ok(figuresOf(large)! > READ_METRES);
  assert.deepEqual(validateItem(large).errors, []);
  assert.deepEqual(validateItem(large).warnings, []);
  const panel = large.parts.at(-1)!;
  assert.equal(panel.kind, 'profile');
  assert.equal((panel as {mat: string}).mat, 'dark'); // its own dark, not another black
  const {at, size} = digitsOf(large);
  assert.ok(Math.abs(at[0]) + size[0] / 2 < 0.175, 'inside the front');
  assert.deepEqual(settleLivePlaces(large).problems, []); // on the surface, nothing before it
  assert.equal(small.parts.length, 2); // the item given is not changed
});

test('a display that is large already, and a thing with none, stay as they are', () => {
  const large = enlargeDisplay(device(), READING);
  assert.equal(enlargeDisplay(large, READING), large);
  const plain = device([], []);
  assert.equal(enlargeDisplay(plain, READING), plain);
});

test('the display keeps off what stands out of the front, and off another live place', () => {
  const knob: Part = {kind: 'cyl', mat: 'body', r: 0.04, h: 0.03, at: [-0.09, 0.4, 0.115], tilt: [90, 0, 0]};
  const light: LivePlace = {kind: 'light', at: [-0.1, 0.2, 0.1], size: [0.02, 0.02], color: '#30ff70'};
  const large = enlargeDisplay(device([knob], [DIGITS, light]), READING);
  const {at, size} = digitsOf(large);
  assert.ok(figuresOf(large)! > figuresOf(device())!);
  const isBesideKnob =
    at[0] - size[0] / 2 > -0.05 || at[1] - size[1] / 2 > 0.43 || at[1] + size[1] / 2 < 0.37;
  assert.ok(isBesideKnob, `over the knob: ${JSON.stringify(at)}`);
  assert.deepEqual(large.live?.at(-1), light);
});

test('what else the old screen showed: its bar goes under the digits, its light to the corner, a second number goes', () => {
  const bar: LivePlace = {kind: 'bar', at: [0.1, 0.404, 0.101], size: [0.04, 0.003], color: '#1020c0'};
  const light: LivePlace = {kind: 'light', at: [0.12, 0.425, 0.101], size: [0.004, 0.004], color: '#30ff70'};
  const second: LivePlace = {...DIGITS, at: [0.09, 0.41, 0.101], size: [0.02, 0.01], value: 'humidity'};
  const large = enlargeDisplay(device([], [DIGITS, bar, light, second]), READING);
  assert.deepEqual(
    large.live?.map(({kind}) => kind),
    ['digits', 'bar', 'light'],
  );
  const [digits, under, corner] = large.live!;
  assert.ok(under.at[1] < digits.at[1] && corner.at[1] > digits.at[1]);
  const {color} = under as {color: string};
  assert.notEqual(color, '#1020c0'); // too dark for the panel: lighter, and still blue
  assert.ok(parseInt(color.slice(5), 16) > parseInt(color.slice(1, 3), 16));
});

test('a thing with a bar alone gets digits where they are read', () => {
  const bar: LivePlace = {kind: 'bar', at: [0.1, 0.415, 0.101], size: [0.04, 0.005], color: '#35d0a5'};
  const large = enlargeDisplay(device([], [bar]), READING);
  assert.ok(figuresOf(large)! >= READ_METRES);
  assert.equal(large.live?.length, 2);
});

test('no room for digits: a bar as large as fits, only for a number with two ends', () => {
  const body: Part = {kind: 'box', mat: 'body', size: [0.07, 0.07, 0.02], at: [0, 0, 0]};
  const paper: Part = {kind: 'box', mat: 'dark', size: [0.05, 0.03, 0.002], at: [0, 0.033, 0.01]};
  const digits: LivePlace = {kind: 'digits', at: [0, 0.048, 0.011], size: [0.046, 0.026], color: '#ffffff'};
  const tiny: PartsItem = {...device(), w: 0.07, d: 0.024, h: 0.07, parts: [body, paper], live: [digits]};
  const reading = {sample: '1234 ppm', hasRange: true};
  const shown = enlargeDisplay(tiny, reading);
  assert.deepEqual(
    shown.live?.map(({kind}) => kind),
    ['digits', 'bar'],
  );
  assert.ok(shown.live![1].at[1] < 0.033);
  assert.equal(enlargeDisplay(shown, reading), shown); // one bar is enough
  assert.equal(enlargeDisplay(tiny, {...reading, hasRange: false}), tiny);
});

test('a thing with as many parts as a model is asked for still has room for its display', () => {
  const slats: Part = {
    kind: 'repeat',
    count: 29,
    step: [0, 0.004, 0],
    part: {kind: 'box', mat: 'body', size: [0.3, 0.001, 0.001], at: [0, 0.02, 0.1]},
  };
  const back: Part = {
    ...slats,
    part: {kind: 'box', mat: 'body', size: [0.3, 0.001, 0.001], at: [0, 0.02, -0.1]},
  };
  const full = device([slats, back]);
  assert.equal(expand(full.parts).length, 60);
  const large = enlargeDisplay(full, READING);
  assert.ok(figuresOf(large)! > READ_METRES);
  assert.ok(expand(large.parts).length <= LIMITS.parts);
});

test('a display that looks up is made larger on top', () => {
  const screen: Part = {kind: 'box', mat: 'dark', size: [0.05, 0.002, 0.03], at: [0, 0.3, 0]};
  const digits: LivePlace = {...DIGITS, at: [0, 0.302, 0], tilt: [-90, 0, 0]} as LivePlace;
  const flat = {...device([], [digits], [0.35, 0.3]), d: 0.3};
  flat.parts = [{kind: 'box', mat: 'body', size: [0.35, 0.3, 0.3], at: [0, 0, 0]}, screen];
  const large = enlargeDisplay(flat, READING);
  assert.ok(figuresOf(large)! > READ_METRES);
  assert.deepEqual(settleLivePlaces(large).problems, []);
});
