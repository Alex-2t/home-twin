// Measure units: metric (metres and centimetres), or feet and inches.
// The plan keeps metres everywhere; this module only formats what is shown and reads what is typed.
import {t, num} from '../i18n/i18n.ts';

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
}

export const FOOT = 0.3048;
export const SQUARE_FOOT = FOOT * FOOT;

/** Feet and inches, rounded to the nearest inch: 3.66 m → 12′ 0″; under a foot, inches alone. */
function feetInches(metres: number): string {
  const inches = Math.round((Math.max(0, metres) / FOOT) * 12);
  const f = Math.floor(inches / 12);
  const rem = inches % 12;
  if (!rem) return `${f}′`;
  return f ? `${f}′ ${rem}″` : `${rem}″`;
}

/** A length for display: centimetres (default), metres with optional decimals, or feet & inches. */
export function fmtLen(metres: number, style: 'cm' | 'm' = 'cm', decimals = 0): string {
  if (system === 'ft') return feetInches(metres);
  return style === 'cm' ? t('{0} cm', Math.round(metres * 100)) : t('{0} m', num(metres, decimals));
}

/** The value an input field holds for a length: centimetres, or feet with two decimals. */
export function lenInput(metres: number): string {
  return system === 'ft'
    ? String(Math.round((metres / FOOT) * 100) / 100)
    : String(Math.round(metres * 100));
}

/** What a typed length means in metres: centimetres, or feet — "12", 12.5, 12'6, 12′6″ all read as intended. */
export function parseLenTyped(text: string): number | null {
  const raw = text.trim();
  if (!raw) return null;
  if (system === 'ft') {
    const m = raw.match(/^(\d+(?:[.,]\d+)?)\s*(?:['′]\s*(\d+(?:[.,]\d+)?)?\s*["″]?)?$/);
    if (!m) return null;
    const feet = parseFloat(m[1].replace(',', '.'));
    const inches = m[2] ? parseFloat(m[2].replace(',', '.')) : 0;
    const metres = (feet + inches / 12) * FOOT;
    return metres > 0 ? metres : null;
  }
  const v = parseFloat(raw.replace(',', '.'));
  return v > 0 ? v / 100 : null;
}

/** The label of a length field: metric keeps its existing strings, imperial names feet with an example. */
export function lenAsk(metricKey: string, word: string): string {
  return system === 'ft' ? t('{0}, feet (for example 12.5 or 12′6″)', word) : t(metricKey);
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
