// What the sun is caught with on a home's roof, in plan terms, no three.js: panels that make power, and collectors that heat
// water (the owner, 2026-12-24). The kinds are the ones homes have, by the IEA's "Solar Heat Worldwide 2025": flat collectors
// (71 % of Europe's, a quarter of the world's), vacuum tubes (28 % and two thirds), either with its tank over it on the roof
// (the Mediterranean, Latin America, most of Asia and Africa) and black mats for a pool (the USA, Brazil, Australia). Left out:
// solar tiles (fewer than 3 in 1000 of the USA's new roofs) and hybrid collectors, which look like a panel.
//
// Sizes are of the usual products: a panel of 108 half cells, a collector of 2.3 m², 20 tubes of 58 × 1800 mm, a tank of 200 l,
// a pool mat of 4 × 10 ft.

import type {SolarBlock, SolarBlockKind} from './types.ts';

/** A block's kind; 'panel': the usual panel, a block with no kind of its own. */
export type SolarKind = SolarBlockKind | 'panel';

/** What a block is for: power, or hot water. */
export type SolarUse = 'power' | 'water';

/** One unit of a kind (a panel, a collector, a heater with its tank) and how it stands on a roof; metres, degrees. */
export interface SolarUnit {
  use: SolarUse;
  /** Along the eave and up the slope, as it stands upright. */
  width: number;
  length: number;
  thickness: number;
  /** How high its highest part is over its own underside: a tank stands over its collectors. */
  height: number;
  /** Its underside over the roofing. */
  over: number;
  /** Between two units of a block. */
  gap: number;
  /** It can lie on its long side on a slope. Tubes and a tank work one way up only. */
  canLie: boolean;
  /** On a flat roof: how far it is tilted, the walk between two rows, and whether it lies on its long side there. */
  tilt: number;
  walk: number;
  liesOnRacks: boolean;
  /** A new block: at most this many rows and units in a row. */
  newRows: number;
  newPerRow: number;
}

const PANEL: SolarUnit = {
  use: 'power',
  width: 1.13,
  length: 1.72,
  thickness: 0.035,
  height: 0.035,
  over: 0.09,
  gap: 0.02,
  canLie: true,
  tilt: 12,
  walk: 0.5,
  liesOnRacks: true,
  newRows: 2,
  newPerRow: 6,
};
const COLLECTOR: SolarUnit = {
  use: 'water',
  width: 1.12,
  length: 2.05,
  thickness: 0.09,
  height: 0.09,
  over: 0.07,
  gap: 0.05,
  canLie: true,
  tilt: 40,
  walk: 1,
  liesOnRacks: false,
  newRows: 1,
  newPerRow: 2,
};
const TUBES: SolarUnit = {...COLLECTOR, width: 1.62, length: 2, thickness: 0.13, height: 0.17, canLie: false};

export const SOLAR_UNITS: Record<SolarKind, SolarUnit> = {
  panel: PANEL,
  black: PANEL,
  plate: COLLECTOR,
  tubes: TUBES,
  plateTank: {...COLLECTOR, width: 2.1, length: 2.6, height: 0.62, gap: 0.3, canLie: false, newPerRow: 1},
  tubesTank: {...TUBES, width: 1.72, length: 2.35, height: 0.62, gap: 0.3, newPerRow: 1},
  pool: {
    ...COLLECTOR,
    width: 1.22,
    length: 3.05,
    thickness: 0.02,
    height: 0.05,
    over: 0.02,
    gap: 0.04,
    tilt: 0,
    walk: 0.1,
    newPerRow: 4,
  },
};

export const kindOf = (block: Pick<SolarBlock, 'kind'>): SolarKind => block.kind ?? 'panel';
export const unitOf = (block: Pick<SolarBlock, 'kind'>): SolarUnit => SOLAR_UNITS[kindOf(block)];
export const useOf = (block: Pick<SolarBlock, 'kind'>): SolarUse => unitOf(block).use;

/** Whether it is a kind a plan can keep. */
export function isSolarBlockKind(value: unknown): value is SolarBlockKind {
  return typeof value === 'string' && value !== 'panel' && Object.hasOwn(SOLAR_UNITS, value);
}
