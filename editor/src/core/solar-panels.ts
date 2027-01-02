// Solar panels and collectors on the roof in plan terms, no three.js (D-153): where each one of a block lies on the roof as it
// is now ("panel" below is any of them; their kinds and sizes are in core/solar-kinds.ts). The
// plan keeps a block by its place and its rows (RoofSolar), not its panels' corners, so it stays on the roof when a wall, the
// slope or the roof's form changes, as the roof's other marks do.
//
// A block lies on the plane of roofing under its place, in the plane's own measures: along the eave and up the slope, true
// lengths. Its panels keep clear of the plane's edges, of a courtyard's hole and of the blocks before it. Where the whole block
// has no room at its place it moves to the nearest place that has it; where it has room nowhere on the plane, it lies where
// most of its panels do and the others are left out, as an installer lays a hip roof's triangle.
//
// On a flat roof the panels stand on low racks, tilted to the sun, in rows along one of the house's sides with a walk between.

import type {RoofPlane, RoofPoint, RoofShape} from './roof-shape.ts';
import {distance, dot, length, minus, toSegment, unit} from './roof-lines.ts';
import {pointIn} from './geometry.ts';
import {kindOf, SOLAR_UNITS, unitOf, type SolarKind, type SolarUnit} from './solar-kinds.ts';
import type {Point, RoofSolar, SolarBlock} from './types.ts';

/** Between the panels and the edges of a slope (its eave, ridge, hip or valley), metres. */
const SLOPE_CLEARANCE = 0.2;
/** Between the panels and a flat roof's parapet, metres. */
const DECK_CLEARANCE = 0.4;
/** The most rows of a block and panels in a row. */
export const MOST_ROWS = 8;
export const MOST_PER_ROW = 16;
/** The places a block is tried at when it has no room at its own, metres apart. */
const TRY_STEP = 0.25;
/** Panels right at a bed's end keep this much off it, metres: a rounded number does not put them over it. */
const ALMOST = 1e-6;
/**
 * The place found is brought back towards the block's own by halves this many times: to a few thousandths of a millimetre.
 * Arrows keep a tenth of a millimetre, so a coarser place would shift with every press against an edge or another block.
 */
const HALVINGS = 16;

/** A direction or an offset in space: along the plan's x and y, and up. */
export type RoofVector = [x: number, y: number, h: number];

/** A panel where it lies: its underside's middle, the ways of its sides (unit), and their lengths. */
export interface LaidPanel {
  middle: RoofPoint;
  along: RoofVector;
  up: RoofVector;
  width: number;
  length: number;
}

/** A block of panels on the roof as it is now. */
export interface LaidBlock {
  /** Which of the plan's blocks it is. */
  index: number;
  kind: SolarKind;
  panels: LaidPanel[];
  /** How many of its rows have a panel, and of its places in a row: fewer than it has where the slope is small. */
  rows: number;
  perRow: number;
  /** It stands on racks, on a flat roof. */
  onRacks: boolean;
  /** The block's middle on the plan, where it had room: its panels left out counted too. */
  place: Point;
  /** The middle of the panels it has. */
  middle: RoofPoint;
}

/** A rectangle in a plane's own measures: along the eave, and up the slope. */
interface Cell {
  left: number;
  right: number;
  low: number;
  high: number;
}

/** A plane of roofing, or a flat roof with its rows' way, in its own measures. */
interface Bed {
  plane: RoofPlane;
  isFlat: boolean;
  /** The way of a row and the way across the rows (plan, unit). */
  along: Point;
  up: Point;
  /** A step up the slope for a step on the plan. */
  stretch: number;
  rings: Point[][];
  clearance: number;
}

/** The way south on the plan (unit); `north`: the compass north, degrees clockwise from the plan's top (Plan.north). */
function southOf(north: number): Point {
  const angle = (north * Math.PI) / 180;
  return [-Math.sin(angle), -Math.cos(angle)];
}

/** The way the rows of a flat roof face with no turn: the side of the house nearest to the south. */
function flatFacing(plane: RoofPlane, north: number): Point {
  let longest: Point = [1, 0];
  let longestLength = 0;
  plane.points.forEach((from, index) => {
    const to = plane.points[(index + 1) % plane.points.length];
    const side: Point = [to[0] - from[0], to[1] - from[1]];
    if (length(side) <= longestLength + 0.01) return;
    longestLength = length(side);
    longest = unit(side);
  });
  const [x, y] = longest;
  const ways: Point[] = [
    [x, y],
    [-y, x],
    [-x, -y],
    [y, -x],
  ];
  const south = southOf(north);
  return ways.reduce((best, way) => (dot(way, south) > dot(best, south) + 1e-6 ? way : best));
}

/** The way turned by quarters, counterclockwise. */
function turned([x, y]: Point, quarters: number): Point {
  const times = ((quarters % 4) + 4) % 4;
  let way: Point = [x, y];
  for (let i = 0; i < times; i++) way = [-way[1], way[0]];
  return way;
}

/** The plane as a block lies on it. */
function bedOf(plane: RoofPlane, block: SolarBlock, north: number): Bed {
  const isFlat = plane.slope < 0.01;
  const facing = isFlat ? turned(flatFacing(plane, north), block.turn ?? 0) : null;
  const up: Point = facing ? [-facing[0], -facing[1]] : plane.up;
  const along: Point = facing ? [-up[1], up[0]] : plane.along;
  const stretch = Math.sqrt(1 + plane.slope * plane.slope);
  const inBed = ([x, y]: RoofPoint): Point => [dot([x, y], along), dot([x, y], up) * stretch];
  return {
    plane,
    isFlat,
    along,
    up,
    stretch,
    rings: [plane.points, ...plane.holes].map(ring => ring.map(inBed)),
    clearance: isFlat ? DECK_CLEARANCE : SLOPE_CLEARANCE,
  };
}

const tiltOf = ({tilt}: SolarUnit): number => (tilt * Math.PI) / 180;

/** A panel's size as it lies on the bed: its width along the row, its length, and how much of the bed it takes across. */
function panelSize(bed: Bed, block: SolarBlock): {width: number; length: number; depth: number} {
  const kindUnit = unitOf(block);
  const isLying = bed.isFlat ? kindUnit.liesOnRacks : kindUnit.canLie && (block.turn ?? 0) % 2 !== 0;
  const [width, long] = isLying ? [kindUnit.length, kindUnit.width] : [kindUnit.width, kindUnit.length];
  return {width, length: long, depth: bed.isFlat ? long * Math.cos(tiltOf(kindUnit)) : long};
}

/** The block's panels as cells round its middle at [0, 0], row by row from the lowest. */
function cellsOf(bed: Bed, block: SolarBlock): Cell[] {
  const {width, depth} = panelSize(bed, block);
  const {gap, walk} = unitOf(block);
  const acrossStep = width + gap;
  const upStep = depth + (bed.isFlat ? walk : gap);
  const cells: Cell[] = [];
  for (let row = 0; row < block.rows; row++) {
    const middleUp = (row - (block.rows - 1) / 2) * upStep;
    for (let column = 0; column < block.perRow; column++) {
      const middleAcross = (column - (block.perRow - 1) / 2) * acrossStep;
      cells.push({
        left: middleAcross - width / 2,
        right: middleAcross + width / 2,
        low: middleUp - depth / 2,
        high: middleUp + depth / 2,
      });
    }
  }
  return cells;
}

/** Whether the segment from `a` to `b` passes through the cell (its border does not count). */
function crossesCell(a: Point, b: Point, cell: Cell): boolean {
  let from = 0;
  let to = 1;
  const step = minus(b, a);
  const sides: Array<[start: number, change: number, least: number, most: number]> = [
    [a[0], step[0], cell.left, cell.right],
    [a[1], step[1], cell.low, cell.high],
  ];
  for (const [start, change, least, most] of sides) {
    if (Math.abs(change) < 1e-12) {
      if (start <= least || start >= most) return false;
      continue;
    }
    const first = (least - start) / change;
    const second = (most - start) / change;
    from = Math.max(from, Math.min(first, second));
    to = Math.min(to, Math.max(first, second));
    if (from >= to) return false;
  }
  return true;
}

function movedCell(cell: Cell, [across, up]: Point, margin = 0): Cell {
  return {
    left: cell.left + across - margin,
    right: cell.right + across + margin,
    low: cell.low + up - margin,
    high: cell.high + up + margin,
  };
}

const cellMiddle = (cell: Cell): Point => [(cell.left + cell.right) / 2, (cell.low + cell.high) / 2];

/** The cell's corners on the plan. */
function cornersOnPlan(bed: Bed, cell: Cell): Point[] {
  const corners: Point[] = [
    [cell.left, cell.low],
    [cell.right, cell.low],
    [cell.right, cell.high],
    [cell.left, cell.high],
  ];
  return corners.map(corner => fromBed(bed, corner));
}

/** A point of the bed on the plan. */
function fromBed(bed: Bed, [across, up]: Point): Point {
  const onPlan = up / bed.stretch;
  return [bed.along[0] * across + bed.up[0] * onPlan, bed.along[1] * across + bed.up[1] * onPlan];
}

/** Whether two convex outlines on the plan overlap (touching does not count). */
function overlap(one: Point[], other: Point[]): boolean {
  for (const ring of [one, other]) {
    for (let i = 0; i < ring.length; i++) {
      const side = minus(ring[(i + 1) % ring.length], ring[i]);
      const across: Point = [-side[1], side[0]];
      const oneSpan = one.map(point => dot(point, across));
      const otherSpan = other.map(point => dot(point, across));
      if (Math.max(...oneSpan) <= Math.min(...otherSpan) + 1e-9) return false;
      if (Math.max(...otherSpan) <= Math.min(...oneSpan) + 1e-9) return false;
    }
  }
  return true;
}

/** Between the panels of two blocks, metres. */
const BLOCK_GAP = 0.02;

/** Whether a panel at the cell lies on the bed whole, clear of its edges and of the panels already there. */
function isFree(bed: Bed, cell: Cell, taken: Point[][]): boolean {
  const [outer, ...holes] = bed.rings;
  const middle = cellMiddle(cell);
  if (!pointIn(middle, outer) || holes.some(hole => pointIn(middle, hole))) return false;
  const withMargin = movedCell(cell, [0, 0], bed.clearance);
  for (const ring of bed.rings) {
    for (let i = 0; i < ring.length; i++)
      if (crossesCell(ring[i], ring[(i + 1) % ring.length], withMargin)) return false;
  }
  if (!taken.length) return true;
  const onPlan = fromBed(bed, middle);
  const reach = Math.hypot(cell.right - cell.left, cell.high - cell.low) / 2 + BLOCK_GAP;
  // with their middles further apart than both reach, two panels do not touch, whichever way they are turned
  const near = taken.filter(([one, , opposite]) => {
    const itsMiddle: Point = [(one[0] + opposite[0]) / 2, (one[1] + opposite[1]) / 2];
    return distance(onPlan, itsMiddle) < reach + distance(one, opposite) / 2;
  });
  if (!near.length) return true;
  const corners = cornersOnPlan(bed, movedCell(cell, [0, 0], BLOCK_GAP / 2));
  return !near.some(other => overlap(corners, other));
}

/** How many cells are free with the block's middle at `at`; no more are counted once `least` cannot be passed. */
function countFree(bed: Bed, cells: Cell[], at: Point, taken: Point[][], least = 0): number {
  let missing = 0;
  for (const cell of cells) {
    if (isFree(bed, movedCell(cell, at), taken)) continue;
    missing += 1;
    if (cells.length - missing <= least) break;
  }
  return cells.length - missing;
}

/**
 * Where along the bed, or up it, a block's middle is tried: step by step, and with a row of its panels right at the bed's end,
 * where panels that only just fit are between two steps. `spans`: from where to where the block's rows (or columns) are,
 * from its middle.
 */
function triedAlong(
  ring: number[],
  spans: Array<[from: number, to: number]>,
  clearance: number,
  gap: number,
): number[] {
  const least = Math.min(...ring);
  const most = Math.max(...ring);
  const start = least + clearance + ALMOST;
  const end = most - clearance - ALMOST;
  const places: number[] = [];
  for (let place = least; place <= most; place += TRY_STEP) places.push(place);
  const [first] = spans;
  const last = spans[spans.length - 1];
  const pitch = first[1] - first[0] + gap;
  spans.forEach(([from, to], index) => {
    // with some of the rows past an end, the others reach the other one: else one more would have had room
    const atStart = start - from;
    if (index === 0 || atStart + last[1] > end - pitch) places.push(atStart);
    const atEnd = end - to;
    if (index === spans.length - 1 || atEnd + first[0] < start + pitch) places.push(atEnd);
  });
  return places;
}

/** The places of the bed a block's middle is tried at, the nearest to `wished` first. */
function placesToTry(bed: Bed, block: SolarBlock, cells: Cell[], wished: Point): Point[] {
  const [outer] = bed.rings;
  const {gap} = unitOf(block);
  const columns = cells.slice(0, block.perRow).map(({left, right}): [number, number] => [left, right]);
  const rows = cells
    .filter((_, order) => order % block.perRow === 0)
    .map(({low, high}): [number, number] => [low, high]);
  const across = triedAlong(
    outer.map(([x]) => x),
    columns,
    bed.clearance,
    gap,
  );
  const up = triedAlong(
    outer.map(([, y]) => y),
    rows,
    bed.clearance,
    gap,
  );
  const places = across.flatMap(x => up.map((y): Point => [x, y]));
  return places.sort((a, b) => distance(a, wished) - distance(b, wished));
}

/** The place with room for the most of the block's panels, nearest to the one wished. */
function bestPlace(bed: Bed, block: SolarBlock, cells: Cell[], wished: Point, taken: Point[][]): Point {
  let best = wished;
  let most = countFree(bed, cells, wished, taken);
  if (most === cells.length) return wished;
  for (const place of placesToTry(bed, block, cells, wished)) {
    const count = countFree(bed, cells, place, taken, most);
    if (count <= most) continue;
    best = place;
    most = count;
    if (most === cells.length) break;
  }
  // the places tried lie on a grid: back towards the one wished as far as as many panels have room, one way then the other
  for (const axis of [0, 1] as const) {
    const level: Point = axis === 0 ? [wished[0], best[1]] : [best[0], wished[1]];
    if (countFree(bed, cells, level, taken) === most) {
      // halving only comes close: a block an arrow keeps pushing at an edge would creep along it
      best = level;
      continue;
    }
    let far = best[axis];
    let near = wished[axis];
    for (let i = 0; i < HALVINGS; i++) {
      const between = (far + near) / 2;
      const place: Point = axis === 0 ? [between, best[1]] : [best[0], between];
      if (countFree(bed, cells, place, taken) === most) far = between;
      else near = between;
    }
    best = axis === 0 ? [far, best[1]] : [best[0], far];
  }
  return best;
}

/** The height of a plane at a point of the plan. */
function heightAt(plane: RoofPlane, at: Point): number {
  const [x, y, h] = plane.points[0];
  return h + plane.slope * dot(minus(at, [x, y]), plane.up);
}

/** The panel at a cell of the bed. */
function panelAt(bed: Bed, block: SolarBlock, cell: Cell): LaidPanel {
  const [x, y] = fromBed(bed, cellMiddle(cell));
  const {width, length: long} = panelSize(bed, block);
  const kindUnit = unitOf(block);
  const along: RoofVector = [bed.along[0], bed.along[1], 0];
  if (bed.isFlat) {
    const tilt = tiltOf(kindUnit);
    const up: RoofVector = [bed.up[0] * Math.cos(tilt), bed.up[1] * Math.cos(tilt), Math.sin(tilt)];
    const height = heightAt(bed.plane, [x, y]) + kindUnit.over + (long / 2) * Math.sin(tilt);
    return {middle: [x, y, height], along, up, width, length: long};
  }
  const rise = bed.plane.slope / bed.stretch;
  const up: RoofVector = [bed.up[0] / bed.stretch, bed.up[1] / bed.stretch, rise];
  // off the roofing along its normal: down the slope as it goes up
  const middle: RoofPoint = [
    x - bed.up[0] * rise * kindUnit.over,
    y - bed.up[1] * rise * kindUnit.over,
    heightAt(bed.plane, [x, y]) + kindUnit.over / bed.stretch,
  ];
  return {middle, along, up, width, length: long};
}

/** How far a point of the plan is from a plane's outline; 0 on it. */
function awayFrom(plane: RoofPlane, at: Point): number {
  const ring = plane.points.map(([x, y]): Point => [x, y]);
  if (pointIn(at, ring)) return 0;
  return Math.min(...ring.map((from, index) => toSegment(at, from, ring[(index + 1) % ring.length])));
}

/** The planes of the roof, the nearest to the point first; of those over it, the highest. */
function planesFrom(shapes: RoofShape[], at: Point): RoofPlane[] {
  const planes = shapes.flatMap(shape => shape.planes);
  const measured = planes.map(plane => ({plane, away: awayFrom(plane, at), height: heightAt(plane, at)}));
  measured.sort((a, b) => a.away - b.away || b.height - a.height);
  return measured.map(({plane}) => plane);
}

/** One block on a plane; null: not one panel of it has room there. */
function laidOn(
  plane: RoofPlane,
  block: SolarBlock,
  index: number,
  north: number,
  taken: Point[][],
): {laid: LaidBlock; outlines: Point[][]} | null {
  const bed = bedOf(plane, block, north);
  const cells = cellsOf(bed, block);
  const wished: Point = [dot(block.at, bed.along), dot(block.at, bed.up) * bed.stretch];
  const place = bestPlace(bed, block, cells, wished, taken);
  const free: Cell[] = [];
  const rows = new Set<number>();
  const columns = new Set<number>();
  cells.forEach((cell, order) => {
    const there = movedCell(cell, place);
    if (!isFree(bed, there, taken)) return;
    free.push(there);
    rows.add(Math.floor(order / block.perRow));
    columns.add(order % block.perRow);
  });
  if (!free.length) return null;
  const panels = free.map(cell => panelAt(bed, block, cell));
  const mean = (axis: 0 | 1 | 2): number =>
    panels.reduce((sum, {middle}) => sum + middle[axis], 0) / panels.length;
  return {
    laid: {
      index,
      kind: kindOf(block),
      panels,
      rows: rows.size,
      perRow: columns.size,
      onRacks: bed.isFlat,
      place: fromBed(bed, place),
      middle: [mean(0), mean(1), mean(2)],
    },
    outlines: free.map(cell => cornersOnPlan(bed, cell)),
  };
}

/** The home's solar panels and collectors on its roof as it is now, block by block; one no slope has room for is left out. */
export function laidSolar(shapes: RoofShape[], solar: RoofSolar | undefined, north = 0): LaidBlock[] {
  const taken: Point[][] = [];
  const blocks: LaidBlock[] = [];
  solar?.blocks.forEach((block, index) => {
    for (const plane of planesFrom(shapes, block.at)) {
      const found = laidOn(plane, block, index, north, taken);
      if (!found) continue;
      blocks.push(found.laid);
      taken.push(...found.outlines);
      return;
    }
  });
  return blocks;
}

/** A panel's corners on the plan. */
export function panelOutline({middle, along, up, width, length: long}: LaidPanel): Point[] {
  const corner = (across: number, higher: number): Point => [
    middle[0] + (along[0] * across * width) / 2 + (up[0] * higher * long) / 2,
    middle[1] + (along[1] * across * width) / 2 + (up[1] * higher * long) / 2,
  ];
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

/** How far from a panel's face something seen in the 3D still is that panel, metres. */
const PANEL_REACH = 0.3;

/**
 * The block at a point of the plan (at this height, when one is given), the gaps between its panels and the walks between its
 * racks too: null: none there.
 */
export function blockAt(blocks: LaidBlock[], at: Point, height?: number): LaidBlock | null {
  const isThere = (panel: LaidPanel, {kind, onRacks}: LaidBlock): boolean => {
    const {gap, walk, height: tall} = SOLAR_UNITS[kind];
    const reach: LaidPanel = {
      ...panel,
      width: panel.width + 2 * gap,
      length: panel.length + (onRacks ? walk : 0) + 2 * gap,
    };
    if (!pointIn(at, panelOutline(reach))) return false;
    return height == null || Math.abs(panel.middle[2] - height) < PANEL_REACH + tall + panel.length / 2;
  };
  return blocks.find(block => block.panels.some(panel => isThere(panel, block))) ?? null;
}

/** The midday sun's height a new block's slope is judged by, degrees: between a spring's and a summer's in most of Europe. */
const SUN_HEIGHT_DEGREES = 55;
/** A terrace's own roof is taken only when the house's has clearly less to give. */
const CANOPY_SHARE = 0.6;

/** How good a plane is for a new block: how squarely the midday sun meets it, 0 to 1; the house's roof before a terrace's. */
function sunShare(plane: RoofPlane, isCanopy: boolean, sunward: Point): number {
  const height = (SUN_HEIGHT_DEGREES * Math.PI) / 180;
  const pitch = Math.atan(plane.slope);
  const facing = dot([-plane.up[0], -plane.up[1]], sunward);
  const share = Math.sin(height) * Math.cos(pitch) + Math.cos(height) * Math.sin(pitch) * facing;
  return Math.max(0, share) * (isCanopy ? CANOPY_SHARE : 1);
}

/** A new block is a whole rectangle when that keeps at least this share of the panels that have room. */
const WHOLE_SHARE = 0.6;

/** The sizes of a whole rectangle inside `rows` by `perRow`, the largest first; of two as large, the one with fewer rows. */
function sizesWithin(rows: number, perRow: number): Array<{rows: number; perRow: number}> {
  const sizes: Array<{rows: number; perRow: number}> = [];
  for (let row = 1; row <= rows; row++) {
    for (let column = 1; column <= perRow; column++) sizes.push({rows: row, perRow: column});
  }
  return sizes.sort((a, b) => b.rows * b.perRow - a.rows * a.perRow || a.rows - b.rows);
}

/**
 * The new block on this plane, without a stray panel beside a full row: where all of it has no room, the largest whole
 * rectangle that does. On a slope too small for that (a hip's triangle) it is whatever lies there.
 */
function newOn(
  plane: RoofPlane,
  wished: SolarBlock,
  north: number,
  taken: Point[][],
): {block: SolarBlock; laid: LaidBlock} | null {
  const found = laidOn(plane, wished, 0, north, taken);
  if (!found) return null;
  const roomFor = found.laid.panels.length;
  if (roomFor === wished.rows * wished.perRow) return {block: wished, laid: found.laid};
  for (const size of sizesWithin(wished.rows, wished.perRow)) {
    const count = size.rows * size.perRow;
    if (count > roomFor) continue;
    if (count < roomFor * WHOLE_SHARE) break;
    const block = {...wished, ...size};
    const whole = laidOn(plane, block, 0, north, taken);
    if (whole?.laid.panels.length === count) return {block, laid: whole.laid};
  }
  return {block: wished, laid: found.laid};
}

/**
 * A new block where it makes the most: as many as its kind starts with (panels: two rows of six) on the slope with room for it
 * nearest to the midday sun, clear of the blocks already there. South of the equator (`latitude` below 0) the sun is in the north. Null: no slope has room for it.
 */
export function newSolarBlock(
  shapes: RoofShape[],
  solar: RoofSolar | undefined,
  north = 0,
  latitude = 0,
  kind: SolarKind = 'panel',
): SolarBlock | null {
  const south = southOf(north);
  const isSouthern = latitude < 0;
  const sunward: Point = isSouthern ? [-south[0], -south[1]] : south;
  const taken = laidSolar(shapes, solar, north).flatMap(({panels}) => panels.map(panelOutline));
  let best: SolarBlock | null = null;
  let bestScore = 0;
  for (const shape of shapes) {
    for (const plane of shape.planes) {
      const at: Point = [
        plane.points.reduce((sum, [x]) => sum + x, 0) / plane.points.length,
        plane.points.reduce((sum, [, y]) => sum + y, 0) / plane.points.length,
      ];
      const {newRows, newPerRow} = SOLAR_UNITS[kind];
      const block: SolarBlock = {at, rows: newRows, perRow: newPerRow};
      if (kind !== 'panel') block.kind = kind;
      if (isSouthern && plane.slope < 0.01) block.turn = 2;
      const found = newOn(plane, block, north, taken);
      if (!found) continue;
      const score = found.laid.panels.length * sunShare(plane, !!shape.canopy, sunward);
      if (score <= bestScore) continue;
      bestScore = score;
      best = {...found.block, at: roundedPlace(found.laid.place)};
    }
  }
  return best;
}

/** A new or dragged block's place, to the centimetre. */
export function roundedPlace([x, y]: Point): Point {
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
}
