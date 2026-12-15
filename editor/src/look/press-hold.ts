// The panel is not redrawn under a press. The browser sends a click only when the button a pointer went down on is still there
// when it comes up, and the panel was redrawn on every state Home Assistant changed: a real home changes some state a few
// times a second (a socket's voltage, CO2, the system monitor), so a mouse click that spanned a change was lost: about one
// in six at two changes a second, every one at ten (a test HA with a ticking sensor, 2026-12-15). A finger's tap in Chrome
// was not lost: the browser aims its click where the finger lifts. While a press is on, a redraw waits, and it is made once
// the press is over.

/** Timers, so a test can run the hold on its own clock. */
export interface HoldTimers {
  set(run: () => void, ms: number): number;
  clear(id: number): void;
}

/** The press hold of the panel (look.ts): down and up come from the panel's pointer events, click from its clicks. */
export interface PressHold {
  /** A pointer went down on one of the panel's controls. */
  down(pointerId: number): void;
  /** That pointer came up (cancelled: the browser took it, to scroll; no click follows). */
  up(pointerId: number, cancelled: boolean): void;
  /** A click reached the panel: the press it ends is over. */
  click(): void;
  /** Whether a redraw has to wait now. */
  held(): boolean;
  /** A redraw was skipped: it is made once the press is over. */
  defer(): void;
  /** The panel closes: nothing is held and nothing redrawn. */
  stop(): void;
}

// After the pointer comes up the click is still to come: a mouse's at once, a finger's on a phone a moment later (up to the
// 300 ms a browser may wait to tell a tap from a double tap).
export const CLICK_WAIT_MS = 350;
// The most a press holds the panel: a pointer let go outside the panel (or outside the page) is never seen coming up.
export const LONGEST_HOLD_MS = 2000;

const browserTimers: HoldTimers = {
  set: (run, ms) => window.setTimeout(run, ms),
  clear: id => window.clearTimeout(id),
};

export function pressHold(redraw: () => void, timers: HoldTimers = browserTimers): PressHold {
  const pressed = new Set<number>();
  // the pointers are up, the click not here yet
  let awaitingClick = false;
  let redrawWaits = false;
  let clickTimer = 0;
  let longestTimer = 0;

  function clearTimers(): void {
    timers.clear(clickTimer);
    timers.clear(longestTimer);
    clickTimer = 0;
    longestTimer = 0;
  }
  function release(): void {
    clearTimers();
    pressed.clear();
    awaitingClick = false;
    if (!redrawWaits) return;
    redrawWaits = false;
    // after the click has run its course: its own handler acts on the button it was sent to
    timers.set(redraw, 0);
  }
  return {
    down(pointerId) {
      pressed.add(pointerId);
      awaitingClick = false;
      timers.clear(clickTimer);
      clickTimer = 0;
      timers.clear(longestTimer);
      longestTimer = timers.set(release, LONGEST_HOLD_MS);
    },
    up(pointerId, cancelled) {
      if (!pressed.delete(pointerId) || pressed.size) return;
      if (cancelled) {
        release();
        return;
      }
      awaitingClick = true;
      clickTimer = timers.set(release, CLICK_WAIT_MS);
    },
    click() {
      if (!pressed.size) release();
    },
    held: () => pressed.size > 0 || awaitingClick,
    defer() {
      redrawWaits = true;
    },
    stop() {
      clearTimers();
      pressed.clear();
      awaitingClick = false;
      redrawWaits = false;
    },
  };
}
