// The units setting: metric stays exactly as it was; imperial shows feet and inches,
// reads them back, moves the snap grid and the arrow step with it.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapToGrid, GRID_METRIC} from '../core/layout.ts';
import {
  units,
  setUnits,
  FOOT,
  INCH,
  SQUARE_FOOT,
  feetOf,
  gridStep,
  fmtLen,
  lenInput,
  parseLenTyped,
  areaInput,
  parseAreaTyped,
  lenUnitWord,
  lenInputType,
  lenStep,
  nudgeLength,
  nudgeWords,
} from './units.ts';

const ft = (feet: number, inches = 0): number => (feet + inches / 12) * FOOT;

test('metric is the default and reads centimetres', async () => {
  assert.equal(units(), 'm');
  assert.equal(parseLenTyped('75'), 0.75);
  assert.equal(parseLenTyped('1,5'), 0.015);
  assert.equal(fmtLen(0.65), '65 cm');
  assert.equal(lenInput(0.3), '30');
  assert.equal(lenUnitWord(), 'cm');
  assert.equal(lenInputType(), 'number');
  assert.equal(lenStep(1), '1');
  assert.equal(gridStep(), GRID_METRIC);
  assert.deepEqual(nudgeWords(), ['1 cm', '10 cm']);
  assert.equal(nudgeLength(false), 0.01);
  assert.equal(nudgeLength(true), 0.1);
});

test('imperial shows feet and inches, under a foot inches alone', async () => {
  setUnits('ft');
  assert.equal(units(), 'ft');
  assert.equal(fmtLen(ft(12)), '12 ft');
  assert.equal(fmtLen(ft(12, 6)), '12 ft 6 in');
  assert.equal(fmtLen(0.1016), '4 in');
  assert.equal(lenUnitWord(), 'ft');
  assert.equal(lenInputType(), 'text');
  assert.equal(lenStep(1), 'any');
});

test('every way of typing a length reads as intended', async () => {
  const accepts = [
    '12',
    '12.5',
    '12ft 6in',
    '12 ft 6 in',
    '12FT6IN',
    "12'6",
    '12′6″',
    '12\'6"',
    '6in',
    '6"',
    '1,5',
  ];
  const expected = [
    ft(12),
    ft(12, 6),
    ft(12, 6),
    ft(12, 6),
    ft(12, 6),
    ft(12, 6),
    ft(12, 6),
    ft(12, 6),
    ft(0, 6),
    ft(0, 6),
    ft(1.5),
  ];
  accepts.forEach((text, i) => {
    const got = parseLenTyped(text);
    assert.ok(got !== null && Math.abs(got - expected[i]) < 1e-9, `${text} → ${got}`);
  });
  for (const junk of ['', '  ', 'abc', 'ft', '6 in x', 'x6in']) assert.equal(parseLenTyped(junk), null);
});

test('the typed area converts, not the typed number', async () => {
  const squareMetres = parseAreaTyped('650');
  assert.ok(squareMetres !== null);
  assert.ok(Math.abs(squareMetres * 10.76391 - 650) < 0.1);
  assert.equal(areaInput(squareMetres), '650');
});

test('the grid snaps at one inch while imperial', async () => {
  assert.equal(gridStep(), INCH);
  for (const v of [snapToGrid(0.1), snapToGrid(0.13), snapToGrid(2.4)]) {
    assert.ok(Math.abs(v / INCH - Math.round(v / INCH)) < 1e-9, `${v} is not on an inch`);
  }
});

test('the arrows step one inch, Shift one foot', async () => {
  assert.equal(nudgeLength(false), INCH);
  assert.equal(nudgeLength(true), FOOT);
  assert.deepEqual(nudgeWords(), ['1 in', '1 ft']);
});

test('switching back leaves metric untouched', async () => {
  setUnits('m');
  assert.equal(gridStep(), GRID_METRIC);
  assert.equal(parseLenTyped('75'), 0.75);
  assert.equal(fmtLen(0.65), '65 cm');
  assert.equal(SQUARE_FOOT, FOOT * FOOT);
});

test('a typed inch and a preset built the same way are the same number', async () => {
  setUnits('ft');
  // a select matches option values by string — parsing and presets must print alike
  assert.equal(parseLenTyped('6.5 in'), feetOf(0, 6.5));
  assert.equal(String(parseLenTyped('6.5in')), String(feetOf(0, 6.5)));
  assert.equal(parseLenTyped('8 ft'), feetOf(8));
  assert.equal(parseLenTyped('12 ft 6 in'), feetOf(12, 6));
});

test('a prefilled field returns the wall exactly, not a hair off it', async () => {
  setUnits('ft');
  for (const metres of [feetOf(10, 2), feetOf(4), feetOf(0, 7)]) {
    // pressing Enter on the prefilled field re-reads the very length that is drawn
    assert.equal(parseLenTyped(lenInput(metres)), metres);
  }
  // something off the inch grid keeps two-decimal feet; metric keeps whole centimetres
  assert.equal(lenInput(0.31), '1.02');
  setUnits('m');
  assert.equal(lenInput(0.3), '30');
});
