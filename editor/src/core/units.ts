// Lengths and areas are stored in metres and square metres. The host supplies the default for display and input.
// Fields keep the unrounded value until the user edits the text (shownLength, shownArea).
import {groupSign, num, t} from '../i18n/i18n.ts';
import type {Hass} from './types.ts';

export type Units = 'm' | 'ft';
export type UnitChoice = 'auto' | Units;

/** Home Assistant reports distances in kilometres or miles, including on versions without an area unit. */
export const haUnits = (hass: Pick<Hass, 'config'>): Units =>
  hass.config?.unit_system?.length === 'mi' ? 'ft' : 'm';

/** The standalone editor uses the browser's locale, independently of the interface language. */
export const browserUnits = (locale: string): Units => (locale.toLowerCase() === 'en-us' ? 'ft' : 'm');

let automatic: Units = 'm';
let choice: UnitChoice = 'auto';

/** A new system from the host leaves a manual choice in place. */
export function setHostUnits(next: Units): void {
  automatic = next;
}

export function setUnits(next: UnitChoice): void {
  choice = next;
}

export const hostUnits = (): Units => automatic;
export const unitChoice = (): UnitChoice => choice;
export const units = (): Units => (choice === 'auto' ? automatic : choice);

/** Metres in a foot, metres in an inch, square metres in a square foot. */
export const FOOT = 0.3048;
export const INCH = FOOT / 12;
export const SQUARE_FOOT = FOOT * FOOT;

/** The step drawings snap to in metres; in feet it is one inch, so walls come out on whole inches. */
export const GRID_METRIC = 0.05;

// ---------- steps ----------

/** The step drawings snap to: 5 cm, or 1 inch. */
export const gridStep = (): number => (units() === 'ft' ? INCH : GRID_METRIC);

/** Dots mark whole snap intervals. As the drawing shrinks, leave at least 14 pixels between dots. */
export function dotStep(pixelsPerMetre: number): number {
  const imperial = units() === 'ft';
  const fine = imperial ? FOOT : 0.5;
  const normal = imperial ? 3 * FOOT : 1;
  if (pixelsPerMetre * fine >= 16) return fine;
  if (pixelsPerMetre * normal >= 14) return normal;
  return pixelsPerMetre * normal * 5 >= 14 ? normal * 5 : 0;
}

/** One press of an arrow key: 1 cm, with Shift 10 cm; or 1 inch, with Shift 1 foot. */
export function nudgeLength(shift: boolean): number {
  if (units() === 'ft') return shift ? FOOT : INCH;
  return shift ? 0.1 : 0.01;
}

/** The arrow steps in words: what the keys do now. */
export const nudgeWords = (): [string, string] => [fmtLen(nudgeLength(false)), fmtLen(nudgeLength(true))];

// ---------- lengths, shown ----------

const QUARTERS = ['', '¼', '½', '¾'];
// A length this close to a whole step is that step: the plan keeps a tenth of a millimetre, so an inch is rarely exact.
const SAME_STEP = 0.02;

interface FeetOptions {
  /** To the quarter of an inch, about as fine as a centimetre; else to the inch. */
  fine?: boolean;
  /** How a length between two steps is rounded: to the nearest, or up or down for a limit. */
  round?: (steps: number) => number;
}

/** Feet and inches: 12 ft 6 in; under a foot inches alone, 6½ in. */
function feetInches(metres: number, {fine = false, round = Math.round}: FeetOptions = {}): string {
  const perInch = fine ? QUARTERS.length : 1;
  const exact = (Math.max(0, metres) / INCH) * perInch;
  const nearest = Math.round(exact);
  const steps = Math.abs(exact - nearest) < SAME_STEP ? nearest : round(exact);
  const feet = Math.floor(steps / (12 * perInch));
  const rest = steps - feet * 12 * perInch;
  const quarter = fine ? QUARTERS[rest % perInch] : '';
  const wholeInches = Math.floor(rest / perInch);
  const inches = `${wholeInches || !quarter ? wholeInches : ''}${quarter} in`;
  if (!feet) return inches;
  return rest ? `${feet} ft ${inches}` : `${feet} ft`;
}

/** What metric lengths are counted in: small things in centimetres, heights and a plot's sides in metres. */
export type MetricUnit = 'cm' | 'm';

/** A length for display: whole centimetres, metres (up to two decimals, or a fixed count), or feet and whole inches. */
export function fmtLen(metres: number, metric: MetricUnit = 'cm', decimals = 0): string {
  if (units() === 'ft') return feetInches(metres);
  if (metric === 'cm') return t('{0} cm', Math.round(metres * 100));
  return t('{0} m', decimals > 0 ? num(metres, decimals) : num(metres));
}

/** A length where less than an inch counts (a wall's thickness, a ceiling): as fmtLen, feet to the quarter of an inch. */
export const fmtLenFine = (metres: number, metric: MetricUnit = 'cm'): string =>
  units() === 'ft' ? feetInches(metres, {fine: true}) : fmtLen(metres, metric);

/** Tiles and planks need finer increments than a wall. A grout joint can be much narrower than a quarter inch. */
export const finishInches = (metres: number, joint = false): number =>
  +(metres / INCH).toFixed(joint ? 3 : 2);

/** The stock size on a tile swatch, in the same units as its two editable dimensions. */
export function tileSize(width: number, height: number): string {
  if (units() === 'ft') return `${num(finishInches(width))}×${num(finishInches(height))} in`;
  return `${Math.round(width * 100)}×${Math.round(height * 100)}`;
}

/** Two sides where there is no room for the word "cm": 210 × 95; in feet each side names its units. */
export function fmtSides(width: number, depth: number): string {
  const side = (metres: number): string =>
    units() === 'ft' ? feetInches(metres) : String(Math.round(metres * 100));
  return `${side(width)} × ${side(depth)}`;
}

/** Two sides where there is hardly any room, a card of the catalog: 210×95, or 6′11″×3′1″. */
export function fmtSidesShort(width: number, depth: number): string {
  const side = (metres: number): string => {
    if (units() !== 'ft') return String(Math.round(metres * 100));
    return feetInches(metres).replace(' ft', '′').replace(' in', '″').replace(' ', '');
  };
  return `${side(width)}×${side(depth)}`;
}

/** The least and the most a length may be, in words; rounded inwards, so both can be typed as they are shown. */
export function lengthLimits(
  [least, most]: readonly [number, number],
  metric: MetricUnit,
  system: Units = units(),
): [string, string] {
  if (system === 'ft')
    return [
      feetInches(least, {fine: true, round: Math.ceil}),
      feetInches(most, {fine: true, round: Math.floor}),
    ];
  const shown = (metres: number): string => num(metric === 'cm' ? Math.round(metres * 100) : metres);
  return [shown(least), shown(most)];
}

// ---------- lengths, typed ----------

/** The label of a field for a length: the metric one names centimetres, in feet it shows how they may be typed. */
export const lengthLabel = (metricLabel: string, name: string): string =>
  units() === 'ft' ? t('{0}, feet (for example 12.5 or 12 ft 6 in)', name) : metricLabel;

/** Said when what was typed is no length. */
export const lengthHint = (): string =>
  t('Type a length, for example {0}.', units() === 'ft' ? '12 ft 6 in' : t('{0} cm', 250));

/** The word beside a length's field: none in feet, where the text in the field names its units. */
export const lengthUnit = (metric: MetricUnit = 'cm'): string => {
  if (units() === 'ft') return '';
  return metric === 'cm' ? t('cm') : t('{0} m', '').trim();
};

/**
 * A number as people write it: a point or a comma before the decimals; thousands split by a space, an apostrophe, or a sign.
 * "2,000" alone could be either: it is two thousand where the interface's own numbers are split by a comma. null: no number.
 */
export function parseNumber(text: string): number | null {
  const tight = text.trim().replace(/(\d)[\s'’](?=\d{3}(?!\d))/g, '$1');
  if (!/^(?:\d+(?:[.,]\d+)*|[.,]\d+)$/.test(tight)) return null;
  const signs = tight.match(/[.,]/g) ?? [];
  const lastSign = signs.at(-1);
  const bothSigns = new Set(signs).size === 2;
  const oneThousand = /^[1-9]\d{0,2}[.,]\d{3}$/.test(tight) && lastSign === groupSign();
  const hasDecimals = bothSigns || (signs.length === 1 && !oneThousand);
  const decimalsAt = hasDecimals ? tight.lastIndexOf(lastSign ?? '') : tight.length;
  const whole = tight.slice(0, decimalsAt);
  const decimals = tight.slice(decimalsAt + 1);
  const isSplit = /[.,]/.test(whole);
  // the thousands are split by one sign, not the decimals' one, every three digits
  if (isSplit && !/^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/.test(whole)) return null;
  const value = Number(`${whole.replace(/[.,]/g, '') || '0'}.${decimals || '0'}`);
  return Number.isFinite(value) ? value : null;
}

/** Centimetres or metres as typed: a bare number is in the field's own unit, "3 m" and "305 cm" say theirs. */
function parseMetric(text: string, bare: MetricUnit): number | null {
  const typed = text.trim().toLowerCase();
  const words: Array<[string, MetricUnit]> = [
    [t('cm'), 'cm'],
    ['cm', 'cm'],
    [t('{0} m', '').trim(), 'm'],
    ['m', 'm'],
  ];
  const named = words.find(([word]) => typed.endsWith(word.toLowerCase()));
  const value = parseNumber(named ? typed.slice(0, -named[0].length) : typed);
  if (value === null) return null;
  return (named?.[1] ?? bare) === 'cm' ? value / 100 : value;
}

const FRACTION_SIGNS: Record<string, string> = {
  '¼': '1/4',
  '½': '1/2',
  '¾': '3/4',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};
// 6, 6.5, 1/2, 6 1/2 or 6-1/2
const QUANTITY = String.raw`(?:\d+[\s-]+)?\d+\/\d+|\d[\d.,]*|[.,]\d+`;
// 12', 12'6", 12'-6 1/2", 6": the inches' mark may be left out after the feet
const FEET_AND_INCHES = new RegExp(`^(?:(${QUANTITY})\\s*'\\s*-?\\s*)?(?:(${QUANTITY})\\s*(")?)?$`);

/** 6, 6.5, 1/2 or 6 1/2 as a number; null: none. */
function parseQuantity(text: string): number | null {
  const fraction = text.match(/^(?:(\d+)[\s-]+)?(\d+)\/(\d+)$/);
  if (!fraction) return parseNumber(text);
  const [, whole = '0', part, of] = fraction;
  return Number(of) > 0 ? Number(whole) + Number(part) / Number(of) : null;
}

/** Feet and inches as typed: 12.5, 12 ft 6 in, 12'6", 6 1/2 in, 6½ in; a bare number is feet. */
function parseFeet(text: string): number | null {
  const marked = text
    .trim()
    .toLowerCase()
    .replace(/[¼½¾⅛⅜⅝⅞]/g, sign => ` ${FRACTION_SIGNS[sign]}`)
    .replace(/″|”|“|''|′′|inches|inch|in\b\.?/g, '"')
    .replace(/′|’|‘|feet|foot|ft\.?/g, "'")
    .trim();
  const match = marked.match(FEET_AND_INCHES);
  if (!match || !(match[1] || match[2])) return null;
  const [, feetText, lastText, inchMark] = match;
  // with no mark at all the number is feet
  const bareFeet = !feetText && !inchMark;
  const feet = feetText ? parseQuantity(feetText) : 0;
  const last = lastText ? parseQuantity(lastText) : 0;
  if (feet === null || last === null) return null;
  return bareFeet ? last * FOOT : feet * FOOT + last * INCH;
}

export interface LengthOptions {
  /** What a bare number is in when the plan is in metres. */
  metric?: MetricUnit;
  /** The length may be none at all: a window's sill on the floor. */
  zero?: boolean;
}

/** What a typed length means, metres; null: it is not one. */
export function parseLength(
  text: string,
  {metric = 'cm', zero = false}: LengthOptions = {},
  system: Units = units(),
): number | null {
  const metres = system === 'ft' ? parseFeet(text) : parseMetric(text, metric);
  if (metres === null || !Number.isFinite(metres)) return null;
  return metres > 0 || (zero && metres === 0) ? metres : null;
}

// ---------- areas ----------

const inUnits = (squareMetres: number): number =>
  units() === 'ft' ? Math.abs(squareMetres) / SQUARE_FOOT : Math.abs(squareMetres);
const withAreaUnit = (amount: string): string =>
  units() === 'ft' ? t('{0} ft²', amount) : amount + t(' m²');

/** An area for display, with this many decimals. */
export const fmtArea = (squareMetres: number, decimals = 1): string =>
  withAreaUnit(num(inUnits(squareMetres), decimals));

/** An area the user gave: with the decimals it was given with, up to two. */
export const fmtGivenArea = (squareMetres: number): string => withAreaUnit(num(inUnits(squareMetres)));

/** The area of a plot or of a patch of it: square metres to two decimals, or whole square feet. */
export const fmtPlotArea = (squareMetres: number): string =>
  units() === 'ft' ? fmtArea(squareMetres, 0) : fmtGivenArea(squareMetres);

/** What a typed area means, square metres; null: it is not one. */
export function parseArea(text: string, system: Units = units()): number | null {
  const amount = parseNumber(text);
  if (amount === null || amount <= 0) return null;
  return system === 'ft' ? amount * SQUARE_FOOT : amount;
}

// ---------- a value in a field ----------

/** A value as a field shows it. What is shown is rounded: until the user changes it, it reads as the value itself. */
export interface ShownValue {
  text: string;
  /** The value the field's text means now; null: it means none. */
  read(typed: string): number | null;
}

function shownValue(
  value: number | null | undefined,
  show: (value: number) => string,
  parse: (typed: string) => number | null,
): ShownValue {
  if (value === null || value === undefined) return {text: '', read: parse};
  const text = show(value);
  return {text, read: typed => (typed.trim() === text ? value : parse(typed))};
}

/** A length in a field, metres: whole centimetres, metres, or feet and inches to the quarter of an inch. */
export function shownLength(metres: number | null | undefined, options: LengthOptions = {}): ShownValue {
  // HA can change while a field is open. Read the text in the units the user saw.
  const system = units();
  const show = (length: number): string => {
    if (system === 'ft') return feetInches(length, {fine: true});
    return options.metric === 'm'
      ? num(length, undefined, {grouping: false})
      : String(Math.round(length * 100));
  };
  return shownValue(metres, show, typed => parseLength(typed, options, system));
}

/** An area in a field, square metres: digits with no thousands' sign, which would read as a decimal one in another language. */
export function shownArea(squareMetres: number | null | undefined): ShownValue {
  const system = units();
  return shownValue(
    squareMetres,
    area => num(inUnits(area), undefined, {grouping: false}),
    typed => parseArea(typed, system),
  );
}
