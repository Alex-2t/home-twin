// A device's target set by − and + or by the dial: a thermostat's temperature, a fan's speed, a humidifier's humidity. Every
// press counts from the one before, not from what Home Assistant still shows: it answers a moment later, and presses made
// faster than that were lost. The target asked for is shown at once and sent once, when the presses stop; it stands in for
// Home Assistant's until Home Assistant shows it, or for a while when it does not.

import type {HassEntityState} from '../core/types.ts';
import type {HoldTimers} from './press-hold.ts';

/** Presses closer than this are one change: only the last target is sent. */
export const SEND_AFTER_MS = 350;
/** The target asked for is shown at most this long after it was sent: a device that took another shows its own then. */
export const SHOWN_MS = 5000;

export type TargetAttribute = 'temperature' | 'percentage' | 'humidity';

/** A target asked for. */
export interface TargetAsked {
  attribute: TargetAttribute;
  value: number;
  /** The device's own step: a target nearer than half of it is the same one (a fan of three speeds rounds 67 % to 66). */
  step: number;
  send: (value: number) => void;
}

export interface TargetWait {
  ask(entity: string, target: TargetAsked): void;
  /** The entity's state as Home Assistant has it, with the target asked for in place of its own. */
  over(entity: string, state: HassEntityState | null): HassEntityState | null;
  /** A target not sent yet goes now: another command to the device follows it. */
  settle(entity: string): void;
  /** The target is given up, sent or not: the device is turned off (a speed sent after that would turn a fan on again). */
  drop(entity: string): void;
  /** The panel closes: what was asked is sent, nothing is shown over Home Assistant's states. */
  stop(): void;
}

interface Wait extends TargetAsked {
  isSent: boolean;
  timer: number;
}

const browserTimers: HoldTimers = {
  set: (run, ms) => window.setTimeout(run, ms),
  clear: id => window.clearTimeout(id),
};

/** changed: what is shown changed, so the panel is drawn again. */
export function targetWait(changed: () => void, timers: HoldTimers = browserTimers): TargetWait {
  const waits = new Map<string, Wait>();

  function drop(entity: string): void {
    const wait = waits.get(entity);
    if (!wait) return;
    timers.clear(wait.timer);
    waits.delete(entity);
  }
  function settle(entity: string): void {
    const wait = waits.get(entity);
    if (!wait || wait.isSent) return;
    timers.clear(wait.timer);
    wait.isSent = true;
    wait.timer = timers.set(() => {
      waits.delete(entity);
      changed();
    }, SHOWN_MS);
    wait.send(wait.value);
  }

  return {
    ask(entity, target) {
      drop(entity);
      const timer = timers.set(() => settle(entity), SEND_AFTER_MS);
      waits.set(entity, {...target, isSent: false, timer});
      changed();
    },
    over(entity, state) {
      const wait = waits.get(entity);
      const now = wait && state?.attributes[wait.attribute];
      if (!wait || !state || typeof now !== 'number') return state;
      if (wait.isSent && Math.abs(now - wait.value) < wait.step / 2) {
        drop(entity);
        return state;
      }
      return {...state, attributes: {...state.attributes, [wait.attribute]: wait.value}};
    },
    settle,
    drop,
    stop() {
      for (const entity of [...waits.keys()]) {
        settle(entity);
        drop(entity);
      }
    },
  };
}
