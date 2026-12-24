// What the solar panels make and how warm the solar water is, as it is lit under the panels' own glass (the owner, 2026-12-24):
// how the words are laid out on a piece of glass, and their picture. Where the glass is and which way the words are turned is
// core/solar-display3d.ts's.

import type {SolarUse} from './solar-kinds.ts';

/** The numbers as they are read; ready to be shown. */
export interface SolarReading {
  /** The large number: "3.2", "58°". */
  value: string;
  /** Beside it, quieter: "kW"; none for degrees. */
  unit: string;
  /** The small line: "14.6 kWh today", "Collector 71°". */
  more: string | null;
  /** The sun does its work now: the words are lit. */
  isOn: boolean;
}

/** The readings on a roof: of the panels, and of what heats water; null: nothing is known, the glass is dark. */
export type SolarReadings = Record<SolarUse, SolarReading | null>;

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
/** The type's sizes as shares of the large number's, and the gaps between. */
const UNIT = 0.46;
const UNIT_GAP = 0.14;
/** The small line. */
export const MORE = 0.27;
const MORE_GAP = 0.2;
const STACK_GAP = 0.1;
/** The height of a line of digits. */
const DIGITS = 0.73;
/** How much of the glass the words may take. */
const MOST_WIDTH = 0.76;
const MOST_HEIGHT = 0.62;
/** Nor are they larger than this however many panels there are, metres: the field of panels is seen round them. */
const MOST_SIZE = 1.4;

type Part = 'value' | 'unit' | 'more';
const WEIGHTS: Record<Part, number> = {value: 500, unit: 400, more: 500};

/** A word on the glass: its left end and its baseline from the middle of the glass, and its size, metres. */
export interface PlacedWord {
  part: Part;
  text: string;
  x: number;
  y: number;
  size: number;
}
export interface ReadingLayout {
  /** The large number's type size, metres. */
  size: number;
  /** The box of all the words, metres. */
  width: number;
  height: number;
  words: PlacedWord[];
}

/** A text's width as a share of its type size. */
export type MeasureWord = (text: string, weight: number) => number;

/** The words in a unit where the large number's size is 1, their box from its top left corner. */
interface Draft {
  width: number;
  height: number;
  words: PlacedWord[];
}

/** The number with its unit beside it, or under it where the glass is narrow. */
function mainDraft({value, unit}: SolarReading, isStacked: boolean, measure: MeasureWord): Draft {
  const valueWidth = measure(value, WEIGHTS.value);
  const words: PlacedWord[] = [{part: 'value', text: value, x: 0, y: DIGITS, size: 1}];
  if (!unit) return {width: valueWidth, height: DIGITS, words};
  const unitWidth = measure(unit, WEIGHTS.unit) * UNIT;
  if (!isStacked) {
    words.push({part: 'unit', text: unit, x: valueWidth + UNIT_GAP, y: DIGITS, size: UNIT});
    return {width: valueWidth + UNIT_GAP + unitWidth, height: DIGITS, words};
  }
  const width = Math.max(valueWidth, unitWidth);
  const height = DIGITS + STACK_GAP + UNIT * DIGITS;
  words[0].x = (width - valueWidth) / 2;
  words.push({part: 'unit', text: unit, x: (width - unitWidth) / 2, y: height, size: UNIT});
  return {width, height, words};
}

/** The small line under the number, or beside it on a long low piece of glass. */
function withMore(main: Draft, more: string, isBeside: boolean, measure: MeasureWord): Draft {
  const width = measure(more, WEIGHTS.more) * MORE;
  const word = (x: number, y: number): PlacedWord => ({part: 'more', text: more, x, y, size: MORE});
  if (isBeside) {
    const gap = 2 * UNIT_GAP;
    return {
      width: main.width + gap + width,
      height: main.height,
      words: [...main.words, word(main.width + gap, main.height)],
    };
  }
  const all = Math.max(main.width, width);
  const height = main.height + MORE_GAP + MORE * DIGITS;
  const shift = (all - main.width) / 2;
  return {
    width: all,
    height,
    words: [...main.words.map(each => ({...each, x: each.x + shift})), word((all - width) / 2, height)],
  };
}

/** A layout without the small line has to be this many times larger to be taken: the line is worth some size. */
const WORTH_OF_MORE = 1.6;

/** The words as large as they fit a piece of glass, metres, in the middle of it. */
export function layReading(
  reading: SolarReading,
  width: number,
  height: number,
  measure: MeasureWord,
): ReadingLayout {
  const mains = [mainDraft(reading, false, measure), mainDraft(reading, true, measure)];
  const drafts = mains.map(draft => ({draft, worth: reading.more ? 1 / WORTH_OF_MORE : 1}));
  const {more} = reading;
  if (more)
    for (const main of mains)
      for (const isBeside of [false, true])
        drafts.push({draft: withMore(main, more, isBeside, measure), worth: 1});
  const sizeOf = (draft: Draft): number =>
    Math.min((width * MOST_WIDTH) / draft.width, (height * MOST_HEIGHT) / draft.height);
  const best = drafts.reduce((a, b) =>
    sizeOf(b.draft) * b.worth > sizeOf(a.draft) * a.worth + 1e-9 ? b : a,
  );
  const size = Math.min(sizeOf(best.draft), MOST_SIZE);
  const words = best.draft.words.map(word => ({
    ...word,
    x: (word.x - best.draft.width / 2) * size,
    y: (word.y - best.draft.height / 2) * size,
    size: word.size * size,
  }));
  return {size, width: best.draft.width * size, height: best.draft.height * size, words};
}

/** The light of the words: warm from the panels, cool from the water; dim while the sun does nothing. */
const LIGHT: Record<SolarUse, {top: string; low: string; glow: string}> = {
  power: {top: '#ffffff', low: '#ffe2a6', glow: '255,168,38'},
  water: {top: '#ffffff', low: '#bfe6ff', glow: '40,150,255'},
};
const ASLEEP = '#aab6c6';
const QUIET = 0.82;

const context2d = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => canvas.getContext('2d')!; // a canvas always has one

/** Measures words as they are drawn. */
export function wordMeasure(): MeasureWord {
  const context = context2d(document.createElement('canvas'));
  return (text, weight) => {
    context.font = `${weight} 100px ${FONT}`;
    return context.measureText(text).width / 100;
  };
}

/** The picture's sharpness: pixels on its longer side, and at most this many a metre. */
const PICTURE_PIXELS = 1280;
const MOST_PIXELS_A_METRE = 640;

/** The dark behind the words reaches this far past their box, in type sizes. */
const SHADE_PAST = 0.75;

/** The glass goes dark behind the words, most right under them, so the wires and the frames there do not cross them. */
function paintShade(context: CanvasRenderingContext2D, layout: ReadingLayout, strength: number): void {
  const halfWidth = layout.width / 2 + layout.size * SHADE_PAST;
  const halfHeight = layout.height / 2 + layout.size * SHADE_PAST;
  context.save();
  context.scale(halfWidth, halfHeight);
  const shade = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  const steps: Array<[at: number, share: number]> = [
    [0, 1],
    [0.5, 0.96],
    [0.7, 0.78],
    [0.86, 0.36],
    [1, 0],
  ];
  for (const [at, share] of steps) shade.addColorStop(at, `rgba(3,6,14,${share * strength})`);
  context.fillStyle = shade;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

/** The words' light on the glass round them. */
function paintHalo(context: CanvasRenderingContext2D, layout: ReadingLayout, colour: string): void {
  context.save();
  context.scale(layout.width / 2 + layout.size * 1.3, layout.height / 2 + layout.size * 1.1);
  const halo = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  halo.addColorStop(0, `rgba(${colour},0.09)`);
  halo.addColorStop(0.5, `rgba(${colour},0.05)`);
  halo.addColorStop(1, `rgba(${colour},0)`);
  context.fillStyle = halo;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

/** The glass the words are lit under: its size, metres, and how dark it goes behind them, 0 to 1. */
export interface ReadingGlass {
  width: number;
  height: number;
  shade: number;
}

/** Draws the words with the dark glass behind them, a picture of the whole piece of glass. */
export function paintReading(
  canvas: HTMLCanvasElement,
  use: SolarUse,
  {isOn}: SolarReading,
  layout: ReadingLayout,
  {width, height, shade}: ReadingGlass,
): void {
  const {words, size} = layout;
  const scale = Math.min(PICTURE_PIXELS / Math.max(width, height), MOST_PIXELS_A_METRE);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = context2d(canvas);
  context.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  paintShade(context, layout, shade);
  const {top, low, glow} = LIGHT[use];
  if (isOn) paintHalo(context, layout, glow);
  context.textBaseline = 'alphabetic';
  // the light round the words first, then the words themselves, sharp
  const passes: Array<[blur: number, strength: number]> = isOn
    ? [
        [size * 0.42, 0.75],
        [size * 0.12, 0.6],
        [0, 1],
      ]
    : [[0, 1]];
  for (const [blur, strength] of passes) {
    context.shadowColor = blur ? `rgba(${glow},${strength})` : 'transparent';
    context.shadowBlur = blur * scale;
    for (const {part, text, x, y, size: own} of words) {
      const light = context.createLinearGradient(0, -100 * DIGITS, 0, 0);
      light.addColorStop(0, isOn ? top : ASLEEP);
      light.addColorStop(1, isOn ? low : ASLEEP);
      context.fillStyle = light;
      context.globalAlpha = part === 'value' ? 1 : QUIET;
      // the type is set at 100: at the size of a metre a browser rounds its letters' places
      context.save();
      context.translate(x, y);
      context.scale(own / 100, own / 100);
      context.font = `${WEIGHTS[part]} 100px ${FONT}`;
      context.fillText(text, 0, 0);
      context.restore();
    }
  }
}
