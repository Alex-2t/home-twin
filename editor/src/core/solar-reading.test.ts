// The words lit under the panels' glass (solar-reading.ts): as large as they fit, whole on the glass, the small line where there is
// room for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MOST_CROP, visibleReading} from './solar-display3d.ts';
import {layReading, type ReadingLayout, type SolarReading} from './solar-reading.ts';

/** Every letter as wide as the next one: enough to see the words laid out. */
const LETTER = 0.55;
const measure = (text: string): number => text.length * LETTER;
const POWER: SolarReading = {value: '3.2', unit: 'kW', more: '14.6 kWh today', isOn: true};
const partsOf = ({words}: ReadingLayout): string[] => words.map(({part}) => part);

const WATER: SolarReading = {value: '58°', unit: '', more: 'Collector 71°', isOn: true};

test('the symbol and words fit even after the view crops the glass, with no overlap', () => {
  for (const reading of [
    POWER,
    WATER,
    {...POWER, more: null},
    {...WATER, value: '-12°', more: 'Collector temperature'},
    {...POWER, value: '1,234', unit: 'kWh', more: 'Energy today'},
  ])
    for (const [width, height] of [
      [6.9, 3.5],
      [3.4, 2.3],
      [5.2, 1.1],
      [1.1, 1.7],
      [2.1, 2],
      [1.7, 6.9],
    ]) {
      const layout = layReading(reading, width, height, measure);
      const boxes = layout.words.map(({text, x, y, size}) => ({
        left: x,
        right: x + measure(text) * size,
        top: y - 0.73 * size,
        low: y,
      }));
      const {x, y, size} = layout.symbol;
      boxes.push({left: x - size / 2, right: x + size / 2, top: y - size / 2, low: y + size / 2});
      const visible = 1 - MOST_CROP;
      for (const {left, right, top, low} of boxes) {
        assert.ok(
          left >= (-width * visible) / 2 && right <= (width * visible) / 2,
          `${width} × ${height}: across`,
        );
        assert.ok(
          top >= (-height * visible) / 2 && low <= (height * visible) / 2,
          `${width} × ${height}: up`,
        );
      }
      boxes.forEach((one, i) => {
        for (const other of boxes.slice(i + 1)) {
          const isApart =
            one.right <= other.left + 1e-9 ||
            other.right <= one.left + 1e-9 ||
            one.low <= other.top + 1e-9 ||
            other.low <= one.top + 1e-9;
          assert.ok(isApart, `${width} × ${height}: two words overlap`);
        }
      });
    }
});

test('the unit is beside the number on wide glass and under it on a single upright panel', () => {
  const [value, unit] = layReading(POWER, 3.4, 2.3, measure).words;
  assert.equal(value.y, unit.y);
  const upright = layReading({...POWER, more: null}, 1.13, 1.72, measure);
  assert.ok(upright.words[1].y > upright.words[0].y);
});

test('on a long low row a divider separates the main reading from the centred daily total', () => {
  const layout = layReading(POWER, 5.2, 1.1, measure);
  assert.deepEqual(partsOf(layout), ['value', 'unit', 'more']);
  const [value, unit, more] = layout.words;
  assert.ok(layout.divider != null);
  assert.ok(layout.divider > unit.x + measure(unit.text) * unit.size);
  assert.ok(layout.divider < more.x);
  assert.ok(Math.abs(more.y - (0.73 * more.size) / 2) < 1e-9);
  assert.equal(unit.y, value.y);
});

test('on a slope the second line and the main row are centred together and leave room for a comma', () => {
  const layout = layReading({...POWER, value: '1,6'}, 3.46, 2.28, measure);
  const [value, unit, more] = layout.words;
  assert.equal(layout.divider, null);
  assert.ok(
    Math.abs(layout.symbol.x - layout.symbol.size / 2 + unit.x + measure(unit.text) * unit.size) < 1e-9,
  );
  assert.ok(Math.abs(more.x + (measure(more.text) * more.size) / 2) < 1e-9);
  assert.ok(more.y - 0.73 * more.size > value.y + 0.2 * value.size);
  assert.deepEqual(layReading({...POWER, value: '1,6', isOn: false}, 3.46, 2.28, measure), layout);
});

test('a large field of panels does not make the number larger and larger', () => {
  const some = layReading(POWER, 8, 5, measure);
  const more = layReading(POWER, 16, 10, measure);
  assert.equal(some.size, more.size);
});

test('degrees have no unit of their own, and with nothing more to say there is the number alone', () => {
  const degrees: SolarReading = {value: '54°', unit: '', more: null, isOn: true};
  assert.deepEqual(partsOf(layReading(degrees, 2, 2, measure)), ['value']);
});

test('zooming in reveals even a long caption on a single panel and keeps it steady near the threshold', () => {
  const reading = {...POWER, more: '14.6 kWh produced today'};
  const full = layReading(reading, 1.13, 1.72, measure);
  const brief = layReading({...reading, more: null}, 1.13, 1.72, measure);
  const layouts = {brief, full};
  assert.ok(brief.size > 2 * full.size);
  const caption = full.words.find(word => word.part === 'more');
  assert.ok(caption);
  assert.equal(visibleReading(layouts, 1, false), null);
  assert.equal(visibleReading(layouts, 8.5 / caption.size, false), brief);
  assert.equal(visibleReading(layouts, 10 / caption.size, false), full);
  assert.equal(visibleReading(layouts, 8.5 / caption.size, true), full);
  assert.equal(visibleReading(layouts, 7 / caption.size, true), brief);
  assert.equal(visibleReading({brief, full: null}, 200, true), brief);
});
