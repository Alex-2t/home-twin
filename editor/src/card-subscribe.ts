// Right after Home Assistant starts, the dashboard can draw the card before the integration has set up: Home Assistant
// does not know our commands yet and answers unknown_command. A wall tablet then showed "Could not load Home Twin" until
// someone reloaded it, after every restart. The card asks again every few seconds, keeping its loading cover, until the
// integration answers or a few minutes have passed.

/** How long the card waits for the integration to set up after Home Assistant starts. */
export const INTEGRATION_WAIT_MS = 180_000;
/** How often it asks again meanwhile. */
export const INTEGRATION_RETRY_MS = 3_000;

/** The ways of waiting and of telling the time, replaced in the tests. */
export interface RetryOptions {
  waitMs: number;
  retryMs: number;
  now: () => number;
  sleep: (milliseconds: number) => Promise<void>;
  /** True once the card is gone: it stops asking. */
  stopped: () => boolean;
}

const DEFAULT_OPTIONS: Omit<RetryOptions, 'stopped'> = {
  waitMs: INTEGRATION_WAIT_MS,
  retryMs: INTEGRATION_RETRY_MS,
  now: () => Date.now(),
  sleep: milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
};

/** Home Assistant's answer to a command it does not know: here, the integration has not set up yet. */
export function integrationNotReady(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return (error as {code?: unknown}).code === 'unknown_command';
}

/** Runs subscribe, and again after retryMs while the integration is not set up, until waitMs has passed. */
export async function subscribeWhenReady<Result>(
  subscribe: () => Promise<Result>,
  options: Partial<RetryOptions> & Pick<RetryOptions, 'stopped'>,
): Promise<Result> {
  const settings: RetryOptions = {...DEFAULT_OPTIONS, ...options};
  const deadline = settings.now() + settings.waitMs;
  for (;;) {
    try {
      return await subscribe();
    } catch (error) {
      const tryAgain = integrationNotReady(error) && !settings.stopped() && settings.now() < deadline;
      if (!tryAgain) throw error;
    }
    await settings.sleep(settings.retryMs);
  }
}
