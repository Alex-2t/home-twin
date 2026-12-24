// The words lit under the panels' glass (solar-reading.ts): as large as they fit, whole on the glass, the small line where there is
// room for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {layReading, type ReadingLayout, type SolarReading} from './solar-reading.ts';

/** Every letter as wide as the next one: enough to see the words laid out. */
const LETTER = 0.55;
const measure = (text: string): number => text.length * LETTER;
const POWER: SolarReading = {value: '3.2', unit: 'kW', more: '14.6 kWh today', isOn: true};
const partsOf = ({words}: ReadingLayout): string[] => words.map(({part}) => part);

test('on glass of any shape the words are whole on it and do not lie over each other', () => {
  for (const [width, height] of [
    [6.9, 3.5],
    [3.4, 2.3],
    [5.2, 1.1],
    [1.1, 1.7],
    [2.1, 2],
    [1.7, 6.9],
  ]) {
    const layout = layReading(POWER, width, height, measure);
    const boxes = layout.words.map(({text, x, y, size}) => ({
      left: x,
      right: x + measure(text) * size,
      top: y - 0.73 * size,
      low: y,
    }));
    for (const {left, right, top, low} of boxes) {
      assert.ok(left >= -width / 2 && right <= width / 2, `${width} × ${height}: across`);
      assert.ok(top >= -height / 2 && low <= height / 2, `${width} × ${height}: up`);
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

test('on a long low row the small line stands beside the number', () => {
  const {words} = layReading(POWER, 5.2, 1.1, measure);
  assert.deepEqual(
    words.map(({y}) => y).filter((y, i, all) => Math.abs(y - all[0]) > 1e-9),
    [],
  );
  assert.deepEqual(partsOf({size: 1, width: 1, height: 1, words}), ['value', 'unit', 'more']);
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
