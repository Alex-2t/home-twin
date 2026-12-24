// Moving by hand what already stands in the 3D (a sofa in its room, a tree on the plot), as on the plan. The 3D is also turned
// by a press and a move, so which of the two a press is depends on what is under it: a mouse on a thing carries it, anywhere
// else it turns the view. A finger turns the view everywhere, as there is hardly a place in a furnished room with nothing under
// it; held on a thing for a moment it picks the thing up, as it does with a row of the lists (list-drag.ts). A thing so large
// that the view is turned by it (the house on its plot) is held by a mouse too. A click or a tap that did not move is told as
// one.
import type {SceneView} from '../core/scene.ts';

/** How far the pointer goes, CSS pixels, before a press is a drag, or a turn of the view. */
const MODEL_DRAG_SLOP = 5;
/** How long, ms, a finger rests on a thing to pick it up. */
const HOLD_MS = 350;

/** The pointer's fields the drag reads, and Shift for the mode it is of (no snapping). */
export type ModelPoint = Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey'>;

export interface ModelDragHooks<Thing> {
  /** Whether the 3D is this mode's now: the presses on it are read. */
  isOn(): boolean;
  /** The thing under the pointer that can be moved; null: none, the press turns the view. */
  at(pointer: ModelPoint): Thing | null;
  /** Whether a mouse has to rest on the thing as well to pick it up, and turns the view until then. */
  isHeld?(thing: Thing): boolean;
  /** A click or a tap: on a thing, or past them all (null). */
  click(thing: Thing | null, pointer: ModelPoint): void;
  start(thing: Thing): void;
  move(thing: Thing, pointer: ModelPoint): void;
  drop(thing: Thing): void;
  /** The drag is off (Esc, the browser took the pointer): the thing goes back. */
  cancel(thing: Thing): void;
}

export interface ModelDrag {
  /** Ends the drag with nothing moved; true: there was one. */
  cancel(): boolean;
}

interface Press<Thing> {
  id: number;
  x: number;
  y: number;
  thing: Thing | null;
  /** It turns the view until it has rested on the thing: a finger, or a mouse on what is held. */
  rests: boolean;
  carrying: boolean;
  /** Went too far to be a click. */
  moved: boolean;
  hold?: ReturnType<typeof setTimeout>;
}

/** target: where the pointer is heard, on the way down, before the 3D's own controls; signal ends the listening. */
export function modelDrag<Thing>(
  view: {
    renderer: Pick<SceneView['renderer'], 'domElement'>;
    controls: Pick<SceneView['controls'], 'enabled'>;
  },
  hooks: ModelDragHooks<Thing>,
  {
    target = window,
    signal,
  }: {
    target?: Pick<Window, 'addEventListener' | 'requestAnimationFrame'>;
    signal?: AbortSignal;
  } = {},
): ModelDrag {
  const canvas = view.renderer.domElement;
  let press: Press<Thing> | null = null;
  /** The mouse is over a thing, so the cursor is ours. */
  let overThing = false;
  const showCursor = (over: boolean): void => {
    if (over === overThing) return;
    overThing = over;
    canvas.style.cursor = over ? 'move' : 'grab'; // the view's own (scene.ts)
  };
  const end = (): Press<Thing> | null => {
    const was = press;
    clearTimeout(was?.hold);
    press = null;
    // the view turns again, if the press had stopped it
    if (was?.thing && (!was.rests || was.carrying)) view.controls.enabled = true;
    return was;
  };
  const cancel = (): boolean => {
    const was = end();
    if (!was?.carrying || !was.thing) return false;
    hooks.cancel(was.thing);
    return true;
  };
  const pickUp = (from: Press<Thing>): void => {
    if (!from.thing) return;
    from.carrying = true;
    view.controls.enabled = false;
    showCursor(true);
    hooks.start(from.thing);
  };
  const listen = <Type extends keyof WindowEventMap>(
    type: Type,
    listener: (event: WindowEventMap[Type]) => void,
  ): void => target.addEventListener(type, listener as EventListener, {capture: true, signal});

  listen('pointerdown', event => {
    if (press) {
      // a second finger is a pinch: it zooms, nothing is picked up
      if (!press.carrying) end();
      return;
    }
    const isPlainPress = event.button === 0 && !event.shiftKey && event.isPrimary !== false; // Shift moves the view
    if (event.target !== canvas || !isPlainPress || !hooks.isOn()) return;
    const thing = hooks.at(event);
    const from: Press<Thing> = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      thing,
      rests: event.pointerType === 'touch' || (!!thing && !!hooks.isHeld?.(thing)),
      carrying: false,
      moved: false,
    };
    press = from;
    if (!from.thing) return;
    if (from.rests) {
      from.hold = setTimeout(() => {
        if (press === from && !from.moved) pickUp(from);
      }, HOLD_MS);
      return;
    }
    view.controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  });

  let hoverFrame = 0;
  let mouse: PointerEvent | null = null;
  // What is under the mouse is looked for once a frame: finding it reads the whole model.
  const hover = (): void => {
    hoverFrame = 0;
    if (press || !mouse) return;
    const thing = mouse.target === canvas && hooks.isOn() ? hooks.at(mouse) : null;
    showCursor(!!thing && !hooks.isHeld?.(thing));
  };
  listen('pointermove', event => {
    if (!press) {
      if (event.pointerType !== 'mouse' || event.buttons) return;
      if (!overThing && (event.target !== canvas || !hooks.isOn())) return;
      mouse = event;
      hoverFrame ||= target.requestAnimationFrame(hover);
      return;
    }
    if (event.pointerId !== press.id) return;
    if (!press.carrying) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < MODEL_DRAG_SLOP) return;
      press.moved = true;
      if (!press.thing || press.rests) return; // the view turns
      pickUp(press);
    }
    if (press.thing) hooks.move(press.thing, event);
  });
  listen('pointerup', event => {
    if (!press || event.pointerId !== press.id) return;
    const was = end();
    if (!was) return;
    if (was.carrying && was.thing) hooks.drop(was.thing);
    else if (!was.moved && hooks.isOn()) hooks.click(was.thing, event);
  });
  listen('pointercancel', event => {
    if (event.pointerId === press?.id) cancel();
  });
  // a finger held on a thing: the browser's own menu of the picture does not open over it
  listen('contextmenu', event => {
    if (press?.carrying) event.preventDefault();
  });
  return {cancel};
}
