// A clock of its own for the tests of timed things (press-hold, device-wait): timers run only when the test moves it on.
import type {HoldTimers} from './press-hold.ts';

/** A clock of its own: timers run only when the test moves it on. */
export interface TestClock extends HoldTimers {
  advance(ms: number): void;
  /** The clock's time, ms from its start. */
  now(): number;
}

export function testClock(): TestClock {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, {at: number; run: () => void}>();
  return {
    set(run, ms) {
      const id = nextId;
      nextId += 1;
      pending.set(id, {at: now + ms, run});
      return id;
    },
    clear(id) {
      pending.delete(id);
    },
    now: () => now,
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = [...pending.entries()]
          .filter(([, timer]) => timer.at <= until)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        const [id, timer] = due;
        pending.delete(id);
        now = timer.at;
        timer.run();
      }
      now = until;
    },
  };
}
