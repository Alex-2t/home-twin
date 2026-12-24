// The plan beside the view from inside (look.ts homeMap): the floor one walks on, drawn from above in a small square, and on it
// a little man with an arrow the way one looks, as on a street map. The walls, the windows and the furniture are the plan's
// own; the colours are the card's (card.css .home-map). look.ts moves the man, and walks one to where the plan is tapped.
import {byId, isStairs, zOf} from '../core/catalog.ts';
import {openingOut, wallsAt} from '../core/geometry.ts';
import {outline} from '../core/layout.ts';
import {floorStrips} from '../core/open-plan.ts';
import {stairSteps} from '../core/stairs.ts';
import type {ShownFloor} from '../core/inside-view.ts';
import type {Item3d} from '../core/furniture3d.ts';
import type {MultiPolygon, Outline, Point} from '../core/types.ts';

/** The square of the plan the map shows, metres: its left edge, its top one (the largest y) and its side. */
export interface MapSquare {
  left: number;
  top: number;
  side: number;
}

/** What of a floor its map is drawn from. */
export type MappedFloor = Pick<ShownFloor, 'walls' | 'rooms' | 'items' | 'openings' | 'below'>;

// Round the home on the map, a share of the home's longer side.
const MARGIN_SHARE = 0.05;
// What hangs higher than this over the floor (a lamp, an air conditioner, a shelf) is not on the map.
const HANGS_FROM_METRES = 1.2;
// A thing this small on the plan is a dot on the map, and is left out, square metres.
const SMALLEST_SQUARE_METRES = 0.06;
// A window is drawn in the middle of its wall: so far out of the room's edge.
const WINDOW_LINE_METRES = 0.12;

/** The square a floor's map shows: the whole floor with its walls, in the middle; null: there is no floor. */
export function mapSquare({footprint}: Pick<MappedFloor['walls'], 'footprint'>): MapSquare | null {
  const corners = footprint.flatMap(([outer]) => outer);
  if (!corners.length) return null;
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [bottom, top] = [Math.min(...ys), Math.max(...ys)];
  const side = Math.max(right - left, top - bottom) * (1 + 2 * MARGIN_SHARE);
  return {left: (left + right - side) / 2, top: (bottom + top + side) / 2, side};
}

/** Where a spot of the plan is on the map: shares of its side from its left and from its top. */
export const shareOnMap = ({left, top, side}: MapSquare, [x, y]: Point): [number, number] => [
  (x - left) / side,
  (top - y) / side,
];

/** The spot of the plan under a spot of the map, given as shareOnMap gives it. */
export const pointOnMap = ({left, top, side}: MapSquare, across: number, down: number): Point => [
  left + across * side,
  top - down * side,
];

// The plan's y goes up, the page's goes down.
const onPage = ([x, y]: Point): string => `${x.toFixed(2)} ${(-y).toFixed(2)}`;

/** An outline as an SVG path. */
export const mapPath = (outlines: Outline[]): string =>
  outlines
    .filter(ring => ring.length >= 3)
    .map(ring => `M${ring.map(onPage).join('L')}Z`)
    .join('');

const shapePath = (shape: MultiPolygon): string => mapPath(shape.flat());

// What stands on the floor and is large enough to be told on the map, the larger under the smaller; rugs and curtains only
// clutter a drawing this small.
function thingsOnMap(items: Item3d[]): Item3d[] {
  const covers = (item: Item3d): number => item.w * item.d;
  const isTold = (item: Item3d): boolean =>
    !isStairs(item) &&
    !byId(item.model)?.soft &&
    zOf(item) < HANGS_FROM_METRES &&
    covers(item) >= SMALLEST_SQUARE_METRES;
  return items.filter(isTold).sort((one, other) => covers(other) - covers(one));
}

/**
 * A floor drawn for the map, an SVG's markup; each room's shape carries its index among the floor's rooms (data-at). The way
 * one sees (.map-sight) lies over the floors of the rooms and under what stands on them.
 */
export function floorOnMap(floor: MappedFloor, square: MapSquare): string {
  const rooms = floor.rooms.map((room, at) => {
    const kind = room.solid ? 'map-solid' : 'map-room';
    return `<path class="${kind}" data-at="${at}" d="${mapPath([room.polygon, ...floorStrips({rooms: floor.rooms}, room)])}"/>`;
  });
  const steps = [...floor.items.filter(isStairs), ...(floor.below?.stairs ?? [])]
    .flatMap(item => stairSteps(item))
    .map(step => mapPath([step.ring]))
    .join('');
  const things = thingsOnMap(floor.items).map(item => `<path d="${mapPath([outline(item).pts])}"/>`);
  const windows = floor.openings
    .filter(({kind}) => kind === 'window')
    .map(opening => {
      const out = openingOut(floor.rooms, opening);
      const ends = [opening.a, opening.b].map(([x, y]) => {
        const middle: Point = [x + out[0] * WINDOW_LINE_METRES, y + out[1] * WINDOW_LINE_METRES];
        return onPage(middle);
      });
      return `M${ends.join('L')}`;
    });
  const {left, top, side} = square;
  return `<svg viewBox="${left.toFixed(2)} ${(-top).toFixed(2)} ${side.toFixed(2)} ${side.toFixed(2)}" aria-hidden="true">
    <defs><radialGradient id="map-sight" gradientUnits="userSpaceOnUse"><stop offset="0"/><stop offset="1"/></radialGradient></defs>
    ${rooms.join('')}
    <path class="map-sight" fill="url(#map-sight)"/>
    <path class="map-steps" d="${steps}"/>
    <g class="map-things">${things.join('')}</g>
    <path class="map-rails" d="${floor.walls.rails.map(band => shapePath(band.mp)).join('')}"/>
    <path class="map-windows" d="${windows.join('')}"/>
    <path class="map-walls" d="${shapePath(wallsAt(floor.walls))}"/>
  </svg>`;
}

/** The little man on the map: himself upright, and the arrow round him (.map-turn) that is turned the way one looks. */
export const MAP_MAN = `<svg viewBox="-22 -22 44 44" aria-hidden="true">
  <path class="map-turn" d="M21 0 9-8.6a12.4 12.4 0 0 1 0 17.2Z"/>
  <circle r="10.6"/>
  <g transform="translate(-6.3 -8.4) scale(.525)"><circle class="map-figure" cx="12" cy="5.4" r="4.3"/><path class="map-figure" d="M9.3 10.8h5.4a3.6 3.6 0 0 1 3.6 3.6v5.7a1.6 1.6 0 0 1-2.5 1.3l-.5 7.7a1.9 1.9 0 0 1-1.9 1.8h-2.8a1.9 1.9 0 0 1-1.9-1.8l-.5-7.7a1.6 1.6 0 0 1-2.5-1.3v-5.7a3.6 3.6 0 0 1 3.6-3.6Z"/></g>
</svg>`;
