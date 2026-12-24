// The hands of the home seen at eye level (inside-view.ts): what a finger, a mouse, a trackpad and the keys ask for. A drag
// turns the view as if holding the home; a pinch and the mouse wheel walk ahead and back; the keys walk and turn. A tap is
// not here: look.ts reads it (look/model-tap.ts), a lamp under it is switched before anything else.
import {NO_KEYS} from './eye-walk.ts';
import type {WalkKeys} from './eye-walk.ts';

/** What the hands ask of the view. */
export interface EyeHands {
  /** Whether the view takes them now. */
  active: () => boolean;
  /** The home dragged by this many pixels, to the right and down. */
  drag: (right: number, down: number) => void;
  /** A step ahead (back: negative), metres. */
  push: (metres: number) => void;
  /** The walking keys held now. */
  hold: (keys: WalkKeys) => void;
  /** Where a mouse with no button down is over the view, on the page; null: it is not over it. */
  hover: (at: [number, number] | null) => void;
}

// A press moves this far before it turns the view: a tap may wobble.
const DRAG_SLACK_PX = 4;
const WHEEL_NOTCH_METRES = 0.55;
// A pinch walks by how many times the fingers come apart: twice as far apart, this many metres.
const PINCH_DOUBLE_METRES = 2;
const TRACKPAD_PINCH_METRES_PER_PX = 0.02;

// By where the key is, not by its letter: the same keys on any keyboard layout. As in games: the arrows go where W A S D do,
// two at once at 45°, Q and E turn, Shift hurries.
const AHEAD = new Set(['KeyW', 'ArrowUp']);
const BACK = new Set(['KeyS', 'ArrowDown']);
const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const TURN_LEFT = new Set(['KeyQ']);
const TURN_RIGHT = new Set(['KeyE']);
const WALKING = [AHEAD, BACK, LEFT, RIGHT, TURN_LEFT, TURN_RIGHT];
const FAST = new Set(['ShiftLeft', 'ShiftRight']);
// What takes the keys for itself: a field, a list, a slider, a lamp tile's dimmer and an air conditioner's dial, a dialog.
const OWN_KEYS =
  'input, textarea, select, dialog, [contenteditable], [role="slider"], [data-dim], [data-ac-dial]';

/** A finger or a button down on the view: where it was last seen. */
interface Press {
  x: number;
  y: number;
}

export class EyeInput {
  private readonly canvas: HTMLElement;
  private readonly hands: EyeHands;
  private readonly presses = new Map<number, Press>();
  private readonly held = new Set<string>();
  private readonly stop = new AbortController();
  // the press has moved past the slack: it turns the view
  private turning = false;

  constructor(canvas: HTMLElement, hands: EyeHands) {
    this.canvas = canvas;
    this.hands = hands;
    const {signal} = this.stop;
    canvas.addEventListener('pointerdown', e => this.down(e), {signal});
    canvas.addEventListener('pointermove', e => this.move(e), {signal});
    canvas.addEventListener('pointerup', e => this.up(e), {signal});
    canvas.addEventListener('pointercancel', e => this.up(e), {signal});
    canvas.addEventListener('pointerleave', () => hands.hover(null), {signal});
    canvas.addEventListener('wheel', e => this.wheel(e), {signal, passive: false});
    // before the page's own shortcuts: Home Assistant opens its search and its assistant by single letters, A and D too
    addEventListener('keydown', e => this.keyDown(e), {signal, capture: true});
    addEventListener('keyup', e => this.keyUp(e), {signal, capture: true});
    // a key let go elsewhere is never told of here
    addEventListener('blur', () => this.release(), {signal});
  }

  /** Whether a drag is on. */
  get dragging(): boolean {
    return this.turning;
  }

  /** Lets go of everything held. */
  release(): void {
    this.presses.clear();
    this.turning = false;
    if (this.held.size) this.held.clear();
    this.hands.hold(NO_KEYS);
  }

  dispose(): void {
    this.stop.abort();
  }

  private down(event: PointerEvent): void {
    if (!this.hands.active()) return;
    this.presses.set(event.pointerId, {x: event.clientX, y: event.clientY});
    this.canvas.setPointerCapture(event.pointerId);
    this.hands.hover(null);
  }

  private move(event: PointerEvent): void {
    if (!this.hands.active()) return;
    const press = this.presses.get(event.pointerId);
    if (!press) {
      if (event.pointerType === 'mouse' && !event.buttons) this.hands.hover([event.clientX, event.clientY]);
      return;
    }
    const right = event.clientX - press.x;
    const down = event.clientY - press.y;
    if (this.presses.size === 1 && !this.turning) {
      if (Math.hypot(right, down) < DRAG_SLACK_PX) return;
      // from here on, so the view does not leap by the slack
      this.turning = true;
      this.canvas.style.cursor = 'grabbing';
      Object.assign(press, {x: event.clientX, y: event.clientY});
      return;
    }
    const apartBefore = this.spread();
    Object.assign(press, {x: event.clientX, y: event.clientY});
    const fingers = this.presses.size;
    if (fingers > 1) {
      const apart = this.spread();
      if (apartBefore > 0 && apart > 0) this.hands.push(Math.log2(apart / apartBefore) * PINCH_DOUBLE_METRES);
    }
    // two fingers turn it by the middle between them
    this.hands.drag(right / fingers, down / fingers);
  }

  private up(event: PointerEvent): void {
    if (!this.presses.delete(event.pointerId) || this.presses.size) return;
    this.turning = false;
    this.canvas.style.cursor = 'grab';
  }

  /** How far apart the first two fingers are, pixels. */
  private spread(): number {
    const [first, second] = [...this.presses.values()];
    return first && second ? Math.hypot(second.x - first.x, second.y - first.y) : 0;
  }

  private wheel(event: WheelEvent): void {
    if (!this.hands.active()) return;
    event.preventDefault();
    if (event.ctrlKey) {
      this.hands.push(-event.deltaY * TRACKPAD_PINCH_METRES_PER_PX);
      return;
    }
    // wheelDeltaY: the browsers' own field; a mouse wheel moves in steps of 120 (scene.ts tells it from a trackpad so too)
    const {wheelDeltaY} = event as WheelEvent & {wheelDeltaY?: number};
    const mouse = event.deltaX === 0 && !!wheelDeltaY && wheelDeltaY % 120 === 0;
    if (mouse) this.hands.push((wheelDeltaY / 120) * WHEEL_NOTCH_METRES);
    else this.hands.drag(-event.deltaX, -event.deltaY);
  }

  private keyDown(event: KeyboardEvent): void {
    if (!this.hands.active() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (FAST.has(event.code) && !this.held.has(event.code)) {
      // Shift alone does nothing: it is left to the page too
      this.held.add(event.code);
      this.tellHeld();
    }
    if (!WALKING.some(keys => keys.has(event.code))) return;
    const target = event.composedPath()[0];
    if (target instanceof Element && target.closest(OWN_KEYS)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (this.held.has(event.code)) return;
    this.held.add(event.code);
    this.tellHeld();
  }

  private keyUp(event: KeyboardEvent): void {
    if (this.held.delete(event.code)) this.tellHeld();
  }

  private tellHeld(): void {
    const any = (keys: Set<string>): number => ([...keys].some(key => this.held.has(key)) ? 1 : 0);
    this.hands.hold({
      ahead: any(AHEAD) - any(BACK),
      right: any(RIGHT) - any(LEFT),
      turn: any(TURN_RIGHT) - any(TURN_LEFT),
      fast: any(FAST) > 0,
    });
  }
}
