// The kinds of solar panels and collectors as the editor shows them: a small picture and a name for each, and what the units
// of one are called when counted (core/solar-kinds.ts).
import {N, t} from '../i18n/i18n.ts';
import type {SolarKind, SolarUse} from '../core/solar-kinds.ts';

/** A slope with what lies on it: its outline is the same in each. */
const picture = (inside: string): string =>
  `<svg viewBox="0 0 32 26" width="28" height="23" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${inside}</svg>`;
const PANEL_OUTLINE = '<path d="M8 6 H24 L29 20 H3 Z"/>';
const PANEL_CELLS = '<path d="M5.5 13 H26.5"/><path d="M13.3 6 L11.7 20"/><path d="M18.7 6 L20.3 20"/>';
const TUBE_LINES = [8, 11.2, 14.4, 17.6, 20.8, 24];

export interface SolarKindLook {
  name: string;
  picture: string;
}

export const SOLAR_KINDS: Record<SolarUse, Array<[kind: SolarKind, look: SolarKindLook]>> = {
  power: [
    ['panel', {name: N('Blue'), picture: picture(PANEL_OUTLINE + PANEL_CELLS)}],
    [
      'black',
      {
        name: N('All black'),
        picture: picture(`<path d="M8 6 H24 L29 20 H3 Z" fill="currentColor"/>`),
      },
    ],
  ],
  water: [
    [
      'plate',
      {
        name: N('Flat collectors'),
        picture: picture(
          '<path d="M5 5 H14.5 V21 H5 Z"/><path d="M17.5 5 H27 V21 H17.5 Z"/><path d="M14.5 8 H17.5"/>',
        ),
      },
    ],
    [
      'tubes',
      {
        name: N('Vacuum tubes'),
        picture: picture(
          `<path d="M5 5 H27"/><path d="M5 22 H27"/>${TUBE_LINES.map(x => `<path d="M${x} 7.5 V19.5"/>`).join('')}`,
        ),
      },
    ],
    [
      'plateTank',
      {
        name: N('Flat with a tank'),
        picture: picture(
          '<rect x="5" y="2.5" width="22" height="6.5" rx="3.2"/><path d="M6 12 H15 V23 H6 Z"/><path d="M17 12 H26 V23 H17 Z"/>',
        ),
      },
    ],
    [
      'tubesTank',
      {
        name: N('Tubes with a tank'),
        picture: picture(
          `<rect x="4.5" y="2.5" width="23" height="6.5" rx="3.2"/>${TUBE_LINES.map(x => `<path d="M${x} 11.5 V23"/>`).join('')}`,
        ),
      },
    ],
    [
      'pool',
      {
        name: N('Pool mats'),
        picture: picture(
          '<path d="M6 3 H26 V15 H6 Z"/><path d="M11 3 V15"/><path d="M16 3 V15"/><path d="M21 3 V15"/><path d="M4 21 Q7 18.5 10 21 T16 21 T22 21 T28 21"/>',
        ),
      },
    ],
  ],
};

export function solarLook(kind: SolarKind): SolarKindLook {
  const known = [...SOLAR_KINDS.power, ...SOLAR_KINDS.water].find(([own]) => own === kind);
  return known![1]; // every kind is in one of the lists
}

/** How many units a block has, in words. */
export function solarCount(kind: SolarKind, count: number): string {
  switch (kind) {
    case 'panel':
    case 'black':
      return t('{0, plural, one {# panel} other {# panels}}', count);
    case 'plateTank':
    case 'tubesTank':
      return t('{0, plural, one {# water heater} other {# water heaters}}', count);
    case 'pool':
      return t('{0, plural, one {# mat} other {# mats}}', count);
    default:
      return t('{0, plural, one {# collector} other {# collectors}}', count);
  }
}
