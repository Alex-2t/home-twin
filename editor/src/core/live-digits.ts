// How a reading is written on a display (live-places-3d.ts): the size of its digits and of their unit, and so how high the
// figures stand, which decides whether they are read from across a room (live-large.ts). Without the DOM and Three.
import type {LiveValue} from './live-signal.ts';
import type {LiveDigits} from './types.ts';

/** A reading's text and its unit. */
export type Words = Pick<LiveValue, 'text' | 'unit'>;

/** How much of the display's height and width a reading takes. */
const DIGITS_FILL = 0.92;
const DIGITS_WIDE = 0.98;
/** The font's figures, and what hangs under the line (the g of µg/m³, the comma of 1,2), as shares of its size. */
export const FIGURE_HEIGHT = 0.72;
const TAIL_HEIGHT = 0.22;
const COMMA_HEIGHT = 0.16;
const WITH_TAIL = /[gjpqyµμ]/;
/** A unit's size beside the digits and its gap, as shares of theirs; a long one is smaller still. */
const UNIT_SIZE = 0.45;
const LONG_UNIT_SIZE = 0.34;
const SHORT_UNIT_CHARS = 3;
export const UNIT_GAP = 0.08;
/** A unit's size under the digits, and the gap between. */
const UNDER_UNIT_SIZE = 0.32;
export const UNDER_GAP = 0.14;
/** Digits with no sample of their own. */
const NO_SAMPLE = '55';

export const tailOf = (text: string): number =>
  WITH_TAIL.test(text) ? TAIL_HEIGHT : text.includes(',') ? COMMA_HEIGHT : 0;

/** How wide a text is at a size. */
export type TextWidth = (text: string, size: number) => number;

/** How a reading is written on its display: the digits' size, the unit's, and whether the unit is under the digits. */
export interface DigitsLayout {
  size: number;
  unitSize: number;
  isUnder: boolean;
}

/** What a reading takes for each unit of its digits' size, written on one line and with its unit under it. */
function shapesOf({text, unit}: Words, widthOf: TextWidth): {beside: Shape; under: Shape | null} {
  const unitShare = unit.length > SHORT_UNIT_CHARS ? LONG_UNIT_SIZE : UNIT_SIZE;
  const unitWidth = unit ? widthOf(unit, unitShare) + UNIT_GAP : 0;
  const beside = {
    width: (widthOf(text, 1) + unitWidth) / DIGITS_WIDE,
    height: (FIGURE_HEIGHT + Math.max(tailOf(text), tailOf(unit) * unitShare)) / DIGITS_FILL,
    unitShare,
  };
  // a percent sign is a part of the number
  if (!unit || unit === '%') return {beside, under: null};
  const lines = FIGURE_HEIGHT + UNDER_GAP + UNDER_UNIT_SIZE * (FIGURE_HEIGHT + tailOf(unit));
  const widest = Math.max(widthOf(text, 1), widthOf(unit, UNDER_UNIT_SIZE));
  const under = {width: widest / DIGITS_WIDE, height: lines / DIGITS_FILL, unitShare: UNDER_UNIT_SIZE};
  return {beside, under};
}

interface Shape {
  width: number;
  height: number;
  unitShare: number;
}

/**
 * The digits as large as they fit on a display, their unit smaller beside them. A unit in letters goes under them where that
 * leaves the digits larger ("1180 ppm" on a square screen), as real displays have it.
 */
export function digitsLayout(
  words: Words,
  [width, height]: [number, number],
  widthOf: TextWidth,
): DigitsLayout {
  const {beside, under} = shapesOf(words, widthOf);
  const fits = (shape: Shape): number => Math.min(width / shape.width, height / shape.height);
  const isUnder = !!under && fits(under) > fits(beside);
  const shape = isUnder ? under : beside;
  const size = fits(shape);
  return {size, unitSize: size * shape.unitShare, isUnder};
}

/** A display's sample taken apart: its digits and its unit. */
export function sampleOf({sample = NO_SAMPLE}: Pick<LiveDigits, 'sample'>): Words {
  const [, text = '', unit = ''] = /^([\d.,\s–-]*)(.*)$/.exec(sample) ?? [];
  return {text: text.trim(), unit};
}

/** About how wide characters are, as shares of their size: enough to tell how large digits will be, with nothing measured. */
const NARROW = /[.,:'\s°]/;
const WIDE = /[mwµμ%–]/i;
const NARROW_WIDTH = 0.3;
const WIDE_WIDTH = 0.88;
const USUAL_WIDTH = 0.62;
const roughWidth: TextWidth = (text, size) => {
  let width = 0;
  for (const character of text) {
    if (NARROW.test(character)) width += NARROW_WIDTH;
    else width += WIDE.test(character) ? WIDE_WIDTH : USUAL_WIDTH;
  }
  return width * size;
};

/** How high a reading's figures stand on their display, metres. */
export function figuresHeight(place: Pick<LiveDigits, 'size' | 'sample'>, {text, unit}: Words): number {
  const sample = sampleOf(place).text;
  const widest = sample.length > text.length ? sample : text;
  return digitsLayout({text: widest, unit}, place.size, roughWidth).size * FIGURE_HEIGHT;
}

/** The displays, [width, height] in metres, that a reading's figures stand this high on: on one line, and in two. */
export function displaysFor(words: Words, figures: number): [number, number][] {
  const size = figures / FIGURE_HEIGHT;
  const {beside, under} = shapesOf(words, roughWidth);
  return [beside, under]
    .filter(shape => shape !== null)
    .map(({width, height}) => [width * size, height * size]);
}
