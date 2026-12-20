// The roof (core/roof.ts, core/roof-shape.ts) with CGAL's skeleton as the page builds it (here in node, not in the worker):
// every part of every typical house gets a roof in every form, a flat roof follows the walls, and outlines that once broke it
// do not. A run over all the saved plans (614 of them, every form) found these: an outline CGAL never finished (it froze the
// page), a tidied outline crossing itself (the roof left out), a flat roof short of the walls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFromPolygon, init} from '@matthewjacobson/str8';
import {HOMES} from '../../demo/homes.ts';
import {migrate} from './plan.ts';
import {dwellingOf, storeysOf, withStoreyShown} from './storeys.ts';
import {roofParts} from './roof.ts';
import {skeletonFor} from './roof-skeleton.ts';
import {
  crossesItself,
  firstSkeleton,
  roofShape,
  signedArea,
  tidied,
  type RoofPart,
  type Skeleton,
  type SkeletonOf,
} from './roof-shape.ts';
import type {Plan, PlanInput, Point, RoofPlan} from './types.ts';

await init();

const skeletonOf: SkeletonOf = outlines => firstSkeleton(outlines, rings => buildFromPolygon(rings));

const FORMS: Array<{name: string; roof: RoofPlan}> = [
  {name: 'gable', roof: {form: 'gable'}},
  {name: 'hip', roof: {form: 'hip'}},
  {name: 'shed', roof: {form: 'shed'}},
  {name: 'flat', roof: {form: 'flat'}},
  {name: 'gambrel', roof: {form: 'gable', broken: true}},
  {name: 'mansard', roof: {form: 'hip', broken: true}},
];

/** The typical homes that are houses, each with its top floor shown (the roof stands on it). */
async function houses(): Promise<Array<{id: string; plan: Plan}>> {
  const out: Array<{id: string; plan: Plan}> = [];
  for (const home of HOMES) {
    const {DEMO}: {DEMO: PlanInput} = await home.load();
    const plan = migrate(structuredClone(DEMO));
    if (dwellingOf(plan) !== 'house') continue;
    const floors = storeysOf(plan);
    const top = floors.reduce((highest, floor) => (floor.level > highest.level ? floor : highest), floors[0]);
    out.push({id: home.id, plan: withStoreyShown(plan, top.id)});
  }
  return out;
}

/** A part's area: its outline's less its courtyards'. */
const areaOf = (rings: Point[][]): number =>
  Math.abs(signedArea(rings[0])) - rings.slice(1).reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0);

test('every part of every typical house gets a roof in every form', async () => {
  const all = await houses();
  assert.ok(all.length >= 6, 'the typical homes have their houses');
  for (const {id, plan} of all) {
    for (const {name, roof} of FORMS) {
      const parts = roofParts(plan, roof);
      assert.ok(parts.length, `${id}: a part under the roof`);
      for (const part of parts)
        assert.ok(roofShape(part, roof, skeletonOf), `${id}, ${name}: the roof is built`);
    }
  }
});

/** A house's outline with a 30 cm jog along its long wall, which a sloped roof's eaves run over. */
const JOGGED: Point[] = [
  [0, 0],
  [10, 0],
  [10, 4],
  [5, 4],
  [5, 4.3],
  [0, 4.3],
];

test('a flat roof follows the walls: its outline is the part’s own', async () => {
  const roof: RoofPlan = {form: 'flat'};
  const parts: Array<{id: string; part: RoofPart}> = [
    {id: 'a jogged wall', part: {rings: [JOGGED], top: 2.7}},
  ];
  for (const {id, plan} of await houses()) {
    for (const part of roofParts(plan, roof)) parts.push({id, part});
  }
  for (const {id, part} of parts) {
    const shape = roofShape(part, roof, skeletonOf);
    assert.ok(shape, `${id}: a flat roof`);
    const ratio = areaOf(shape.outline) / areaOf(part.rings);
    assert.ok(
      Math.abs(ratio - 1) < 0.001,
      `${id}: the flat roof covers ${(ratio * 100).toFixed(1)} % of the part`,
    );
  }
});

test('a flat and a shed roof are built before the skeleton’s module has come, or where it cannot come; the others wait', async () => {
  const [first] = await houses();
  for (const roof of [{form: 'flat'}, {form: 'shed'}] as RoofPlan[]) {
    const builder = skeletonFor(roof);
    assert.ok(builder, `${roof.form}: built at once`);
    for (const part of roofParts(first.plan, roof))
      assert.ok(roofShape(part, roof, builder), `${first.id}, ${roof.form}: the roof is built`);
  }
  assert.equal(skeletonFor({form: 'gable'}), null);
  assert.equal(skeletonFor({form: 'hip', broken: true}), null);
  assert.equal(skeletonFor(null), null);
});

test('tidying an outline never makes it cross itself: a short step beside a narrow slot stays', () => {
  // a house with a slot 10 cm wide cut in beside a 25 cm step: carrying the wall over the step would cut across the slot
  const ring: Point[] = [
    [0, 0],
    [10, 0],
    [10, 4],
    [6, 4],
    [6, 2],
    [5.9, 2],
    [5.9, 5],
    [6.15, 5],
    [6.15, 8.5],
    [0, 8.5],
  ];
  assert.equal(crossesItself(ring), false);
  assert.equal(crossesItself(tidied(ring)), false);
  const part: RoofPart = {rings: [ring], top: 2.7};
  for (const form of ['gable', 'hip'] as const)
    assert.ok(roofShape(part, {form}, skeletonOf), `${form}: the roof is built`);
});

test('a sloped roof’s outline still has its short steps straightened where it stays whole', () => {
  assert.equal(tidied(JOGGED).length, 4);
});

test('the skeleton is of the first outline offered that has one: where CGAL fails on one, the next is built', () => {
  const tried: number[] = [];
  const square: Point[][] = [
    [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
  ];
  const built: Skeleton = {vertices: [], faces: []};
  const chosen = firstSkeleton([square, square, square], rings => {
    tried.push(tried.length);
    if (tried.length === 1) throw new Error('CGAL failed');
    if (tried.length === 2) return null;
    return rings === square ? built : null;
  });
  assert.deepEqual(tried, [0, 1, 2]);
  assert.equal(chosen?.choice, 2);
  assert.equal(
    firstSkeleton([square], () => null),
    null,
  );
});
