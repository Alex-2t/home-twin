// Walls under a staircase (D-145): the 3D draws them up to the staircase's underside, so no wall goes through its steps. The
// check: over every step and landing, no piece of wall the 3D draws is higher than the staircase's underside there. It runs
// on a hall with a cupboard under the stairs (as an English house has it), on each staircase shape, and on every floor of the
// demo homes.
import test from 'node:test';
import assert from 'node:assert/strict';
import pc from 'polygon-clipping';
import {HOMES} from '../../demo/homes.ts';
import {isStairs} from './catalog.ts';
import {furnitureConflicts} from './layout.ts';
import {migrate} from './plan.ts';
import {planWalls} from './plan-scene.ts';
import {openingCoords, underStairs} from './geometry.ts';
import {trimBoxes} from './trim.ts';
import {storeyAsPlan, storeysOf} from './storeys.ts';
import type {FurnitureItem, MultiPolygon, Plan, Room, StairSlice, WallBand} from './types.ts';

/** How much of a wall piece may lie over a step and still be higher than it: rounding at the step's edge, square metres. */
const SLIVER_M2 = 1e-4;

const ringArea = (ring: [number, number][]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(sum) / 2;
};
const mpArea = (mp: MultiPolygon): number =>
  mp.reduce(
    (sum, [outer, ...holes]) => sum + ringArea(outer) - holes.reduce((h, r) => h + ringArea(r), 0),
    0,
  );

/** A wall piece the 3D draws higher than the staircase over it: what the check finds, as text. */
function wallsThroughStairs(bands: WallBand[], slices: StairSlice[]): string[] {
  const found: string[] = [];
  for (const band of bands)
    slices.forEach((slice, i) => {
      if (band.top <= slice.top + 1e-6) return;
      const ring: [number, number][] = [
        ...slice.ring.map(([x, y]): [number, number] => [x, y]),
        slice.ring[0],
      ];
      const over = mpArea(pc.intersection(band.mp, [ring]));
      if (over > SLIVER_M2)
        found.push(`slice ${i} (${slice.top.toFixed(2)} m): wall to ${band.top.toFixed(2)} m`);
    });
  return found;
}

const room = (id: string, polygon: [number, number][]): Room => ({id, name: id, polygon});

/** A hall with a cupboard in its north-west corner, and a staircase up the west wall whose top goes over the cupboard. */
function cupboardUnderStairs(model: string, w: number, d: number): Plan {
  const plan = migrate({
    rooms: [
      room('hall', [
        [0, 0],
        [3, 0],
        [3, 5],
        [1, 5],
        [1, 4],
        [0, 4],
      ]),
      room('cupboard', [
        [0, 4],
        [1, 4],
        [1, 5],
        [0, 5],
      ]),
    ],
    openings: [],
    furniture: [],
  });
  const stairs: FurnitureItem = {id: 'st', model, x: w / 2, y: 5 - d / 2 - 0.05, w, d, h: 2.82, rot: 0};
  plan.furniture.push(stairs);
  return plan;
}

test('the walls of a cupboard under a staircase go up to its underside, not through its steps', () => {
  const plan = cupboardUnderStairs('stairs', 0.9, 3.2);
  const {g} = planWalls(plan);
  const slices = g.stairs ?? [];
  assert.ok(slices.length > 10, 'the staircase is cut into its steps');
  // the walls as built go through the steps: the check finds it
  assert.ok(wallsThroughStairs(g.interior, slices).length > 0);
  // as the 3D draws them, none does
  const drawn = underStairs(g.interior, slices);
  assert.deepEqual(wallsThroughStairs(drawn, slices), []);
  // the cupboard keeps its wall under the stairs, lower than the ceiling, and the rest of the walls stay as high
  assert.ok(drawn.some(band => band.top < g.height - 0.1 && band.top > 1));
  const area = (bands: WallBand[]): number =>
    bands.reduce((sum, band) => sum + mpArea(band.mp) * (band.top - band.bottom), 0);
  assert.ok(area(drawn) < area(g.interior));
  assert.ok(area(drawn) > area(g.interior) * 0.8);
});

test('every staircase shape keeps the walls under its steps and landing', () => {
  for (const [model, w, d] of [
    ['stairsL', 2.0, 2.6],
    ['stairsU', 1.9, 2.4],
    ['stairsSpiral', 1.6, 1.6],
  ] as const) {
    const plan = cupboardUnderStairs(model, w, d);
    const {g} = planWalls(plan);
    const slices = g.stairs ?? [];
    assert.deepEqual(wallsThroughStairs(underStairs(g.interior, slices), slices), [], model);
  }
});

test('a staircase blocks a door only where it is lower than the door', () => {
  const plan = cupboardUnderStairs('stairs', 0.9, 3.2);
  // the cupboard's door from the hall, beside the high end of the stairs: a real home's (any overlap was “blocks a door” before)
  const high: Plan = {
    ...plan,
    openings: [{id: 'd1', kind: 'door', at: {room: 'cupboard', edge: 1, s0: 0.45, s1: 0.95, d: 0}}],
  };
  assert.equal(furnitureConflicts(high).get('st'), undefined);
  // a door at the foot of the stairs: the stairs block it
  const low: Plan = {
    ...plan,
    openings: [{id: 'd2', kind: 'door', at: {room: 'hall', edge: 0, s0: 0.05, s1: 0.85, d: 0}}],
    furniture: plan.furniture.map(f => ({...f, y: 1.65})),
  };
  assert.equal(furnitureConflicts(low).get('st'), 'blocks a door');
});

test('a door into the cupboard under the stairs is as high as the steps over it: blocked only on the hall side', () => {
  // the staircase a little wider than the cupboard, its side over the hall by 6 cm: lower than 2.1 m over the door's line
  const plan = cupboardUnderStairs('stairs', 1.06, 3.2);
  const side: Plan = {
    ...plan,
    openings: [{id: 'd1', kind: 'door', at: {room: 'cupboard', edge: 1, s0: 0.05, s1: 0.6, d: 0}}],
  };
  assert.equal(furnitureConflicts(side).get('st'), undefined);
  // its door in the wall across the stairs: the hall side is under them too, lower than the door can be
  const across: Plan = {
    ...plan,
    openings: [{id: 'd2', kind: 'door', at: {room: 'cupboard', edge: 0, s0: 0.1, s1: 0.8, d: 0}}],
  };
  assert.equal(furnitureConflicts(across).get('st'), 'blocks a door');
});

test("a cupboard door's trim under the stairs goes up to their underside, as its walls do", () => {
  const plan = cupboardUnderStairs('stairs', 1.06, 3.2);
  plan.openings = [{id: 'd1', kind: 'door', at: {room: 'cupboard', edge: 1, s0: 0.05, s1: 0.6, d: 0}}];
  const {g} = planWalls(plan);
  const slices = g.stairs ?? [];
  const placed = migrate(plan).openings.map(opening => openingCoords(plan.rooms, opening));
  const trims = trimBoxes(plan.rooms, placed, g.height)
    .filter(box => box.opening === 0)
    .map(box => ({...box, last: false}));
  assert.ok(wallsThroughStairs(trims, slices).length > 0, 'the casing as built goes through the steps');
  assert.deepEqual(wallsThroughStairs(underStairs(trims, slices), slices), []);
});

test('no wall goes through a staircase on any floor of the demo homes', async () => {
  let staircases = 0;
  for (const home of HOMES) {
    const {DEMO} = await home.load();
    const plan = migrate(structuredClone(DEMO));
    for (const facts of storeysOf(plan)) {
      const floor = storeyAsPlan(plan, facts.id);
      const stairs = floor.furniture.filter(isStairs);
      if (!stairs.length) continue;
      staircases += stairs.length;
      const {g} = planWalls(floor);
      const slices = g.stairs ?? [];
      assert.deepEqual(
        wallsThroughStairs(underStairs(g.interior, slices), slices),
        [],
        `${home.id}, ${facts.name}`,
      );
    }
  }
  assert.ok(staircases > 0, 'the demo homes have staircases');
});
