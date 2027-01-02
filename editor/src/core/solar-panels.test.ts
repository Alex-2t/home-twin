// The solar panels on the roof (core/solar-panels.ts, D-153): on every typical house, under every form of roof, the panels lie
// on one slope whole, clear of its edges and of each other, and a block stays on the roof when the roof changes under it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFromPolygon, init} from '@matthewjacobson/str8';
import {HOMES} from '../../demo/homes.ts';
import {migrate} from './plan.ts';
import {readPlan} from './plan-file.ts';
import {pointIn} from './geometry.ts';
import {toSegment} from './roof-lines.ts';
import {roofShapes} from './roof.ts';
import {firstSkeleton, type RoofPlane, type RoofShape, type SkeletonOf} from './roof-shape.ts';
import {isSolarBlockKind, SOLAR_UNITS, type SolarKind} from './solar-kinds.ts';
import {blockAt, laidSolar, newSolarBlock, panelOutline, type LaidPanel} from './solar-panels.ts';
import {dwellingOf, storeysOf, withStoreyShown} from './storeys.ts';
import type {Plan, PlanInput, Point, RoofPlan, SolarBlock} from './types.ts';

await init();

const skeletonOf: SkeletonOf = outlines => firstSkeleton(outlines, rings => buildFromPolygon(rings));

const KINDS = Object.keys(SOLAR_UNITS) as SolarKind[];
const {width: SHORT, length: LONG} = SOLAR_UNITS.panel;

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

const flat = (points: ReadonlyArray<readonly number[]>): Point[] => points.map(([x, y]): Point => [x, y]);

/** The plane of roofing under a panel's middle. */
function planeUnder(shapes: RoofShape[], {middle}: LaidPanel): RoofPlane | undefined {
  return shapes
    .flatMap(shape => shape.planes)
    .find(plane => pointIn([middle[0], middle[1]], flat(plane.points)));
}

/**
 * How near the panel's corners come to the edges of the plane it lies on, metres of the plan; below 0: off it. `over`: how far
 * it stands off the roofing.
 */
function roomRound(plane: RoofPlane, panel: LaidPanel, over: number): number {
  const rings = [plane.points, ...plane.holes].map(flat);
  // the panel stands off the roofing along its normal, which on a steep slope moves it on the plan too: taken back
  const rise = plane.slope / Math.sqrt(1 + plane.slope * plane.slope);
  const corners = panelOutline(panel).map(([x, y]): Point => [
    x + plane.up[0] * rise * over,
    y + plane.up[1] * rise * over,
  ]);
  const isOn = corners.every(
    corner => pointIn(corner, rings[0]) && !rings.slice(1).some(hole => pointIn(corner, hole)),
  );
  if (!isOn) return -1;
  const away = corners.flatMap(corner =>
    rings.flatMap(ring => ring.map((from, i) => toSegment(corner, from, ring[(i + 1) % ring.length]))),
  );
  return Math.min(...away);
}

/** Points over a panel's face, a hand apart. */
function pointsOver(panel: LaidPanel): Point[] {
  const points: Point[] = [];
  for (let across = -0.48; across <= 0.48; across += 0.08) {
    for (let higher = -0.48; higher <= 0.48; higher += 0.08)
      points.push([
        panel.middle[0] + panel.along[0] * across * panel.width + panel.up[0] * higher * panel.length,
        panel.middle[1] + panel.along[1] * across * panel.width + panel.up[1] * higher * panel.length,
      ]);
  }
  return points;
}

/** Everything wrong with how the blocks lie, in words. */
function faultsOf(shapes: RoofShape[], roof: RoofPlan): string[] {
  const faults: string[] = [];
  const laid = laidSolar(shapes, roof.solar).flatMap(({kind, panels}) =>
    panels.map(panel => ({panel, unit: SOLAR_UNITS[kind]})),
  );
  const panels = laid.map(({panel}) => panel);
  laid.forEach(({panel, unit}, index) => {
    const plane = planeUnder(shapes, panel);
    if (!plane) {
      faults.push(`panel ${index} is off the roof`);
      return;
    }
    const room = roomRound(plane, panel, unit.over);
    // 20 cm on the slope is a little less on the plan where the slope is steep
    if (room < 0.09) faults.push(`panel ${index} is ${room.toFixed(2)} m from the edge`);
    const [x, y, h] = plane.points[0];
    const [px, py, ph] = panel.middle;
    const roofing = h + plane.slope * ((px - x) * plane.up[0] + (py - y) * plane.up[1]);
    // on a flat roof the middle is half the tilted length up
    const most = plane.slope < 0.01 ? unit.length / 2 : 0.35;
    if (ph <= roofing || ph > roofing + most)
      faults.push(`panel ${index} is ${ph - roofing} m over the roof`);
    for (const other of panels.slice(index + 1)) {
      if (Math.hypot(other.middle[0] - px, other.middle[1] - py) > 2 * unit.length + 2 * LONG) continue;
      const outline = panelOutline(other);
      if (pointsOver(panel).some(point => pointIn(point, outline)))
        faults.push(`panel ${index} is on another`);
    }
  });
  return faults;
}

test('on every typical house, under every form of roof, three blocks lie on the roof, clear of its edges and each other', async () => {
  for (const {id, plan} of await houses()) {
    for (const {name, roof} of FORMS) {
      const shapes = roofShapes(plan, roof, skeletonOf);
      const blocks: SolarBlock[] = [];
      for (let i = 0; i < 3; i++) {
        const block = newSolarBlock(shapes, {blocks});
        if (block) blocks.push(block);
      }
      const where = `${id}, ${name}`;
      assert.ok(blocks.length, `${where}: a block has room`);
      const solar = {blocks};
      assert.deepEqual(faultsOf(shapes, {...roof, solar}), [], where);
      // turned, and larger than the slope
      const large = {blocks: blocks.map((block, i) => ({...block, turn: i + 1, rows: 4, perRow: 9}))};
      assert.deepEqual(faultsOf(shapes, {...roof, solar: large}), [], `${where}, large`);
    }
  }
});

test('every kind of panel and collector lies on every form of roof the same way, beside the others', async () => {
  const all = await houses();
  for (const {id, plan} of all) {
    for (const {name, roof} of FORMS) {
      const shapes = roofShapes(plan, roof, skeletonOf);
      for (const kind of KINDS) {
        const blocks: SolarBlock[] = [];
        for (const next of [kind, 'panel', kind] as const) {
          const block = newSolarBlock(shapes, {blocks}, 0, 48, next);
          if (block) blocks.push(block);
        }
        const where = `${id}, ${name}, ${kind}`;
        assert.ok(blocks.length, `${where}: it has room`);
        assert.deepEqual(faultsOf(shapes, {...roof, solar: {blocks}}), [], where);
      }
    }
  }
});

test('a new block has its kind and as many units as is usual for it; the usual panel has no kind of its own', () => {
  const shapes = [onePlane(0.5)];
  for (const kind of KINDS) {
    const block = newSolarBlock(shapes, undefined, 0, 48, kind);
    assert.ok(block, kind);
    assert.equal(block.kind, kind === 'panel' ? undefined : kind);
    assert.deepEqual([block.rows, block.perRow], [SOLAR_UNITS[kind].newRows, SOLAR_UNITS[kind].newPerRow]);
    assert.equal(laidSolar(shapes, {blocks: [block]})[0].kind, kind);
  }
  assert.equal(isSolarBlockKind('tubes'), true);
  for (const unknown of ['panel', 'toString', '', null, 3]) assert.equal(isSolarBlockKind(unknown), false);
});

test('a new block with little room beside another is a whole rectangle, with no panel on its own', () => {
  const shapes = [onePlane(0.5)];
  const first: SolarBlock = {at: [5, 3], rows: 2, perRow: 3, turn: 1};
  const block = newSolarBlock(shapes, {blocks: [first]});
  assert.ok(block);
  const added = laidSolar(shapes, {blocks: [first, block]})[1];
  assert.equal(added.panels.length, block.rows * block.perRow);
  assert.ok(added.panels.length >= 4, `${added.panels.length} panels`);
});

test('tubes, and collectors with a tank, stay the right way up however the block is turned', () => {
  for (const kind of ['tubes', 'plateTank', 'tubesTank'] as const) {
    const {width, length} = SOLAR_UNITS[kind];
    const [laid] = laidSolar([onePlane(0.5)], {blocks: [{at: [5, 3], rows: 1, perRow: 1, turn: 1, kind}]});
    assert.deepEqual([laid.panels[0].width, laid.panels[0].length], [width, length], kind);
  }
});

test('on a flat roof collectors are tilted more than panels, and the mats of a pool lie flat', () => {
  const tilt = (kind: SolarKind): number => {
    const own = kind === 'panel' ? {} : {kind};
    const [laid] = laidSolar([onePlane(0)], {blocks: [{at: [5, 3], rows: 1, perRow: 1, ...own}]});
    return Math.round((Math.asin(laid.panels[0].up[2]) * 180) / Math.PI);
  };
  assert.deepEqual(
    [tilt('panel'), tilt('black'), tilt('plate'), tilt('tubes'), tilt('pool')],
    [12, 12, 40, 40, 0],
  );
});

test('a block stays on the roof when its form or its slope changes', async () => {
  const [{plan}] = await houses();
  const gable: RoofPlan = {form: 'gable'};
  const block = newSolarBlock(roofShapes(plan, gable, skeletonOf), undefined);
  assert.ok(block);
  const solar = {blocks: [block]};
  for (const {name, roof} of FORMS) {
    for (const pitch of [undefined, 15, 45]) {
      const shapes = roofShapes(plan, {...roof, pitch}, skeletonOf);
      const [laid] = laidSolar(shapes, solar);
      assert.ok(laid?.panels.length, `${name} at ${pitch}: it has panels`);
      assert.deepEqual(faultsOf(shapes, {...roof, solar}), [], `${name} at ${pitch}`);
    }
  }
});

/** A roof of one plane: 10 m along x, 6 m on the plan up y, rising by `slope`. */
function onePlane(slope: number, up: Point = [0, 1]): RoofShape {
  const at = ([x, y]: Point): [number, number, number] => [x, y, 3 + slope * (x * up[0] + y * up[1])];
  const plane: RoofPlane = {
    points: [at([0, 0]), at([10, 0]), at([10, 6]), at([0, 6])],
    holes: [],
    along: [up[1], -up[0]],
    up,
    slope,
  };
  const nothing = {walls: [], copings: [], eaves: [], rakes: [], ridges: [], valleys: [], edges: []};
  return {planes: [plane], ...nothing, outline: [flat(plane.points)]};
}

test('a block with room at its place lies there; at the edge it moves in, and one too large leaves panels out', () => {
  const shapes = [onePlane(0.5)];
  const block: SolarBlock = {at: [5, 3], rows: 2, perRow: 3};
  const [there] = laidSolar(shapes, {blocks: [block]});
  assert.equal(there.panels.length, 6);
  assert.deepEqual(
    there.place.map(x => +x.toFixed(6)),
    [5, 3],
  );
  const [moved] = laidSolar(shapes, {blocks: [{...block, at: [0, 0]}]});
  assert.equal(moved.panels.length, 6, 'all of them, moved in from the corner');
  assert.ok(moved.place[0] < 2.1 && moved.place[1] < 1.9, `no further than it has to: ${moved.place}`);
  // up a slope of 6 m on the plan (6.7 m of roofing) three rows have room, the fourth has not
  const [tall] = laidSolar(shapes, {blocks: [{...block, rows: 4}]});
  assert.equal(tall.panels.length, 9);
});

test('a second block over the first one moves beside it', () => {
  const shapes = [onePlane(0.5)];
  const block: SolarBlock = {at: [5, 3], rows: 1, perRow: 3};
  const blocks = laidSolar(shapes, {blocks: [block, block]});
  assert.deepEqual(
    blocks.map(({panels}) => panels.length),
    [3, 3],
  );
  assert.deepEqual(faultsOf(shapes, {form: 'shed', solar: {blocks: [block, block]}}), []);
});

test('blocks saved side by side, to the centimetre, open where they were', () => {
  // the second and the third just touch the one before: a search more exact than the saved places takes them for overlapping
  const blocks: SolarBlock[] = [
    {kind: 'plate', rows: 1, perRow: 3, at: [7.9, 4.3]},
    {kind: 'plate', rows: 2, perRow: 1, at: [5.6, 3.56]},
    {rows: 2, perRow: 2, at: [7.9, 2.06]},
    {rows: 2, perRow: 2, at: [3.28, 4.27]},
  ];
  const polygon: Point[] = [
    [0, 0],
    [10, 0],
    [10, 6],
    [0, 6],
  ];
  const plan = readPlan(
    JSON.stringify({rooms: [{id: 'room', polygon}], roof: {form: 'flat', solar: {blocks}}}),
  );
  const laid = laidSolar(roofShapes(plan, plan.roof!, skeletonOf), plan.roof!.solar);
  assert.deepEqual(
    laid.map(({panels}) => panels.length),
    [3, 2, 4, 4],
  );
  for (const {index, place} of laid) {
    const {at} = blocks[index];
    assert.ok(Math.hypot(place[0] - at[0], place[1] - at[1]) < 0.01, `${index}: ${place}`);
  }
});

test('a turned block lies on its long side; on a flat roof its rows face another side of the house', () => {
  const block: SolarBlock = {at: [5, 3], rows: 1, perRow: 2};
  const [upright] = laidSolar([onePlane(0.5)], {blocks: [block]});
  const [lying] = laidSolar([onePlane(0.5)], {blocks: [{...block, turn: 1}]});
  assert.deepEqual([upright.panels[0].width, upright.panels[0].length], [SHORT, LONG]);
  assert.deepEqual([lying.panels[0].width, lying.panels[0].length], [LONG, SHORT]);
  /** The way the panels of a flat roof face, to whole numbers. */
  const facing = (turn: number, north = 0): number[] => {
    const [laid] = laidSolar([onePlane(0)], {blocks: [{...block, turn}]}, north);
    assert.ok(laid.onRacks);
    return [-laid.panels[0].up[0], -laid.panels[0].up[1]].map(way => Math.round(way) + 0);
  };
  assert.deepEqual(facing(0), [0, -1], 'south, the bottom of the plan');
  assert.deepEqual(facing(1), [1, 0]);
  assert.deepEqual(facing(2), [0, 1]);
  assert.deepEqual(facing(0, 90), [-1, 0], 'with north to the right of the plan, south is on the left');
});

test('a new block goes to the slope towards the midday sun, on either side of the equator', () => {
  // one slope faces the bottom of the plan, the other its top
  const south = onePlane(0.6, [0, 1]);
  const north = onePlane(0.6, [0, -1]);
  north.planes[0].points = north.planes[0].points.map(([x, y, h]) => [x, y + 6, h]);
  const shapes = [north, south];
  const inEurope = newSolarBlock(shapes, undefined, 0, 48);
  const inAustralia = newSolarBlock(shapes, undefined, 0, -34);
  assert.ok(inEurope && inEurope.at[1] < 6);
  assert.ok(inAustralia && inAustralia.at[1] > 6);
  // with north at the bottom of the plan it is the other way round
  const turned = newSolarBlock(shapes, undefined, 180, 48);
  assert.ok(turned && turned.at[1] > 6);
  const onDeck = newSolarBlock([onePlane(0)], undefined, 0, -34);
  assert.equal(onDeck?.turn, 2, 'a flat roof’s rows face north');
});

test('a roof with no room for one panel gets no block', () => {
  const tiny = onePlane(0.5);
  tiny.planes[0].points = [
    [0, 0, 3],
    [1.2, 0, 3],
    [1.2, 1.5, 3.75],
    [0, 1.5, 3.75],
  ];
  assert.equal(newSolarBlock([tiny], undefined), null);
  assert.deepEqual(laidSolar([tiny], {blocks: [{at: [0, 0], rows: 1, perRow: 1}]}), []);
});

test('a block tells the rows it has room for, fewer than it was given on a small slope', () => {
  const small = onePlane(0.5);
  small.planes[0].points = [
    [0, 0, 3],
    [4, 0, 3],
    [4, 2, 4],
    [0, 2, 4],
  ];
  const [block] = laidSolar([small], {blocks: [{at: [2, 1], rows: 3, perRow: 6}]});
  assert.deepEqual([block.rows, block.perRow, block.panels.length], [1, 3, 3]);
});

test('the block under a point is found on the plan, and in the 3D at the height of its panels only', () => {
  const blocks = laidSolar([onePlane(0.5)], {blocks: [{at: [3, 3], rows: 1, perRow: 2}]});
  const [x, y, h] = blocks[0].panels[0].middle;
  assert.equal(blockAt(blocks, [x, y])?.index, 0);
  assert.equal(blockAt(blocks, [x, y], h)?.index, 0);
  assert.equal(blockAt(blocks, [x, y], h - 3), null);
  assert.equal(blockAt(blocks, [9, 3]), null);
  // a block of an even number is pressed in its middle: that is a gap between two panels
  assert.equal(blockAt(blocks, blocks[0].place)?.index, 0);
});
