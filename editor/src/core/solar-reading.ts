// The readings under the glass. Lay out the type and symbol in metres so the numbers keep their proportions
// on a single collector, a full slope and a long row of racks. solar-display3d.ts chooses the glass and turn.

import type {SolarUse} from './solar-kinds.ts';

export interface SolarReading {
  /** The large number: "3.2", "58°". */
  value: string;
  /** Beside it, quieter: "kW"; none for degrees. */
  unit: string;
  /** The small line: "14.6 kWh today", "Collector 71°". */
  more: string | null;
  /** The sun does its work now: the symbol is lit. */
  isOn: boolean;
}

/** Null means nothing is known. */
export type SolarReadings = Record<SolarUse, SolarReading | null>;

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
/** Dimensions relative to the large number's type size. */
const DIGITS = 0.73;
const UNIT = 0.46;
const UNIT_GAP = 0.12;
const SYMBOL = 0.57;
const SYMBOL_GAP = 0.14;
export const MORE = 0.33;
const ROW_GAP = 0.31; // clear of a decimal comma
const COLUMN_GAP = 0.64;
/** Leave glass showing even on a small panel. On a whole slope, stop at a human scale. */
const MOST_WIDTH = 0.75;
const MOST_HEIGHT = 0.56;
const MOST_SIZE = 0.86; // metres

type Part = 'value' | 'unit' | 'more';
const WEIGHT = 500;
const OPACITY: Record<Part, number> = {value: 1, unit: 0.92, more: 0.8};

/** Left edge and baseline relative to the middle of the glass, in metres. */
export interface PlacedWord {
  part: Part;
  text: string;
  x: number;
  y: number;
  size: number;
}

interface Draft {
  width: number;
  height: number;
  words: PlacedWord[];
  /** Centre and diameter of the sun or drop. */
  symbol: {x: number; y: number; size: number};
  /** A short upright stroke separates two columns on low racks. */
  divider: number | null;
}

export interface ReadingLayout extends Draft {
  /** Type size of the large number, metres. */
  size: number;
}

/** A text's width as a share of its type size. */
export type MeasureWord = (text: string) => number;

/** Work from the top left with a type size of one. On a narrow panel the symbol and unit go below the number together. */
function mainDraft({value, unit}: SolarReading, stacked: boolean, measure: MeasureWord): Draft {
  const valueWidth = measure(value);
  const unitWidth = measure(unit) * UNIT;
  const digits: PlacedWord = {part: 'value', text: value, x: 0, y: DIGITS, size: 1};
  const words = [digits];
  if (stacked && unit) {
    const row = UNIT * DIGITS;
    const rowWidth = row + SYMBOL_GAP + unitWidth;
    const width = Math.max(valueWidth, rowWidth);
    const height = DIGITS + ROW_GAP + row;
    const start = (width - rowWidth) / 2;
    digits.x = (width - valueWidth) / 2;
    words.push({part: 'unit', text: unit, x: start + row + SYMBOL_GAP, y: height, size: UNIT});
    const symbol = {x: start + row / 2, y: height - row / 2, size: row};
    return {width, height, words, symbol, divider: null};
  }
  const symbol = {x: SYMBOL / 2, y: DIGITS / 2, size: SYMBOL};
  digits.x = SYMBOL + SYMBOL_GAP;
  let width = digits.x + valueWidth;
  if (unit) {
    words.push({part: 'unit', text: unit, x: width + UNIT_GAP, y: DIGITS, size: UNIT});
    width += UNIT_GAP + unitWidth;
  }
  return {width, height: DIGITS, words, symbol, divider: null};
}

function withMore(main: Draft, more: string, beside: boolean, measure: MeasureWord): Draft {
  const width = measure(more) * MORE;
  const word = (x: number, y: number): PlacedWord => ({part: 'more', text: more, x, y, size: MORE});
  if (beside) {
    return {
      ...main,
      width: main.width + COLUMN_GAP + width,
      words: [...main.words, word(main.width + COLUMN_GAP, (main.height + DIGITS * MORE) / 2)],
      divider: main.width + COLUMN_GAP / 2,
    };
  }
  const all = Math.max(main.width, width);
  const height = main.height + ROW_GAP + MORE * DIGITS;
  const shift = (all - main.width) / 2;
  return {
    width: all,
    height,
    words: [...main.words.map(each => ({...each, x: each.x + shift})), word((all - width) / 2, height)],
    symbol: {...main.symbol, x: main.symbol.x + shift},
    divider: null,
  };
}

/** Prefer a single line of type for the main reading unless stacking saves substantial space. */
const STACK_PENALTY = 0.82;

export function layReading(
  reading: SolarReading,
  width: number,
  height: number,
  measure: MeasureWord,
): ReadingLayout {
  const {more} = reading;
  const main = mainDraft(reading, false, measure);
  const drafts = more ? [withMore(main, more, false, measure), withMore(main, more, true, measure)] : [main];
  const sizeOf = (draft: Draft): number =>
    Math.min((width * MOST_WIDTH) / draft.width, (height * MOST_HEIGHT) / draft.height, MOST_SIZE);
  let best = drafts.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a));
  if (reading.unit) {
    const stacked = mainDraft(reading, true, measure);
    const narrow = more ? withMore(stacked, more, false, measure) : stacked;
    if (sizeOf(narrow) * STACK_PENALTY > sizeOf(best)) best = narrow;
  }
  const size = sizeOf(best);
  const left = (x: number): number => (x - best.width / 2) * size;
  const top = (y: number): number => (y - best.height / 2) * size;
  return {
    size,
    width: best.width * size,
    height: best.height * size,
    words: best.words.map(word => ({...word, x: left(word.x), y: top(word.y), size: word.size * size})),
    symbol: {x: left(best.symbol.x), y: top(best.symbol.y), size: best.symbol.size * size},
    divider: best.divider == null ? null : left(best.divider),
  };
}

const context2d = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => canvas.getContext('2d')!;

/** Measure and draw at the same generous size to avoid rounding at sub-metre type sizes. */
const FONT_PX = 100;
const TYPE = `${WEIGHT} ${FONT_PX}px ${FONT}`;

export function wordMeasure(): MeasureWord {
  const context = context2d(document.createElement('canvas'));
  context.font = TYPE;
  return text => context.measureText(text).width / FONT_PX;
}

/** The picture's sharpness: pixels on its longer side, and at most this many a metre. */
const PICTURE_PIXELS = 1280;
const MOST_PIXELS_A_METRE = 640;

/** Soften the wires and joints only around the reading. */
function paintShade(context: CanvasRenderingContext2D, layout: ReadingLayout, strength: number): void {
  const {width, height, size} = layout;
  context.save();
  context.scale(width * 0.74 + size * 0.34, height * 0.8 + size * 0.45);
  const shade = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, '#050c18');
  shade.addColorStop(0.55, 'rgba(5,12,24,0.98)');
  shade.addColorStop(0.78, 'rgba(5,12,24,0.53)');
  shade.addColorStop(1, 'rgba(5,12,24,0)');
  context.globalAlpha = strength;
  context.fillStyle = shade;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

const ACCENT: Record<SolarUse, [string, string]> = {
  power: ['#ffedb5', '#ffb443'],
  water: ['#a7f6ff', '#43baff'],
};

/** A solid centre and rounded rays stay legible when the sun is a few pixels across. */
function paintSymbol(
  context: CanvasRenderingContext2D,
  use: SolarUse,
  isOn: boolean,
  {x, y, size}: Draft['symbol'],
): void {
  context.save();
  context.translate(x, y);
  context.scale(size, size);
  const colour = context.createLinearGradient(0, -0.5, 0, 0.5);
  colour.addColorStop(0, ACCENT[use][0]);
  colour.addColorStop(1, ACCENT[use][1]);
  if (isOn) {
    // Just the indicator casts light on the cells around it.
    const light = context.createRadialGradient(0, 0, 0, 0, 0, 1.15);
    light.addColorStop(0, ACCENT[use][1] + '55');
    light.addColorStop(1, ACCENT[use][1] + '00');
    context.fillStyle = light;
    context.fillRect(-1.15, -1.15, 2.3, 2.3);
  }
  context.fillStyle = isOn ? colour : '#91a2b8';
  context.strokeStyle = context.fillStyle;
  context.beginPath();
  if (use === 'power') {
    context.arc(0, 0, 0.235, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.lineWidth = 0.085;
    context.lineCap = 'round';
    for (let ray = 0; ray < 8; ray++) {
      context.moveTo(0, 0.355);
      context.lineTo(0, 0.46);
      context.rotate(Math.PI / 4);
    }
    context.stroke();
  } else {
    context.moveTo(0, -0.53);
    context.bezierCurveTo(-0.07, -0.39, -0.36, -0.12, -0.36, 0.11);
    context.arc(0, 0.11, 0.36, Math.PI, 0, true);
    context.bezierCurveTo(0.36, -0.12, 0.07, -0.39, 0, -0.53);
    context.fill();
    context.fillStyle = isOn ? '#d1fcff' : '#c8d3dd';
    context.beginPath();
    context.moveTo(-0.23, 0.08);
    context.quadraticCurveTo(-0.24, 0.32, 0.02, 0.34);
    context.quadraticCurveTo(-0.14, 0.27, -0.16, 0.08);
    context.fill();
  }
  context.restore();
}

export interface ReadingGlass {
  width: number;
  height: number;
  shade: number;
}

export function paintReading(
  canvas: HTMLCanvasElement,
  use: SolarUse,
  {isOn}: SolarReading,
  layout: ReadingLayout,
  {width, height, shade}: ReadingGlass,
): void {
  const scale = Math.min(PICTURE_PIXELS / Math.max(width, height), MOST_PIXELS_A_METRE);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = context2d(canvas);
  context.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  paintShade(context, layout, shade);
  paintSymbol(context, use, isOn, layout.symbol);
  const {divider, size} = layout;
  if (divider != null) {
    context.fillStyle = 'rgba(215,235,255,0.48)';
    context.fillRect(divider - size * 0.01, -size * 0.28, size * 0.02, size * 0.56);
  }
  context.font = TYPE;
  context.fillStyle = isOn ? '#f8fbff' : '#b5c2d2';
  for (const {part, text, x, y, size: own} of layout.words) {
    context.save();
    context.translate(x, y);
    context.scale(own / FONT_PX, own / FONT_PX);
    context.globalAlpha = OPACITY[part];
    context.fillText(text, 0, 0);
    context.restore();
  }
}
