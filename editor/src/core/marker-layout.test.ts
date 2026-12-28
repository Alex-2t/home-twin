import test from 'node:test';
import assert from 'node:assert/strict';
import {groupMarkers, markerNames, placeMarker} from './marker-layout.ts';
import type {MarkerAnchor, MarkerRect} from './marker-layout.ts';
import type {Point} from './types.ts';

const phone: Point = [360, 300];
const anchor = (key: string, x: number, group = 'garage', hidden = false): MarkerAnchor => ({
  key,
  group,
  at: [x, 120],
  hidden,
});

test('a label leaves room for a line and stays within a phone even at a corner', () => {
  const left = placeMarker([1, 5], 'leader', 145, 44, phone, []);
  assert.ok(left);
  assert.ok(left.x >= 145 / 2 && left.y - 22 > 5);
  const right = placeMarker([359, 298], 'leader', 145, 44, phone, []);
  assert.ok(right);
  assert.ok(right.x + 145 / 2 <= 360 && right.y + 22 < 298);
});

test('a displaced label keeps its slot until it would cover another control', () => {
  const here: Point = [180, 160];
  const usual = placeMarker(here, 'leader', 112, 44, phone, []);
  assert.ok(usual);
  const shifted = placeMarker(here, 'leader', 112, 44, phone, [usual]);
  assert.ok(shifted);
  assert.notEqual(shifted.slot, usual.slot);
  assert.equal(placeMarker(here, 'leader', 112, 44, phone, [], shifted.slot)?.slot, shifted.slot);
  assert.equal(placeMarker(here, 'leader', 112, 44, phone, [shifted], shifted.slot)?.slot, usual.slot);
});

test('a marker never covers a panel or extends past both sides of the screen', () => {
  const cover: MarkerRect = {x: 180, y: 150, width: 360, height: 300};
  assert.equal(placeMarker([180, 150], 'area', 130, 44, phone, [cover]), undefined);
  assert.equal(placeMarker([180, 150], 'area', 450, 44, phone, []), undefined);
});

test('crowded cars share a label only when they belong to the same room', () => {
  const a = anchor('A', 160);
  const b = anchor('B', 170);
  const other = anchor('C', 160, 'driveway');
  assert.deepEqual(groupMarkers([a, b, other], new Set()), [[a, b], [other]]);
  assert.equal(groupMarkers([a, anchor('B', 310)], new Set()).length, 2);
});

test('small movements between joining and separating do not flicker', () => {
  const cars = [anchor('A', 100), anchor('B', 180)];
  assert.equal(groupMarkers(cars, new Set()).length, 2);
  assert.equal(groupMarkers(cars, new Set(['A', 'B'])).length, 1);
});

test('two occluded cars have one room label even if their individual locations differ', () => {
  const a = anchor('A', 10, 'garage', true);
  const b = anchor('B', 320, 'garage', true);
  assert.deepEqual(groupMarkers([a, b], new Set()), [[a, b]]);
  assert.equal(groupMarkers([a, {...b, hidden: false}], new Set()).length, 2);
});

test('fallback names are unique even alongside custom names and duplicate trackers', () => {
  const car = (n: number): string => 'Car ' + n;
  assert.deepEqual(markerNames(['', ''], car), ['Car 1', 'Car 2']);
  assert.deepEqual(markerNames(['', 'Car 1', 'Scout', 'Scout'], car), ['Car 2', 'Car 1', 'Scout', 'Car 4']);
});

test('a crowded room can collapse across model types without merging another room', () => {
  const a = anchor('A', 10);
  const b = anchor('B', 150);
  const battery = anchor('battery', 300);
  const outside = anchor('D', 10, 'driveway');
  assert.deepEqual(groupMarkers([a, b, battery, outside], new Set(), new Set(['garage'])), [
    [a, b, battery],
    [outside],
  ]);
});
