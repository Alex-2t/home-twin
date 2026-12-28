// The home's roof in plan terms, no three.js: from the walls' outline and the roof's settings, its planes, the
// upright walls it needs (gable ends, a shed's high walls, a parapet), its eaves and rakes for the boards and gutters, its
// ridges, hips and valleys, and the walls' edges the plan lets one click (modes/outside.ts).
//
// A sloped roof is built on the outline's straight skeleton: every wall's slope rises from it at the same pitch until it
// meets another one, so any outline gets a believable hip roof (an L's valley, a courtyard's inner slopes). The skeleton
// comes from CGAL compiled to WebAssembly (core/roof-skeleton.ts), handed in, so this file runs in node too.
//
// A gable is a hip roof's wing end turned upright, as Streets GL builds its gabled roofs: the end's triangle is dropped, the
// ridge goes on to the wall (the two slopes beside it stay plane, the ridge's line lies on both), and the triangle under it
// becomes a wall. Only an end a ridge runs into can be one; the roof's form sets every end, and the person may turn any
// end another way (RoofPlan.ends). A half-hip is a gable cut at the top by the end's slope raised (a small hip over the
// gable); a Dutch gable is a hip whose slope stops partway up, the ridge carried on to a small upright gable above it.
//
// A front the ridge is turned to (RoofPlan.gables) is carried far out for the skeleton, so its wing's ridge runs to it, and the
// roof is cut back at the real wall (core/roof-facade.ts): there it is a wing's end like the others.
//
// A broken roof (gambrel, mansard) rises in two steps: steep from the walls up to a break, then gentle. On the skeleton
// that is exact: every point of a face is as far from its wall as its time, so the face is cut along the line at the
// break's time, the part below lifted at the steep slope and the part above at the gentle one; a face of a straight
// skeleton is monotone along its wall, so the cut is one line.

import {
  facadeMiddle,
  facadesOf,
  withFronts,
  type Facade,
  type Front,
  type FrontedOutline,
} from './roof-facade.ts';
import {
  cross,
  crossesItself,
  distance,
  dot,
  length,
  minus,
  ontoLine,
  open,
  outwards,
  signedArea,
  toSegment,
  unit,
} from './roof-lines.ts';
import type {Point, RoofEndKind, RoofForm, RoofPlan} from './types.ts';

export {crossesItself, signedArea};

/** A point of the roof: plan x and y, and its height, metres. */
export type RoofPoint = [x: number, y: number, h: number];

/** A straight skeleton as the WebAssembly builder gives it: [x, y, time] triples, and each face's vertex indices. */
export interface Skeleton {
  vertices: ArrayLike<number>;
  faces: number[][];
}

/** A straight skeleton, and which of the outlines offered (SkeletonOf) it is of. */
export interface ChosenSkeleton {
  skeleton: Skeleton;
  choice: number;
}

/**
 * Builds the skeleton of the first of the outlines offered (each its rings: outer first, then holes) that has one; null when
 * none has. CGAL fails on some outlines (or never finishes) and builds the same one moved by a hair: a roof offers its
 * outline on the centimetre grid and as tidied (skeletonRoof). Undefined while it is still being worked out in the background
 * (core/roof-skeleton.ts): the roof is built again once it comes.
 */
export type SkeletonOf = (outlines: Point[][][]) => ChosenSkeleton | null | undefined;

/** The skeleton of the first outline offered that has one, built by `build` (CGAL's: on the page, in node, in the worker). */
export function firstSkeleton(
  outlines: Point[][][],
  build: (rings: Point[][]) => Skeleton | null,
): ChosenSkeleton | null {
  for (let choice = 0; choice < outlines.length; choice++) {
    let skeleton: Skeleton | null = null;
    try {
      skeleton = build(outlines[choice]);
    } catch {
      skeleton = null;
    }
    if (skeleton) return {skeleton, choice};
  }
  return null;
}

/** The roof starts this much over the walls' top, metres: their tops and a flat roof's deck do not flicker through each other. */
export const OVER_WALLS = 0.02;

/** A piece of the home under one roof: its outline at the walls' outer faces (outer ring, then courtyards), the walls' top. */
export interface RoofPart {
  rings: Point[][];
  top: number;
}

/** A wall of the outline and what the roof does over it. */
export interface RoofEdge {
  a: Point;
  b: Point;
  role: 'eave' | 'gable' | 'halfHip' | 'dutch' | 'low' | 'high' | 'parapet';
  /** It ends a wing: it may be upright or sloping, as one chooses. */
  canGable: boolean;
  /** A front the ridge is turned to (RoofPlan.gables). */
  turned?: boolean;
}

/** The middle of a wall of the outline: where its marks lie (RoofPlan.ends, RoofPlan.gables, RoofPlan.low). */
export function middleOf({a, b}: RoofEdge): Point {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** A plane of roofing: its outline (holes too), the way its eave runs and the way it rises (plan, unit), how steep. */
export interface RoofPlane {
  points: RoofPoint[];
  holes: RoofPoint[][];
  along: Point;
  up: Point;
  /** Rise over run. */
  slope: number;
}

/** An edge of the roofing with a board under it: its ends and the way out from the roof (plan, unit). */
export interface RoofRim {
  a: RoofPoint;
  b: RoofPoint;
  out: Point;
}

export interface RoofShape {
  building?: {key: string; look: RoofPlan; facade?: string};
  planes: RoofPlane[];
  /** Upright faces in the walls' finish: gable ends, a shed's high walls, a parapet's faces. Each lists its corners in turn. */
  walls: RoofPoint[][];
  /** A parapet's top: flat strips in the trim's finish. */
  copings: RoofPoint[][];
  /** The low edges: a fascia board and a gutter under each. */
  eaves: RoofRim[];
  /** The other edges of the roofing (over a gable, a shed's sides): a board under each. */
  rakes: RoofRim[];
  /** Folds up (ridges and hips) and down (valleys). */
  ridges: [RoofPoint, RoofPoint][];
  valleys: [RoofPoint, RoofPoint][];
  /** The outline's walls, for the plan. */
  edges: RoofEdge[];
  /** The roof's outline seen from above: its eaves. */
  outline: Point[][];
  /** An outdoor room's own roof (core/roof-canopy.ts); none: the house's. */
  canopy?: Canopy;
}

/** What an outdoor room's own roof has besides its planes. */
export interface Canopy {
  /** Its form and covering, as a roof's. */
  look: RoofPlan;
  /** The terrace with its own walls or railings: the house's eaves over it give way (roof-canopy.ts givenWay). */
  over: Point[];
  /** The posts it stands on, each from the floor up to the roofing's top. */
  posts: {at: Point; from: number; to: number}[];
  /** The beams from post to post, along the roofing's top. */
  beams: [RoofPoint, RoofPoint][];
}

/** The usual slope of each form, degrees. */
export const USUAL_PITCH: Record<RoofForm, number> = {gable: 35, hip: 30, shed: 12, flat: 0};
/** The usual eaves' reach, metres. */
export const USUAL_OVERHANG: Record<RoofForm, number> = {gable: 0.5, hip: 0.5, shed: 0.4, flat: 0};
/** A broken roof's usual gentle slope (degrees) and eaves (metres: short, its steep slope would drop long eaves low). */
const USUAL_BROKEN_PITCH = 25;
const USUAL_BROKEN_OVERHANG = 0.2;
/** A broken roof's steep slope, degrees, and how high over the walls' top its break stands, metres. */
const BROKEN_PITCH = 60;
const BREAK_RISE = 1.8;
/** A broken roof's break stands at most this share of the way to its highest ridge (a narrow wing keeps a gentle top). */
const BREAK_SHARE = 0.6;
/** A half-hip's gable rises this share of the way to its ridge; a Dutch gable's hip slopes this share of the way. */
const HALF_HIP_GABLE = 0.6;
const DUTCH_HIP = 0.55;

/** The roof's usual slope, degrees: its form's, or a broken roof's gentle one. */
export function usualPitch(roof: RoofPlan): number {
  return roof.broken && roof.form !== 'shed' && roof.form !== 'flat'
    ? USUAL_BROKEN_PITCH
    : USUAL_PITCH[roof.form];
}

/** The roof's usual eaves, metres: its form's, or a broken roof's short ones. */
export function usualOverhang(roof: RoofPlan): number {
  return roof.broken && roof.form !== 'shed' && roof.form !== 'flat'
    ? USUAL_BROKEN_OVERHANG
    : USUAL_OVERHANG[roof.form];
}

/** A wall's step shorter than this is straightened before the roof is built: real roofs run over small jogs, metres. */
const STEP = 0.6;
/** A parapet's height over the walls' top and its thickness, metres. */
const PARAPET_HEIGHT = 0.45;
const PARAPET_THICKNESS = 0.22;
/** How far an end's mark (RoofPlan.ends) may lie from its wall's middle and still be that wall's, metres. */
const END_REACH = 1.2;
/** How far a front may lie from its mark (RoofPlan.gables) and still be that front, metres: its wall may have been moved. */
const GABLE_REACH = 2.5;
/** How deep a step in a front may be and still be the front's own, metres (roof-facade.ts), as they are tried. */
export const FRONT_DEPTHS = [1, 1.5, 2, 0];

/** The index of a corner the ring does not need (on top of the next one, or on a straight line), or -1. */
function needlessCorner(points: Point[]): number {
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const before = points[(i - 1 + count) % count];
    const here = points[i];
    const after = points[(i + 1) % count];
    const into = minus(here, before);
    const onward = minus(after, here);
    const tooNear = length(onward) < 0.02;
    const straight = Math.abs(cross(unit(into), unit(onward))) < 0.035 && dot(into, onward) > 0;
    if (tooNear || straight) return i;
  }
  return -1;
}

/** The ring with the corners it does not need dropped: points on top of each other or on a straight line. */
export function cleaned(ring: Point[]): Point[] {
  const points = open(ring);
  while (points.length > 3) {
    const needless = needlessCorner(points);
    if (needless < 0) break;
    points.splice(needless, 1);
  }
  return points;
}

/**
 * The ring with its first short step straightened (see tidied); null when no step can be. A straightening that would make the
 * ring cross itself is left out: beside a narrow strip of the outline, the wall carried on would cut across the strip.
 */
function withStepStraightened(points: Point[]): Point[] | null {
  const count = points.length;
  const crossedAlready = crossesItself(points);
  for (let i = 0; i < count; i++) {
    const start = points[i];
    const end = points[(i + 1) % count];
    if (distance(start, end) >= STEP) continue;
    const beforeIndex = (i - 1 + count) % count;
    const afterIndex = (i + 2) % count;
    const before = points[beforeIndex];
    const after = points[afterIndex];
    const wayIn = unit(minus(start, before));
    const wayOut = unit(minus(after, end));
    if (dot(wayIn, wayOut) < 0.97) continue;
    const straightened = points.slice();
    if (distance(before, start) >= distance(end, after))
      straightened[afterIndex] = ontoLine(after, before, wayIn);
    else straightened[beforeIndex] = ontoLine(before, end, wayOut);
    // the step's two corners go (the later index first, so the earlier one stays where it is)
    const second = (i + 1) % count;
    straightened.splice(Math.max(i, second), 1);
    straightened.splice(Math.min(i, second), 1);
    if (!crossedAlready && crossesItself(straightened)) continue;
    return straightened;
  }
  return null;
}

/**
 * The ring tidied for a sloped roof: the corners it does not need dropped (cleaned), and short steps between two walls going
 * the same way straightened (the longer wall carried on, the other one's far end brought onto its line).
 */
export function tidied(ring: Point[]): Point[] {
  let points = cleaned(ring);
  while (points.length > 4) {
    const straightened = withStepStraightened(points);
    if (!straightened) break;
    points = cleaned(straightened);
  }
  return points;
}

/** A point on the centimetre grid. */
function onGrid([x, y]: Point): Point {
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
}

/** The rings with their corners on the centimetre grid; null when that leaves one with no area (or changes none). */
function ringsOnGrid(rings: Point[][]): Point[][] | null {
  const moved = rings.map(ring => cleaned(ring.map(onGrid)));
  if (moved.some(ring => ring.length < 3 || Math.abs(signedArea(ring)) < 1)) return null;
  if (JSON.stringify(moved) === JSON.stringify(rings)) return null;
  return moved;
}

/**
 * A ring as the roof is built on it. A flat roof's deck and parapet follow the walls as they run, only the corners not needed
 * dropped; a sloped roof's is tidied, its eaves run over small jogs.
 */
function roofRing(ring: Point[], form: RoofForm): Point[] {
  if (form === 'flat') return cleaned(ring);
  return tidied(ring);
}

/** The ring with each wall moved out by `by` (in where negative), its corners mitred. */
function mitred(ring: Point[], outs: Point[], by: number): Point[] {
  return ring.map((point, i) => {
    const before = outs[(i - 1 + ring.length) % ring.length];
    const after = outs[i];
    // the corner moves along both walls' ways at once: by / cos(half the turn), held for very sharp corners
    const sum: Point = [before[0] + after[0], before[1] + after[1]];
    const scale = by / Math.max(1 + dot(before, after), 0.25);
    return [point[0] + sum[0] * scale, point[1] + sum[1] * scale];
  });
}

/** Where the line from `from` along `way` meets the line of the wall through `wall` whose way out is `out`, `by` out from it. */
function meetWall(from: Point, way: Point, wall: Point, out: Point, by: number): Point {
  const across = dot(out, way);
  const reach = (by + dot(out, minus(wall, from))) / (Math.abs(across) < 1e-9 ? 1e-9 : across);
  return [from[0] + way[0] * reach, from[1] + way[1] * reach];
}

/** The settings with the form's usual values where none are set. */
export function roofSettings(roof: RoofPlan): {form: RoofForm; pitch: number; overhang: number} {
  const form = roof.form;
  const pitch = form === 'flat' ? 0 : Math.min(Math.max(roof.pitch ?? usualPitch(roof), 3), 65);
  const overhang = form === 'flat' ? 0 : Math.min(Math.max(roof.overhang ?? usualOverhang(roof), 0), 1.5);
  return {form, pitch, overhang};
}

// ---------- the forms ----------

/** The rings as the roof is built on them (roofRing), the outer one first; null when the outline is too small for a roof. */
function roofRings(part: RoofPart, form: RoofForm): Point[][] | null {
  const outer = roofRing(part.rings[0] ?? [], form);
  if (outer.length < 3 || Math.abs(signedArea(outer)) < 1) return null;
  const holes = part.rings
    .slice(1)
    .map(ring => roofRing(ring, form))
    .filter(ring => ring.length >= 3 && Math.abs(signedArea(ring)) > 1);
  return [outer, ...holes];
}

/** The outer outline a part's roof of this form is built on: its fronts are found on it (roof-facade.ts). */
export function roofOutline(part: RoofPart, form: RoofForm): Point[] | null {
  return roofRings(part, form)?.[0] ?? null;
}

/** A roof over one part of the home; null when it cannot be built (the outline is degenerate, the skeleton fails). */
export function roofShape(part: RoofPart, roof: RoofPlan, skeletonOf: SkeletonOf): RoofShape | null {
  const settings = roofSettings(roof);
  const rings = roofRings(part, settings.form);
  if (!rings) return null;
  if (settings.form === 'flat') return flatRoof(rings, part.top);
  if (settings.form === 'shed')
    return shedRoof(rings, part.top, settings.pitch, settings.overhang, roof.low ?? null);
  let waiting = false;
  const askedFor: SkeletonOf = outlines => {
    const chosen = skeletonOf(outlines);
    if (chosen === undefined) waiting = true;
    return chosen;
  };
  const build = roofBuilder(part, roof, askedFor);
  const turned = turnedRoof(rings, roof.gables ?? [], build, () => waiting);
  // with an outline still being worked out nothing more is asked for: the roof is built again when it comes
  if (turned || waiting) return turned;
  const shape = build(rings, null);
  if (!shape || shape.edges.some(edge => edge.canGable) || rings.length > 1 || rings[0].length !== 4)
    return shape;
  // a square's roof comes to a point, with no ridge and no end to make a gable: stretched by a hair along its longer side it
  // gets a short ridge and two ends (a few centimetres the eaves hide)
  const stretched = stretchedRing(rings[0], 1.004);
  return build([stretched], null) ?? shape;
}

/** Builds a gable or hip roof over the rings, with some fronts of the outer one gables (roof-facade.ts) or none. */
type RoofBuilder = (rings: Point[][], fronted: FrontedOutline | null) => RoofShape | null;

function roofBuilder(part: RoofPart, roof: RoofPlan, skeletonOf: SkeletonOf): RoofBuilder {
  const {pitch, overhang} = roofSettings(roof);
  const form = roof.form === 'hip' ? 'hip' : 'gable';
  return (rings, fronted) =>
    skeletonRoof(rings, part.top, form, pitch, overhang, roof.ends ?? [], !!roof.broken, skeletonOf, fronted);
}

/** Whether an end's mark (RoofPlan.ends) lies at this wall. */
export function atEnd(mark: Point, edge: RoofEdge): boolean {
  return distance(mark, middleOf(edge)) <= END_REACH;
}

/**
 * The roof turned to these fronts, all it has (RoofPlan.gables). A mark that made one of them a slope (RoofPlan.ends) is let
 * go: it would keep the front from being a gable. One that makes it a half-hip or a Dutch gable stays.
 */
export function withGables(roof: RoofPlan, gables: Point[]): RoofPlan {
  const ends = (roof.ends ?? []).filter(
    ({at, kind}) => kind !== 'hip' || gables.every(front => distance(at, front) > END_REACH),
  );
  return {...roof, gables: gables.length ? gables : undefined, ends: ends.length ? ends : undefined};
}

/** The roof with exactly these fronts of the part's outline (roofOutline) gables; null when they cannot all be. */
export function roofWithFronts(
  part: RoofPart,
  roof: RoofPlan,
  facades: Facade[],
  skeletonOf: SkeletonOf,
): RoofShape | null {
  const rings = roofRings(part, roof.form);
  const fronted = rings && withFronts(rings[0], facades);
  if (!rings || !fronted) return null;
  return roofBuilder(part, roof, skeletonOf)([fronted.ring, ...rings.slice(1)], fronted);
}

/** The fronts the marks (RoofPlan.gables) name in this outline, each the nearest one; a mark of another part names none. */
function markedFacades(ring: Point[], marks: Point[], depth: number): Facade[] {
  const facades = facadesOf(ring, depth);
  const marked = new Set<Facade>();
  for (const mark of marks) {
    let nearest: Facade | null = null;
    let reach = GABLE_REACH;
    for (const facade of facades) {
      const away = toSegment(mark, facade.a, facade.b);
      if (away < reach) {
        reach = away;
        nearest = facade;
      }
    }
    if (nearest) marked.add(nearest);
  }
  return [...marked];
}

/** How much of the roof slopes the way `way` or against it, of all of it: a ridge turned that way through leaves none. */
export function shareAlong(shape: RoofShape, way: Point): number {
  let all = 0;
  let along = 0;
  for (const plane of shape.planes) {
    const area = Math.abs(signedArea(plane.points.map(([x, y]): Point => [x, y])));
    all += area;
    if (Math.abs(dot(plane.up, way)) > Math.SQRT1_2) along += area;
  }
  return all ? along / all : 1;
}

/**
 * The roof with its ridge turned to the fronts marked; null when none is marked here or none can be a gable. A shallow step
 * in a front may be its own or a wing's, so the fronts are looked for at each depth, and those lying nearest to the marks are
 * built first: on a home not changed since, the very ones chosen, and no more outlines are worked out (a card on a slow
 * tablet waits for each). When the fronts marked cannot all be gables, each is tried alone.
 */
function turnedRoof(
  rings: Point[][],
  marks: Point[],
  build: RoofBuilder,
  isWaiting: () => boolean,
): RoofShape | null {
  if (!marks.length) return null;
  const firstBuilt = (wanted: Point[]): RoofShape | null => {
    const choices = new Map<string, {facades: Facade[]; away: number}>();
    for (const depth of FRONT_DEPTHS) {
      const facades = markedFacades(rings[0], wanted, depth);
      if (!facades.length) continue;
      const middles = facades.map(facadeMiddle);
      const away = wanted.reduce(
        (sum, mark) => sum + Math.min(...middles.map(middle => distance(mark, middle))),
        0,
      );
      choices.set(JSON.stringify(middles), {facades, away});
    }
    for (const {facades} of [...choices.values()].sort((first, second) => first.away - second.away)) {
      const fronted = withFronts(rings[0], facades);
      const shape = fronted && build([fronted.ring, ...rings.slice(1)], fronted);
      if (shape || isWaiting()) return shape;
    }
    return null;
  };
  const together = firstBuilt(marks);
  if (together || isWaiting() || marks.length < 2) return together;
  for (const mark of marks) {
    const alone = firstBuilt([mark]);
    if (alone || isWaiting()) return alone;
  }
  return null;
}

/** The ring stretched about its middle by `factor` along the longer side of its box. */
function stretchedRing(ring: Point[], factor: number): Point[] {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  const middleX = (Math.max(...xs) + Math.min(...xs)) / 2;
  const middleY = (Math.max(...ys) + Math.min(...ys)) / 2;
  return ring.map(([x, y]): Point =>
    wide ? [middleX + (x - middleX) * factor, y] : [x, middleY + (y - middleY) * factor],
  );
}

/** A flat roof: a deck at the walls' top, a parapet round it (and round each courtyard). */
function flatRoof(rings: Point[][], top: number): RoofShape {
  const walls: RoofPoint[][] = [];
  const copings: RoofPoint[][] = [];
  const edges: RoofEdge[] = [];
  const crest = top + PARAPET_HEIGHT;
  const inner: Point[][] = [];
  rings.forEach((ring, index) => {
    const outs = outwards(ring, index === 0);
    const inside = mitred(ring, outs, -PARAPET_THICKNESS);
    inner.push(inside);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      const [cx, cy] = inside[i];
      const [dx, dy] = inside[j];
      walls.push([
        [ax, ay, top],
        [bx, by, top],
        [bx, by, crest],
        [ax, ay, crest],
      ]);
      walls.push([
        [dx, dy, top],
        [cx, cy, top],
        [cx, cy, crest],
        [dx, dy, crest],
      ]);
      copings.push([
        [ax, ay, crest],
        [bx, by, crest],
        [dx, dy, crest],
        [cx, cy, crest],
      ]);
      edges.push({a: ring[i], b: ring[j], role: 'parapet', canGable: false});
    }
  });
  const deck: RoofPlane = {
    points: inner[0].map(([x, y]): RoofPoint => [x, y, top + 0.04]),
    holes: inner.slice(1).map(ring => ring.map(([x, y]): RoofPoint => [x, y, top + 0.04])),
    along: [1, 0],
    up: [0, 1],
    slope: 0,
  };
  return {
    planes: [deck],
    walls,
    copings,
    eaves: [],
    rakes: [],
    ridges: [],
    valleys: [],
    edges,
    outline: rings,
  };
}

/** A shed roof: one plane rising from the low wall; the other walls go up to it. */
function shedRoof(
  rings: Point[][],
  top: number,
  pitch: number,
  overhang: number,
  low: Point | null,
): RoofShape {
  const outer = rings[0];
  const outs = outwards(outer, true);
  // the low wall: the one nearest to the mark, else the longest
  let lowIndex = 0;
  let best = Infinity;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % outer.length];
    const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const score = low ? distance(middle, low) : -distance(a, b);
    if (score < best) {
      best = score;
      lowIndex = i;
    }
  }
  const slope = Math.tan((pitch * Math.PI) / 180);
  const lowWall = outer[lowIndex];
  const lowOut = outs[lowIndex];
  const heightAt = (point: Point): number => top + dot(lowOut, minus(lowWall, point)) * slope;
  const lift = ([x, y]: Point): RoofPoint => [x, y, heightAt([x, y])];
  const ringsOut = rings.map((ring, index) => mitred(ring, outwards(ring, index === 0), overhang));
  const plane: RoofPlane = {
    points: ringsOut[0].map(lift),
    holes: ringsOut.slice(1).map(ring => ring.map(lift)),
    along: unit(minus(outer[(lowIndex + 1) % outer.length], outer[lowIndex])),
    up: [-lowOut[0], -lowOut[1]],
    slope,
  };
  const walls: RoofPoint[][] = [];
  const eaves: RoofRim[] = [];
  const rakes: RoofRim[] = [];
  const edges: RoofEdge[] = [];
  rings.forEach((ring, index) => {
    const ringOuts = outwards(ring, index === 0);
    const eave = ringsOut[index];
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const isLow = index === 0 && i === lowIndex;
      const rim: RoofRim = {a: lift(eave[i]), b: lift(eave[j]), out: ringOuts[i]};
      if (isLow) eaves.push(rim);
      else rakes.push(rim);
      edges.push({a: ring[i], b: ring[j], role: isLow ? 'low' : 'high', canGable: false});
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      const riseA = heightAt(ring[i]);
      const riseB = heightAt(ring[j]);
      if (Math.max(riseA, riseB) - top > 0.02)
        walls.push([
          [ax, ay, top],
          [bx, by, top],
          [bx, by, riseB],
          [ax, ay, riseA],
        ]);
    }
  });
  return {
    planes: [plane],
    walls,
    copings: [],
    eaves,
    rakes,
    ridges: [],
    valleys: [],
    edges,
    outline: ringsOut,
  };
}

/** A wall of the outline: which ring, which corner it starts at. */
interface WallAt {
  ring: number;
  index: number;
}

/** A point of a face and how far it is from the face's wall (inwards), metres: its time on the skeleton. */
interface FacePoint {
  at: Point;
  time: number;
}

/** The part of a face's outline at or below `time` (below: true) or at or above it, and where the line at `time` cuts it. */
function cutFace(points: FacePoint[], time: number, below: boolean): {points: FacePoint[]; cut: Point[]} {
  const kept: FacePoint[] = [];
  const cut: Point[] = [];
  const inside = (point: FacePoint): boolean => (below ? point.time <= time : point.time >= time);
  points.forEach((point, i) => {
    const next = points[(i + 1) % points.length];
    if (inside(point)) kept.push(point);
    if (inside(point) !== inside(next)) {
      const share = (time - point.time) / (next.time - point.time);
      const at: Point = [
        point.at[0] + (next.at[0] - point.at[0]) * share,
        point.at[1] + (next.at[1] - point.at[1]) * share,
      ];
      kept.push({at, time});
      cut.push(at);
    }
  });
  return {points: kept, cut};
}

/** Outlines the skeleton may be built on, and the same corners where the home has them (a turned front's are carried out). */
interface OutlineOffered {
  carried: Point[][];
  real: Point[][];
}

/** The outlines offered to the skeleton's builder, the better first (see skeletonRoof). */
function outlinesOffered(outline: Point[][], fronted: FrontedOutline | null): OutlineOffered[] {
  if (!fronted) {
    const grid = ringsOnGrid(outline);
    const asIs = {carried: outline, real: outline};
    return grid ? [{carried: grid, real: grid}, asIs] : [asIs];
  }
  const carried = [fronted.carried, ...outline.slice(1)];
  const real = outline;
  const grid = ringsOnGrid(carried);
  // the corners are matched by their place in the ring: where the grid drops one, it is of no use
  const matches = grid?.every((ring, index) => ring.length === real[index].length);
  if (!grid || !matches) return [{carried, real}];
  return [
    {carried: grid, real: real.map(ring => ring.map(onGrid))},
    {carried, real},
  ];
}

/**
 * A hip or gable roof on the outline's straight skeleton, broken or not. With `fronted`, the skeleton is that of its carried
 * outline, `outline` has the real one, and its fronts are gables; null when a front cannot be one: its ridge does not run
 * straight to it, or another slope reaches it first.
 */
function skeletonRoof(
  outline: Point[][],
  top: number,
  form: 'gable' | 'hip',
  pitch: number,
  overhang: number,
  ends: NonNullable<RoofPlan['ends']>,
  broken: boolean,
  skeletonOf: SkeletonOf,
  fronted: FrontedOutline | null,
): RoofShape | null {
  // the outline on the centimetre grid first: on one with corners a hair off a symmetry CGAL may never finish (a saved home's
  // did), on the grid it does; but on the grid some outlines' walls line up so that it fails, and those it builds as they are
  const offered = outlinesOffered(outline, fronted);
  const chosen = skeletonOf(offered.map(({carried}) => carried));
  if (!chosen) return null;
  const {carried, real: rings} = offered[chosen.choice];
  const skeleton = chosen.skeleton;
  const outs = rings.map((ring, index) => outwards(ring, index === 0));
  const corners = rings.map((ring, index) => mitred(ring, outs[index], overhang));
  const count = skeleton.vertices.length / 3;
  const onSkeleton = (k: number): Point => [skeleton.vertices[k * 3], skeleton.vertices[k * 3 + 1]];
  const time = (k: number): number => skeleton.vertices[k * 3 + 2];
  const onOutline = (k: number): boolean => time(k) < 1e-5;
  // how the roof rises with the time: one slope, or (broken) steep up to the break and gentle above it
  let longest = 0;
  for (let k = 0; k < count; k++) longest = Math.max(longest, time(k));
  const gentle = Math.tan((pitch * Math.PI) / 180);
  const steep = broken ? Math.tan((BROKEN_PITCH * Math.PI) / 180) : gentle;
  const breakTime = broken ? Math.min(BREAK_RISE / steep, longest * BREAK_SHARE) : Infinity;
  const heightAt = (at: number): number =>
    at <= breakTime ? top + at * steep : top + breakTime * steep + (at - breakTime) * gentle;
  const eaveHeight = heightAt(-overhang);
  // each outline vertex: the ring's corner it is
  const cornerOf = new Map<number, WallAt>();
  for (let k = 0; k < count; k++) {
    if (!onOutline(k)) continue;
    const point = onSkeleton(k);
    for (let r = 0; r < carried.length; r++) {
      const index = carried[r].findIndex(corner => distance(corner, point) < 1e-3);
      if (index >= 0) cornerOf.set(k, {ring: r, index});
    }
  }
  /** A vertex in the plan: the outline's where the home has them, a turned front's not where it was carried out to. */
  const at = (k: number): Point => {
    const corner = cornerOf.get(k);
    return corner ? rings[corner.ring][corner.index] : onSkeleton(k);
  };
  // each face: the wall it rises from (its two outline vertices are that wall's ends)
  const wallOf = (face: number[]): WallAt | null => {
    const own = face
      .filter(onOutline)
      .map(k => cornerOf.get(k))
      .filter((corner): corner is WallAt => !!corner);
    if (own.length !== 2 || own[0].ring !== own[1].ring) return null;
    const size = rings[own[0].ring].length;
    const [first, second] = own;
    if ((first.index + 1) % size === second.index) return first;
    if ((second.index + 1) % size === first.index) return second;
    return null;
  };
  const faces = skeleton.faces.map(face => ({vertices: face, wall: wallOf(face)}));
  if (faces.some(face => !face.wall)) return null;
  // the skeleton's own edges and who is next to whom
  const neighbours = new Map<number, Set<number>>();
  const link = (a: number, b: number): void => {
    if (!neighbours.has(a)) neighbours.set(a, new Set());
    neighbours.get(a)!.add(b);
  };
  for (const face of faces) {
    face.vertices.forEach((k, i) => {
      const next = face.vertices[(i + 1) % face.vertices.length];
      link(k, next);
      link(next, k);
    });
  }
  const wallEnds = (wall: WallAt): [Point, Point] => {
    const ring = rings[wall.ring];
    return [ring[wall.index], ring[(wall.index + 1) % ring.length]];
  };
  const outOf = (wall: WallAt): Point => outs[wall.ring][wall.index];
  const cornerAt = (k: number): Point => {
    const corner = cornerOf.get(k)!; // called for outline vertices only, each a ring's corner
    return corners[corner.ring][corner.index];
  };
  /** How far a point is from the wall's line, inwards: its time on that wall's face. */
  const timeFrom = (wall: WallAt, point: Point): number => dot(outOf(wall), minus(wallEnds(wall)[0], point));
  const lift = (point: Point, at: number): RoofPoint => [point[0], point[1], heightAt(at)];
  const between = (a: Point, b: Point, share: number): Point => [
    a[0] + (b[0] - a[0]) * share,
    a[1] + (b[1] - a[1]) * share,
  ];
  // the wing ends: a triangle whose top a level ridge runs into, square to the wall
  interface End {
    apex: number;
    ridgeWay: Point;
    kind: RoofEndKind;
    /** The front it is, where the ridge was turned to it. */
    front: Front | null;
    /** The ridge's other end. */
    behind: number;
    /** Its outline vertices, and for each the face beside the end that shares it with the apex. */
    sides: Array<{vertex: number; face: number}>;
  }
  const endOf = new Map<number, End>();
  /** The front turned to that this wall is, if any. */
  const frontAt = (wall: WallAt): Front | null =>
    (wall.ring === 0 && fronted?.fronts.find(front => front.wall === wall.index)) || null;
  faces.forEach((face, f) => {
    if (face.vertices.length !== 3) return;
    const apex = face.vertices.find(k => !onOutline(k));
    if (apex === undefined) return;
    const level = [...(neighbours.get(apex) ?? [])].filter(
      k => !onOutline(k) && Math.abs(time(k) - time(apex)) < 1e-4 * Math.max(1, time(apex)),
    );
    if (level.length !== 1) return;
    const ridgeWay = unit(minus(at(apex), at(level[0])));
    const out = outOf(face.wall!);
    if (dot(ridgeWay, out) < 0.9) return;
    const [a, b] = wallEnds(face.wall!);
    const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let own: RoofEndKind | null = null;
    let nearest = END_REACH;
    for (const end of ends) {
      const away = distance(end.at, middle);
      if (away < nearest) {
        nearest = away;
        own = end.kind;
      }
    }
    const front = frontAt(face.wall!);
    let kind: RoofEndKind = own ?? (front ? 'gable' : form);
    // a broken roof's ends are upright or sloping, nothing between
    if (broken && kind === 'halfHip') kind = 'gable';
    if (broken && kind === 'dutch') kind = 'hip';
    const sides = face.vertices.filter(onOutline).map(vertex => ({
      vertex,
      face: faces.findIndex(
        (other, g) => g !== f && other.vertices.includes(vertex) && other.vertices.includes(apex),
      ),
    }));
    if ((kind === 'halfHip' || kind === 'dutch') && sides.some(side => side.face < 0)) kind = 'gable';
    // a front with steps in it has no one wall for a small hip to stand on
    if (front && front.corners.length > 2) kind = 'gable';
    endOf.set(f, {apex, ridgeWay, kind, front, behind: level[0], sides});
  });
  if (fronted) {
    const ends = [...endOf.values()];
    if (fronted.fronts.some(front => !ends.some(end => end.front === front))) return null;
    // a turned front marked as a sloping end is an end no more: the ridge goes back to its usual way
    if (ends.some(end => end.front && end.kind === 'hip')) return null;
  }
  const upright = (f: number): boolean => {
    const kind = endOf.get(f)?.kind;
    return kind === 'gable' || kind === 'halfHip';
  };
  // where an end moves its apex (along the ridge), and what stands in for the apex in the faces beside it
  const movedTop = new Map<number, Point>();
  const standIns = new Map<string, Point[]>();
  const walls: RoofPoint[][] = [];
  const rakes: RoofRim[] = [];
  const planes: RoofPlane[] = [];
  const eaves: RoofRim[] = [];
  const ridges: [RoofPoint, RoofPoint][] = [];
  const valleys: [RoofPoint, RoofPoint][] = [];
  /** The faces beside an end see its apex as these points, from the outline vertex they share with the end. */
  const standIn = (face: number, apex: number, points: Point[]): void => {
    standIns.set(`${face} ${apex}`, points);
  };
  /** A turned front with steps in it: its gable stands on several walls, not on its one line. */
  const steppedFront = (end: End): Front | null =>
    end.front && end.front.corners.length > 2 ? end.front : null;
  /**
   * The upright walls of a gable over a front with steps: each of its walls up to the slopes over it, which rise from the
   * wing's two side walls, bent where the ridge (or a broken roof's break) passes over it.
   */
  const steppedWalls = (front: Front, sideWalls: [WallAt, WallAt]): RoofPoint[][] => {
    const timeAt = (point: Point): number =>
      Math.max(0, Math.min(timeFrom(sideWalls[0], point), timeFrom(sideWalls[1], point)));
    const pieces: RoofPoint[][] = [];
    for (let i = 0; i + 1 < front.corners.length; i++) {
      const start = front.corners[i];
      const stop = front.corners[i + 1];
      const startTimes = sideWalls.map(wall => timeFrom(wall, start));
      const stopTimes = sideWalls.map(wall => timeFrom(wall, stop));
      const bends: number[] = [];
      const bendWhere = (first: number, last: number): void => {
        if (first * last < 0) bends.push(first / (first - last));
      };
      bendWhere(startTimes[0] - startTimes[1], stopTimes[0] - stopTimes[1]);
      if (broken) for (const j of [0, 1]) bendWhere(startTimes[j] - breakTime, stopTimes[j] - breakTime);
      bends.sort((first, second) => second - first);
      const tops = [stop, ...bends.map(share => between(start, stop, share)), start];
      if (tops.every(point => timeAt(point) < 0.01)) continue;
      pieces.push([
        [start[0], start[1], top],
        [stop[0], stop[1], top],
        ...tops.map(point => lift(point, timeAt(point))),
      ]);
    }
    return pieces;
  };
  for (const [f, end] of endOf) {
    if (end.kind === 'hip') continue;
    const wall = faces[f].wall!;
    const [a, b] = wallEnds(wall);
    const out = outOf(wall);
    const apexTime = time(end.apex);
    const ridgeHeight = heightAt(apexTime);
    const cornerA = corners[wall.ring][wall.index];
    const cornerB = corners[wall.ring][(wall.index + 1) % rings[wall.ring].length];
    const sideFor = (corner: Point): {vertex: number; face: number} =>
      end.sides.find(side => distance(at(side.vertex), corner) < 1e-3) ?? end.sides[0];
    const sideA = sideFor(a);
    const sideB = sideFor(b);
    if (end.kind === 'gable') {
      const stepped = steppedFront(end);
      if (stepped) walls.push(...steppedWalls(stepped, [faces[sideA.face].wall!, faces[sideB.face].wall!]));
      const onWall = meetWall(at(end.apex), end.ridgeWay, a, out, 0);
      const beyond = meetWall(at(end.apex), end.ridgeWay, a, out, overhang);
      movedTop.set(end.apex, beyond);
      const apexPoint: RoofPoint = [beyond[0], beyond[1], ridgeHeight];
      if (apexTime > breakTime) {
        // a broken roof's gable: five corners, the walls' top bending where the slopes do
        const share = breakTime / apexTime;
        const breakA = between(a, onWall, share);
        const breakB = between(b, onWall, share);
        const breakHeight = heightAt(breakTime);
        if (!steppedFront(end))
          walls.push([
            [a[0], a[1], top],
            [b[0], b[1], top],
            [breakB[0], breakB[1], breakHeight],
            [onWall[0], onWall[1], ridgeHeight],
            [breakA[0], breakA[1], breakHeight],
          ]);
        const rakeShare = (breakTime + overhang) / (apexTime + overhang);
        const rakeA = between(cornerA, beyond, rakeShare);
        const rakeB = between(cornerB, beyond, rakeShare);
        const rakeAPoint: RoofPoint = [rakeA[0], rakeA[1], breakHeight];
        const rakeBPoint: RoofPoint = [rakeB[0], rakeB[1], breakHeight];
        rakes.push({a: [cornerA[0], cornerA[1], eaveHeight], b: rakeAPoint, out});
        rakes.push({a: rakeAPoint, b: apexPoint, out});
        rakes.push({a: apexPoint, b: rakeBPoint, out});
        rakes.push({a: rakeBPoint, b: [cornerB[0], cornerB[1], eaveHeight], out});
        continue;
      }
      if (!steppedFront(end))
        walls.push([
          [a[0], a[1], top],
          [b[0], b[1], top],
          [onWall[0], onWall[1], ridgeHeight],
        ]);
      rakes.push({a: [cornerA[0], cornerA[1], eaveHeight], b: apexPoint, out});
      rakes.push({a: apexPoint, b: [cornerB[0], cornerB[1], eaveHeight], out});
      continue;
    }
    if (end.kind === 'halfHip') {
      // the gable up to `gableTime` on the slopes beside it, then a small hip: the end's own slope raised to start there
      const gableTime = apexTime * HALF_HIP_GABLE;
      const raise = gableTime * gentle;
      const ridgeEnd = meetWall(at(end.apex), end.ridgeWay, a, out, -(apexTime - gableTime));
      movedTop.set(end.apex, ridgeEnd);
      // where the slopes beside the end meet the small hip: on the wall, and out over the eaves
      const way = unit(minus(b, a));
      const back: Point = [-way[0], -way[1]];
      const sideWallA = faces[sideA.face].wall!;
      const sideWallB = faces[sideB.face].wall!;
      const wallA = meetWall(a, way, a, outOf(sideWallA), -gableTime);
      const wallB = meetWall(b, back, b, outOf(sideWallB), -gableTime);
      const eaveTime = Math.max(gableTime - overhang, 0);
      const overA = meetWall(cornerA, way, a, outOf(sideWallA), -eaveTime);
      const overB = meetWall(cornerB, back, b, outOf(sideWallB), -eaveTime);
      walls.push([
        [a[0], a[1], top],
        [b[0], b[1], top],
        [wallB[0], wallB[1], top + raise],
        [wallA[0], wallA[1], top + raise],
      ]);
      const overAPoint = lift(overA, eaveTime);
      const overBPoint = lift(overB, eaveTime);
      const ridgePoint = lift(ridgeEnd, apexTime);
      planes.push({
        points: [overAPoint, overBPoint, ridgePoint],
        holes: [],
        along: way,
        up: [-out[0], -out[1]],
        slope: gentle,
      });
      rakes.push({a: [cornerA[0], cornerA[1], eaveHeight], b: overAPoint, out});
      rakes.push({a: overBPoint, b: [cornerB[0], cornerB[1], eaveHeight], out});
      rakes.push({a: overAPoint, b: overBPoint, out});
      ridges.push([overAPoint, ridgePoint], [overBPoint, ridgePoint]);
      standIn(sideA.face, end.apex, [overA, ridgeEnd]);
      standIn(sideB.face, end.apex, [overB, ridgeEnd]);
      continue;
    }
    // a Dutch gable: the end slopes up to `hipTime`, then a small upright gable the ridge runs on to
    const hipTime = apexTime * DUTCH_HIP;
    const ridgeEnd = meetWall(at(end.apex), end.ridgeWay, a, out, -hipTime);
    movedTop.set(end.apex, ridgeEnd);
    const share = (hipTime + overhang) / (apexTime + overhang);
    const hipA = between(cornerA, at(end.apex), share);
    const hipB = between(cornerB, at(end.apex), share);
    const hipAPoint = lift(hipA, hipTime);
    const hipBPoint = lift(hipB, hipTime);
    const ridgePoint = lift(ridgeEnd, apexTime);
    walls.push([hipAPoint, hipBPoint, ridgePoint]);
    rakes.push({a: hipAPoint, b: ridgePoint, out});
    rakes.push({a: ridgePoint, b: hipBPoint, out});
    ridges.push(
      [[cornerA[0], cornerA[1], eaveHeight], hipAPoint],
      [[cornerB[0], cornerB[1], eaveHeight], hipBPoint],
    );
    standIn(f, end.apex, [hipA, hipB]);
    standIn(sideA.face, end.apex, [hipA, ridgeEnd]);
    standIn(sideB.face, end.apex, [hipB, ridgeEnd]);
  }
  if (fronted && !ridgesReachFronts()) return null;
  /**
   * Whether every ridge still runs from its one end to the other, and nothing but a turned front's own ridge passes its
   * innermost wall: a slope that reaches the front first would be cut off there in the air.
   */
  function ridgesReachFronts(): boolean {
    const placed = (k: number): Point => movedTop.get(k) ?? at(k);
    for (const end of endOf.values()) {
      if (dot(end.ridgeWay, minus(placed(end.apex), placed(end.behind))) < 0.05) return false;
      if (!end.front) continue;
      const wall: WallAt = {ring: 0, index: end.front.wall};
      const innermost = Math.max(...end.front.corners.map(corner => timeFrom(wall, corner)));
      for (let k = 0; k < count; k++) {
        if (onOutline(k) || k === end.apex) continue;
        const endsThere = [...endOf.values()].some(other => other.apex === k && movedTop.has(k));
        if (!endsThere && timeFrom(wall, at(k)) < innermost) return false;
      }
    }
    return true;
  }
  /**
   * A face's outline in plan: its outline vertices at the eaves' corners, the others where they are (or where an end moved
   * them); an apex an end stands points in for, those points, the one nearest to the outline vertex next to it first.
   */
  const outlineOf = (f: number): Point[] => {
    const vertices = faces[f].vertices;
    const points: Point[] = [];
    vertices.forEach((k, i) => {
      if (onOutline(k) && cornerOf.has(k)) {
        points.push(cornerAt(k));
        return;
      }
      const stand = standIns.get(`${f} ${k}`);
      if (!stand) {
        points.push(movedTop.get(k) ?? at(k));
        return;
      }
      const before = vertices[(i - 1 + vertices.length) % vertices.length];
      const nearFirst = onOutline(before) && distance(at(before), stand[0]) <= distance(at(before), stand[1]);
      const after = vertices[(i + 1) % vertices.length];
      const nearLast = onOutline(after) && distance(at(after), stand[0]) <= distance(at(after), stand[1]);
      points.push(...(nearFirst || !nearLast ? stand : stand.slice().reverse()));
    });
    return points;
  };
  // the planes: each face's (a broken roof's cut at the break, below steep and above gentle) and its eave
  faces.forEach((face, f) => {
    if (upright(f)) return;
    const wall = face.wall!;
    const [a, b] = wallEnds(wall);
    const out = outOf(wall);
    const along = unit(minus(b, a));
    const up: Point = [-out[0], -out[1]];
    const points = outlineOf(f).map(point => ({at: point, time: timeFrom(wall, point)}));
    const highest = Math.max(...points.map(point => point.time));
    if (highest > breakTime + 1e-4) {
      const lower = cutFace(points, breakTime, true);
      const higher = cutFace(points, breakTime, false);
      for (const [part, slope] of [
        [lower.points, steep],
        [higher.points, gentle],
      ] as const) {
        if (part.length >= 3)
          planes.push({points: part.map(point => lift(point.at, point.time)), holes: [], along, up, slope});
      }
      if (lower.cut.length === 2) ridges.push([lift(lower.cut[0], breakTime), lift(lower.cut[1], breakTime)]);
    } else {
      planes.push({
        points: points.map(point => lift(point.at, point.time)),
        holes: [],
        along,
        up,
        slope: steep,
      });
    }
    const cornerA = corners[wall.ring][wall.index];
    const cornerB = corners[wall.ring][(wall.index + 1) % rings[wall.ring].length];
    eaves.push({a: [cornerA[0], cornerA[1], eaveHeight], b: [cornerB[0], cornerB[1], eaveHeight], out});
  });
  /** A fold from one point to another of a face (by the face's wall's times), bent at a broken roof's break. */
  const fold = (list: [RoofPoint, RoofPoint][], wall: WallAt, from: Point, to: Point): void => {
    const fromTime = timeFrom(wall, from);
    const toTime = timeFrom(wall, to);
    if ((fromTime - breakTime) * (toTime - breakTime) < 0) {
      const middle = between(from, to, (breakTime - fromTime) / (toTime - fromTime));
      list.push([lift(from, fromTime), lift(middle, breakTime)], [lift(middle, breakTime), lift(to, toTime)]);
      return;
    }
    list.push([lift(from, fromTime), lift(to, toTime)]);
  };
  // the folds between two faces, each seen once from a face beside it: up (a ridge or a hip) when stepping off it into that
  // face goes down towards the face's own wall, else down (a valley)
  const seen = new Set<string>();
  // two walls on one line, facing one way (a wall a wing breaks in two): their slopes are one plane, with no fold between
  const oneLine = (first: WallAt, second: WallAt): boolean => {
    const outFirst = outOf(first);
    const outSecond = outOf(second);
    if (dot(outFirst, outSecond) < 0.999) return false;
    const [start] = wallEnds(first);
    const [other] = wallEnds(second);
    return Math.abs(dot(minus(other, start), outFirst)) < 0.02;
  };
  const position = (k: number): Point =>
    onOutline(k) && cornerOf.has(k) ? cornerAt(k) : (movedTop.get(k) ?? at(k));
  faces.forEach((face, f) => {
    if (upright(f)) return;
    const points = face.vertices.map(at);
    const turn = signedArea(points) > 0 ? 1 : -1;
    const wall = face.wall!;
    const out = outOf(wall);
    face.vertices.forEach((k, i) => {
      const next = face.vertices[(i + 1) % face.vertices.length];
      if (onOutline(k) && onOutline(next)) return;
      const key = k < next ? `${k},${next}` : `${next},${k}`;
      if (seen.has(key)) return;
      seen.add(key);
      const other = faces.findIndex(
        (candidate, c) => c !== f && candidate.vertices.includes(k) && candidate.vertices.includes(next),
      );
      // a fold of an upright end's slopes is its rake, and a Dutch gable's or a half-hip's hips are drawn with the end
      if (other >= 0 && upright(other)) return;
      const endKind = endOf.get(f)?.kind ?? (other >= 0 ? endOf.get(other)?.kind : undefined);
      const touchesEnd = endOf.has(f) || (other >= 0 && endOf.has(other));
      if (touchesEnd && endKind === 'dutch' && (onOutline(k) || onOutline(next))) return;
      if (other >= 0 && oneLine(wall, faces[other].wall!)) return; // every face has its wall
      const [dx, dy] = unit(minus(at(next), at(k)));
      const intoFace: Point = [-dy * turn, dx * turn];
      fold(dot(intoFace, out) > 0 ? ridges : valleys, wall, position(k), position(next));
    });
  });
  const edges: RoofEdge[] = [];
  faces.forEach((face, f) => {
    const [a, b] = wallEnds(face.wall!);
    const end = endOf.get(f);
    const role: RoofEdge['role'] =
      end?.kind === 'gable'
        ? 'gable'
        : end?.kind === 'halfHip'
          ? 'halfHip'
          : end?.kind === 'dutch'
            ? 'dutch'
            : 'eave';
    edges.push({a, b, role, canGable: !!end, ...(end?.front ? {turned: true} : {})});
  });
  return {planes, walls, copings: [], eaves, rakes, ridges, valleys, edges, outline: corners};
}
