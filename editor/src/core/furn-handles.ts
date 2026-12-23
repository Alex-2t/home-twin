// Which of a selected thing's handles a press on the plan takes. The plan is touched with a finger too, so a handle is taken
// from some way off; on a thing no larger than that reach its handles would cover all of it, and it could be stretched but
// not moved.
import type {Point} from './types.ts';

/**
 * Whether a press takes a handle. `press` and `handle` are in the thing's own axes, from its centre, metres; `reach`: how
 * far from the handle a press still counts; `onThing`: the press is on the thing itself.
 */
export function takesHandle(press: Point, handle: Point, reach: number, onThing: boolean): boolean {
  const toHandle = Math.hypot(press[0] - handle[0], press[1] - handle[1]);
  if (toHandle >= reach) return false;
  // on the thing the press goes to whichever is nearer: its handle, or its middle, which drags it
  return !onThing || toHandle < Math.hypot(press[0], press[1]);
}
