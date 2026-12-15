// Two fingers on the plan zoom it about their midpoint and move it with the midpoint, as a map does (app.ts). The plan took
// one finger only: a second finger did nothing, so on a phone or a tablet only the zoom buttons zoomed the plan (an iPad
// sends its own gesture events too, which zoomed it, while the first finger went on moving what it had pressed;
// 2026-12-15). The first finger's press is the editor's until a second finger comes down: the pinch then owns every finger
// on the plan until the last one is lifted, and a finger left on the plan moves it on, as on a map.

/** How the fingers moved since the last step: move the plan by (dx, dy), then zoom it by k about (x, y). */
export interface PinchStep {
  x: number;
  y: number;
  k: number;
  dx: number;
  dy: number;
}

/** The fingers on the plan, from its touch pointer events; x and y are the plan canvas's pixels. */
export interface PlanPinch {
  /** A finger came down; true: it is the second one and begins a pinch, so the first finger's press is to be dropped. */
  down(pointerId: number, x: number, y: number, first: boolean): boolean;
  /** A finger moved: the step to make, or null (no pinch, or nothing moved). */
  move(pointerId: number, x: number, y: number): PinchStep | null;
  /** A finger was lifted, or the browser took it. */
  up(pointerId: number): void;
  /** Is this finger the pinch's? Its events are then not the editor's. */
  owns(pointerId: number): boolean;
  /** Is a pinch going on? */
  active(): boolean;
  /** The fingers down on the plan. */
  fingers(): number[];
}

interface FingersAt {
  midX: number;
  midY: number;
  /** The distance between the two fingers; 0 with one finger. */
  span: number;
}

export function planPinch(): PlanPinch {
  const fingers = new Map<number, {x: number; y: number}>();
  let pinching = false;
  // where the fingers were at the last step
  let last: FingersAt | null = null;

  // the first two fingers down make the pinch; a third one only rests on the plan
  const measure = (): FingersAt => {
    const [a, b] = [...fingers.values()];
    if (!b) return {midX: a.x, midY: a.y, span: 0};
    return {midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y)};
  };

  return {
    down(pointerId, x, y, first) {
      // the first finger of a new touch: no finger is down now, whatever was missed before
      if (first) {
        fingers.clear();
        pinching = false;
      }
      fingers.set(pointerId, {x, y});
      if (fingers.size < 2) return false;
      const begins = !pinching;
      pinching = true;
      last = measure();
      return begins;
    },
    move(pointerId, x, y) {
      const finger = fingers.get(pointerId);
      if (!finger) return null;
      finger.x = x;
      finger.y = y;
      if (!pinching || !last) return null;
      const before = last;
      const now = measure();
      last = now;
      const dx = now.midX - before.midX;
      const dy = now.midY - before.midY;
      const k = before.span > 0 && now.span > 0 ? now.span / before.span : 1;
      if (!dx && !dy && k === 1) return null;
      return {x: now.midX, y: now.midY, k, dx, dy};
    },
    up(pointerId) {
      fingers.delete(pointerId);
      if (!fingers.size) {
        pinching = false;
        last = null;
        return;
      }
      // the fingers left go on from where they are, with no jump
      if (pinching) last = measure();
    },
    owns: pointerId => pinching && fingers.has(pointerId),
    active: () => pinching,
    fingers: () => [...fingers.keys()],
  };
}
