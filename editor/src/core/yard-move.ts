// What is moved by hand in the plot editor: the house in its plot, a side of the plot, a patch of its ground. A thing stops
// where it cannot go on (at the fence, at the house) and slides along it, so a drag never ends in "put back where it was".
import {pointIn} from './geometry.ts';
import type {Point, Vector, Yard, YardBed} from './types.ts';
import {FOOT, units} from './units.ts';
import {sideLength, insideOutline} from './yard.ts';
import type {PlotBox} from './yard-size.ts';

/** How finely a thing that met an obstacle comes up to it, metres: by the drag's own step, then to the centimetre. */
const STEPS_METRES = [0.1, 0.01];
/** Less than this is no way at all, metres: what adding decimals leaves over. */
const NOTHING_METRES = 1e-6;
/** The sides of a new patch, metres: the largest that fits where it is put. */
const NEW_PATCH_METRES = [3, 2, 1];

const tidy = (metres: number): number => Math.round(metres * 1e6) / 1e6;

/** A point of the plot on the steps its things are dragged by: 10 cm, or half a foot. */
export function onPlotGrid([x, y]: Point): Point {
  const stepsPerMetre = units() === 'ft' ? 2 / FOOT : 10;
  const toStep = (metres: number): number => Math.round(metres * stepsPerMetre) / stepsPerMetre;
  return [toStep(x), toStep(y)];
}

/** The way from start as the pointer went, so that what stood at start ends on a whole step. */
export function snappedWay(start: Point, [dx, dy]: Vector): Vector {
  const [x, y] = onPlotGrid([start[0] + dx, start[1] + dy]);
  return [tidy(x - start[0]), tidy(y - start[1])];
}

function stepTowards(from: Vector, to: Vector, step: number, fits: (way: Vector) => boolean): Vector | null {
  const along = (axis: 0 | 1): number => {
    const left = to[axis] - from[axis];
    return Math.abs(left) < NOTHING_METRES ? 0 : Math.max(-step, Math.min(step, left));
  };
  const x = along(0);
  const y = along(1);
  const ways: Vector[] = [
    [x, y],
    [x, 0],
    [0, y],
  ];
  for (const [dx, dy] of ways) {
    const next: Vector = [tidy(from[0] + dx), tidy(from[1] + dy)];
    if ((dx || dy) && fits(next)) return next;
  }
  return null;
}

/** How far towards `to` a thing gets that stands at `from` now: all the way if it fits there, or up to what stops it. */
export function slid(from: Vector, to: Vector, fits: (way: Vector) => boolean): Vector {
  if (fits(to)) return to;
  let place = from;
  for (const step of STEPS_METRES) {
    let next = stepTowards(place, to, step, fits);
    while (next) {
      place = next;
      next = stepTowards(place, to, step, fits);
    }
  }
  return place;
}

/** The list with one of its things exchanged for another. */
export const exchanged = <Thing>(list: Thing[], index: number, thing: Thing): Thing[] =>
  list.map((each, i) => (i === index ? thing : each));

export const movedOutline = (outline: Point[], [dx, dy]: Vector): Point[] =>
  outline.map(([x, y]) => [tidy(x + dx), tidy(y + dy)]);

/** The plot and all that stands on it, moved as a whole. The house stays where the plan has it: on the plot it is the house that moves. */
export function movedYard(yard: Yard, way: Vector): Yard {
  return {
    ...yard,
    boundary: movedOutline(yard.boundary, way),
    beds: yard.beds.map(bed => ({...bed, polygon: movedOutline(bed.polygon, way)})),
    plants: yard.plants.map(plant => ({...plant, point: movedOutline([plant.point], way)[0]})),
  };
}

/** How far the plot has moved as a whole from one draft to the next; null: it has not, or its shape is another. */
export function plotWay(from: Yard, to: Yard): Vector | null {
  if (from.boundary.length !== to.boundary.length) return null;
  const [x, y] = from.boundary[0];
  const way: Vector = [to.boundary[0][0] - x, to.boundary[0][1] - y];
  if (Math.hypot(...way) < NOTHING_METRES) return null;
  const together = from.boundary.every(
    (corner, i) =>
      Math.hypot(to.boundary[i][0] - corner[0] - way[0], to.boundary[i][1] - corner[1] - way[1]) <
      NOTHING_METRES,
  );
  return together ? way : null;
}

/** Whether the house stands on the plot, every room of it. */
export const houseFits = (rooms: Point[][], yard: Yard): boolean =>
  rooms.every(room => insideOutline(room, yard.boundary));

/** A side taken out or in, straight across itself; the sides next to it follow by their corners. */
export function movedSide(yard: Yard, side: number, way: Vector): Yard {
  const next = (side + 1) % yard.boundary.length;
  const [ax, ay] = yard.boundary[side];
  const [bx, by] = yard.boundary[next];
  const length = sideLength(yard, side);
  const across: Vector = [(by - ay) / length, (ax - bx) / length];
  const out = way[0] * across[0] + way[1] * across[1];
  const taken: Vector = [across[0] * out, across[1] * out];
  const boundary = yard.boundary.map((corner, i) =>
    i === side || i === next ? movedOutline([corner], taken)[0] : corner,
  );
  return {...yard, boundary};
}

/** The size of a rectangular plot with one side dragged: only that side moves. */
export function draggedSideBox(box: PlotBox, [a, b]: [Point, Point], [dx, dy]: Vector): PlotBox {
  const next = {...box};
  if (a[0] === b[0]) {
    if (a[0] === box.left) next.left = tidy(box.left + dx);
    else next.right = tidy(box.right + dx);
  } else if (a[1] === box.bottom) next.bottom = tidy(box.bottom + dy);
  else next.top = tidy(box.top + dy);
  return next;
}

/** The patch on top at a point of the ground; -1: none. */
export const patchAt = (yard: Yard, point: Point): number =>
  yard.beds.findLastIndex(bed => pointIn(point, bed.polygon));

/** A square patch about a point, the largest that the plot has room for there; null: no room for any. */
export function newPatch(yard: Yard, surface: string, [x, y]: Point): YardBed | null {
  for (const side of NEW_PATCH_METRES) {
    const half = side / 2;
    const polygon: Point[] = [
      [x - half, y - half],
      [x + half, y - half],
      [x + half, y + half],
      [x - half, y + half],
    ];
    const tidied = movedOutline(polygon, [0, 0]);
    if (insideOutline(tidied, yard.boundary)) return {surface, polygon: tidied};
  }
  return null;
}

/** From the house to the fence, straight out of the middle of each of its four sides. */
export interface Gap {
  from: Point;
  to: Point;
  metres: number;
}

export function gapsAround(house: PlotBox, ring: Point[]): Gap[] {
  const x = (house.left + house.right) / 2;
  const y = (house.bottom + house.top) / 2;
  const rays: {from: Point; axis: 0 | 1; way: 1 | -1}[] = [
    {from: [house.left, y], axis: 0, way: -1},
    {from: [house.right, y], axis: 0, way: 1},
    {from: [x, house.bottom], axis: 1, way: -1},
    {from: [x, house.top], axis: 1, way: 1},
  ];
  const gaps: Gap[] = [];
  for (const {from, axis, way} of rays) {
    const across = axis === 0 ? 1 : 0;
    let nearest = Infinity;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (a[across] > from[across] === b[across] > from[across]) return;
      const share = (from[across] - a[across]) / (b[across] - a[across]);
      const metres = (a[axis] + share * (b[axis] - a[axis]) - from[axis]) * way;
      if (metres >= 0) nearest = Math.min(nearest, metres);
    });
    if (nearest === Infinity) continue;
    const to: Point = [...from];
    to[axis] += way * nearest;
    gaps.push({from, to, metres: nearest});
  }
  return gaps;
}
