// The room under and over a staircase, and the spiral one (core/stairs.ts, layout.ts). A user's vacuum station under an open
// staircase was marked as overlapping it, as anything under the stairs was (a report of 2026-12-23).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {area} from './geometry.ts';
import {STAIR_MODELS, byId} from './catalog.ts';
import {makeObject} from './furniture3d.ts';
import {furnitureConflicts, stackOf, stepsOverThings} from './layout.ts';
import {migrate} from './plan.ts';
import {planFurniture, planWalls} from './plan-scene.ts';
import {growRound, itemStairLayout, stairLines, stairSlices, stairSteps} from './stairs.ts';
import {placeNewStairs, snapKeepingTurn} from './stairs-place.ts';
import {vacuumMap} from './vacuum-route.ts';
import type {FurnitureItem, Plan} from './types.ts';

/** A straight staircase 3.2 m long, its foot at y 1 and its top at y 4.2, against the west wall of a hall. */
const STAIRS: FurnitureItem = {
  id: 'st',
  model: 'stairs',
  x: 0.51,
  y: 2.6,
  w: 0.9,
  d: 3.2,
  h: 2.82,
  rot: 0,
  v: 'open',
};
const SPIRAL: FurnitureItem = {
  id: 'sp',
  model: 'stairsSpiral',
  x: 3,
  y: 3,
  w: 1.6,
  d: 1.6,
  h: 2.82,
  rot: 0,
  v: 'open',
};

/** A hall of 6 × 6 m with these things in it. */
function hall(...furniture: FurnitureItem[]): Plan {
  const plan = migrate({
    rooms: [
      {
        id: 'hall',
        name: 'Hall',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 6],
          [0, 6],
        ],
      },
    ],
    openings: [],
    furniture: [],
  });
  plan.furniture.push(...structuredClone(furniture));
  return plan;
}
/** A thing of a model at a place, `h` high. */
const thing = (
  model: string,
  x: number,
  y: number,
  h: number,
  more: Partial<FurnitureItem> = {},
): FurnitureItem => ({
  id: 'thing',
  model,
  x,
  y,
  w: 0.38,
  d: 0.5,
  h,
  rot: 0,
  ...more,
});

test('a vacuum’s station under the stairs is no overlap, where it is lower than the steps over it', () => {
  for (const v of ['open', 'solid']) {
    const stairs = {...STAIRS, v};
    // under the steps about 1.2 m high, and under the first one
    const under = hall(stairs, thing('robotVacuum', 0.5, 2.5, 0.12));
    assert.deepEqual([...furnitureConflicts(under)], [], v);
    const atFoot = hall(stairs, thing('robotVacuum', 0.5, 1.2, 0.12, {h: 0.2}));
    assert.equal(furnitureConflicts(atFoot).get('thing'), 'overlaps “Staircase”', v);
    assert.equal(furnitureConflicts(atFoot).get('st'), 'overlaps “Robot vacuum”', v);
  }
});

test('a cabinet under the stairs: marked where it goes through the steps, not under the high end', () => {
  const tall = {w: 0.6, d: 0.6};
  assert.deepEqual([...furnitureConflicts(hall(STAIRS, thing('washer', 0.5, 3.8, 0.85, tall)))], []);
  const low = furnitureConflicts(hall(STAIRS, thing('washer', 0.5, 2, 0.85, tall)));
  assert.equal(low.get('thing'), 'overlaps “Staircase”');
});

test('a picture hangs along the way up; one the steps go through is marked', () => {
  const frame = {w: 0.5, d: 0.03, rot: 90};
  const over = thing('picture', 0.08, 2, 0.5, {...frame, z: 1.6});
  assert.deepEqual([...furnitureConflicts(hall(STAIRS, over))], []);
  const through = thing('picture', 0.08, 3, 0.5, {...frame, z: 1.6});
  assert.equal(furnitureConflicts(hall(STAIRS, through)).get('thing'), 'overlaps “Staircase”');
});

test('the panel leads from the staircase to the thing under it, and back', () => {
  const plan = hall(STAIRS, thing('robotVacuum', 0.5, 2.5, 0.12));
  for (const item of plan.furniture)
    assert.deepEqual(
      stackOf(plan, item)
        .map(each => each.id)
        .sort(),
      ['st', 'thing'],
    );
});

/** Whether a level ray through the staircase from its side, at a height over a place, meets nothing. */
function seenThrough(item: FurnitureItem, z: number, height: number): boolean {
  const object = makeObject(item);
  object.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(-3, height, z), new THREE.Vector3(1, 0, 0));
  return ray.intersectObject(object, true).length === 0;
}

test('closed steps leave room in the 3D over the thing under them, and only there', () => {
  const stairs = {...STAIRS, v: 'solid'};
  const plan = hall(stairs, thing('robotVacuum', 0.5, 2.6, 0.12));
  const [drawn] = planFurniture(plan, {open: new Map()});
  assert.ok(drawn.hollow?.length);
  assert.ok(seenThrough(drawn, 0, 0.3), 'over the station');
  assert.ok(!seenThrough(drawn, 1, 0.3), 'nearer the foot');
  assert.ok(!seenThrough(stairs, 0, 0.3), 'nothing under it: closed down to the floor');
  // floating steps have room under them as they are; a mat is no thing to make room for
  assert.deepEqual(stepsOverThings(plan, STAIRS), []);
  assert.deepEqual(stepsOverThings(hall(stairs, thing('rug', 0.5, 2.6, 0.012)), stairs), []);
});

test('a robot vacuum drives off its station under the stairs', () => {
  const station = thing('robotVacuum', 0.5, 2.6, 0.12, {w: 0.38, d: 0.52, rot: 90});
  for (const v of ['open', 'solid']) {
    const plan = hall({...STAIRS, v}, station);
    const map = vacuumMap(plan, planWalls(plan).g, plan.furniture[1]);
    assert.ok(map, v);
  }
});

test('a new staircase is not put over a thing, though it would fit under the steps', () => {
  const things = [0.6, 1.7, 2.8, 3.9, 5].map((y, i) => thing('robotVacuum', 0.4, y, 0.12, {id: `west${i}`}));
  const plan = hall(...things);
  const place = placeNewStairs(plan, {...STAIRS, id: 'new'}, plan.rooms);
  assert.ok(place && place.x > 1.4, JSON.stringify(place));
});

test('a spiral staircase: steps once round a post, each higher than the last, the landing at the top', () => {
  const {wedges, rise, steps} = itemStairLayout(SPIRAL);
  assert.ok(rise > 0.18 && rise < 0.24, String(rise));
  assert.equal(wedges.length, steps);
  wedges.forEach((wedge, i) => {
    assert.equal(wedge.at, i + 1);
    assert.ok(Math.abs(wedge.from - (i ? wedges[i - 1].to : 0)) < 1e-9);
  });
  assert.ok(Math.abs(wedges[wedges.length - 1].to - 2 * Math.PI) < 1e-9);
  assert.ok(Math.abs(steps * rise - SPIRAL.h) < 1e-9);
  // its steps cover its round footprint, and nothing twice
  const covered = stairSlices(SPIRAL).reduce((sum, slice) => sum + Math.abs(area(slice.ring)), 0);
  assert.ok(Math.abs(covered - Math.PI * 0.8 ** 2) < 0.02, String(covered));
  // a low one goes round only a part of the way: its steps stay steps
  const low = itemStairLayout({...SPIRAL, h: 0.9}).wedges;
  assert.ok(low[low.length - 1].to < Math.PI);
});

test('a spiral staircase goes up from its left side round by the back to the front; mirrored, the other way', () => {
  const {walk} = stairLines(SPIRAL);
  const [first, last] = [walk[0], walk[walk.length - 1]];
  // its front is to the south (y down to 2.2): the first step is on the left, just past the middle; the landing in front
  assert.ok(first[0] < 2.6 && first[1] > SPIRAL.y, JSON.stringify(first));
  assert.ok(last[1] < SPIRAL.y - 0.2, JSON.stringify(last));
  const mirrored = stairLines({...SPIRAL, mx: true}).walk;
  assert.ok(mirrored[0][0] > 3.4);
});

test('a spiral staircase has room under its higher steps, and stands in a round place in a corner', () => {
  // behind the post on the right the steps are over 1 m high; at the left they start
  const high = hall(SPIRAL, thing('robotVacuum', 3.5, 3, 0.12, {w: 0.3, d: 0.3}));
  assert.deepEqual([...furnitureConflicts(high)], []);
  const low = hall(SPIRAL, thing('ottoman', 2.5, 3.1, 0.4, {w: 0.3, d: 0.3}));
  assert.equal(furnitureConflicts(low).get('thing'), 'overlaps “Spiral staircase”');
  // turned at any angle, it slides flush into the corner
  const turned = {...SPIRAL, rot: 30};
  const placed = snapKeepingTurn(hall(turned), turned, [0.95, 0.9], 0.25);
  assert.deepEqual([placed.x, placed.y], [0.853, 0.853]);
  assert.deepEqual([...furnitureConflicts(hall({...turned, x: placed.x, y: placed.y}))], []);
});

test('a spiral staircase stretched by a handle stays round, its left and its back where they were', () => {
  const grown = {...SPIRAL};
  growRound(grown, SPIRAL, 2);
  assert.deepEqual([grown.w, grown.d], [2, 2]);
  assert.ok(Math.abs(grown.x - grown.w / 2 - (SPIRAL.x - SPIRAL.w / 2)) < 1e-9);
  assert.ok(Math.abs(grown.y + grown.d / 2 - (SPIRAL.y + SPIRAL.d / 2)) < 1e-9);
});

test('every staircase is drawn at its size, closed and open, and its steps are where its plan has them', () => {
  for (const model of STAIR_MODELS) {
    const entry = byId(model)!;
    for (const [v] of entry.vars!) {
      const item: FurnitureItem = {...STAIRS, model, w: entry.w, d: entry.d, v: String(v), x: 0, y: 0};
      const object = makeObject(item);
      assert.ok(!object.userData.plainBox, `${model} ${v}`);
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      assert.ok(size.x < entry.w + 0.08 && size.z < entry.d + 0.08, `${model} ${v}: ${size.toArray()}`);
      assert.ok(box.min.y > -0.01, `${model} ${v}`);
      object.updateMatrixWorld(true);
      // straight down onto the middle of each step: its top is met at the height the plan has
      for (const {ring, top} of stairSteps(item)) {
        const middle = ring.reduce(([x, y], p) => [x + p[0] / ring.length, y + p[1] / ring.length], [0, 0]);
        const from = new THREE.Vector3(middle[0], top + 0.3, -middle[1]);
        const hits = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObject(object, true);
        assert.ok(
          hits.length && Math.abs(hits[0].point.y - top) < 0.02,
          `${model} ${v} at ${top.toFixed(2)}`,
        );
      }
    }
  }
});
