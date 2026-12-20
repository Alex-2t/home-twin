// What the 3D view spends on the GPU (D-115): the sun's shadow map only after a change, the resolution lowered only while the
// camera moves on a GPU too slow for the full one.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FRAME_PIXEL_BUDGET,
  MOTION_RESOLUTION,
  MotionResolution,
  ShadowSchedule,
  SceneryClock,
  SlowFrameWatch,
  sharpRatioFor,
} from './render-budget.ts';

test('shadow map: drawn for the first frame and after a change, not for frames that only move the camera', () => {
  const shadows = new ShadowSchedule();
  assert.equal(shadows.takeUpdate(), true, 'the first frame draws it');
  assert.equal(shadows.takeUpdate(), false, 'a camera-only frame does not');
  assert.equal(shadows.takeUpdate(), false);
  shadows.markChanged();
  shadows.markChanged();
  assert.equal(shadows.takeUpdate(), true, 'a change (or several before the frame) draws it once');
  assert.equal(shadows.takeUpdate(), false);
});

const FULL = 1.65;
const MOVING = 1;
const FRAME_60_FPS = 16.7;
const FRAME_30_FPS = 33.3;

/** A camera move frame by frame: each frame waited this long after the one before; → the ratios used. */
function move(resolution: MotionResolution, start: number, frameMs: number, frames: number): number[] {
  const ratios: number[] = [];
  for (let i = 0; i < frames; i++) {
    const now = start + i * frameMs;
    const sinceDrawnMs = i === 0 ? null : frameMs;
    ratios.push(resolution.ratioFor(now, true, sinceDrawnMs));
  }
  return ratios;
}

const resolutionOf = (): MotionResolution =>
  new MotionResolution({fullRatio: FULL, movingRatio: MOVING, ...MOTION_RESOLUTION});

test('motion resolution: a fast GPU keeps the full ratio while the camera moves', () => {
  const resolution = resolutionOf();
  const ratios = move(resolution, 0, FRAME_60_FPS, 120);
  assert.ok(
    ratios.every(ratio => ratio === FULL),
    'no frame is drawn blurred',
  );
  assert.equal(resolution.isLowered, false);
});

test('motion resolution: slow moving frames lower the ratio, the still view is sharp again after settleMs', () => {
  const resolution = resolutionOf();
  // as many frames as lower it one step and no further
  const frames = 2 * MOTION_RESOLUTION.slowFramesToDrop;
  const ratios = move(resolution, 0, FRAME_30_FPS, frames);
  const firstLowered = ratios.indexOf(MOVING);
  assert.equal(
    firstLowered,
    MOTION_RESOLUTION.slowFramesToDrop,
    'lowered after a few slow frames, not at once',
  );
  assert.ok(
    ratios.slice(firstLowered).every(ratio => ratio === MOVING),
    'and stays lowered for the move',
  );
  const lastMove = (frames - 1) * FRAME_30_FPS;
  assert.equal(resolution.ratioFor(lastMove + 50, false, FRAME_30_FPS), MOVING, 'still for 50 ms: not yet');
  const settled = lastMove + MOTION_RESOLUTION.settleMs;
  assert.equal(resolution.ratioFor(settled, false, null), FULL, 'still for settleMs: sharp');
});

test('motion resolution: once lowered, the next move starts lowered; another plan tries the full ratio again', () => {
  const resolution = resolutionOf();
  move(resolution, 0, FRAME_30_FPS, 2 * MOTION_RESOLUTION.slowFramesToDrop);
  assert.equal(resolution.ratioFor(5000, false, null), FULL, 'sharp at rest');
  assert.equal(
    resolution.ratioFor(6000, true, null),
    MOVING,
    'the next move is lowered from its first frame',
  );
  resolution.reset();
  assert.equal(resolution.ratioFor(7000, true, null), FULL, 'after reset the move starts sharp');
});

test('motion resolution: a pause in the input is not a slow frame; nothing changes where there is nothing to lower', () => {
  const resolution = resolutionOf();
  // the camera moves on every other frame (slow input), the page itself keeps 60 fps
  for (let i = 0; i < 20; i++) {
    const now = i * FRAME_60_FPS;
    const moving = i % 2 === 0;
    resolution.ratioFor(now, moving, FRAME_60_FPS);
  }
  assert.equal(resolution.isLowered, false);
  const lowScreen = new MotionResolution({fullRatio: 0.5, movingRatio: 0.5, ...MOTION_RESOLUTION});
  assert.ok(
    move(lowScreen, 0, FRAME_30_FPS, 10).every(ratio => ratio === 0.5),
    'a ratio already under the lowest stays',
  );
});

test('motion resolution: still too slow at the moving ratio, the moves drop to the lowest; a 1× screen drops to it at once', () => {
  const LOWEST = MOTION_RESOLUTION.lowestRatio;
  const DROP = MOTION_RESOLUTION.slowFramesToDrop;
  const ratios = move(resolutionOf(), 0, FRAME_30_FPS, 12);
  assert.equal(ratios.indexOf(MOVING), DROP, 'the moving ratio first');
  assert.equal(ratios.indexOf(LOWEST), 2 * DROP, 'the lowest after as many slow frames more');
  assert.ok(
    ratios.slice(2 * DROP).every(ratio => ratio === LOWEST),
    'and no lower',
  );
  const screen1x = new MotionResolution({fullRatio: 1, movingRatio: 1, ...MOTION_RESOLUTION});
  const ratios1x = move(screen1x, 0, FRAME_30_FPS, 8);
  assert.equal(ratios1x.indexOf(LOWEST), DROP, 'a 1× screen has no moving step above it');
  assert.equal(screen1x.ratioFor(5000, false, null), 1, 'sharp at rest');
  assert.ok(
    move(
      new MotionResolution({fullRatio: 1, movingRatio: 1, ...MOTION_RESOLUTION}),
      0,
      FRAME_60_FPS,
      60,
    ).every(ratio => ratio === 1),
    'a fast GPU on a 1× screen keeps 1',
  );
});

test('pixel budget: a usual screen keeps the device ratio, a big one is drawn with as many pixels as fit, never under 1', () => {
  // a laptop's 3D pane at 150 % and a MacBook's at the 1.65 cap: under the budget
  assert.equal(sharpRatioFor(1.5, 1600, 813), 1.5);
  assert.equal(sharpRatioFor(1.65, 1440, 860), 1.65);
  // a 4K screen at 150 % (2560 × 1440 CSS pixels): 3840 × 2160 would be drawn, the budget's worth is
  const big = sharpRatioFor(1.5, 2560, 1440);
  assert.ok(big < 1.5 && big > 1, `lowered, not under 1 (${big})`);
  assert.ok(Math.abs(2560 * 1440 * big * big - FRAME_PIXEL_BUDGET) < 1, 'exactly the budget');
  // a 4K screen at 100 %: the page's own pixels already pass the budget, the frame is not drawn blurrier than the page
  assert.equal(sharpRatioFor(1, 3840, 2160), 1);
  // an empty pane does not divide by zero
  assert.equal(sharpRatioFor(1.5, 0, 0), 1.5);
});

test('motion resolution: new ratios for a resized canvas apply to the next frames', () => {
  const resolution = new MotionResolution({fullRatio: FULL, movingRatio: MOVING, ...MOTION_RESOLUTION});
  resolution.setRatios(1.2, 1);
  assert.equal(resolution.ratioFor(0, false, null), 1.2, 'at rest: the new full ratio');
  resolution.setRatios(1, 1);
  assert.equal(resolution.ratioFor(10, true, 16), 1, 'a full ratio of 1: a fast frame keeps it');
});

test('slow frames: a window of turning frames mostly over 50 ms is too slow, once; a fast or mixed one is not', () => {
  const watch = new SlowFrameWatch({
    windowFrames: 10,
    windowMs: 100000,
    minFrames: 5,
    slowFrameMs: 50,
    slowShare: 0.5,
  });
  const feed = (ms: number[]): boolean[] => ms.map(frame => watch.add(frame));
  // a fast device: never
  assert.ok(!feed(Array(30).fill(16)).some(Boolean));
  // four slow of ten: not yet
  assert.ok(!feed([60, 60, 60, 60, 16, 16, 16, 16, 16, 16]).some(Boolean));
  // half slow: said at the window's end, then counted afresh
  const said = feed([60, 60, 60, 60, 60, 16, 16, 16, 16, 16]);
  assert.deepEqual(
    said.map((x, i) => (x ? i : -1)).filter(i => i >= 0),
    [9],
  );
  assert.ok(!feed([60, 60, 60]).some(Boolean), 'the next window starts empty');
  watch.reset();
  assert.ok(!feed(Array(9).fill(80)).some(Boolean), 'reset: a whole window is needed again');
  assert.equal(watch.add(80), true);
});

test('slow frames: a device drawing a frame a second is judged after a few seconds, not after 90 frames', () => {
  const watch = new SlowFrameWatch();
  // three frames of a second each: too few to judge
  assert.ok(![1000, 1000, 1000].map(frame => watch.add(frame)).some(Boolean));
  // the fifth frame, four seconds and more in: judged, and slow
  assert.equal(watch.add(1000), false, 'four frames: still too few');
  assert.equal(watch.add(1000), true);
  // a fast device turning for long: its windows are its 90 frames, never slow
  const fast = new SlowFrameWatch();
  assert.ok(!Array.from({length: 400}, () => fast.add(16)).some(Boolean));
});

test('ambient frames keep a steady cadence on rounded 60 Hz and 120 Hz display timestamps', () => {
  for (const display of [60, 120]) {
    for (const fps of [60, 30, 20]) {
      const clock = new SceneryClock();
      for (let i = 0; i < display * 125; i++) {
        const t = Math.round((i * 10000) / display) / 10;
        assert.equal(clock.ready(t), i % (display / fps) === 0);
        if (clock.ready(t)) assert.ok(Math.abs(clock.draw(t, fps) - t / 1000) < 1e-6);
      }
    }
  }
});

test('scenery follows immediate draws, skips stalls and freezes its clock while hidden', () => {
  const clock = new SceneryClock();
  assert.equal(clock.draw(1000, 60), 0);
  assert.equal(clock.ready(1008), false);
  assert.equal(clock.draw(1008, 60), 0.008);
  assert.equal(clock.ready(1017), false);
  assert.equal(clock.ready(1400), true);
  assert.equal(clock.draw(1400, 60), 0.108);
  assert.equal(clock.ready(1408), false);
  clock.pause();
  assert.equal(clock.ready(90000), true);
  assert.equal(clock.draw(90000, 30), 0.108);
  assert.equal(clock.ready(90016), false);
  assert.equal(clock.ready(90033), true);
});

test('small variations in the display clock do not alternate short and long frames', () => {
  const clock = new SceneryClock();
  for (let i = 0; i < 120; i++) {
    const t = 500 + (i * 1000) / 120 + (i % 4 === 2 ? -1.6 : 0);
    assert.equal(clock.ready(t), i % 2 === 0);
    if (clock.ready(t)) clock.draw(t, 60);
  }
});
