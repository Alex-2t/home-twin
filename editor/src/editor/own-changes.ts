// The editor's own changes in the home: the lamps it blinks to tell which one is which (ha-live.ts identify). Home Assistant gives
// every change the context of the call that made it; the notification stack (look/home-events.ts) leaves out changes with these
// contexts, so a blink is not "Wardrobe light: on" in the corner of the model (the walks of 12.12). Kept for a while, then dropped.

// How long a context is remembered: the lamp's own state comes within seconds of the call.
const KEEP_MS = 60e3;

const contexts = new Map<string, number>();
// The lamps blinking now, until when: Home Assistant sends a lamp's new state before the call's answer with its context, so a
// blink is known by its lamp while it lasts too.
const blinking = new Map<string, number>();

// Each lamp's blinks of this visit, [from, until]: the recorder's history read later (the stack's replay on opening Preview) has
// no contexts, and Home Assistant writes it every few seconds, so a blink read before its end is written shows as "off".
const blinkTimes = new Map<string, Array<[number, number]>>();
// The most blinks kept per lamp, and the slack around each for the clocks of the browser and of Home Assistant.
const MOST_BLINKS = 50;
const CLOCK_SLACK_MS = 2000;

/** A lamp the editor is about to switch for a blink, for the next `ms`. */
export function holdOwnLamp(entity: string, ms: number, now = Date.now()): void {
  blinking.set(entity, now + ms);
  const times = blinkTimes.get(entity) ?? [];
  times.push([now, now + ms]);
  if (times.length > MOST_BLINKS) times.shift();
  blinkTimes.set(entity, times);
}

/** Whether a lamp's change at `at` (a row of the history) was one of the editor's blinks of this visit. */
export function wasOwnBlink(entity: string, at: number): boolean {
  const times = blinkTimes.get(entity) ?? [];
  return times.some(([from, until]) => at >= from - CLOCK_SLACK_MS && at <= until + CLOCK_SLACK_MS);
}

/** Remembers a context the editor's own call made (the answer to hass.callService, which has it since Home Assistant 2023.7). */
export function rememberOwnCall(answer: unknown, now = Date.now()): void {
  const contextId = contextIdOf(answer);
  if (contextId) contexts.set(contextId, now);
  for (const [id, at] of contexts) if (now - at > KEEP_MS) contexts.delete(id);
}

/** Whether a change came from the editor's own call: by its context, or a lamp blinking now. */
export function isOwnChange(
  contextId: string | null | undefined,
  entity?: string | null,
  now = Date.now(),
): boolean {
  if (contextId && contexts.has(contextId)) return true;
  const until = entity ? blinking.get(entity) : undefined;
  return until !== undefined && now <= until;
}

/** The context id in a service call's answer ({context: {id}}), if there is one. */
function contextIdOf(answer: unknown): string | null {
  if (!answer || typeof answer !== 'object') return null;
  const context = (answer as {context?: unknown}).context;
  if (!context || typeof context !== 'object') return null;
  const id = (context as {id?: unknown}).id;
  return typeof id === 'string' ? id : null;
}
