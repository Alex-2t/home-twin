// What the 3D view spends on the GPU per frame (D-115): when the sun's shadow map is drawn again, and how sharp a frame is while
// the camera moves. Pure logic, so it can be tested without WebGL; scene.ts applies it.

/**
 * When the sun's shadow map is drawn again. Drawing it re-renders every shadow caster, about as many draw calls as the frame
 * itself; but the sun and the home stay put while the camera turns (the sun follows the view only once it is still). So the map
 * is drawn when something changed — the plan, furniture, lamps, the time of day, the sun's place, a facade or tall piece hidden
 * or shown for the view — and not for a frame that only moves the camera.
 */
export class ShadowSchedule {
  private stale = true;

  /** Something in the scene changed: the next frame draws the shadow map again. */
  markChanged(): void {
    this.stale = true;
  }

  /** Whether this frame draws the shadow map; asking clears it. */
  takeUpdate(): boolean {
    const update = this.stale;
    this.stale = false;
    return update;
  }
}

/** Schedule scenery on the display clock. Carry small timing errors forward so
 * rounding a 16.67 ms interval cannot regularly skip an extra display refresh. */
export class SceneryClock {
  // The Mac display clock can vary by over 1 ms even on consecutive refreshes.
  private readonly toleranceMs = 2.5;
  private due = 0;
  private last: number | null = null;
  private elapsed = 0;

  pause(): void {
    this.last = null;
    this.due = 0;
  }

  ready(timestamp: number): boolean {
    return timestamp + this.toleranceMs >= this.due;
  }

  /** Also called for immediate draws during interaction. Never replay missed frames. */
  draw(timestamp: number, fps: number): number {
    const interval = 1000 / fps;
    const late = timestamp - this.due;
    this.due = (late >= -this.toleranceMs && late < interval / 2 ? this.due : timestamp) + interval;
    if (this.last !== null) this.elapsed += Math.max(0, Math.min(100, timestamp - this.last));
    this.last = timestamp;
    return this.elapsed / 1000;
  }
}

/** How sharp the frames are: the renderer's pixel ratio at rest, and the lower ones used while the camera moves. */
export interface MotionResolutionOptions {
  fullRatio: number;
  movingRatio: number;
  /** The lowest ratio a moving frame is drawn with, when the moving ratio is still too slow. */
  lowestRatio: number;
  /** How long the camera has to be still before the frame is drawn sharp again, ms. */
  settleMs: number;
  /** A drawn frame followed by a longer wait for the next one than this (ms) was slow: the GPU held the page back. */
  slowFrameMs: number;
  /** How many slow moving frames in a row lower the resolution by a step. */
  slowFramesToDrop: number;
}

export const MOTION_RESOLUTION: Omit<MotionResolutionOptions, 'fullRatio' | 'movingRatio'> = {
  // the owner, 2026-12-11: the moving view may look much worse, the still one as good as it can be
  lowestRatio: 0.6,
  settleMs: 150,
  slowFrameMs: 22,
  slowFramesToDrop: 3,
};

/**
 * The pixel ratio frame by frame. At rest: the full one. While the camera moves the frames start sharp; when they come too
 * slowly (the GPU cannot fill all the pixels at the display's rate) the ratio drops a step — to the moving one, then, still too
 * slow, to the lowest — for the rest of that move and for the moves after it, until the scene changes (reset). Once the camera
 * has been still for settleMs the frame is sharp again. A fast GPU never sees a blurred frame; a slow one sees one only while
 * the view moves.
 */
export class MotionResolution {
  private options: MotionResolutionOptions;
  // how many steps down the moving frames are drawn (0: the full ratio)
  private step = 0;
  private lastMovingAt: number | null = null;
  private slowFramesInARow = 0;

  constructor(options: MotionResolutionOptions) {
    this.options = options;
  }

  /** The canvas changed size and with it the full ratio (the pixel budget, sharpRatioFor) and the moving one. */
  setRatios(fullRatio: number, movingRatio: number): void {
    this.options = {...this.options, fullRatio, movingRatio};
  }

  /** The scene changed (another plan): the next move tries the full ratio first again. */
  reset(): void {
    this.step = 0;
    this.slowFramesInARow = 0;
  }

  /** Whether the moves are drawn at a lower ratio. */
  get isLowered(): boolean {
    return this.step > 0;
  }

  /** The ratios from the full one down, each lower than the one before. */
  private steps(): number[] {
    const {fullRatio, movingRatio, lowestRatio} = this.options;
    const steps = [fullRatio];
    for (const ratio of [movingRatio, lowestRatio]) if (ratio < steps[steps.length - 1]) steps.push(ratio);
    return steps;
  }

  /**
   * The pixel ratio for the frame at `now` (ms). moving: the camera moved since the last frame; sinceDrawnMs: how long the page
   * waited since the last frame that was drawn (null when the last frame drew nothing).
   */
  ratioFor(now: number, moving: boolean, sinceDrawnMs: number | null): number {
    const {fullRatio, settleMs, slowFrameMs, slowFramesToDrop} = this.options;
    const steps = this.steps();
    if (steps.length === 1) return fullRatio;
    const lowered = steps[Math.min(this.step, steps.length - 1)];
    if (!moving) {
      const settled = this.lastMovingAt === null || now - this.lastMovingAt >= settleMs;
      return this.step > 0 && !settled ? lowered : fullRatio;
    }
    this.lastMovingAt = now;
    if (sinceDrawnMs !== null) {
      const slow = sinceDrawnMs > slowFrameMs;
      this.slowFramesInARow = slow ? this.slowFramesInARow + 1 : 0;
    }
    if (this.slowFramesInARow >= slowFramesToDrop && this.step < steps.length - 1) {
      this.step += 1;
      // the next step is judged on frames drawn with this one
      this.slowFramesInARow = 0;
    }
    return steps[Math.min(this.step, steps.length - 1)];
  }
}

/**
 * The most pixels a frame at rest is drawn with: about a 2560 × 1600 screen. Everything the view keeps per pixel (the picture
 * with its smoothing samples, the depths, normals and occlusion of the ambient occlusion) grows with them: a 4K screen at 150 %
 * drew 8.3 million pixels and kept about half a gigabyte of video memory for the frame alone. A usual laptop screen is under it.
 */
export const FRAME_PIXEL_BUDGET = 2560 * 1600;

/**
 * The pixel ratio for a canvas of width × height CSS pixels: the device's own (capped by the caller) while the frame stays within
 * the budget, otherwise as much as fits in it, but never under 1 — never blurrier than the page around it.
 */
export function sharpRatioFor(
  deviceRatio: number,
  width: number,
  height: number,
  budget = FRAME_PIXEL_BUDGET,
): number {
  const cssPixels = Math.max(1, width * height);
  if (cssPixels * deviceRatio * deviceRatio <= budget) return deviceRatio;
  const fitting = Math.sqrt(budget / cssPixels);
  return Math.max(1, Math.min(deviceRatio, fitting));
}

/** When the frames count as too slow for the picture (Auto steps down, quality.ts). */
export interface SlowFrameOptions {
  /** How many frames of the user turning the view are judged together at most. */
  windowFrames: number;
  /** How long the user turns the view before the frames so far are judged (ms): a very slow device draws a frame a second. */
  windowMs: number;
  /** The fewest frames judged: fewer say too little. */
  minFrames: number;
  /** A frame that came longer after the one before than this (ms) was slow: under 20 frames a second. */
  slowFrameMs: number;
  /** The share of slow frames in a window that makes the device too slow. */
  slowShare: number;
}

export const SLOW_FRAMES: SlowFrameOptions = {
  windowFrames: 90,
  windowMs: 4000,
  minFrames: 5,
  slowFrameMs: 50,
  slowShare: 0.5,
};

/**
 * Whether the device draws the picture too slowly, judged on the frames drawn while the user turns the view (not while the
 * home is being built or flown to: those frames wait for other work). A window ends after its frames, or after its time with
 * enough frames in it — a device drawing a frame a second never fills 90 frames. Every window is judged once; a slow one says
 * so, then the count starts again, for the lighter picture to be judged on its own frames.
 */
export class SlowFrameWatch {
  private readonly options: SlowFrameOptions;
  private frames = 0;
  private slowFrames = 0;
  private elapsedMs = 0;

  constructor(options: SlowFrameOptions = SLOW_FRAMES) {
    this.options = options;
  }

  /** A frame drawn while the user turns the view, sinceDrawnMs after the one before; true when its window was too slow. */
  add(sinceDrawnMs: number): boolean {
    this.frames += 1;
    this.elapsedMs += sinceDrawnMs;
    if (sinceDrawnMs > this.options.slowFrameMs) this.slowFrames += 1;
    const full = this.frames >= this.options.windowFrames;
    const long = this.elapsedMs >= this.options.windowMs && this.frames >= this.options.minFrames;
    if (!full && !long) return false;
    const slow = this.slowFrames >= this.frames * this.options.slowShare;
    this.reset();
    return slow;
  }

  /** The picture changed: its frames are judged afresh. */
  reset(): void {
    this.frames = 0;
    this.slowFrames = 0;
    this.elapsedMs = 0;
  }
}
