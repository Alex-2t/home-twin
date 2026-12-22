// Turning a gable roof's ridge across the home, and the walls that can be made gables: what the "Outside" step offers.
//
// A ridge runs along the home's longer side by itself. The button turns it by 90 degrees (as Live Home 3D's roof orientation
// does): the home's two long fronts become gables. A press on a wall does the same for that wall alone (as Home Designer's
// gable walls). Neither is offered where the roof would come out broken up into slopes: the shapes are built and looked at.

import {facadeMiddle, facadesOf, type Facade} from './roof-facade.ts';
import {pointIn} from './geometry.ts';
import {distance, dot, minus, toSegment, unit} from './roof-lines.ts';
import {
  FRONT_DEPTHS,
  middleOf,
  roofOutline,
  roofShape,
  roofWithFronts,
  shareAlong,
  withGables,
  type RoofEdge,
  type RoofPart,
  type RoofPoint,
  type RoofShape,
  type SkeletonOf,
} from './roof-shape.ts';
import type {Point, RoofPlan} from './types.ts';

/** A turned roof may have at most this share of it sloping the old way (a wing's, a bay's): more, and it is not turned. */
const MOST_LEFT = 0.3;
/** And at most this share of what sloped the old way before: a roof of many wings has little of it turned or not. */
const MOST_KEPT = 0.5;
/** Two fronts turned are taken over one that leaves less of the old slopes by no more than this. */
const PAIR_WORTH = 0.03;
/** The fronts turned to are each at least this share of the home's length: a wing's own front does not turn the house. */
const WIDE_ENOUGH = 0.6;
/** A front faces across the ridge when their ways part from a right angle by less than this (a dot product). */
const SQUARE_TO = 0.95;
/** At most this share of the roof just behind a wall made a gable may still slope its way. */
const MOST_BEHIND = 0.12;
/** That share is looked at in this many places along the front, and as many behind it. */
const BEHIND_SAMPLES = 12;
/** A mark this near a front's middle is that front's, metres. */
const SAME_MARK = 0.5;
/** Two fronts facing one way whose lines lie nearer than this are one wall seen at two depths, metres. */
const DEEPEST_FRONT = Math.max(...FRONT_DEPTHS) + 0.05;

function flat([x, y]: RoofPoint): Point {
  return [x, y];
}

/** The roof's longest level ridge, or null (a pyramid has none). */
function mainRidge(shape: RoofShape): [Point, Point] | null {
  let longest: [Point, Point] | null = null;
  let size = 0.02;
  for (const [a, b] of shape.ridges) {
    const span = distance(flat(a), flat(b));
    if (Math.abs(a[2] - b[2]) > 0.01 || span <= size) continue;
    size = span;
    longest = [flat(a), flat(b)];
  }
  return longest;
}

/** The widest front facing `way` that the middle of the ridge looks out through. */
function frontBefore(facades: Facade[], way: Point, middle: Point): Facade | null {
  let widest: Facade | null = null;
  for (const facade of facades) {
    if (dot(facade.out, way) < SQUARE_TO) continue;
    const along = unit(minus(facade.b, facade.a));
    const place = dot(minus(middle, facade.a), along);
    const width = distance(facade.a, facade.b);
    if (place < 0 || place > width || dot(minus(facade.a, middle), way) < 0) continue;
    if (!widest || width > distance(widest.a, widest.b)) widest = facade;
  }
  return widest;
}

/** A part's main ridge turned across, or back. */
export interface AcrossChoice {
  /** The part's marks (RoofPlan.gables) once the button is pressed: none where the ridge is turned now. */
  gables: Point[];
  /** The ridge is turned now, by the button or by a wall made a gable. */
  isAcross: boolean;
}

/** What the button does to this part's main ridge; null where it cannot be turned well. `shape` is the part's roof as it is. */
export function acrossChoice(
  part: RoofPart,
  roof: RoofPlan,
  shape: RoofShape,
  skeletonOf: SkeletonOf,
): AcrossChoice | null {
  const usual = roofShape(part, {...roof, gables: undefined}, skeletonOf);
  const ridge = usual && mainRidge(usual);
  const outline = roofOutline(part, roof.form);
  if (!ridge || !outline) return null;
  const along = unit(minus(ridge[1], ridge[0]));
  const across: Point = [-along[1], along[0]];
  const back: Point = [along[1], -along[0]];
  // the roof looks turned when little of it slopes the old way
  const most = Math.min(MOST_LEFT, MOST_KEPT * shareAlong(usual, across));
  if (roof.gables?.length && shareAlong(shape, across) < most) return {gables: [], isAcross: true};
  const middle: Point = [(ridge[0][0] + ridge[1][0]) / 2, (ridge[0][1] + ridge[1][1]) / 2];
  const places = outline.map(corner => dot(corner, along));
  const homeWidth = Math.max(...places) - Math.min(...places);
  const tried = new Set<string>();
  let best: Point[] | null = null;
  let least = Infinity;
  const tryFronts = (fronts: Facade[], worth: number): void => {
    const marks = fronts.map(facadeMiddle);
    const key = JSON.stringify(marks);
    if (tried.has(key)) return;
    tried.add(key);
    const turned = roofWithFronts(part, withGables(roof, marks), fronts, skeletonOf);
    if (!turned) return;
    const left = shareAlong(turned, across);
    if (left >= most || left - worth >= least) return;
    least = left - worth;
    best = marks;
  };
  for (const depth of FRONT_DEPTHS) {
    const facades = facadesOf(outline, depth);
    const fronts = [across, back]
      .map(way => frontBefore(facades, way, middle))
      .filter((front): front is Facade => !!front)
      .filter(front => distance(front.a, front.b) >= WIDE_ENOUGH * homeWidth);
    if (fronts.length === 2) tryFronts(fronts, PAIR_WORTH);
    for (const front of fronts) tryFronts([front], 0);
  }
  return best && {gables: best, isAcross: false};
}

/** How much of the roof just behind a front slopes its way: none under a clean gable. */
function shareBehind(shape: RoofShape, front: Facade): number {
  const width = distance(front.a, front.b);
  const along = unit(minus(front.b, front.a));
  let all = 0;
  let sloping = 0;
  for (let i = 0; i < BEHIND_SAMPLES; i++) {
    for (let j = 0; j < BEHIND_SAMPLES; j++) {
      const place = ((i + 0.5) / BEHIND_SAMPLES) * width;
      const depth = ((j + 0.5) / BEHIND_SAMPLES) * (width / 2);
      const point: Point = [
        front.a[0] + along[0] * place - front.out[0] * depth,
        front.a[1] + along[1] * place - front.out[1] * depth,
      ];
      const plane = shape.planes.find(each => pointIn(point, each.points.map(flat)));
      if (!plane) continue;
      all += 1;
      if (Math.abs(dot(plane.up, front.out)) > Math.SQRT1_2) sloping += 1;
    }
  }
  return all ? sloping / all : 1;
}

/** Whether two fronts share a corner: both cannot be gables. */
function meet(first: Facade, second: Facade): boolean {
  const near = (a: Point, b: Point): boolean => distance(a, b) < 0.05;
  return (
    near(first.a, second.b) || near(first.b, second.a) || near(first.a, second.a) || near(first.b, second.b)
  );
}

/** A wall of the roof's edge that can be made a gable, and the part's marks (RoofPlan.gables) with it one. */
export interface GableChoice {
  edge: RoofEdge;
  gables: Point[];
}

/**
 * The fronts of this part that are not a wing's end and can be made gables, each with the marks that do it: the fronts the
 * ridge is turned to now, but for those that meet it at a corner. `shape` is the part's roof as it is.
 */
export function gableChoices(
  part: RoofPart,
  roof: RoofPlan,
  shape: RoofShape,
  skeletonOf: SkeletonOf,
): GableChoice[] {
  const outline = roofOutline(part, roof.form);
  if (!outline) return [];
  // the fronts themselves, not their marks: a wall may have moved since, and a mark may turn nothing (a slope chosen opposite)
  const marks = shape.edges.filter(edge => edge.turned).map(middleOf);
  const isEnd = (front: Facade): boolean =>
    shape.edges.some(edge => edge.canGable && toSegment(facadeMiddle(front), edge.a, edge.b) < 0.3);
  const found = new Map<string, {choice: GableChoice; left: number; front: Facade}>();
  for (const depth of FRONT_DEPTHS) {
    const fronts = facadesOf(outline, depth);
    for (const front of fronts) {
      const middle = facadeMiddle(front);
      const key = JSON.stringify(middle);
      if (found.has(key) || isEnd(front)) continue;
      // the marks there are stay, but for those of the fronts that meet this one at a corner
      const marked = marks.map(mark => fronts.find(each => distance(facadeMiddle(each), mark) < SAME_MARK));
      if (marked.some(each => !each)) continue;
      const kept = marked.filter((each): each is Facade => !!each && !meet(each, front));
      const gables = [...kept.map(facadeMiddle), middle];
      const turned = roofWithFronts(part, withGables(roof, gables), [...kept, front], skeletonOf);
      const edge = turned?.edges.find(each => each.turned && toSegment(middle, each.a, each.b) < 0.05);
      if (!turned || !edge) continue;
      const left = shareBehind(turned, front);
      if (left > MOST_BEHIND) continue;
      found.set(key, {choice: {edge: {...edge, role: 'eave', turned: false}, gables}, left, front});
    }
  }
  // one wall found at two depths is offered once: as the front it makes the cleaner gable of, the wider of two as clean
  const best = [...found.values()].sort(
    (first, second) =>
      first.left - second.left ||
      distance(second.front.a, second.front.b) - distance(first.front.a, first.front.b),
  );
  const offered: typeof best = [];
  for (const each of best) {
    const twice = offered.some(
      other =>
        dot(other.front.out, each.front.out) > SQUARE_TO &&
        (toSegment(facadeMiddle(each.front), other.front.a, other.front.b) < DEEPEST_FRONT ||
          toSegment(facadeMiddle(other.front), each.front.a, each.front.b) < DEEPEST_FRONT),
    );
    if (!twice) offered.push(each);
  }
  return offered.map(({choice}) => choice);
}

/** How far a mark lies from the nearest front's middle: which part of the home it is of (0: a home not changed since). */
export function markDistance(part: RoofPart, roof: RoofPlan, mark: Point): number {
  const outline = roofOutline(part, roof.form);
  if (!outline) return Infinity;
  let nearest = Infinity;
  for (const depth of FRONT_DEPTHS) {
    for (const front of facadesOf(outline, depth))
      nearest = Math.min(nearest, distance(facadeMiddle(front), mark));
  }
  return nearest;
}
