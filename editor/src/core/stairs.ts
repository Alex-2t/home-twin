// A staircase's layout (D-145): its flights and landing in its own axes, the same for the 3D steps (furniture3d.ts staircase)
// and for the plan's drawing of it (draw.ts: the treads and the arrow up). Its own axes: x along its width, z towards its front;
// it rises from its front. A mirrored one (mx) is the same laid the other way round, as every item is.

import {lArms} from './catalog.ts';
import {axes} from './layout.ts';
import type {FurnitureItem, Point, StairSlice} from './types.ts';

/** A staircase's shape: one straight flight, or two at a quarter (L) or a half turn (U) with a landing between. */
export type StairShape = 'straight' | 'L' | 'U';

/** How high one step rises, about: a staircase's number of steps is its height over this. */
export const STEP_RISE = 0.18;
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

/** A staircase laid out: its steps' number and rise, its flights in the order one goes up, its landing. */
export interface StairLayout {
  steps: number;
  rise: number;
  flights: StairFlight[];
  landings: StairLanding[];
}

/** The shape of a staircase model. */
export const shapeOf = (model: string): StairShape =>
  model === 'stairsL' ? 'L' : model === 'stairsU' ? 'U' : 'straight';

/** The model of a staircase shape. */
export const modelOfShape = (shape: StairShape): string =>
  shape === 'L' ? 'stairsL' : shape === 'U' ? 'stairsU' : 'stairs';

/** A staircase's flights and landing, `w` wide, `d` deep, rising `h`; an L's arms as its footprint has them (lArms). */
export function stairLayout(
  shape: StairShape,
  w: number,
  d: number,
  h: number,
  arms: {back: number; side: number} | null = null,
): StairLayout {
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
  return slices;
}
