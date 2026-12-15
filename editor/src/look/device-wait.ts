// A lamp's command, from the tap until Home Assistant shows the lamp as it was asked. A local lamp answers before anything is
// shown, so its tile only changes; a slow one (a cloud relay answers in a second or two) says “Turning on…” while it is
// awaited, and one that has not changed for NO_RESPONSE_MS, or whose command Home Assistant refused, says “No response” for a
// while. The tile itself shows the lamp as Home Assistant has it: it is not lit before the lamp is (a Turkish home whose
// relays answered slowly read a tap as lost, 2026-12-15).

import type {HoldTimers} from './press-hold.ts';

// A wait shorter than this shows nothing: a local lamp answers in 50–300 ms, and a line that came and went that fast would
// only flicker.
export const SLOW_AFTER_MS = 400;
// The longest a lamp is awaited: a cloud relay answers in one to three seconds.
export const NO_RESPONSE_MS = 8000;
// How long “No response” stays: long enough to read, then the tile is as before.
export const NO_RESPONSE_SHOWN_MS = 6000;

/** sent: not long yet, nothing shown; slow: “Turning on…”; silent: “No response”. */
export type WaitStage = 'sent' | 'slow' | 'silent';

/**
 * A lamp awaited: the state it was asked for (on), the wait's stage, and its age: how long ago the stage began (ms). The
 * panel is drawn anew on every state Home Assistant changes, and the stage's animation goes on from its age instead of
 * starting over.
 */
export interface DeviceAwaited {
  on: boolean;
  stage: WaitStage;
  age: number;
}

export interface DeviceWait {
  /** A command was sent to the entity, to turn it on or off. */
  sent(entity: string, on: boolean): void;
  /** Home Assistant refused the command: “No response” at once. */
  refused(entity: string): void;
  /**
   * The wait for the entity, given its state now (null: unavailable). A wait ends when the entity is as it was asked, or is
   * unavailable (the tile says that): then null.
   */
  of(entity: string, on: boolean | null): DeviceAwaited | null;
  /** The panel closes: nothing is awaited. */
  stop(): void;
}

interface Wait {
  on: boolean;
  stage: WaitStage;
  // when the stage began
  since: number;
  timer: number;
}

const browserTimers: HoldTimers = {
  set: (run, ms) => window.setTimeout(run, ms),
  clear: id => window.clearTimeout(id),
};

/** changed: a wait's stage changed, so the panel is drawn again. now: the clock the stages' ages are told by. */
export function deviceWait(
  changed: () => void,
  timers: HoldTimers = browserTimers,
  now: () => number = () => performance.now(),
): DeviceWait {
  const waits = new Map<string, Wait>();

  function end(entity: string): void {
    const wait = waits.get(entity);
    if (!wait) return;
    timers.clear(wait.timer);
    waits.delete(entity);
  }
  function silent(entity: string, wait: Wait): void {
    timers.clear(wait.timer);
    wait.stage = 'silent';
    wait.since = now();
    wait.timer = timers.set(() => {
      waits.delete(entity);
      changed();
    }, NO_RESPONSE_SHOWN_MS);
    changed();
  }

  return {
    sent(entity, on) {
      end(entity);
      const wait: Wait = {on, stage: 'sent', since: now(), timer: 0};
      wait.timer = timers.set(() => {
        wait.stage = 'slow';
        wait.since = now();
        wait.timer = timers.set(() => silent(entity, wait), NO_RESPONSE_MS - SLOW_AFTER_MS);
        changed();
      }, SLOW_AFTER_MS);
      waits.set(entity, wait);
    },
    refused(entity) {
      const wait = waits.get(entity);
      if (wait && wait.stage !== 'silent') silent(entity, wait);
    },
    of(entity, on) {
      const wait = waits.get(entity);
      if (!wait) return null;
      if (on === null || on === wait.on) {
        end(entity);
        return null;
      }
      return {on: wait.on, stage: wait.stage, age: now() - wait.since};
    },
    stop() {
      for (const entity of [...waits.keys()]) end(entity);
    },
  };
}
