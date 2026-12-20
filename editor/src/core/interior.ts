import {N} from '../i18n/i18n.ts';
import {byId, hexOf} from './catalog.ts';
import {floorKind} from './surfaces.ts';
import {roomKind} from './overview.ts';
import type {Plan} from './types.ts';

interface Scheme {
  name: string;
  wall: string;
  floor: string;
  wood: string;
  textile: string;
  accent: string;
  fronts: string;
  stone: string;
  bedding: string;
}
export const schemes: Scheme[] = [
  {
    name: N('Modern'),
    wall: 'paintGreige',
    floor: 'woodGrey',
    wood: 'graphite',
    textile: 'linen',
    accent: 'navy',
    fronts: 'push',
    stone: 'white',
    bedding: 'modern',
  },
  {
    name: N('Scandinavian'),
    wall: 'paintWhite',
    floor: 'oakWhite',
    wood: 'oak',
    textile: 'linen',
    accent: 'sage',
    fronts: 'plain',
    stone: 'oak',
    bedding: 'scandi',
  },
  {
    name: N('Japandi'),
    wall: 'plasterLime',
    floor: 'woodLight',
    wood: 'oak',
    textile: 'sand',
    accent: 'olive',
    fronts: 'fluted',
    stone: 'stone',
    bedding: 'modern',
  },
  {
    name: N('Industrial'),
    wall: 'concrete',
    floor: 'concreteDark',
    wood: 'walnut',
    textile: 'graphite',
    accent: 'terracotta',
    fronts: 'push',
    stone: 'black',
    bedding: 'classic',
  },
  {
    name: N('Luxury'),
    wall: 'panelsClassic',
    floor: 'hbDark',
    wood: 'walnut',
    textile: 'navy',
    accent: 'brass',
    fronts: 'panel',
    stone: 'white',
    bedding: 'hotel',
  },
  {
    name: N('Chalet'),
    wall: 'panelsWood',
    floor: 'honey',
    wood: 'walnut',
    textile: 'olive',
    accent: 'terracotta',
    fronts: 'panel',
    stone: 'stone',
    bedding: 'cozy',
  },
];

const upholstery = new Set([
  'bed',
  'loungeSofa',
  'sofaU',
  'sofaCorner',
  'sofaBed',
  'loungeChair',
  'ottoman',
  'chaise',
  'chairDesk',
  'recliner',
  'curtains',
]);
const timber = new Set([
  'wardrobe',
  'wardrobeCorner',
  'shelf',
  'desk',
  'nightstand',
  'dresser',
  'tvStand',
  'tableCoffee',
  'tableRound',
  'sideTable',
  'bench',
  'sideboard',
  'chairCushion',
  'diningTable',
  'barStool',
  'console',
  'wallShelf',
]);
const accents = new Set(['rug', 'decor', 'floorVase', 'picture', 'pottedPlant']);
export function swatchHex(key: string): string {
  return '#' + hexOf(key).toString(16).padStart(6, '0');
}
// Apply existing finishes in a single undoable edit. Keep wall pieces, accent
// walls, material layouts, equipment, device bindings and custom objects.
export function applyScheme(plan: Plan, scheme: Scheme): void {
  for (const floor of [plan, ...(plan.storeys ?? [])]) {
    for (const room of floor.rooms) {
      const kind = roomKind(room.name, room.area, room.id);
      if (
        room.solid ||
        kind === 'balcony' ||
        kind === 'garage' ||
        floorKind(room) === 'grass' ||
        floorKind(room) === 'gravel'
      )
        continue;
      const wet = kind === 'bath' || kind === 'utility';
      room.wall = wet ? 'zelligeWhite' : scheme.wall;
      room.floor = wet ? 'tileSmall' : scheme.floor;
      delete room.wallTint;
      delete room.floorTint;
      delete room.wallPattern;
      delete room.floorPattern;
    }
    for (const item of floor.furniture) {
      const entry = byId(item.model);
      if (!entry || entry.hidden) continue;
      if (entry.fronts) {
        item.fronts = scheme.fronts;
        item.color = scheme.wood;
      } else if (upholstery.has(item.model)) item.color = scheme.textile;
      else if (timber.has(item.model)) item.color = scheme.wood;
      else if (accents.has(item.model)) item.color = swatchHex(scheme.accent);
      else continue;
      delete item.tex;
      if (entry.tops) {
        item.top = scheme.stone;
        delete item.topTex;
      }
      if (item.model === 'bed') {
        item.style = scheme.bedding;
        item.color2 = swatchHex(scheme.accent);
      }
      if (item.model === 'rug') item.color2 = swatchHex(scheme.textile);
    }
  }
}
