// A tap on the 3D model opens the room under it, as its chip in the room strip does (look.ts). A phone or a tablet shows no
// room strip (card.css: no room for it), and a tap on a room did nothing there: only the panel's list of rooms opened one
// (a report from an iPhone and an iPad, 2026-12-15). Not every press on the model is a tap: one finger dragged turns the
// model, two pinch it, the right button pans it, and a press that closes something open over the model (the 3D picture's
// settings, the notifications) does only that.

/** A pointer event as the tap reads it. */
export interface ModelPointer {
  pointerId: number;
  clientX: number;
  clientY: number;
  /** 0: the main button, a finger, a pen. */
  button: number;
}

/** The taps on the model (look.ts): down from the model's pointer events, up and cancel from the model's canvas. */
export interface ModelTaps {
  /** A pointer went down on the model; `closing`: the press closes something open over it. */
  down(pointer: ModelPointer, closing: boolean): void;
  /** A pointer came up: a tap calls the tap's handler with where it was. */
  up(pointer: ModelPointer): void;
  /** The browser took a pointer (a scroll, a gesture of its own): no tap. */
  cancel(pointer: ModelPointer): void;
}

// The most a finger or a mouse moves in a tap: more turns the model.
export const TAP_MOVE_PX = 6;
// The longest press that is still a tap: a longer one is a finger resting on the model, or a turn begun and given up.
export const TAP_MS = 600;

export function modelTaps(
  onTap: (x: number, y: number) => void,
  now = (): number => performance.now(),
): ModelTaps {
  // the pointers down on the model now: a second one makes a pinch of the press
  const pointersDown = new Set<number>();
  // the press that may become a tap: where and when it began
  let press: {pointerId: number; x: number; y: number; at: number} | null = null;

  return {
    down(pointer, closing) {
      pointersDown.add(pointer.pointerId);
      const pinch = pointersDown.size > 1;
      if (pinch || closing || pointer.button !== 0) {
        press = null;
        return;
      }
      press = {pointerId: pointer.pointerId, x: pointer.clientX, y: pointer.clientY, at: now()};
    },
    up(pointer) {
      pointersDown.delete(pointer.pointerId);
      if (!press || press.pointerId !== pointer.pointerId) return;
      const moved = Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y);
      const held = now() - press.at;
      press = null;
      if (moved > TAP_MOVE_PX || held > TAP_MS) return;
      onTap(pointer.clientX, pointer.clientY);
    },
    cancel(pointer) {
      pointersDown.delete(pointer.pointerId);
      if (press?.pointerId === pointer.pointerId) press = null;
    },
  };
}
