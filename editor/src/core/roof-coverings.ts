// What covers a roof: each covering's name, the colours it is offered in (the first its usual one), how it
// shines and the size of its pieces; and a flat roof's deck. The colours are the ones roofs are mostly sold and seen in: the
// RAL colours of painted steel (8017 chocolate, 3005 wine red, 6005 moss green, 7024 graphite, 7016 anthracite), clay and
// concrete tile colours, shingle blends, galvanised and zinc. The 3D draws each covering from these (core/roof3d.ts) and the
// Outside step offers them (editor/modes/outside.ts).

import {N} from '../i18n/i18n.ts';
import {isHex} from './color.ts';
import type {RoofCovering, RoofDeck, RoofPlan} from './types.ts';

/** A colour a covering is offered in: its name and #rrggbb. */
export type RoofSwatch = [name: string, hex: string];

/**
 * How a covering looks: its name, its colours (the first the usual), how rough and metallic (painted steel is paint, so
 * barely metallic), its pieces in a metre.
 */
export interface CoveringLook {
  label: string;
  colours: RoofSwatch[];
  roughness: number;
  metalness: number;
  /** Pieces (tiles, steps, sheet overlaps) up the slope in a metre. */
  rows: number;
  /** Pieces (tiles, waves, ribs, seams) across the slope in a metre. */
  columns: number;
}

export const COVERINGS: Record<RoofCovering, CoveringLook> = {
  shingles: {
    label: N('Shingles'),
    colours: [
      [N('Gray brown'), '#5e5650'],
      [N('Black'), '#26272a'],
      [N('Gray'), '#77797b'],
      [N('Brown'), '#5a3d2e'],
      [N('Red'), '#7a2e26'],
      [N('Green'), '#3d5a3e'],
    ],
    roughness: 0.9,
    metalness: 0,
    rows: 5,
    columns: 3,
  },
  tiles: {
    label: N('Clay tiles'),
    colours: [
      [N('Terracotta'), '#a35a3e'],
      [N('Red brown'), '#8a4630'],
      [N('Chocolate'), '#4a3530'],
      [N('Anthracite'), '#33383b'],
      [N('Black'), '#222325'],
    ],
    roughness: 0.75,
    metalness: 0,
    rows: 3,
    columns: 4.5,
  },
  concrete: {
    label: N('Concrete tiles'),
    colours: [
      [N('Anthracite'), '#3a3f42'],
      [N('Gray'), '#6e7073'],
      [N('Red brown'), '#8a4630'],
      [N('Brown'), '#5a3d2e'],
      [N('Terracotta'), '#a35a3e'],
    ],
    roughness: 0.85,
    metalness: 0,
    rows: 3,
    columns: 3,
  },
  metalTiles: {
    label: N('Metal tiles'),
    colours: [
      [N('Chocolate'), '#45322e'],
      [N('Wine red'), '#5e2129'],
      [N('Moss green'), '#1d4a3c'],
      [N('Graphite'), '#474a51'],
      [N('Black'), '#1c1c1d'],
    ],
    roughness: 0.4,
    metalness: 0.05,
    rows: 2.86,
    columns: 5.5,
  },
  profiled: {
    label: N('Box profile'),
    colours: [
      [N('Graphite'), '#474a51'],
      [N('Chocolate'), '#45322e'],
      [N('Wine red'), '#5e2129'],
      [N('Moss green'), '#1d4a3c'],
      [N('Light gray'), '#d6d5cc'],
      [N('Galvanized'), '#a8adb0'],
    ],
    roughness: 0.45,
    metalness: 0.1,
    rows: 1,
    columns: 5,
  },
  metal: {
    label: N('Standing seam'),
    colours: [
      [N('Anthracite'), '#3e4449'],
      [N('Black'), '#1c1c1d'],
      [N('Zinc'), '#8e9496'],
      [N('Copper'), '#b8734a'],
      [N('Chocolate'), '#45322e'],
    ],
    roughness: 0.42,
    metalness: 0.3,
    rows: 0.25,
    columns: 2,
  },
  corrugated: {
    label: N('Corrugated sheet'),
    colours: [
      [N('Gray'), '#9a9a94'],
      [N('Galvanized'), '#a8adb0'],
      [N('Red'), '#7a2e26'],
      [N('Brown'), '#5a3d2e'],
      [N('Green'), '#3d5a3e'],
      [N('Black'), '#26272a'],
    ],
    roughness: 0.75,
    metalness: 0.1,
    rows: 1,
    columns: 7,
  },
  slate: {
    label: N('Slate'),
    colours: [
      [N('Blue gray'), '#51565e'],
      [N('Black'), '#2a2c30'],
      [N('Gray'), '#6e7073'],
    ],
    roughness: 0.6,
    metalness: 0,
    rows: 4,
    columns: 3.5,
  },
};

/** The coverings as the panel shows them: the ones on most homes first. */
export const COVERING_ORDER: RoofCovering[] = [
  'shingles',
  'tiles',
  'concrete',
  'metalTiles',
  'profiled',
  'metal',
  'corrugated',
  'slate',
];

/** How a flat roof's deck looks: its name, its colour, how rough. */
export interface DeckLook {
  label: string;
  colour: string;
  roughness: number;
}

export const DECKS: Record<RoofDeck, DeckLook> = {
  bitumen: {label: N('Bitumen'), colour: '#55575a', roughness: 0.9},
  membrane: {label: N('Membrane'), colour: '#cfd0cc', roughness: 0.7},
  gravel: {label: N('Gravel'), colour: '#aaa69e', roughness: 1},
  green: {label: N('Green roof'), colour: '#71813f', roughness: 1},
};

export const DECK_ORDER: RoofDeck[] = ['bitumen', 'membrane', 'gravel', 'green'];

/** What covers the roof's slopes: the one picked, clay tiles without one or with one this editor does not know. */
export function coveringOf(roof: RoofPlan): RoofCovering {
  return roof.covering && Object.hasOwn(COVERINGS, roof.covering) ? roof.covering : 'tiles';
}

/** What a flat roof's deck is: the one picked, bitumen without one or with one this editor does not know. */
export function deckOf(roof: RoofPlan): RoofDeck {
  return roof.deck && Object.hasOwn(DECKS, roof.deck) ? roof.deck : 'bitumen';
}

/** The covering's colour: the one picked, or the covering's usual one. */
export function roofColour(roof: RoofPlan): string {
  return isHex(roof.color) ? roof.color : COVERINGS[coveringOf(roof)].colours[0][1];
}
