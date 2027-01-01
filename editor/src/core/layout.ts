// Placement rules for furniture and lights: snapping to walls, overlap checks. No three.js.
import {t} from '../i18n/i18n.ts';
import pc from 'polygon-clipping';
import {
  WALL,
  area,
  buildPlan2d,
  labelPoint,
  openingCoords,
  openingOut,
  pointIn,
  centroid,
  poly,
} from './geometry.ts';
import {isWallAcross, joinedAcrossBorders, spaceRings} from './open-plan.ts';
import {roomWalls, roomAt, uniqueName, swingOf, zoneParts} from './plan.ts';
import {isGarageDoor} from './garage-door.ts';
import {byId, isStairs, zOf, lArms, nameOf, outdoorModels} from './catalog.ts';
import {isRun, runGeo} from './runs.ts';
import {giveSeenBack} from './seen-lamps.ts';
import {partBoxes} from './part-bounds.ts';
import {hasClosedSteps, stairSlices, stairSteps} from './stairs.ts';
import {dwellingOf, shownStorey} from './storeys.ts';
import type {StairStep} from './stairs.ts';
import type {
  CatalogEntry,
  ClipPolygon,
  FootRect,
  FurnitureItem,
  ItemOutline,
  LightSnap,
  MultiPolygon,
  Outline,
  PlacedOpening,
  Plan,
  PlanLight,
  Point,
  Room,
  RoomEdge,
  Segment,
  Vector,
  WallSnap,
  WallStrip,
  ZoneParts,
} from './types.ts';

export const GRID_METRIC = 0.05;
// An item's catalog entry (catalog.ts byId).
const entryOf = (f: FurnitureItem): CatalogEntry | undefined => byId(f.model);
// The step things snap to while drawing: metric 5 cm, imperial 1 inch — units.ts sets it from the setting.
let gridStep = GRID_METRIC;
export function setGridStep(next: number): void {
  gridStep = next;
}
export const snapToGrid = (v: number): number => Math.round(v / gridStep) * gridStep;
const grid = snapToGrid;

// ---------- furniture ----------
// An item's axes on the plan: ax runs along its width, fz is where its front faces (0° is south).
export const axes = (f: FurnitureItem): [Vector, Vector] => {
  const t = ((f.rot || 0) * Math.PI) / 180; // a file may lack the rotation: facing south
  return [
    [Math.cos(t), Math.sin(t)],
    [Math.sin(t), -Math.cos(t)],
  ];
};
export function corners(f: FurnitureItem, shrink = 0): Outline {
  const [ax, fz] = axes(f);
  const w = f.w / 2 - shrink;
  const d = f.d / 2 - shrink;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]): Point => [f.x + ax[0] * w * i + fz[0] * d * j, f.y + ax[1] * w * i + fz[1] * d * j]);
}
// The footprint on the plan is rectangles in the item's axes [x0,x1,z0,z1] (z points to the front): an L-shaped item has two, an arm along the back
// and one along the left side (mirrored: the right); the recess in front of a corner sofa is free, so a coffee table fits there.
export function footLocal(f: FurnitureItem): FootRect[] {
  const L = lArms(f);
  const W = f.w / 2;
  const D = f.d / 2;
  if (!L) return [[-W, W, -D, D]];
  const s = f.mx ? -1 : 1;
  const {back, side, u} = L;
  const R = (x0: number, x1: number, z0: number, z1: number): FootRect =>
    s > 0 ? [x0, x1, z0, z1] : [-x1, -x0, z0, z1];
  return [
    R(-W, W, -D, -D + back),
    R(-W, -W + side, -D + back, D),
    ...(u ? [R(W - side, W, -D + back, D)] : []),
  ];
} // u: U-shaped
// A point in the item's axes (x along its width, z towards its front) on the plan.
const W2 = (f: FurnitureItem, [ax, fz]: [Vector, Vector], x: number, z: number): Point => [
  f.x + ax[0] * x + fz[0] * z,
  f.y + ax[1] * x + fz[1] * z,
];
export function footRects(f: FurnitureItem, shrink = 0): Outline[] {
  const A = axes(f);
  return footLocal(f).map(([x0, x1, z0, z1]) =>
    [
      [x0 + shrink, z0 + shrink],
      [x1 - shrink, z0 + shrink],
      [x1 - shrink, z1 - shrink],
      [x0 + shrink, z1 - shrink],
    ].map(([x, z]) => W2(f, A, x, z)),
  );
}
// the polygon to draw and the front sides (for an L-shaped item, the inner corner)
// round on the plan (plant, vase, round table, round and oval rug): a circle or ellipse from width and depth, with no front
export const isRound = (f: FurnitureItem): boolean => {
  const c = entryOf(f);
  const r = c?.round;
  if (!Array.isArray(r)) return r === true;
  // round in some variants: the item's own, or the model's first one
  const variant = f.v || c?.vars?.[0][0];
  return variant !== undefined && r.includes(variant);
};
export function outline(f: FurnitureItem): ItemOutline {
  if (isRound(f)) {
    const [ax, fz] = axes(f);
    return {
      pts: Array.from({length: 32}, (_, i): Point => {
        const t = (i / 32) * Math.PI * 2;
        const x = (Math.cos(t) * f.w) / 2;
        const z = (Math.sin(t) * f.d) / 2;
        return [f.x + ax[0] * x + fz[0] * z, f.y + ax[1] * x + fz[1] * z];
      }),
      front: [],
    };
  }
  const L = lArms(f);
  if (!L) {
    const c = corners(f);
    return {pts: c, front: [c[2], c[3]]};
  }
  const A = axes(f);
  const W = f.w / 2;
  const D = f.d / 2;
  const s = f.mx ? -1 : 1;
  const {back, side, u} = L;
  if (u) {
    const q = [
      [-W, -D],
      [W, -D],
      [W, D],
      [W - side, D],
      [W - side, -D + back],
      [-W + side, -D + back],
      [-W + side, D],
      [-W, D],
    ].map(([x, z]) => W2(f, A, x, z));
    return {pts: q, front: [q[3], q[4], q[5], q[6]]};
  }
  const q = [
    [-W, -D],
    [W, -D],
    [W, -D + back],
    [-W + side, -D + back],
    [-W + side, D],
    [-W, D],
  ].map(([x, z]) => W2(f, A, x * s, z));
  return {pts: q, front: [q[2], q[3], q[4]]};
}
export const inFoot = (f: FurnitureItem, p: Point): boolean => {
  const [x, z] = localXY(f, p);
  return footLocal(f).some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
};
// A plan point in the item's axes: [along its width, towards its front], from its centre.
export function localXY(f: FurnitureItem, p: Point): [number, number] {
  const [ax, fz] = axes(f);
  const dx = p[0] - f.x;
  const dy = p[1] - f.y;
  return [dx * ax[0] + dy * ax[1], dx * fz[0] + dy * fz[1]];
}

// A place along a wall an item may snap to: where (metres from the wall's start), and what it is: the middle of the wall
// ('mid'), a window's middle ('win', with the window's width) or a neighbour's edge (where that edge is).
type SnapPlace = [at: number, kind?: 'mid' | 'win' | number, width?: number];
// Snapping to a wall: the nearest edge, the item stands with its back to it; near a corner, flush with the adjacent wall; near the middle of the wall,
// centered; next to a neighbor on this wall, flush with it or aligned with its edge (kitchen modules in a row, wall cabinets above base ones).
// snap: how close (m); the editor derives it from the zoom (the owner: when zoomed in, could not place an item off-center, it kept pulling into the corner).
// Returns {x,y,rot, wall, mid, edge, win}: wall to highlight the wall, mid is the midline of the wall or window, edge is the neighbor's edge,
// win is the window width if the item is centered on it.
export function snapToWall(plan: Plan, f: FurnitureItem, p: Point, free?: boolean, snap = 0.25): WallSnap {
  if (free) return {x: p[0], y: p[1], rot: f.rot};
  // how far from a wall the pull starts: usually 55 cm behind the back; a chair, table or rug (loose) only when almost touching
  let best: (RoomEdge & {off: number; along: number}) | null = null;
  const reach = entryOf(f)?.loose ? WALL.inner + 0.1 : 0.55;
  for (const e of joinedAcrossBorders(plan, [...roomWalls(plan)])) {
    if (e.l < 0.3) continue;
    const along = (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1];
    const off = (p[0] - e.a[0]) * e.n[0] + (p[1] - e.a[1]) * e.n[1];
    if (along < -0.1 || along > e.l + 0.1 || off < -0.1 || off > f.d / 2 + reach) continue;
    if (!best || off < best.off) best = {...e, off, along};
  }
  if (!best) return {x: grid(p[0]), y: grid(p[1]), rot: f.rot};
  const {a, u, n, l} = best;
  const rot = ((Math.atan2(n[0], -n[1]) * 180) / Math.PI + 360) % 360;
  const hw = f.w / 2 + 0.003;
  const lo = WALL.inner + hw;
  const hi = l - WALL.inner - hw;
  const c = l / 2;
  // how far along (or across) the wall a point is
  const pr = (q: Point, v: Vector): number => (q[0] - a[0]) * v[0] + (q[1] - a[1]) * v[1];
  // neighbors along this wall: their corners projected onto the wall; flush left/right or with edges aligned
  const cand: SnapPlace[] = [[lo], [hi], [c, 'mid']];
  // windows in this wall: centered on the window (curtains, a radiator under the window, a desk by the window)
  for (const o of plan.openings || []) {
    if (o.kind !== 'window') continue;
    const q = openingCoords(plan.rooms, o);
    if (!q) continue;
    const pa = pr(q.a, u);
    const pb = pr(q.b, u);
    if (
      Math.abs(pr(q.a, n)) > 0.35 ||
      Math.abs(pr(q.b, n)) > 0.35 ||
      Math.max(pa, pb) < 0 ||
      Math.min(pa, pb) > l
    )
      continue;
    cand.push([(pa + pb) / 2, 'win', Math.abs(pb - pa)]);
  }
  // a built-in wardrobe, by its rectangles along each wall: a cabinet stands flush against its end
  for (const g of plan.furniture || []) {
    if (g.id === f.id) continue;
    const boxes: Outline[] = isRun(g)
      ? runGeo(plan, g)?.sides.map((side: {box: Outline}) => side.box) || []
      : [corners(g)];
    for (const cs of boxes) {
      const al = cs.map(q => pr(q, u));
      const of = cs.map(q => pr(q, n));
      if (Math.abs(Math.min(...of) - WALL.inner) > 0.03 || Math.max(...al) < 0 || Math.min(...al) > l)
        continue;
      const g0 = Math.min(...al);
      const g1 = Math.max(...al);
      cand.push([g0 - hw, g0], [g1 + hw, g1], [g0 + hw, g0], [g1 - hw, g1]);
    }
  }
  let s = hi < lo ? c : Math.max(lo, Math.min(hi, best.along));
  let hit: SnapPlace | null = null;
  // the nearest within snap; a window within snap wins over everything (the middle of the wall is often almost at the window)
  const dist = (k: SnapPlace): number => Math.abs(s - k[0]) + (k[1] === 'win' ? 0 : 1);
  if (hi >= lo) {
    for (const k of cand)
      if (
        k[0] >= lo - 1e-6 &&
        k[0] <= hi + 1e-6 &&
        Math.abs(s - k[0]) < snap &&
        (!hit || dist(k) < dist(hit))
      )
        hit = k;
    s = hit ? hit[0] : grid(s);
  }
  const back = WALL.inner + f.d / 2 + 0.003;
  const k = f.d + WALL.inner + 0.3;
  // a guide line across the wall at t along it
  const ln = (t: number): Segment => {
    const m: Point = [a[0] + u[0] * t, a[1] + u[1] * t];
    return [m, [m[0] + n[0] * k, m[1] + n[1] * k]];
  };
  return {
    x: +(a[0] + u[0] * s + n[0] * back).toFixed(4),
    y: +(a[1] + u[1] * s + n[1] * back).toFixed(4),
    rot,
    wall: [a, best.b],
    mid: hit?.[1] === 'mid' ? ln(c) : hit?.[1] === 'win' ? ln(hit[0]) : null,
    edge: typeof hit?.[1] === 'number' ? ln(hit[1]) : null,
    win: hit?.[1] === 'win' ? hit[2] : null,
  };
}
/** Whether two four-cornered outlines overlap (touching is not overlapping). */
export function overlap(A: Outline, B: Outline): boolean {
  for (const P of [A, B])
    for (let i = 0; i < 4; i++) {
      const a = P[i];
      const b = P[(i + 1) % 4];
      const n = [-(b[1] - a[1]), b[0] - a[0]];
      const pa = A.map(v => v[0] * n[0] + v[1] * n[1]);
      const pb = B.map(v => v[0] * n[0] + v[1] * n[1]);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  return true;
}
// Map of item id → reason: goes into a wall, blocks a door, overlaps another item.
// Height counts too: a wall-hung item (wall cabinets, TV, range hood) overlaps only if it also intrudes on another item in height:
// a TV above a TV stand is fine, but a wall cabinet below the top of the fridge conflicts.
// The item's bottom and top above the floor.
const zr = (f: FurnitureItem): [number, number] => {
  const z = zOf(f);
  return [z, z + f.h];
};
// One item is wholly above the other.
const above = (f: FurnitureItem, g: FurnitureItem): boolean => {
  const [a0, a1] = zr(f);
  const [b0, b1] = zr(g);
  return a1 <= b0 + 0.005 || b1 <= a0 + 0.005;
};
// Tucked under a table: a chair, desk chair or mobile pedestal (under) under a table (table) does not overlap if the part going under
// the tabletop is lower than it (for a chair, the seat; the backrest stays outside). A catalog model says so in the catalog; an item
// from parts says so itself (parts.under, parts.table — the same true or height in meters). true: all of it, up to its top (a
// radiator hung under the window goes under the top of a table standing at it, a tall one does not). The AI build's audit counts
// things standing in each other by this same rule.
// A thing whose lower part goes under a table (a chair: its seat) is tucked only as far as a real one goes: its back part
// (BACK_SHARE of its depth, a chair's backrest) stays out from under the top, and under a round table (its pedestal in the
// middle) it stops short of the middle (PEDESTAL_SHARE of the radius). The rule used to let any depth: the owner's AI build
// had a chair pushed 41 cm under a round table, its seat in the pedestal, "the model goes through the texture". Chairs seated
// round a table (12 cm under) and a desk chair pushed in under a desk stay tucked.
const BACK_SHARE = 0.15;
const PEDESTAL_SHARE = 0.45;
// A table from parts is round when its top, its highest part, is a cylinder (the catalog's own say so: isRound).
const roundTop = (f: FurnitureItem): boolean => {
  if (isRound(f)) return true;
  const parts = f.parts?.parts || [];
  // a repeated part (a row of slats) has no place of its own
  const heightOf = (part: (typeof parts)[number]): number => ('at' in part ? (part.at?.[1] ?? 0) : 0);
  const top = parts.reduce<(typeof parts)[number] | null>(
    (high, part) => (!high || heightOf(part) > heightOf(high) ? part : high),
    null,
  );
  return top?.kind === 'cyl';
};
// Whether outline A shares any floor with the ellipse the table's width and depth make (1 cm in), scaled by `share`.
function inEllipse(A: Outline, table: FurnitureItem, share = 1): boolean {
  const [ax, fz] = axes(table);
  const rx = (table.w / 2 - 0.01) * share;
  const rz = (table.d / 2 - 0.01) * share;
  // the outline in the ellipse's own units: the ellipse is the unit circle there
  const P = A.map(([x, y]): Point => {
    const dx = x - table.x;
    const dy = y - table.y;
    return [(dx * ax[0] + dy * ax[1]) / rx, (dx * fz[0] + dy * fz[1]) / rz];
  });
  if (pointIn([0, 0], P)) return true;
  return P.some((a, i) => {
    const b = P[(i + 1) % P.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const k = Math.max(0, Math.min(1, -(a[0] * ex + a[1] * ey) / (ex * ex + ey * ey || 1)));
    return Math.hypot(a[0] + ex * k, a[1] + ey * k) < 1;
  });
}
// The thing going under a table goes no deeper than a real one (BACK_SHARE, PEDESTAL_SHARE above).
function notTooDeep(under: FurnitureItem, table: FurnitureItem): boolean {
  const feet = footLocal(under);
  if (feet.length !== 1) return true;
  const [x0, x1, z0, z1] = feet[0];
  const backTo = z0 + (z1 - z0) * BACK_SHARE; // its back is at z0
  const A = axes(under);
  const back: Outline = (
    [
      [x0 + 0.01, z0 + 0.01],
      [x1 - 0.01, z0 + 0.01],
      [x1 - 0.01, backTo],
      [x0 + 0.01, backTo],
    ] as Point[]
  ).map(([x, z]) => W2(under, A, x, z));
  if (!roundTop(table)) return !footRects(table, 0.01).some(rect => overlap(back, rect));
  return (
    !inEllipse(back, table) && !footRects(under, 0.01).some(foot => inEllipse(foot, table, PEDESTAL_SHARE))
  );
}
// A seat drawn from parts goes under a table only when none of its parts at the top's height stands over the top. The height
// it says it goes under to (parts.under) is a guess from what it is called (an armchair's arms at 76 % of its height): the
// owner's AI build drew a tub chair's arms up to 99 % of it, 13 cm past the underside of a round table's top, and the rule let
// two of them be tucked through the top ("why does furniture go through the texture?"; 12 seats in 7 of 28 saved builds).
// A part counts at the top's height as the height test above does: reaching within TOP_GAP of the top.
const TOP_GAP = 0.03;
function partsClearOfTop(seat: FurnitureItem, table: FurnitureItem, topHeight: number): boolean {
  const axesOfSeat = axes(seat);
  const round = roundTop(table);
  const tableRects = round ? [] : footRects(table, 0.01);
  return partBoxes(seat).every(box => {
    if (box.y1 <= topHeight - TOP_GAP) return true;
    const outline: Outline = (
      [
        [box.x0 + 0.01, box.z0 + 0.01],
        [box.x1 - 0.01, box.z0 + 0.01],
        [box.x1 - 0.01, box.z1 - 0.01],
        [box.x0 + 0.01, box.z1 - 0.01],
      ] as Point[]
    ).map(([x, z]) => W2(seat, axesOfSeat, x, z));
    return round ? !inEllipse(outline, table) : !tableRects.some(rect => overlap(outline, rect));
  });
}
// Truthy when one of the two tucks under the other (the value is the last test made, as before: false, undefined or true).
// A thing that goes under up to a height (a chair's seat) goes under no deeper than a real one (notTooDeep), and none of its
// drawn parts at the top's height over the top (partsClearOfTop); one that goes under entirely (true: a radiator, a mobile pedestal) at any depth.
export const tuck = (f: FurnitureItem, g: FurnitureItem): boolean | number | undefined => {
  // what it says of itself: under (true or a height), table (true or the top's height)
  const U = (x: FurnitureItem): boolean | number | undefined => entryOf(x)?.under ?? x.parts?.under;
  const T = (x: FurnitureItem): boolean | number | undefined => entryOf(x)?.table ?? x.parts?.table;
  // how high the part that goes under reaches, and how high the top is
  const u = (x: FurnitureItem): number => {
    const under = U(x);
    return under === true ? zOf(x) + x.h : under || 0;
  };
  const t = (x: FurnitureItem): number => {
    const table = T(x);
    return table === true ? x.h : table || 0;
  };
  const deep = (x: FurnitureItem, table: FurnitureItem): boolean =>
    U(x) === true || (notTooDeep(x, table) && partsClearOfTop(x, table, t(table)));
  return (
    (U(f) && T(g) && u(f) <= t(g) - 0.03 && deep(f, g)) || (U(g) && T(f) && u(g) <= t(f) - 0.03 && deep(g, f))
  );
}; // table as a number: the tabletop height (a dressing table has a mirror above it)
/** Whether one of the two belongs inside the other (the catalog's `within`): a shower set in its shower or over a bath. */
const belongsInside = (f: FurnitureItem, g: FurnitureItem): boolean =>
  !!entryOf(f)?.within?.includes(g.model || '') || !!entryOf(g)?.within?.includes(f.model || '');
/** How far two things may reach into each other and still only touch, metres. */
const TOUCHING = 0.005;
/** An item's outlines on the plan, 1 cm in: its rectangles, or a built-in run's along each wall. */
const outlinesOf = (plan: Pick<Plan, 'rooms'>, f: FurnitureItem): Outline[] =>
  isRun(f) ? runGeo(plan, f)?.sides.map((side: {quad: Outline}) => side.quad) || [] : footRects(f, 0.01);
/**
 * Whether a thing stands in one of a staircase's steps. Under the steps there is room, and over them too: a vacuum's dock or
 * a cabinet as low as the steps over it fits, a picture may hang along the way up. The staircase used to count as one box
 * from the floor to its top, and anything under it was marked (a user's report of 2026-12-23).
 */
function standsInSteps(steps: StairStep[], thing: FurnitureItem, outlines: Outline[]): boolean {
  const [bottom, top] = zr(thing);
  return steps.some(
    step =>
      top > step.under + TOUCHING &&
      bottom < step.top - TOUCHING &&
      outlines.some(shape => overlap(shape, step.ring)),
  );
}
/** A thing no higher than this lies flat (a mat): a closed staircase stands on it, no room is left for it. */
export const FLAT_THING = 0.03;
/**
 * The steps of a closed staircase that a thing stands under, by their order in stairSlices: the 3D leaves room under these
 * instead of closing them down to the floor, or the thing would be inside them, unseen.
 */
export function stepsOverThings(plan: Pick<Plan, 'rooms' | 'furniture'>, stairs: FurnitureItem): number[] {
  if (!hasClosedSteps(stairs)) return [];
  const steps = stairSteps(stairs);
  const open = new Set<number>();
  for (const thing of plan.furniture) {
    if (isStairs(thing) || entryOf(thing)?.soft) continue;
    const [bottom, top] = zr(thing);
    if (top <= FLAT_THING) continue;
    const outlines = outlinesOf(plan, thing);
    steps.forEach((step, i) => {
      const isUnder = top <= step.under + TOUCHING && bottom < step.under;
      if (isUnder && outlines.some(shape => overlap(shape, step.ring))) open.add(i);
    });
  }
  return [...open].sort((a, b) => a - b);
}
// Items stacked above each other (wall cabinets above base cabinets, a TV above a TV stand, a range hood above a cooktop, a microwave on
// the countertop, a dock under the stairs): they overlap f on the plan but not in height. Bottom to top, including f; the item panel lets you switch to any of them.
export function stackOf(plan: Plan, f: FurnitureItem): FurnitureItem[] {
  const soft = (g: FurnitureItem): boolean => !!entryOf(g)?.soft;
  if (soft(f)) return [f];
  const A = outlinesOf(plan, f);
  const isClear = (g: FurnitureItem, B: Outline[]): boolean => {
    if (isStairs(f) === isStairs(g)) return above(f, g);
    return isStairs(f) ? !standsInSteps(stairSteps(f), g, B) : !standsInSteps(stairSteps(g), f, A);
  };
  return [
    f,
    ...plan.furniture.filter(g => {
      if (g === f || soft(g)) return false;
      const B = outlinesOf(plan, g);
      return B.some(b => A.some(a => overlap(a, b))) && isClear(g, B);
    }),
  ].sort((a, b) => zOf(a) - zOf(b));
}
// The door zone: on the side the leaf opens to, as deep as the door width (the leaf sweeps it); on the other side and for an opening
// without a door, 30 cm. Something hung above the top of the door (an air conditioner over the door) does not block it.
/** A door's zone (doorZones): the whole of it, and its two halves, the side its leaf swings to and the other, each with a
 * point a little into the room on that side. */
interface DoorZone {
  /** The door's id in the plan. */
  id: string;
  top: number;
  poly: Outline;
  sides: {poly: Outline; probe: Point}[];
  /** The door's line as a thin box: what is right over the door. */
  line: Outline;
}
/** How far either side of a door's line its thin box goes, m. */
const DOOR_LINE_HALF = 0.02;
/** How far into the room on each side of a door its probe point goes, m: past the door's line, in the room beyond it. */
const DOOR_SIDE_PROBE = 0.15;
function doorZones(plan: Plan): DoorZone[] {
  return plan.openings
    .map(o => openingCoords(plan.rooms, o))
    .filter((o): o is PlacedOpening => !!o && o.kind === 'door')
    .map(o => {
      const l = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) || 1;
      const n = openingOut(plan.rooms, o); // n points out of the opening's room
      // a garage door lifts up out of the way (D-148): only its doorway is kept clear, as an opening's
      const leaf = !(o.leaf === false || (o.swing == null && l > 1.15) || isGarageDoor(o));
      const inn = swingOf(o).out ? n : [-n[0], -n[1]];
      const f = leaf ? Math.min(l, 1) + 0.05 : 0.3;
      const b = 0.3;
      const poly: Outline = [
        [o.a[0] + inn[0] * f, o.a[1] + inn[1] * f],
        [o.b[0] + inn[0] * f, o.b[1] + inn[1] * f],
        [o.b[0] - inn[0] * b, o.b[1] - inn[1] * b],
        [o.a[0] - inn[0] * b, o.a[1] - inn[1] * b],
      ];
      const mid: Point = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
      const side = (by: number): {poly: Outline; probe: Point} => ({
        poly: [
          o.a,
          o.b,
          [o.b[0] + inn[0] * by, o.b[1] + inn[1] * by],
          [o.a[0] + inn[0] * by, o.a[1] + inn[1] * by],
        ],
        probe: [
          mid[0] + Math.sign(by) * inn[0] * DOOR_SIDE_PROBE,
          mid[1] + Math.sign(by) * inn[1] * DOOR_SIDE_PROBE,
        ],
      });
      const line = [side(DOOR_LINE_HALF).poly, side(-DOOR_LINE_HALF).poly];
      return {
        id: o.id,
        top: o.top ?? 2.1,
        poly,
        sides: [side(f), side(-b)],
        line: [line[0][3], line[0][2], line[1][2], line[1][3]],
      };
    });
}

/** A room at least this share of which a staircase is over is a cupboard under it. */
const UNDER_STAIRS_SHARE = 0.5;
/** The area of a shape polygon-clipping gave: its outer rings less their holes. */
const clipArea = (shape: MultiPolygon): number =>
  shape.reduce(
    (sum, polygon) =>
      sum + polygon.reduce((part, ring, i) => part + (i ? -1 : 1) * Math.abs(area(ring as Outline)), 0),
    0,
  );
/** Whether a room lies mostly under a staircase: a cupboard under the stairs, whose door opens under the steps. */
function isCupboardUnder(room: Room, f: FurnitureItem): boolean {
  const whole = Math.abs(area(room.polygon));
  if (!whole) return false;
  return clipArea(pc.intersection(poly(room.polygon), poly(outline(f).pts))) >= UNDER_STAIRS_SHARE * whole;
}
/**
 * Whether a staircase blocks a door: lower than the door over the door's zone (stairs.ts stairSlices: its underside). A
 * cupboard's door under the high end of the stairs is a real home's, the foot of the stairs in front of a door is not. A
 * door into a cupboard under these very stairs is as high as the steps over it let it (the 3D cuts the wall, and its trim,
 * there: geometry.ts underStairs), and its side in the cupboard is not looked at: one stoops into it (2026-12-12, a plan's
 * cupboard under the stairs had its door blocked by the steps over it).
 */
function stairsBlock(plan: Plan, f: FurnitureItem, door: DoorZone): boolean {
  const slices = stairSlices(f);
  if (!slices.some(slice => slice.top < door.top - 0.02 && overlap(slice.ring, door.poly))) return false;
  const sides = door.sides.filter(side => {
    const room = roomAt(plan, side.probe);
    return !room || room.solid || !isCupboardUnder(room, f);
  });
  const over = slices.filter(slice => overlap(slice.ring, door.line)).map(slice => slice.top);
  const top = sides.length < door.sides.length ? Math.min(door.top, ...over) : door.top;
  return slices.some(slice => slice.top < top - 0.02 && sides.some(side => overlap(slice.ring, side.poly)));
}

/** The doors an item blocks. A staircase blocks one where it is lower than the door (stairsBlock). */
function blockedDoors(plan: Plan, f: FurnitureItem): DoorZone[] {
  if (entryOf(f)?.soft) return [];
  const rects = outlinesOf(plan, f);
  return doorZones(plan).filter(door =>
    isStairs(f)
      ? stairsBlock(plan, f, door)
      : zOf(f) < door.top - 0.02 && rects.some(rect => overlap(rect, door.poly)),
  );
}
/** The zones of the doors an item blocks (furnitureConflicts' rule): drawn on the plan so the door it blocks is seen. */
export const blockedDoorZones = (plan: Plan, f: FurnitureItem): Outline[] =>
  blockedDoors(plan, f).map(door => door.poly);

export function furnitureConflicts(plan: Plan): Map<string, string> {
  const out = new Map<string, string>();
  for (const [f, problems] of furnitureProblems(plan)) {
    const first = problems.next().value;
    if (first) out.set(f.id, first.text);
  }
  return out;
}
/**
 * All that is wrong with where each thing stands, by its id, named by what it is about: a door or another thing keeps its
 * name when it moves, so the problems of two versions of a plan can be compared.
 */
export function allFurnitureProblems(plan: Plan): Map<string, Set<string>> {
  return new Map(
    furnitureProblems(plan).map(([f, problems]) => [
      f.id,
      new Set([...problems].map(problem => problem.about)),
    ]),
  );
}

/** Whether a thing stands beside the home: a lamp post, a bench or a car outside every room. */
export function isBesideHome(plan: Plan, f: FurnitureItem): boolean {
  return outdoorModels.has(f.model) && !roomAt(plan, [f.x, f.y]);
}

interface FurnitureProblem {
  /** What it is about: 'wall', or the door's or the other thing's id. */
  about: string;
  /** For the user. */
  text: string;
}
/** Each thing with its problems, the gravest first; each is worked out only when asked for. */
function furnitureProblems(plan: Plan): [FurnitureItem, Generator<FurnitureProblem, undefined>][] {
  const F = plan.furniture;
  const C = F.map(f => outlinesOf(plan, f));
  const steps = new Map(F.filter(isStairs).map(f => [f, stairSteps(f)]));
  const ov = (A: Outline[], B: Outline[]): boolean => A.some(a => B.some(b => overlap(a, b)));
  const soft = (f: FurnitureItem): boolean => !!entryOf(f)?.soft;
  // A staircase may span rooms (D-145): it goes over the cupboard under it, and a landing is often a room of its own; it is
  // in a wall only where it leaves the home's rooms.
  const inRooms = (f: FurnitureItem): boolean =>
    outline({...f, w: f.w - 0.04, d: f.d - 0.04}).pts.every(v =>
      plan.rooms.some(room => pointIn(v, room.polygon)),
    );
  const spaces = new Map<Room, Outline[]>();
  const isInSpaceOf = (room: Room): ((point: Point) => boolean) => {
    let rings = spaces.get(room);
    if (!rings) {
      rings = spaceRings(plan, room);
      spaces.set(room, rings);
    }
    const outlines = rings;
    return point => outlines.filter(ring => pointIn(point, ring)).length % 2 === 1;
  };
  // Around a house there is ground: a lamp post or a bench stands there clear of the walls. Upstairs, and round a flat,
  // there is none. The house with its walls is worked out only when such a thing is met.
  const hasGround = (!!plan.yard || dwellingOf(plan) === 'house') && shownStorey(plan).level === 0;
  let house: MultiPolygon | null = null;
  const onGround = (f: FurnitureItem): boolean => {
    if (!hasGround || !isBesideHome(plan, f)) return false;
    house ??= buildPlan2d(plan.rooms, []).footprint;
    return footRects(f, 0.02).every(part => !pc.intersection(house!, poly(part)).length);
  };
  // a built-in wardrobe's shape follows the wall faces, so it never goes into a wall; no shape means there is no room for it
  const inWall = (f: FurnitureItem, i: number): boolean => {
    if (isRun(f)) return !C[i].length;
    if (isStairs(f)) return !inRooms(f);
    const room = roomAt(plan, [f.x, f.y]);
    if (!room) return !onGround(f);
    // with no wall to the next room a thing may stand across the border (open-plan.ts), but not across a wall the two still have
    const parts = footRects(f, 0.02);
    if (parts.flat().every(point => pointIn(point, room.polygon))) return false;
    return !parts.flat().every(isInSpaceOf(room)) || parts.some(part => isWallAcross(plan, room, part));
  };
  // one of the two in the other: a staircase by its steps, any other thing by its box
  const meet = (i: number, k: number): boolean => {
    const [f, g] = [F[i], F[k]];
    const [ofF, ofG] = [steps.get(f), steps.get(g)];
    if (ofF && !ofG) return standsInSteps(ofF, g, C[k]);
    if (ofG && !ofF) return standsInSteps(ofG, f, C[i]);
    return !above(f, g) && ov(C[i], C[k]);
  };
  function* problemsOf(f: FurnitureItem, i: number): Generator<FurnitureProblem, undefined> {
    if (inWall(f, i)) yield {about: 'wall', text: t('goes into a wall')};
    if (soft(f)) return; // curtains hang in front of furniture and in front of a balcony door
    for (const door of blockedDoors(plan, f)) yield {about: door.id, text: t('blocks a door')};
    for (const [k, g] of F.entries()) {
      if (k === i || soft(g) || tuck(f, g) || belongsInside(f, g) || !meet(i, k)) continue;
      yield {about: g.id, text: t('overlaps “{0}”', nameOf(g))};
    }
  }
  return F.map((f, i) => [f, problemsOf(f, i)]);
}

// ---------- lights ----------
// A light point: near the room center it snaps to the center, otherwise to the grid and to the x/y of this light's other points.
// tol is the on-screen tolerance in meters (8 px at the current zoom); the center pulls from one and a half times farther (12 px), but no more than 25 cm:
// when zoomed in, it goes anywhere (the owner: could not place lights in the bathroom, everything pulled to the center; it used to be 35 cm at any zoom).
export function snapLightPoint(
  plan: Pick<Plan, 'rooms'>,
  L: Pick<PlanLight, 'points'>,
  p: Point,
  {free, tol = 0.15, skip}: {free?: boolean; tol?: number; skip?: number} = {},
): LightSnap {
  if (free) return {p};
  const r = roomAt(plan, p);
  if (r) {
    const c = centroid(r.polygon);
    if (Math.hypot(c[0] - p[0], c[1] - p[1]) < Math.min(0.25, tol * 1.5))
      return {p: c.map(v => +v.toFixed(3)) as Point, guides: [{x: c[0]}, {y: c[1]}]};
  }
  let gx: Point | null = null;
  let gy: Point | null = null;
  L.points.forEach((q, i) => {
    if (i === skip) return;
    if (Math.abs(q[0] - p[0]) < tol) gx = q;
    if (Math.abs(q[1] - p[1]) < tol) gy = q;
  });
  const x = gx ? gx[0] : grid(p[0]);
  const y = gy ? gy[1] : grid(p[1]);
  return {p: [+x.toFixed(3), +y.toFixed(3)], guides: [gx && {x}, gy && {y}].filter(guide => guide !== null)};
}
// A strip: the whole nearest wall of the room along its surface, 10 cm in from the corners.
export function stripOnWall(plan: Pick<Plan, 'rooms'>, p: Point): WallStrip | null {
  let best: (RoomEdge & {off: number}) | null = null;
  for (const e of roomWalls(plan)) {
    if (e.l < 0.4) continue;
    const along = (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1];
    const off = (p[0] - e.a[0]) * e.n[0] + (p[1] - e.a[1]) * e.n[1];
    if (along < 0 || along > e.l || off < -0.15 || off > 0.7) continue;
    if (!best || off < best.off) best = {...e, off};
  }
  if (!best) return null;
  const {room, a, u, n, l} = best;
  const k = WALL.inner + 0.03;
  const pt = (t: number): Point => [
    +(a[0] + u[0] * t + n[0] * k).toFixed(3),
    +(a[1] + u[1] * t + n[1] * k).toFixed(3),
  ];
  return {room: room.id, seg: [pt(0.1), pt(l - 0.1)]};
}
// Spotlights in a grid across the room, 60 cm in from the walls.
export function gridSpots(room: Room, rows: number, cols: number): Point[] {
  const xs = room.polygon.map(v => v[0]);
  const ys = room.polygon.map(v => v[1]);
  const x0 = Math.min(...xs) + 0.6;
  const x1 = Math.max(...xs) - 0.6;
  const y0 = Math.min(...ys) + 0.6;
  const y1 = Math.max(...ys) - 0.6;
  const pts: Point[] = [];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const q: Point = [
        +(cols > 1 ? x0 + ((x1 - x0) * j) / (cols - 1) : (x0 + x1) / 2).toFixed(3),
        +(rows > 1 ? y0 + ((y1 - y0) * i) / (rows - 1) : (y0 + y1) / 2).toFixed(3),
      ];
      if (pointIn(q, room.polygon)) pts.push(q);
    }
  return pts;
}

// “Auto-place”: unplaced lights go into the room of their HA area: a point light to the center,
// a ceiling strip along the longest wall. Countertop and baseboard strips are left to the person.
export function autoPlaceLights(
  plan: Pick<Plan, 'rooms' | 'lights'>,
  roomOfArea: (area: string | null | undefined) => Room | null | undefined,
): number {
  let n = 0;
  for (const L of plan.lights) {
    if (L.placed) continue;
    const r = roomOfArea(L.area);
    if (!r) continue;
    if (L.kind === 'point') {
      L.points = [centroid(r.polygon).map(v => +v.toFixed(3)) as Point];
    } else {
      if (L.h !== undefined && L.h < 1.8) continue;
      let best: RoomEdge | null = null;
      for (const e of roomWalls(plan)) if (e.room === r && (!best || e.l > best.l)) best = e;
      if (!best) continue;
      const longest = best;
      const k = WALL.inner + 0.03;
      const pt = (t: number): Point => [
        +(longest.a[0] + longest.u[0] * t + longest.n[0] * k).toFixed(3),
        +(longest.a[1] + longest.u[1] * t + longest.n[1] * k).toFixed(3),
      ];
      L.segments = [[pt(0.1), pt(longest.l - 0.1)]];
    }
    L.placed = true;
    L.room = r.id;
    L.auto = true;
    n++;
  }
  return n;
}

// A room gets a name and an HA area (area is its id, or null for just a name). Lights are not placed automatically: what kind of light
// (points or a strip), how many points and where is known only to the user; that is the “Lights” step. Lights of the previous area
// that were auto-placed (L.auto) and left untouched are removed from the plan, otherwise the kitchen lights would stay in the bedroom.
export function setRoomArea(
  plan: Pick<Plan, 'rooms' | 'lights'>,
  room: Room,
  area: string | null | undefined,
  name: string,
): void {
  if (room.area && room.area !== area)
    // a copy: a lamp given back joins the list
    for (const L of [...plan.lights])
      if (L.auto && L.area === room.area && L.room === room.id) {
        giveSeenBack(plan.lights, L); // the lamp the AI build saw there stays in the room
        L.placed = false;
        L.points = [];
        L.segments = [];
        L.room = null;
        delete L.auto;
      }
  if (area) room.area = area;
  else delete room.area;
  room.name = area ? name : uniqueName(plan, room, name); // an area keeps its name from HA as is: two pieces of a hallway are both “Hallway”
}
/**
 * A room of two areas (room.zone) was split in two rooms: each is linked to the area it was. The border inside the room stays
 * only where it still crosses the room it was in.
 */
export function splitDivision(
  plan: Pick<Plan, 'rooms' | 'lights'>,
  [kept, added]: [Room, Room],
  division: ZoneParts,
  nameOfArea: (area: string) => string,
): void {
  const area = kept.zone?.area;
  if (zoneParts(kept)) return;
  delete kept.zone;
  if (!area) return;
  const isOfZone = (room: Room): boolean => pointIn(labelPoint(room.polygon), division.zone);
  if (isOfZone(kept) === isOfZone(added)) return;
  if (isOfZone(added)) {
    setRoomArea(plan, added, area, nameOfArea(area));
    return;
  }
  const {area: mainArea, name: mainName} = kept;
  setRoomArea(plan, kept, area, nameOfArea(area));
  if (mainArea) setRoomArea(plan, added, mainArea, mainName ?? nameOfArea(mainArea));
}
