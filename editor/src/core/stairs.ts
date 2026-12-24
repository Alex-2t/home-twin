// A staircase's layout (D-145): its flights and landing in its own axes, the same for the 3D steps (furniture3d.ts staircase)
// and for the plan's drawing of it (draw.ts: the treads and the arrow up). Its own axes: x along its width, z towards its front;
// it rises from its front (a spiral: from the front of its left side, then round by the back). A mirrored one (mx) is the same laid the other way round, as every item is.

import {lArms} from './catalog.ts';
import {axes} from './layout.ts';
import type {FurnitureItem, Point, StairSlice} from './types.ts';

/**
 * A staircase's shape: one straight flight, two at a quarter (L) or a half turn (U) with a landing between, or a spiral: steps
 * round a post, one whole turn of them.
 */
export type StairShape = 'straight' | 'L' | 'U' | 'spiral';

/** How high one step rises, about: a staircase's number of steps is its height over this. */
export const STEP_RISE = 0.18;
/** A spiral staircase's steps are higher, as real ones are: fewer, wider wedges in the one turn. */
const SPIRAL_STEP_RISE = 0.21;
/** A spiral staircase's landing at the top takes this much of the turn, its steps the rest, radians. */
const SPIRAL_LANDING_TURN = Math.PI / 3;
/** A step of a spiral staircase takes no more of the turn than this (a low staircase goes round only a part), radians. */
const SPIRAL_WIDEST_STEP = Math.PI / 6;
/** Where one walks on a spiral staircase: this share of the way from its middle to its rim. */
const SPIRAL_WALK_SHARE = 0.62;
/** A spiral staircase's rim is drawn as straight pieces no longer than this, radians. */
const RIM_PIECE = Math.PI / 18;
/** How far before its first step and past its last one the way up a staircase begins and ends (stairClimb), metres. */
const STEP_OFF = 0.45;
/** The gap between the two halves of a U-shaped staircase, metres. */
const U_GAP = 0.08;

/** A flight: its foot's middle at `foot`, `n` steps up along `dir`, each `run` deep and `width` wide, after `from` steps. */
export interface StairFlight {
  foot: [number, number];
  dir: [number, number];
  n: number;
  run: number;
  width: number;
  from: number;
}

/** A landing: a box in the staircase's axes, at the height of `at` steps. */
export interface StairLanding {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  at: number;
}

/**
 * A step of a spiral staircase, a wedge between two turns round its middle (radians from its left side, the way up: left,
 * back, right, front), its top at the height of `at` steps. The last one is the landing.
 */
export interface StairWedge {
  from: number;
  to: number;
  at: number;
}

/** A staircase laid out: its steps' number and rise, its flights in the order one goes up, its landing; a spiral's wedges. */
export interface StairLayout {
  steps: number;
  rise: number;
  flights: StairFlight[];
  landings: StairLanding[];
  wedges: StairWedge[];
}

/** The shape of a staircase model. */
export const shapeOf = (model: string): StairShape =>
  model === 'stairsL' ? 'L' : model === 'stairsU' ? 'U' : model === 'stairsSpiral' ? 'spiral' : 'straight';

/** Whether an item is a spiral staircase: round, so always as long as it is wide. */
export const isSpiral = (f: Pick<FurnitureItem, 'model'>): boolean => shapeOf(f.model) === 'spiral';

/** A spiral staircase stretched by a handle to `size` across, from what it was: its left and its back stay where they were. */
export function growRound(f: FurnitureItem, before: FurnitureItem, size: number): void {
  const [across, front] = axes(before);
  const shiftX = (size - before.w) / 2;
  const shiftZ = (size - before.d) / 2;
  f.w = size;
  f.d = size;
  f.x = before.x + across[0] * shiftX + front[0] * shiftZ;
  f.y = before.y + across[1] * shiftX + front[1] * shiftZ;
}

/** The model of each staircase shape. */
const MODEL_OF_SHAPE: Record<StairShape, string> = {
  straight: 'stairs',
  L: 'stairsL',
  U: 'stairsU',
  spiral: 'stairsSpiral',
};
/** The model of a staircase shape. */
export const modelOfShape = (shape: StairShape): string => MODEL_OF_SHAPE[shape];

/** A spiral staircase laid out, rising `h`: its steps go once round, the landing beside the first step, right over the floor's level. */
function spiralLayout(h: number): StairLayout {
  const steps = Math.max(4, Math.round(h / SPIRAL_STEP_RISE));
  const climbing = steps - 1;
  const turn = Math.min(SPIRAL_WIDEST_STEP, (2 * Math.PI - SPIRAL_LANDING_TURN) / climbing);
  const wedges = Array.from({length: climbing}, (_, i): StairWedge => ({
    from: i * turn,
    to: (i + 1) * turn,
    at: i + 1,
  }));
  const top = climbing * turn;
  wedges.push({from: top, to: top + SPIRAL_LANDING_TURN, at: steps});
  return {steps, rise: h / steps, flights: [], landings: [], wedges};
}

/** A point of a spiral staircase `w` × `d` in its own axes: at a turn round it, a share of the way from its middle to its rim. */
export const spiralPoint = (w: number, d: number, turn: number, share: number): [number, number] => [
  (-w / 2) * Math.cos(turn) * share,
  (-d / 2) * Math.sin(turn) * share,
];

/** The turns a spiral's arc is drawn through, from one to another: straight pieces no longer than RIM_PIECE. */
export function arcTurns(from: number, to: number): number[] {
  const pieces = Math.max(1, Math.ceil((to - from) / RIM_PIECE - 1e-6));
  return Array.from({length: pieces + 1}, (_, i) => from + ((to - from) * i) / pieces);
}

/** A staircase's flights and landing, `w` wide, `d` deep, rising `h`; an L's arms as its footprint has them (lArms). */
export function stairLayout(
  shape: StairShape,
  w: number,
  d: number,
  h: number,
  arms: {back: number; side: number} | null = null,
): StairLayout {
  if (shape === 'spiral') return spiralLayout(h);
  const steps = Math.max(4, Math.round(h / STEP_RISE));
  const rise = h / steps;
  const W = w / 2;
  const D = d / 2;
  if (shape === 'straight')
    return {
      steps,
      rise,
      flights: [{foot: [0, D], dir: [0, -1], n: steps, run: d / steps, width: w, from: 0}],
      landings: [],
      wedges: [],
    };
  if (shape === 'L') {
    const side = arms?.side ?? Math.min(w, d) * 0.42;
    const back = arms?.back ?? Math.min(w, d) * 0.42;
    const lower = d - back;
    const upper = w - side;
    const n1 = Math.max(1, Math.round(((steps - 1) * lower) / (lower + upper)));
    const n2 = Math.max(1, steps - 1 - n1);
    return {
      steps,
      rise,
      flights: [
        {foot: [-W + side / 2, D], dir: [0, -1], n: n1, run: lower / n1, width: side, from: 0},
        {foot: [-W + side, -D + back / 2], dir: [1, 0], n: n2, run: upper / n2, width: back, from: n1 + 1},
      ],
      landings: [{x0: -W, x1: -W + side, z0: -D, z1: -D + back, at: n1 + 1}],
      wedges: [],
    };
  }
  const half = (w - U_GAP) / 2;
  const run = d - half;
  const n1 = Math.max(1, Math.floor((steps - 1) / 2));
  const n2 = Math.max(1, steps - 1 - n1);
  return {
    steps,
    rise,
    flights: [
      {foot: [-W + half / 2, D], dir: [0, -1], n: n1, run: run / n1, width: half, from: 0},
      {foot: [W - half / 2, -D + half], dir: [0, 1], n: n2, run: run / n2, width: half, from: n1 + 1},
    ],
    landings: [{x0: -W, x1: W, z0: -D, z1: -D + half, at: n1 + 1}],
    wedges: [],
  };
}

/** An item's staircase laid out (its shape from its model, an L's arms from the catalog). */
export const itemStairLayout = (f: Pick<FurnitureItem, 'model' | 'w' | 'd' | 'h'>): StairLayout =>
  stairLayout(shapeOf(f.model), f.w, f.d, f.h, shapeOf(f.model) === 'L' ? lArms(f) : null);

/** A point of a staircase's own axes on the plan (mirrored ones laid the other way round). */
export function stairPoint(f: FurnitureItem, x: number, z: number): Point {
  const [ax, fz] = axes(f);
  const along = f.mx ? -x : x;
  return [f.x + ax[0] * along + fz[0] * z, f.y + ax[1] * along + fz[1] * z];
}

/**
 * The plan's lines of a staircase: each tread's edge across its flight, and the walking line from the foot to the top through
 * the middle of each flight (where a plan draws its arrow), both as plan points.
 */
export function stairLines(f: FurnitureItem): {treads: [Point, Point][]; walk: Point[]} {
  const layout = itemStairLayout(f);
  const treads: [Point, Point][] = [];
  const walk: Point[] = [];
  if (layout.wedges.length) {
    const onPlan = (turn: number, share: number): Point =>
      stairPoint(f, ...spiralPoint(f.w, f.d, turn, share));
    const first = layout.wedges[0];
    const last = layout.wedges[layout.wedges.length - 1];
    const edges = [...layout.wedges.map(wedge => wedge.from), last.to];
    for (const turn of edges) treads.push([onPlan(turn, 0), onPlan(turn, 1)]);
    const start = (first.from + first.to) / 2;
    const end = (last.from + last.to) / 2;
    walk.push(...arcTurns(start, end).map(turn => onPlan(turn, SPIRAL_WALK_SHARE)));
    return {treads, walk};
  }
  let before: StairFlight | null = null;
  for (const flight of layout.flights) {
    // over the landing from the flight before: on along its way to the landing's middle, then across to this flight's foot
    if (before) {
      const end: [number, number] = [
        before.foot[0] + before.dir[0] * before.run * before.n,
        before.foot[1] + before.dir[1] * before.run * before.n,
      ];
      walk.push(
        stairPoint(
          f,
          end[0] + (before.dir[0] * flight.width) / 2,
          end[1] + (before.dir[1] * flight.width) / 2,
        ),
        stairPoint(
          f,
          flight.foot[0] - (flight.dir[0] * before.width) / 2,
          flight.foot[1] - (flight.dir[1] * before.width) / 2,
        ),
      );
    }
    before = flight;
    const right: [number, number] = [-flight.dir[1], flight.dir[0]];
    const half = flight.width / 2;
    for (let i = 1; i < flight.n; i++) {
      const x = flight.foot[0] + flight.dir[0] * flight.run * i;
      const z = flight.foot[1] + flight.dir[1] * flight.run * i;
      treads.push([
        stairPoint(f, x - right[0] * half, z - right[1] * half),
        stairPoint(f, x + right[0] * half, z + right[1] * half),
      ]);
    }
    const from: [number, number] = [
      flight.foot[0] + flight.dir[0] * flight.run * 0.5,
      flight.foot[1] + flight.dir[1] * flight.run * 0.5,
    ];
    const to: [number, number] = [
      flight.foot[0] + flight.dir[0] * flight.run * flight.n,
      flight.foot[1] + flight.dir[1] * flight.run * flight.n,
    ];
    if (!walk.length) walk.push(stairPoint(f, ...from));
    else walk.push(stairPoint(f, ...flight.foot));
    walk.push(stairPoint(f, ...to));
  }
  return {treads, walk};
}

/** A point on the way up a staircase: where it is on the plan and how high over the floor the staircase stands on, metres. */
export interface ClimbPoint {
  p: Point;
  z: number;
}

/** The way up a staircase, as one's feet go: from before its first step, by its flights and landings, to past its last one. */
export function stairClimb(f: FurnitureItem): ClimbPoint[] {
  const layout = itemStairLayout(f);
  const climb: ClimbPoint[] = [];
  const add = (x: number, z: number, height: number): void => {
    climb.push({p: stairPoint(f, x, z), z: height});
  };
  if (layout.wedges.length) {
    const last = layout.wedges[layout.wedges.length - 1];
    // from the front, in under the landing, to the edge of the first step
    const [footX, footZ] = spiralPoint(f.w, f.d, 0, SPIRAL_WALK_SHARE);
    add(footX, footZ + STEP_OFF, 0);
    // the whole turn in short pieces, rising evenly to the landing
    for (const turn of arcTurns(0, last.from))
      add(...spiralPoint(f.w, f.d, turn, SPIRAL_WALK_SHARE), (turn / last.from) * f.h);
    // off the landing by its edge next to the last step: the other one is over the first step
    const off = last.from + SPIRAL_LANDING_TURN / 6;
    add(...spiralPoint(f.w, f.d, off, SPIRAL_WALK_SHARE), f.h);
    add(...spiralPoint(f.w, f.d, off, 1 + STEP_OFF / (f.w / 2)), f.h);
    return climb;
  }
  const {flights, rise} = layout;
  const lower = flights[0];
  add(lower.foot[0] - lower.dir[0] * STEP_OFF, lower.foot[1] - lower.dir[1] * STEP_OFF, 0);
  flights.forEach((flight, i) => {
    const before = flights[i - 1];
    // from the flight before, over the landing: on to its middle, then across to this flight's foot
    if (before) {
      const length = before.run * before.n + flight.width / 2;
      const middle: [number, number] = [
        before.foot[0] + before.dir[0] * length,
        before.foot[1] + before.dir[1] * length,
      ];
      const across: [number, number] = [
        flight.foot[0] - (flight.dir[0] * before.width) / 2,
        flight.foot[1] - (flight.dir[1] * before.width) / 2,
      ];
      add(...middle, flight.from * rise);
      add(...across, flight.from * rise);
    }
    const length = flight.run * flight.n;
    add(...flight.foot, flight.from * rise);
    add(
      flight.foot[0] + flight.dir[0] * length,
      flight.foot[1] + flight.dir[1] * length,
      (flight.from + flight.n) * rise,
    );
  });
  const upper = flights[flights.length - 1];
  const past = upper.run * upper.n + STEP_OFF;
  add(upper.foot[0] + upper.dir[0] * past, upper.foot[1] + upper.dir[1] * past, f.h);
  return climb;
}

/** A tread's thickness: the top of a step's riser block (or the underside of an open tread) is this under the step's top. */
export const TREAD = 0.035;

/**
 * A staircase's footprint cut into its steps and landings, each with the height of the staircase's underside over it. A wall
 * under a staircase (the cupboard under the stairs, D-145) is drawn up to that height: the steps go over it, not through it.
 */
export function stairSlices(f: FurnitureItem): StairSlice[] {
  const layout = itemStairLayout(f);
  const slices: StairSlice[] = [];
  for (const flight of layout.flights) {
    const right: [number, number] = [-flight.dir[1], flight.dir[0]];
    const half = flight.width / 2;
    for (let i = 0; i < flight.n; i++) {
      const near: [number, number] = [
        flight.foot[0] + flight.dir[0] * flight.run * i,
        flight.foot[1] + flight.dir[1] * flight.run * i,
      ];
      const far: [number, number] = [
        near[0] + flight.dir[0] * flight.run,
        near[1] + flight.dir[1] * flight.run,
      ];
      const ring = [
        stairPoint(f, near[0] - right[0] * half, near[1] - right[1] * half),
        stairPoint(f, far[0] - right[0] * half, far[1] - right[1] * half),
        stairPoint(f, far[0] + right[0] * half, far[1] + right[1] * half),
        stairPoint(f, near[0] + right[0] * half, near[1] + right[1] * half),
      ];
      slices.push({ring, top: (flight.from + i + 1) * layout.rise - TREAD});
    }
  }
  for (const landing of layout.landings) {
    const ring = [
      stairPoint(f, landing.x0, landing.z0),
      stairPoint(f, landing.x1, landing.z0),
      stairPoint(f, landing.x1, landing.z1),
      stairPoint(f, landing.x0, landing.z1),
    ];
    slices.push({ring, top: landing.at * layout.rise - TREAD});
  }
  for (const wedge of layout.wedges) {
    const rim = arcTurns(wedge.from, wedge.to).map(turn => stairPoint(f, ...spiralPoint(f.w, f.d, turn, 1)));
    slices.push({ring: [stairPoint(f, 0, 0), ...rim], top: wedge.at * layout.rise - TREAD});
  }
  return slices;
}

/** Whether a staircase's steps are closed (its first variant, "Solid steps"), not floating treads. */
export const hasClosedSteps = (f: Pick<FurnitureItem, 'v'>): boolean => (f.v ?? 'solid') !== 'open';

/** A step or a landing of a staircase as a body: where it is on the plan, its underside and its top over the floor, metres. */
export interface StairStep {
  ring: Point[];
  under: number;
  top: number;
}

/**
 * A staircase's steps as bodies, in the order of stairSlices: what may stand under each and hang over it. An open tread is
 * as thick as the board; a closed step reaches down to the tread before it.
 */
export function stairSteps(f: FurnitureItem): StairStep[] {
  const riser = hasClosedSteps(f) ? itemStairLayout(f).rise : 0;
  return stairSlices(f).map(({ring, top}) => ({ring, under: Math.max(0, top - riser), top: top + TREAD}));
}
