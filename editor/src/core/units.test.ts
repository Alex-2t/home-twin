// Lengths and areas in the editor. Metres read as they always did; feet and inches are shown, read back and
// stepped by; and no number of the plan ever changes because of how it is shown.
import {beforeEach, test} from 'node:test';
import assert from 'node:assert/strict';
import {LANGS, getLang, setLang, t} from '../i18n/i18n.ts';
import {snapToGrid} from './layout.ts';
import {
  FOOT,
  GRID_METRIC,
  INCH,
  SQUARE_FOOT,
  dotStep,
  fmtArea,
  fmtGivenArea,
  fmtLen,
  fmtLenFine,
  fmtPlotArea,
  fmtSides,
  fmtSidesShort,
  browserUnits,
  haUnits,
  hostUnits,
  setHostUnits,
  setUnits,
  unitChoice,
  gridStep,
  lengthHint,
  lengthLabel,
  lengthLimits,
  lengthUnit,
  nudgeLength,
  nudgeWords,
  parseArea,
  parseLength,
  parseNumber,
  shownArea,
  shownLength,
  tileSize,
  units,
} from './units.ts';

beforeEach(() => {
  setHostUnits('m');
  setUnits('auto');
  setLang('en');
});

const feet = (whole: number, inches = 0): number => whole * FOOT + inches * INCH;

/** The same length or area, whatever the last bits of the sums say. */
function near(got: number | null, expected: number, what: string): void {
  assert.ok(got !== null && Math.abs(got - expected) < 1e-9, `${what} → ${got}, not ${expected}`);
}

test('metric lengths and areas read and show as before', () => {
  assert.equal(units(), 'm');
  assert.equal(gridStep(), GRID_METRIC);
  assert.equal(nudgeLength(false), 0.01);
  assert.equal(nudgeLength(true), 0.1);
  assert.deepEqual(nudgeWords(), ['1 cm', '10 cm']);
  assert.equal(fmtLen(0.65), '65 cm');
  assert.equal(fmtLen(2.7, 'm'), '2.7 m');
  assert.equal(fmtLen(2.7, 'm', 2), '2.70 m');
  assert.equal(fmtLenFine(0.1651), '17 cm');
  assert.equal(fmtSides(2.1, 0.95), '210 × 95');
  assert.equal(fmtSidesShort(2.1, 0.95), '210×95');
  assert.equal(lengthLabel('Width, cm', 'Width'), 'Width, cm');
  assert.equal(lengthUnit(), 'cm');
  assert.equal(lengthUnit('m'), 'm');
  assert.equal(fmtArea(62.54), '62.5 m²');
  assert.equal(fmtGivenArea(62.54), '62.54 m²');
  near(parseLength('75'), 0.75, '75');
  near(parseLength('1,5'), 0.015, '1,5');
  near(parseLength('3 m'), 3, '3 m');
  near(parseLength('305 cm'), 3.05, '305 cm');
  near(parseLength('12.5', {metric: 'm'}), 12.5, '12.5 in a field in metres');
  near(parseLength('80 cm', {metric: 'm'}), 0.8, '80 cm in a field in metres');
});

test('feet and inches: whole inches on the plan, quarters where they count', () => {
  setUnits('ft');
  assert.equal(fmtLen(3.9999 * FOOT), '4 ft');
  assert.equal(fmtLenFine(3.9999 * FOOT), '4 ft');
  assert.equal(fmtLen(feet(12)), '12 ft');
  assert.equal(fmtLen(feet(12, 6)), '12 ft 6 in');
  assert.equal(fmtLen(feet(0, 4)), '4 in');
  assert.equal(fmtLen(0), '0 in');
  // rounding never leaves twelve inches over
  assert.equal(fmtLen(feet(11, 11.9)), '12 ft');
  assert.equal(fmtLenFine(feet(0, 4.5)), '4½ in');
  assert.equal(fmtLenFine(feet(0, 6.5)), '6½ in');
  assert.equal(fmtLenFine(feet(0, 10.5)), '10½ in');
  assert.equal(fmtLenFine(feet(0, 0.5)), '½ in');
  assert.equal(fmtLenFine(feet(8, 0.25)), '8 ft ¼ in');
  assert.equal(fmtLenFine(2.4384), '8 ft');
  assert.equal(fmtSides(feet(7), feet(3, 2)), '7 ft × 3 ft 2 in');
  assert.equal(fmtSidesShort(feet(6, 11), feet(3, 1)), '6′11″×3′1″');
  assert.equal(fmtSidesShort(feet(2), feet(0, 8)), '2′×8″');
  assert.equal(lengthLabel('Width, cm', 'Width'), 'Width, feet (for example 12.5 or 12 ft 6 in)');
  assert.equal(lengthUnit(), '');
  assert.equal(fmtArea(62 * SQUARE_FOOT, 0), '62 ft²');
  assert.equal(fmtPlotArea(10_000 * SQUARE_FOOT), '10,000 ft²');
});

test('every way of typing feet and inches reads as it is meant', () => {
  setUnits('ft');
  const typed: Array<[string, number]> = [
    ['12', feet(12)],
    ['12.5', feet(12.5)],
    ['12,5', feet(12.5)],
    ['12 ft', feet(12)],
    ['12 feet', feet(12)],
    ['1 foot', feet(1)],
    ['12ft 6in', feet(12, 6)],
    ['12 ft 6 in', feet(12, 6)],
    ['12 ft. 6 in.', feet(12, 6)],
    ['12 feet 6 inches', feet(12, 6)],
    ['12FT6IN', feet(12, 6)],
    ["12'6", feet(12, 6)],
    ['12\'6"', feet(12, 6)],
    ['12′6″', feet(12, 6)],
    ['12’6”', feet(12, 6)],
    ['12\' - 6"', feet(12, 6)],
    ['12\'-6 1/2"', feet(12, 6.5)],
    ['12 ft 6½ in', feet(12, 6.5)],
    ['6in', feet(0, 6)],
    ['6"', feet(0, 6)],
    ['6.5 in', feet(0, 6.5)],
    ['6½ in', feet(0, 6.5)],
    ['6 1/2 in', feet(0, 6.5)],
    ['½ in', feet(0, 0.5)],
    ['8 ft ¼ in', feet(8, 0.25)],
    ['30 in', feet(0, 30)],
  ];
  for (const [text, metres] of typed) near(parseLength(text), metres, text);
});

test('an overflowing number cannot set a length or area', () => {
  const huge = '9'.repeat(310);
  assert.equal(parseLength(huge), null);
  setUnits('ft');
  assert.equal(parseLength(huge + '/2 in'), null);
  assert.equal(parseArea(huge), null);
});

test('what is no length is told from one, in either units', () => {
  const junk = ['', '  ', 'abc', '-3', '12..5', '1/0', '1e3', 'NaN', '0', '0.0'];
  for (const text of [...junk, '6 in x', '5 kg']) assert.equal(parseLength(text), null, `metres: “${text}”`);
  setUnits('ft');
  for (const text of [...junk, 'ft', "'", '6 in x', 'x6in', '12 ft 6 in 3', '6 in 12 ft'])
    assert.equal(parseLength(text), null, `feet: “${text}”`);
  // a sill may be on the floor
  assert.equal(parseLength('0', {zero: true}), 0);
  assert.equal(parseLength('0 in', {zero: true}), 0);
  setUnits('m');
  assert.equal(parseLength('0', {zero: true}), 0);
});

test('numbers: thousands split by a space, an apostrophe or a sign; a point or a comma before the decimals', () => {
  const inEnglish: Array<[string, number | null]> = [
    ['2000', 2000],
    ['2,000', 2000],
    ['2 000', 2000],
    ['2\u00a0000', 2000],
    ["2'000", 2000],
    ['2,000.5', 2000.5],
    ['2.000,5', 2000.5],
    ['1,234,567', 1234567],
    ['62.5', 62.5],
    ['62,5', 62.5],
    ['0,125', 0.125],
    ['2.000', 2],
    ['.5', 0.5],
    ['1,23,456', null],
    ['12,34.5', null],
    ['1.2.3', null],
    ['', null],
    ['62 m', null],
  ];
  for (const [text, value] of inEnglish) assert.equal(parseNumber(text), value, text);
  setLang('de');
  assert.equal(parseNumber('2.000'), 2000);
  assert.equal(parseNumber('2,000'), 2);
  assert.equal(parseNumber('2.000,5'), 2000.5);
});

test('an area typed in square feet is that area, not that number', () => {
  setUnits('ft');
  near(parseArea('650'), 650 * SQUARE_FOOT, '650');
  near(parseArea('2,000'), 2000 * SQUARE_FOOT, '2,000');
  assert.equal(shownArea(parseArea('650')).text, '650');
  for (const text of ['', '0', 'abc', '-5']) assert.equal(parseArea(text), null, text);
});

test('imperial measurements, prompts and examples follow the unit choice in every language', () => {
  setUnits('ft');
  for (const [language] of LANGS) {
    setLang(language);
    assert.equal(getLang(), language);
    assert.equal(fmtLenFine(8 * INCH), '8 in', language);
    assert.equal(fmtLenFine(8 * FOOT), '8 ft', language);
    assert.deepEqual(nudgeWords(), ['1 in', '1 ft'], language);
    assert.ok(lengthLabel(t('Width, cm'), t('Width')).includes('12 ft 6 in'), language);
    assert.ok(lengthHint().includes('12 ft 6 in'), language);
    assert.ok(tileSize(0.6, 0.3).endsWith(' in'), language);
    assert.ok(fmtPlotArea(400).includes('ft²'), language);
    assert.ok(fmtArea(25).includes('ft²'), language);
  }
});

test('a field left as it was gives the very number it was given, in every language', () => {
  const lengths = [0.1, 0.1651, 0.25, 1 / 3, 1.2345, 2.4384, 2.7, 7.77777];
  const areas = [5, 62, 62.5, 60.38666, 185.80608, 1234.5678, 5000];
  for (const [language] of LANGS) {
    setLang(language);
    for (const system of ['m', 'ft'] as const) {
      setUnits(system);
      for (const metres of lengths) {
        for (const metric of ['cm', 'm'] as const) {
          const shown = shownLength(metres, {metric});
          assert.equal(shown.read(shown.text), metres, `${language} ${system} ${shown.text}`);
          assert.equal(shown.read(` ${shown.text} `), metres);
        }
      }
      for (const squareMetres of areas) {
        const shown = shownArea(squareMetres);
        assert.equal(shown.read(shown.text), squareMetres, `${language} ${system} ${shown.text}`);
      }
    }
  }
});

test('what a field shows, typed by hand, is read within the rounding of what is shown', () => {
  const lengths = [0.1, 0.1651, 1 / 3, 2.4384, 7.77777, 12.34];
  for (const [language] of LANGS) {
    setLang(language);
    for (const system of ['m', 'ft'] as const) {
      setUnits(system);
      const halfStep = system === 'ft' ? INCH / 8 : 0.005;
      for (const metres of lengths) {
        const typed = parseLength(shownLength(metres).text);
        const isNear = typed !== null && Math.abs(typed - metres) <= halfStep + 1e-9;
        assert.ok(isNear, `${language} ${system}: ${metres} → ${typed}`);
      }
      for (const squareMetres of [62.5, 185.80608, 1234.5]) {
        const typed = parseArea(shownArea(squareMetres).text);
        const isNear = typed !== null && Math.abs(typed - squareMetres) < 0.01;
        assert.ok(isNear, `${language} ${system}: ${squareMetres} → ${typed}`);
      }
    }
  }
});

test('an empty field shows nothing and reads what is typed', () => {
  assert.equal(shownLength(undefined).text, '');
  assert.equal(shownLength(undefined).read(''), null);
  near(shownLength(undefined).read('250'), 2.5, '250');
  assert.equal(shownArea(undefined).text, '');
});

test('the limits said can be typed as they are said', () => {
  const limits: [number, number] = [0.02, 6];
  assert.deepEqual(lengthLimits(limits, 'cm'), ['2', '600']);
  assert.deepEqual(lengthLimits([0.4, 8], 'm'), ['0.4', '8']);
  setUnits('ft');
  const [least, most] = lengthLimits(limits, 'cm').map(text => parseLength(text) ?? NaN);
  assert.ok(least >= limits[0] && least < limits[0] + INCH / 4, `${least}`);
  assert.ok(most <= limits[1] && most > limits[1] - INCH / 4, `${most}`);
});

test('the background dots stay on snap points through zoom changes', () => {
  const scales = [1, 5, 20, 100];
  assert.deepEqual(scales.map(dotStep), [0, 5, 1, 0.5]);
  setUnits('ft');
  const steps = scales.map(scale => dotStep(scale) / gridStep());
  for (const [index, count] of [0, 180, 36, 12].entries()) near(steps[index], count, 'inches');
});

test('the grid and the arrows step by inches and feet; twelve presses are one with Shift', () => {
  setUnits('ft');
  assert.equal(gridStep(), INCH);
  for (const metres of [0.1, 0.13, 2.4]) {
    const inches = snapToGrid(metres) / INCH;
    assert.ok(Math.abs(inches - Math.round(inches)) < 1e-9, `${metres} is not on an inch`);
  }
  near(nudgeLength(false) * 12, nudgeLength(true), 'twelve presses');
  assert.deepEqual(nudgeWords(), ['1 in', '1 ft']);
  setUnits('m');
  near(snapToGrid(0.13), 0.15, 'the grid in metres');
});

test('the word for a wrong length shows one that can be typed', () => {
  assert.equal(lengthHint(), 'Type a length, for example 250 cm.');
  near(parseLength('250 cm'), 2.5, '250 cm');
  setUnits('ft');
  assert.equal(lengthHint(), 'Type a length, for example 12 ft 6 in.');
});

test('HA distances decide the units, whatever the temperature and language', () => {
  setLang('de');
  assert.equal(haUnits({config: {unit_system: {length: 'mi', temperature: '°C'}}}), 'ft');
  assert.equal(haUnits({config: {unit_system: {length: 'km', temperature: '°F'}}}), 'm');
  assert.equal(haUnits({config: {unit_system: {temperature: '°F'}}}), 'm');
  assert.equal(haUnits({config: {unit_system: {length: 'unknown'}}}), 'm');
  assert.equal(haUnits({}), 'm');
});

test('Auto follows the home, and choosing its current units explicitly pins them until Auto is selected again', () => {
  assert.equal(unitChoice(), 'auto');
  assert.equal(units(), 'm');
  setUnits('m');
  setHostUnits('ft');
  assert.equal(hostUnits(), 'ft');
  assert.equal(units(), 'm');
  assert.equal(gridStep(), GRID_METRIC);
  setUnits('auto');
  assert.equal(units(), 'ft');
  assert.equal(gridStep(), INCH);
  setUnits('ft');
  setHostUnits('m');
  assert.equal(units(), 'ft');
  assert.equal(fmtArea(SQUARE_FOOT), '1.0 ft²');
  setUnits('auto');
  assert.equal(units(), 'm');
  setHostUnits('ft');
  assert.equal(units(), 'ft');
});

test('only US English in the browser selects feet on the site by default', () => {
  setLang('fr');
  assert.equal(browserUnits('en-US'), 'ft');
  assert.equal(browserUnits('en-us'), 'ft');
  for (const locale of ['en', 'en-GB', 'en-CA', 'es-US', 'ro-MD', '']) {
    assert.equal(browserUnits(locale), 'm', locale);
  }
});

test('an open field still reads the units on its label when HA changes', () => {
  const cm = shownLength(1);
  const squareMetres = shownArea(null);
  setUnits('ft');
  near(cm.read('250'), 2.5, '250 cm');
  assert.equal(squareMetres.read('62'), 62);
  const feet = shownLength(undefined);
  const squareFeet = shownArea(62);
  setUnits('m');
  near(feet.read('12.5'), 12.5 * FOOT, '12.5 ft');
  near(squareFeet.read('650'), 650 * SQUARE_FOOT, '650 ft²');
});
