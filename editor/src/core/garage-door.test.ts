// Garage doors (D-148): the door's shape across its wall, its sections shut and open, and how the drawn door follows HA.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  GARAGE_DOOR,
  CATCH_UP_MS,
  LONGEST_FRAME_MS,
  frameSteps,
  garageDoorMoving,
  garageDoorShape,
  isGarageDoor,
  liftsOut,
  openReach,
  sectionPoses,
  stepGarageDoor,
  trackPoint,
  turnGarageDoor,
} from './garage-door.ts';
import type {GarageDoorMotion, GarageDoorShape} from './garage-door.ts';
import {drivenGarageDoors} from './garage-driver.ts';
import type {Opening, Outline, PlacedOpening, Room} from './types.ts';

const CLOSE = 1e-9;
const near = (actual: number, expected: number, tolerance = 1e-6): void =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);

test('a usual garage door: four sections, the tracks bent as tight as the ceiling leaves room for the opener', () => {
  const underLowCeiling = garageDoorShape(0, 2.1, 2.6);
  assert.equal(underLowCeiling.sections, 4);
  near(underLowCeiling.bendRadius, 2.6 - GARAGE_DOOR.ceilingGap - 2.1);
  const underHighCeiling = garageDoorShape(0, 2.1, 3);
  near(underHighCeiling.bendRadius, GARAGE_DOOR.bendRadius);
  const upToTheCeiling = garageDoorShape(0, 2.6, 2.6);
  near(upToTheCeiling.bendRadius, GARAGE_DOOR.leastBendRadius);
  assert.equal(garageDoorShape(0, 3.2, 4).sections, 6);
  assert.equal(garageDoorShape(0, 0.9, 2.6).sections, GARAGE_DOOR.fewestSections);
});

test('the tracks run up the opening, round the bend and on level, with no step at the joints', () => {
  const shape = garageDoorShape(0, 2.1, 2.6);
  const rise = shape.top - shape.bottom;
  const bendEnd = rise + (Math.PI / 2) * shape.bendRadius;
  for (const joint of [rise, bendEnd]) {
    const before = trackPoint(shape, joint - 1e-7);
    const after = trackPoint(shape, joint + 1e-7);
    near(before.into, after.into, 1e-5);
    near(before.y, after.y, 1e-5);
  }
  assert.deepEqual(trackPoint(shape, 0), {into: 0, y: 0});
  const level = trackPoint(shape, bendEnd + 1);
  near(level.y, shape.top + shape.bendRadius);
  near(level.into, shape.bendRadius + 1);
});

test('shut, the sections stand one on another in the opening; open, the opening is clear and they lie under the ceiling', () => {
  const shape: GarageDoorShape = garageDoorShape(0, 2.1, 2.6);
  const sectionHeight = (shape.top - shape.bottom) / shape.sections;
  sectionPoses(shape, 0).forEach((pose, index) => {
    near(pose.tilt, 0);
    near(pose.into, 0);
    near(pose.y, (index + 0.5) * sectionHeight);
    near(pose.length, sectionHeight);
  });
  const open = sectionPoses(shape, 1);
  for (const pose of open) {
    // the section's lowest edge: its middle less half its length, as tilted
    const lowestEdge = pose.y - (pose.length / 2) * Math.cos(pose.tilt);
    assert.ok(lowestEdge >= shape.top - CLOSE, `a section hangs into the opening: ${lowestEdge}`);
  }
  // the sections meet at their joints, at any opening: each one's upper end is the next one's lower end
  for (const share of [0, 0.2, 0.55, 0.8, 1]) {
    const poses = sectionPoses(shape, share);
    const end = (index: number, sign: 1 | -1): [number, number] => {
      const pose = poses[index];
      const half = (sign * pose.length) / 2;
      return [pose.into + half * Math.sin(pose.tilt), pose.y + half * Math.cos(pose.tilt)];
    };
    for (let index = 0; index + 1 < poses.length; index++) {
      const upper = end(index, 1);
      const nextLower = end(index + 1, -1);
      near(upper[0], nextLower[0]);
      near(upper[1], nextLower[1]);
    }
  }
  // all but the lowest lie (near enough) flat on the level tracks; the lowest is still round the bend
  for (const pose of open.slice(1)) {
    near(pose.tilt, Math.PI / 2, 0.01);
    near(pose.y, shape.top + shape.bendRadius, 0.005);
  }
  // half open: the lower half of the opening is clear, the sections above it still upright
  const half = sectionPoses(shape, 0.5);
  near(half[0].y, (shape.top - shape.bottom) / 2 + sectionHeight / 2);
  near(half[0].tilt, 0);
});

test('the open door reaches into the garage as far as its height, less the bend', () => {
  const shape = garageDoorShape(0, 2.1, 2.6);
  const rise = shape.top - shape.bottom;
  near(openReach(shape), shape.bendRadius + rise - (Math.PI / 2) * shape.bendRadius);
});

test('a garage door is a door marked garage; "Rotate" turns the side it lifts into', () => {
  const door: Opening = {
    id: 'op_1',
    kind: 'door',
    at: {room: 'g', edge: 0, s0: 1, s1: 3.5, d: 0},
    garage: true,
    swing: 1,
  };
  assert.equal(isGarageDoor(door), true);
  assert.equal(isGarageDoor({kind: 'window', garage: true}), false);
  assert.equal(isGarageDoor({kind: 'door'}), false);
  assert.equal(liftsOut(door), false);
  turnGarageDoor(door);
  assert.equal(liftsOut(door), true);
  turnGarageDoor(door);
  assert.equal(liftsOut(door), false);
});

/** Runs a door's motion frame by frame (60 a second) for up to `forMs`: → the time it took to stop, and every position drawn. */
function run(motion: GarageDoorMotion, forMs: number): {stoppedAt: number | null; shown: number[]} {
  const frameMs = 1000 / 60;
  const shown: number[] = [];
  for (let now = frameMs; now <= forMs; now += frameMs) {
    const moving = stepGarageDoor(motion, now, frameMs);
    shown.push(motion.shown);
    if (!moving) return {stoppedAt: now, shown};
  }
  return {stoppedAt: null, shown};
}

test('the drawn door goes up at its opener’s pace, never past where HA says, and stops there', () => {
  const motion: GarageDoorMotion = {shown: 0, velocity: 0, reported: 1, reportedAt: 0, heading: 0};
  const {stoppedAt, shown} = run(motion, 3 * GARAGE_DOOR.travelMs);
  assert.ok(stoppedAt != null);
  assert.ok(stoppedAt > GARAGE_DOOR.travelMs && stoppedAt < GARAGE_DOOR.travelMs + 2000, `${stoppedAt}`);
  assert.equal(motion.shown, 1);
  assert.ok(shown.every((value, index) => value <= 1 && (index === 0 || value >= shown[index - 1])));
  assert.equal(garageDoorMoving(motion), false);
});

test('while HA says the opener runs, the door glides past its last reported place, but not far', () => {
  const motion: GarageDoorMotion = {shown: 0.4, velocity: 0, reported: 0.4, reportedAt: 0, heading: 1};
  run(motion, 5000);
  const leadAtMost = 1500 / GARAGE_DOOR.travelMs;
  assert.ok(motion.shown > 0.4 && motion.shown <= 0.4 + leadAtMost + CLOSE, `${motion.shown}`);
  assert.equal(garageDoorMoving(motion), true);
  // the opener stops: the door comes back to where HA says it is
  motion.heading = 0;
  const {stoppedAt} = run(motion, 10000);
  assert.ok(stoppedAt != null);
  assert.equal(motion.shown, 0.4);
});

test('a long frame (the page in the background) moves the door no further than the longest frame would', () => {
  const motion: GarageDoorMotion = {
    shown: 0,
    velocity: 1 / GARAGE_DOOR.travelMs,
    reported: 1,
    reportedAt: 0,
    heading: 0,
  };
  stepGarageDoor(motion, LONGEST_FRAME_MS, LONGEST_FRAME_MS);
  assert.ok(motion.shown <= LONGEST_FRAME_MS / GARAGE_DOOR.travelMs + CLOSE);
});

test('a slow tablet’s frame is cut into steps as long as the time gone, so its door keeps up with the real one', () => {
  assert.deepEqual(frameSteps(16), [16]);
  assert.deepEqual(frameSteps(250), [100, 100, 50]);
  assert.deepEqual(frameSteps(0), []);
  // the page was in the background for a minute: it catches up a second, then goes on from there
  assert.equal(
    frameSteps(60000).reduce((sum, stepMs) => sum + stepMs, 0),
    CATCH_UP_MS,
  );
  assert.ok(frameSteps(60000).every(stepMs => stepMs <= LONGEST_FRAME_MS));
  // drawn 4 times a second, the door is up as soon as one drawn 60 times a second is (within a frame)
  const stoppedAt = (framesPerSecond: number): number | null => {
    const motion: GarageDoorMotion = {shown: 0, velocity: 0, reported: 1, reportedAt: 0, heading: 0};
    const frameMs = 1000 / framesPerSecond;
    let steppedAt = 0;
    for (let now = frameMs; now <= 3 * GARAGE_DOOR.travelMs; now += frameMs) {
      let moving = true;
      let at = steppedAt;
      for (const stepMs of frameSteps(now - steppedAt)) {
        at += stepMs;
        moving = stepGarageDoor(motion, at, stepMs);
        if (!moving) break;
      }
      steppedAt = now;
      if (!moving) return now;
    }
    return null;
  };
  const smooth = stoppedAt(60);
  const slow = stoppedAt(4);
  assert.ok(smooth != null && slow != null);
  assert.ok(Math.abs(slow - smooth) <= 250, `${slow} vs ${smooth}`);
});

test('a floor’s garage doors: shut in their facade when built, up under the ceiling when Home Assistant says so', () => {
  const opening = {
    id: 'car',
    kind: 'door',
    garage: true,
    a: [0.5, 0],
    b: [3, 0],
    bottom: 0,
    top: 2.1,
    at: {room: 'garage', edge: 0, s0: 0.5, s1: 3, d: 0},
  } as unknown as PlacedOpening;
  const outline: Outline = [
    [0, 0],
    [4, 0],
    [4, 6],
    [0, 6],
  ];
  const home = new THREE.Group();
  const facade = new THREE.Group();
  const named = new Set<string>();
  const garages = drivenGarageDoors((_part, id) => named.add(id));
  const highest = (group: THREE.Object3D): number => new THREE.Box3().setFromObject(group).max.y;
  garages.rebuild(
    {
      rooms: [{id: 'garage', name: 'Garage', polygon: outline} as Room],
      openings: [opening],
      home,
      facadeOf: () => facade,
      lookOf: () => null,
      faceOf: () => 0.05,
      isClear: () => true,
      stillPane: () => undefined,
      glass: new THREE.MeshStandardMaterial(),
    },
    2.7,
  );
  assert.deepEqual([...named], ['car']);
  assert.ok(highest(facade) > 2, 'shut: the sections fill the opening');
  // first told: where it is, at once; then it glides there
  assert.equal(garages.setStates([{opening: 'car', open: 0}], false), false);
  assert.equal(garages.setStates([{opening: 'car', open: 1}], false), true);
  // a second one while it is on its way is not a new beginning
  assert.equal(garages.setStates([{opening: 'car', open: 1}], false), false);
  garages.setStates([{opening: 'car', open: 1}], true);
  assert.equal(garages.step(), false, 'with reduced motion it is there already');
});
