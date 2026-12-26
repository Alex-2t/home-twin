// The eye's motion inside the home (eye-walk.ts): the ways walked, the turns, the keys, a staircase with the floor changing
// half way along it, and reduced motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import {stickTilt} from './eye-input.ts';
import {EyeWalk, LEVEL_PITCH, NO_KEYS, halfTurn} from './eye-walk.ts';
import {CELL_M} from './floor-grid.ts';
import {FREE} from './walk-map.ts';
import type {WalkKeys} from './eye-walk.ts';
import type {ClimbPoint} from './stairs.ts';
import type {WalkMap} from './walk-map.ts';

const FRAME_S = 1 / 60;
const LONGEST_S = 10;

// an open floor 10 × 10 m
function openFloor(): WalkMap {
  const cols = 10 / CELL_M;
  const count = cols * cols;
  return {
    x0: 0,
    y0: 0,
    cols,
    rows: cols,
    ground: new Uint8Array(count).fill(FREE),
    free: new Uint8Array(count).fill(1),
    standable: new Uint8Array(count).fill(1),
    weight: new Float32Array(count).fill(1),
    room: new Int16Array(count),
    part: new Int32Array(count),
  };
}

const eyeAt = (reducedMotion = false): EyeWalk => {
  const walk = new EyeWalk(openFloor, () => reducedMotion);
  walk.place({p: [2, 2], z: 0, yaw: 0, pitch: LEVEL_PITCH});
  return walk;
};

/** Frames until it stands still; → how long it took, seconds. each: called after every frame. */
function untilStill(walk: EyeWalk, each: () => void = () => {}): number {
  let elapsed = 0;
  while (walk.step(FRAME_S)) {
    each();
    elapsed += FRAME_S;
    assert.ok(elapsed < LONGEST_S, 'it stops');
  }
  return elapsed;
}

const near = (value: number, expected: number, tolerance: number, what: string): void =>
  assert.ok(Math.abs(value - expected) < tolerance, `${what}: ${value}, not ${expected}`);

test('a way is walked to its end, turning to it, with no leap on the way', () => {
  const walk = eyeAt();
  let ended = 0;
  walk.walk(
    [
      [5, 2],
      [5, 6],
    ],
    {turning: true, endYaw: Math.PI, onEnd: () => ended++},
  );
  let before = [...walk.eye.p];
  untilStill(walk, () => {
    const {p} = walk.eye;
    assert.ok(Math.hypot(p[0] - before[0], p[1] - before[1]) < 0.15, 'a leap');
    before = [...p];
  });
  assert.deepEqual(walk.eye.p, [5, 6]);
  near(Math.cos(walk.eye.yaw), -1, 0.01, 'looks where it was asked to at the end');
  assert.equal(ended, 1);
  assert.ok(!walk.onWay());
});

test('a hand that turns the view on the way keeps it', () => {
  const walk = eyeAt();
  walk.walk([[6, 2]], {turning: true, endYaw: Math.PI / 2});
  walk.step(FRAME_S);
  walk.look(1, 0);
  untilStill(walk);
  near(walk.eye.yaw, -1, 0.05, 'the way no longer turns it');
  assert.deepEqual(walk.eye.p, [6, 2]);
});

test('one looks neither over the top nor under the feet', () => {
  const walk = eyeAt();
  walk.look(0, 10);
  untilStill(walk);
  assert.ok(walk.eye.pitch < Math.PI / 2);
  walk.look(0, -20);
  untilStill(walk);
  assert.ok(walk.eye.pitch > -Math.PI / 2);
});

test('the keys walk while they are held, and leave a way', () => {
  const walk = eyeAt();
  walk.walk([[2, 8]]);
  walk.step(FRAME_S);
  walk.hold({...NO_KEYS, ahead: 1});
  assert.ok(!walk.onWay());
  for (let i = 0; i < 60; i++) walk.step(FRAME_S);
  assert.ok(walk.eye.p[0] > 3, 'ahead is along x');
  near(walk.eye.p[1], 2, 0.1, 'and only there');
  walk.hold(NO_KEYS);
  assert.ok(untilStill(walk) < 1, 'let go, it stops soon');
  // to the right of someone looking along x is down the plan
  const from = walk.eye.p[1];
  walk.hold({...NO_KEYS, right: 1});
  for (let i = 0; i < 30; i++) walk.step(FRAME_S);
  assert.ok(walk.eye.p[1] < from - 0.2);
});

/** How far one gets by the keys in half a second from a standstill, metres, and which way: degrees to the left of ahead. */
function wentBy(keys: Partial<WalkKeys>): {metres: number; degrees: number} {
  const walk = eyeAt();
  walk.place({p: [5, 5], z: 0, yaw: 0, pitch: LEVEL_PITCH});
  walk.hold({...NO_KEYS, ...keys});
  for (let i = 0; i < 30; i++) walk.step(FRAME_S);
  const [x, y] = [walk.eye.p[0] - 5, walk.eye.p[1] - 5];
  return {metres: Math.hypot(x, y), degrees: (Math.atan2(y, x) * 180) / Math.PI};
}

test('two keys at once walk at 45° between them, as fast as one', () => {
  const alone = wentBy({ahead: 1}).metres;
  const ways: Array<[number, number, number]> = [
    [1, 1, -45],
    [1, -1, 45],
    [-1, 1, -135],
    [-1, -1, 135],
  ];
  for (const [ahead, right, expected] of ways) {
    const {metres, degrees} = wentBy({ahead, right});
    near(degrees, expected, 0.5, `ahead ${ahead}, right ${right}`);
    near(metres, alone, 0.01, 'no faster and no slower');
  }
  near(wentBy({ahead: 1, right: 1, fast: true}).metres / alone, 1.9, 0.01, 'hurrying');
  assert.equal(wentBy({fast: true}).metres, 0, 'to hurry is not to go');
});

test('the joystick walks at the tilt asked for, even diagonally or beyond the rim', () => {
  const travel = 30;
  const full = wentBy({ahead: 1}).metres;
  assert.equal(wentBy(stickTilt(3, -2, travel)).metres, 0, 'a thumb resting near the centre');
  const slow = wentBy(stickTilt(0, -18, travel));
  near(slow.degrees, 0, 0.01, 'up on the screen is straight ahead');
  near(slow.metres, full / 2, 0.01, 'half way from the dead zone to the rim');
  const diagonal = wentBy(stickTilt(80, 80, travel));
  near(diagonal.degrees, -135, 0.01, 'back and to the right');
  near(diagonal.metres, full, 0.01, 'no faster than walking straight ahead');
});

test('holding the joystick forward follows a turn and letting go stops the walk', () => {
  const walk = eyeAt();
  walk.hold({...NO_KEYS, ...stickTilt(0, -30, 30)});
  for (let i = 0; i < 30; i++) walk.step(FRAME_S);
  const [x, y] = walk.eye.p;
  assert.ok(x > 2);
  walk.look(-Math.PI / 2, 0);
  for (let i = 0; i < 30; i++) walk.step(FRAME_S);
  assert.ok(walk.eye.p[1] > y + 0.5);
  walk.hold(NO_KEYS);
  assert.ok(untilStill(walk) < 1);
});

const STAIRS: ClimbPoint[] = [
  {p: [2, 2], z: 0},
  {p: [3, 2], z: 0},
  {p: [6, 2], z: 2.8},
  {p: [7, 2], z: 2.8},
];

test('a staircase is climbed whole, and the floor may change half way with no jump', () => {
  const walk = eyeAt();
  let ended = 0;
  walk.climb(STAIRS, () => ended++);
  let counted = 0;
  let before = 0;
  untilStill(walk, () => {
    // the keys and the wheel do not leave a staircase
    walk.hold({...NO_KEYS, ahead: walk.eye.z > 0.5 && !counted ? -1 : 0});
    if (walk.climbing()) walk.push(-1);
    if (!counted && walk.eye.z > 1.5) {
      counted = 2.8;
      walk.countFrom(counted);
      walk.endLooking(Math.PI / 2);
    }
    const height = walk.eye.z + counted;
    assert.ok(height >= before - 1e-9 && height - before < 0.1, 'evenly up');
    before = height;
  });
  assert.equal(ended, 1);
  near(walk.eye.z, 0, 1e-9, 'on the other floor, heights counted from it');
  near(walk.eye.p[0], 7, 1e-9, 'past the last step');
  near(Math.sin(walk.eye.yaw), 1, 0.01, 'turned to the open side of it');
});

test('with motion reduced one is there at once', () => {
  const walk = eyeAt(true);
  let ended = false;
  walk.walk([[5, 5]], {endYaw: 1, onEnd: () => (ended = true)});
  assert.ok(ended);
  assert.deepEqual(walk.eye.p, [5, 5]);
  near(walk.eye.yaw, 1, 1e-9, 'looking where asked');
});

test('halfTurn brings an angle to half a turn either way', () => {
  near(halfTurn(3 * Math.PI), Math.PI, 1e-9, 'one and a half turns');
  near(halfTurn(-Math.PI * 1.5), Math.PI / 2, 1e-9, 'the short way');
});
