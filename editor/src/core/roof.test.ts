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
import {roofParts, roofShapes, roofTurns} from './roof.ts';
import {acrossChoice, gableChoices} from './roof-turn.ts';
import {skeletonFor} from './roof-skeleton.ts';
import {
  crossesItself,
  firstSkeleton,
  roofShape,
  signedArea,
  middleOf,
  tidied,
  type RoofPart,
  type RoofShape,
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

// ---------- the ridge turned (core/roof-turn.ts) ----------

const GABLE: RoofPlan = {form: 'gable'};

/** A house 12 by 8 metres: its ridge runs along x by itself. */
const OBLONG: Point[] = [
  [0, 0],
  [12, 0],
  [12, 8],
  [0, 8],
];
/** The same with half of its long front standing 1.2 m further out. */
const STEPPED: Point[] = [
  [0, 0],
  [12, 0],
  [12, 9.2],
  [7, 9.2],
  [7, 8],
  [0, 8],
];
/** An L with long wings: no one ridge to turn. */
const ANGLED: Point[] = [
  [0, 0],
  [16, 0],
  [16, 5],
  [5, 5],
  [5, 14],
  [0, 14],
];

const partOf = (ring: Point[]): RoofPart => ({rings: [ring], top: 2.7});

/** How much of the eaves' outline the slopes cover: 1 with no hole and nothing twice. */
function covered(shape: RoofShape): number {
  const slopes = shape.planes.reduce(
    (sum, plane) => sum + Math.abs(signedArea(plane.points.map(([x, y]): Point => [x, y]))),
    0,
  );
  return slopes / areaOf(shape.outline);
}

/** The marks the button turns this part's ridge with; null: it is not offered. */
function turnedAcross(part: RoofPart, roof: RoofPlan, skeleton: SkeletonOf): Point[] | null {
  const shape = roofShape(part, roof, skeleton);
  return (shape && acrossChoice(part, roof, shape, skeleton)?.gables) ?? null;
}

const highest = (shape: RoofShape): number =>
  Math.max(...shape.planes.flatMap(plane => plane.points.map(point => point[2])));

test('the ridge of a rectangular house turns across it, two gables on the long sides, and back', () => {
  const part = partOf(OBLONG);
  const usual = roofShape(part, GABLE, skeletonOf);
  const gables = turnedAcross(part, GABLE, skeletonOf);
  assert.ok(usual && gables);
  assert.equal(gables.length, 2);
  const turned = roofShape(part, {...GABLE, gables}, skeletonOf);
  assert.ok(turned);
  assert.equal(turned.planes.length, 2);
  assert.ok(
    turned.planes.every(plane => Math.abs(plane.up[0]) > 0.99),
    'both slopes face along the house',
  );
  assert.ok(Math.abs(covered(turned) - 1) < 0.001);
  // the same slope over 6 m, not 4
  assert.ok(Math.abs((highest(turned) - 2.7) / (highest(usual) - 2.7) - 1.5) < 0.01);
  const ends = turned.edges.filter(edge => edge.role === 'gable');
  assert.deepEqual(
    ends.map(edge => [edge.a[1], edge.b[1]]).sort((a, b) => a[0] - b[0]),
    [
      [0, 0],
      [8, 8],
    ],
  );
});

test('one long wall made a gable turns the whole ridge: the button is pressed, and takes it back', () => {
  const part = partOf(OBLONG);
  const usual = roofShape(part, GABLE, skeletonOf);
  assert.ok(usual);
  const choices = gableChoices(part, GABLE, usual, skeletonOf);
  assert.equal(choices.length, 2);
  for (const {gables} of choices) {
    assert.equal(gables.length, 1);
    const turned = roofShape(part, {...GABLE, gables}, skeletonOf);
    assert.ok(turned);
    assert.deepEqual(acrossChoice(part, {...GABLE, gables}, turned, skeletonOf), {
      gables: [],
      isAcross: true,
    });
  }
});

test('a long wall made a slope again can be turned to again, and so can the whole ridge', () => {
  const plan = migrate({
    rooms: [{id: 'hall', name: 'Hall', polygon: [[0, 0], [18, 0], [18, 7], [0, 7]]}], // prettier-ignore
  } as unknown as PlanInput);
  const usual = roofTurns(plan, GABLE, skeletonOf);
  assert.equal(usual.walls.length, 2);
  const [front, back] = usual.walls.map(wall => middleOf(wall.edge));
  // the front made a slope; and one gable with a slope opposite, too deep for the ridge to reach that gable
  const sloped: RoofPlan[] = [
    {...GABLE, ends: [{at: front, kind: 'hip'}]},
    {...GABLE, gables: [front], ends: [{at: back, kind: 'hip'}]},
  ];
  for (const roof of sloped) {
    const [shape] = roofShapes(plan, roof, skeletonOf);
    assert.ok(!shape.edges.some(edge => edge.turned));
    const {across, isAcross, walls} = roofTurns(plan, roof, skeletonOf);
    assert.ok(across && !isAcross);
    assert.equal(walls.length, 2);
    for (const next of [across, ...walls.map(wall => wall.roof)]) {
      const [turned] = roofShapes(plan, next, skeletonOf);
      assert.equal(turned.planes.length, 2);
      assert.ok(roofTurns(plan, next, skeletonOf).isAcross);
    }
  }
});

test('a wall made a gable by its press is a plain one; the button keeps the half-hip it had', () => {
  const plan = migrate({
    rooms: [{id: 'hall', name: 'Hall', polygon: [[0, 0], [12, 0], [12, 8], [0, 8]]}], // prettier-ignore
  } as unknown as PlanInput);
  const [wall] = roofTurns(plan, GABLE, skeletonOf).walls;
  const at = middleOf(wall.edge);
  const {across, walls} = roofTurns(plan, {...GABLE, ends: [{at, kind: 'halfHip'}]}, skeletonOf);
  const pressed = walls.find(
    ({edge}) => Math.hypot(middleOf(edge)[0] - at[0], middleOf(edge)[1] - at[1]) < 0.1,
  );
  assert.equal(pressed?.roof.ends, undefined);
  assert.deepEqual(across?.ends, [{at, kind: 'halfHip'}]);
});

test('a front with a shallow step is one gable: its walls go up to the slopes, each where it stands', () => {
  const part = partOf(STEPPED);
  const gables = turnedAcross(part, GABLE, skeletonOf);
  assert.equal(gables?.length, 2);
  const turned = roofShape(part, {...GABLE, gables: gables ?? []}, skeletonOf);
  assert.ok(turned);
  assert.equal(turned.planes.length, 2);
  const back = turned.walls.filter(wall => wall.every(point => point[1] > 7.9));
  const places = new Set(back.flatMap(wall => wall.map(point => Math.round(point[1] * 10) / 10)));
  assert.deepEqual([...places].sort(), [8, 9.2], 'walls at the front and at the piece set back');
  const slope = Math.tan((35 * Math.PI) / 180);
  for (const [x, , height] of back.flat().filter(point => point[2] > 2.71))
    assert.ok(Math.abs(height - 2.7 - Math.min(x, 12 - x) * slope) < 0.02, `under the slopes at x ${x}`);
});

test('an angled house has no ridge to turn, and what is offered on every typical house covers it whole', async () => {
  assert.equal(turnedAcross(partOf(ANGLED), GABLE, skeletonOf), null);
  let turnedHomes = 0;
  let walls = 0;
  for (const {id, plan} of await houses()) {
    for (const roof of [GABLE, {form: 'gable', broken: true}, {form: 'hip'}] as RoofPlan[]) {
      for (const part of roofParts(plan, roof)) {
        const usual = roofShape(part, roof, skeletonOf);
        assert.ok(usual);
        const across = turnedAcross(part, roof, skeletonOf);
        if (across) turnedHomes += 1;
        const choices = gableChoices(part, roof, usual, skeletonOf).map(choice => choice.gables);
        walls += choices.length;
        for (const gables of across ? [across, ...choices] : choices) {
          const shape = roofShape(part, {...roof, gables}, skeletonOf);
          assert.ok(shape, `${id}, ${roof.form}: the roof is built`);
          assert.ok(Math.abs(covered(shape) - 1) < 0.005, `${id}, ${roof.form}: no hole, nothing twice`);
          assert.equal(shape.edges.filter(edge => edge.turned).length, gables.length, `${id}: its marks`);
        }
      }
    }
  }
  assert.ok(turnedHomes && walls, 'some of the typical houses turn');
});

test('a mark that names no front leaves the roof as it is', () => {
  const part = partOf(OBLONG);
  const usual = roofShape(part, GABLE, skeletonOf);
  const marked = roofShape(part, {...GABLE, gables: [[40, 40]]}, skeletonOf);
  assert.deepEqual(marked, usual);
});

test('a wall moved a little keeps the ridge turned to it', () => {
  const gables = turnedAcross(partOf(OBLONG), GABLE, skeletonOf) ?? [];
  const longer = partOf(OBLONG.map(([x, y]): Point => [x && 13.5, y && 9]));
  const shape = roofShape(longer, {...GABLE, gables}, skeletonOf);
  assert.equal(shape?.edges.filter(edge => edge.turned).length, 2);
});

test('a home not changed asks for one outline: a card on a slow tablet waits for no more', () => {
  const part = partOf(STEPPED);
  const gables = turnedAcross(part, GABLE, skeletonOf) ?? [];
  const asked = new Set<string>();
  const inBackground: SkeletonOf = outlines => {
    asked.add(JSON.stringify(outlines));
    return undefined;
  };
  assert.equal(roofShape(part, {...GABLE, gables}, inBackground), null);
  assert.equal(asked.size, 1);
});

test('the house’s ridge turned does not turn the garage beside it', () => {
  const plan = migrate({
    rooms: [
      {id: 'garage', name: 'Garage', polygon: [[8, 0], [11, 0], [11, 6], [8, 6]]}, // prettier-ignore
      {id: 'hall', name: 'Hall', polygon: [[0, 0], [8, 0], [8, 6], [0, 6]]}, // prettier-ignore
    ],
    storey: {id: 'ground', name: 'Ground floor', level: 0},
    storeys: [
      {
        id: 'upper',
        name: 'Upper floor',
        level: 1,
        rooms: [{id: 'bed', name: 'Bedroom', polygon: [[0, 0], [8, 0], [8, 6], [0, 6]]}], // prettier-ignore
      },
    ],
  } as unknown as PlanInput);
  const top = withStoreyShown(plan, 'upper');
  const before = roofShapes(top, GABLE, skeletonOf);
  assert.equal(before.length, 2);
  const {across, isAcross} = roofTurns(top, GABLE, skeletonOf);
  assert.ok(across && !isAcross);
  const after = roofShapes(top, across, skeletonOf);
  assert.ok(after[0].edges.some(edge => edge.turned));
  assert.deepEqual(after[1], before[1]);
  // pressed again, it goes back
  const back = roofTurns(top, across, skeletonOf);
  assert.ok(back.isAcross);
  assert.equal(back.across?.gables, undefined);
});
