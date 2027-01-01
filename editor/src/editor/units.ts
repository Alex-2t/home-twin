// Measure units: metric (metres and centimetres), or feet and inches.
// The plan keeps metres everywhere; this module only formats what is shown and reads what is typed.
import {t, num} from '../i18n/i18n.ts';
import {GRID_METRIC, setGridStep} from '../core/layout.ts';

const KEY = 'home-twin-editor:units';

export type UnitSystem = 'm' | 'ft';

let system: UnitSystem = (() => {
  try {
    return localStorage.getItem(KEY) === 'ft' ? 'ft' : 'm';
  } catch {
    return 'm';
  }
})();

export const units = (): UnitSystem => system;

/** Change the system; the editor is reloaded by the caller so every field matches it. */
export function setUnits(next: UnitSystem): void {
  system = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // nowhere to remember it: the change stands for this page
  }
  setGridStep(gridStep());
}

export const FOOT = 0.3048;
export const SQUARE_FOOT = FOOT * FOOT;

export const INCH = FOOT / 12;

/** The step drawings snap to: metric 5 cm, imperial 1 inch (walls come out on whole inches). */
export const gridStep = (): number => (system === 'ft' ? INCH : GRID_METRIC);

/** Feet and inches, rounded to the nearest inch: 3.66 m → 12 ft 6 in; under a foot, inches alone. */
function feetInches(metres: number): string {
  const inches = Math.round((Math.max(0, metres) / FOOT) * 12);
  const f = Math.floor(inches / 12);
  const rem = inches % 12;
  if (!rem) return `${f} ft`;
  return f ? `${f} ft ${rem} in` : `${rem} in`;
}

/** A length for display: centimetres (default), metres as-is (up to 2 decimals, trailing zeros trimmed; or a fixed count), or feet & inches. */
export function fmtLen(metres: number, style: 'cm' | 'm' = 'cm', decimals = 0): string {
  if (system === 'ft') return feetInches(metres);
  return style === 'cm'
    ? t('{0} cm', Math.round(metres * 100))
    : t('{0} m', decimals > 0 ? num(metres, decimals) : num(metres));
}

/** The value an input field holds for a length: centimetres, or feet with two decimals. */
export function lenInput(metres: number): string {
  return system === 'ft' ? String(Math.round((metres / FOOT) * 100) / 100) : String(Math.round(metres * 100));
}

/** What a typed length means in metres: centimetres, or feet — "12", 12.5, "12ft 6in", "6in" all read as intended; old marks (' and ") still work. */
export function parseLenTyped(text: string): number | null {
  const raw = text.trim();
  if (!raw) return null;
  if (system === 'ft') {
    const n = '\\d+(?:[.,]\\d+)?';
    const p = (s: string): number => parseFloat(s.replace(',', '.'));
    const toM = (feet: number, inches: number): number | null => {
      const metres = (feet + inches / 12) * FOOT;
      return metres > 0 ? metres : null;
    };
    const both = raw.match(new RegExp(`^(${n})\\s*(?:['′]|ft)\\s*(${n})?\\s*(?:["″]|in)?$`, 'i'));
    if (both) return toM(p(both[1]), both[2] ? p(both[2]) : 0);
    const inch = raw.match(new RegExp(`^(${n})\\s*(?:["″]|in)$`, 'i'));
    if (inch) return toM(0, p(inch[1]));
    const foot = raw.match(new RegExp(`^(${n})\\s*(?:['′]|ft)$`, 'i'));
    if (foot) return toM(p(foot[1]), 0);
    if (new RegExp(`^${n}$`).test(raw)) return toM(p(raw), 0);
    return null;
  }
  const v = parseFloat(raw.replace(',', '.'));
  return v > 0 ? v / 100 : null;
}

/** The label of a length field: metric keeps its existing strings, imperial names feet with an example. */
export function lenAsk(metricKey: string, word: string): string {
  return system === 'ft' ? t('{0}, feet (for example 12.5 or 12 ft 6 in)', word) : t(metricKey);
}

/** The unit word beside a hand-typed field: 'cm', or 'ft'. */
export const lenUnitWord = (): string => (system === 'ft' ? 'ft' : t('cm'));

/** The unit word beside a typed area: 'm²', or 'ft²'. */
export const areaUnitWord = (): string => (system === 'ft' ? 'ft²' : t(' m²').trim());

/** The value an area field holds: square metres, or square feet. */
export const areaInput = (squareMetres: number): string =>
  num(system === 'ft' ? squareMetres / SQUARE_FOOT : squareMetres);

/** What a typed area means in square metres. */
export function parseAreaTyped(text: string): number | null {
  const v = parseFloat(text.trim().replace(',', '.'));
  if (!(v > 0)) return null;
  return system === 'ft' ? v * SQUARE_FOOT : v;
}

/** The input type for a typed length: plain text when feet marks are allowed. */
export const lenInputType = (): string => (system === 'ft' ? 'text' : 'number');

/** The step of a typed field: free typing when imperial (′ and ″ carry the step). */
export const lenStep = (metricStep: number): string => (system === 'ft' ? 'any' : String(metricStep));

/** A field's bound, given in centimetres, in the unit the field shows. */
export const cmToShown = (centimetres: number): number =>
  system === 'ft' ? centimetres / 100 / FOOT : centimetres;

setGridStep(gridStep());

/** The arrow-key step: metric 1 cm, imperial 1 inch; Shift 10 cm / 1 ft. */
export const nudgeLength = (shift: boolean): number =>
  system === 'ft' ? (shift ? FOOT : INCH) : shift ? 0.1 : 0.01;

/** The words for the arrow hints: what the keys actually do now. */
export const nudgeWords = (): [string, string] => (system === 'ft' ? ['1 in', '1 ft'] : ['1 cm', '10 cm']);
