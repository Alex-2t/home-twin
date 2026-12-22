// The straight skeleton a sloped roof is built on (core/roof-shape.ts): CGAL's, compiled to WebAssembly (the npm package
// @matthewjacobson/str8, MIT around CGAL's GPL code; about 1.7 MB). It is not in the bundle but a file beside it,
// roof-skeleton.js, which the build makes from core/roof-skeleton-worker.ts (build.ts): beside the page (dist/) and beside
// the panel and the card in Home Assistant. It is fetched the first time a roof is wanted, so a home with no roof never
// loads it.
//
// It runs in a background worker. CGAL may never finish on an odd outline, and on the page that would freeze it, each time
// the home is opened. The roof is built at once from the skeletons worked out already; an outline not seen before is sent to
// the worker, and when its skeleton comes the roof is built again (skeletonsPending, onSkeletonsCome). An outline that takes
// longer than TIME_LIMIT gets no roof: the worker is stopped, and a new one started for the outlines after it. Where a
// worker cannot start (an old browser), the module is loaded on the page and builds there, as it did before.

import type {Point, RoofPlan} from './types.ts';
import {firstSkeleton, type ChosenSkeleton, type Skeleton, type SkeletonOf} from './roof-shape.ts';
import type {SkeletonAnswer, SkeletonRequest} from './roof-skeleton-worker.ts';

/** The module's file, beside the script that asks for it. */
const SKELETON_FILE = 'roof-skeleton.js';

/** What the module gives, imported on the page. */
interface SkeletonModule {
  init(): Promise<void>;
  buildFromPolygon(rings: Point[][]): Skeleton | null;
}

/** A module that did not come is asked for again only this long after (ms): every edit asks while the roof is wanted. */
const RETRY_AFTER = 15000;
/** How long one outline's skeleton may take, ms: it takes a few milliseconds, a big one on a slow tablet under a second. */
const TIME_LIMIT = 5000;
/**
 * How many outlines' skeletons are kept: the homes looked at in a while, each floor's parts, the forms tried, and every wall
 * looked at as a gable (core/roof-turn.ts: under a hundred on the most broken-up home seen). Fewer than one look needs, and
 * it would ask for them again without end.
 */
const KEPT_SKELETONS = 500;
/**
 * How long a worker may take to say it is ready, ms: the file fetched and CGAL compiled, a few seconds on a slow line. One that
 * never says it (a browser that kept an older file, without the worker in it) is let go, and the module builds on the page.
 */
const START_LIMIT = 30000;

let loading: Promise<SkeletonOf> | null = null;
let ready: SkeletonOf | null = null;
/** The module could not be loaded the last time it was asked for (offline, an old build's folder gone after an update). */
let failed = false;
/** The loading that failed last, until it is let go: asked for again by hand (retrySkeleton), it is started anew at once. */
let lastFailed: Promise<SkeletonOf> | null = null;
/**
 * How many times the module was asked for again by hand: each time from an address of its own (?attempt=), since a browser
 * may keep a failed import's answer for the page's lifetime and give it again without asking.
 */
let attempts = 0;

/** The skeletons worked out, by the outlines offered; null where none has one or it took too long. The latest used last. */
const skeletons = new Map<string, ChosenSkeleton | null>();
/** The outlines asked about and not worked out yet, in turn: the first are with the worker. */
const queue: Array<{key: string; outlines: Point[][][]}> = [];
let worker: Worker | null = null;
let workerUrl: URL | null = null;
/** The outline with the worker: its number, and its time limit's timer. */
let sentId = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
/** What to call once every outline asked for is worked out (onSkeletonsCome). */
const callsWhenAllCome = new Set<() => void>();

/** Keeps a skeleton worked out, the oldest one dropped past KEPT_SKELETONS. */
function keep(key: string, chosen: ChosenSkeleton | null): void {
  skeletons.delete(key);
  skeletons.set(key, chosen);
  if (skeletons.size <= KEPT_SKELETONS) return;
  const oldest = skeletons.keys().next().value;
  if (oldest !== undefined) skeletons.delete(oldest);
}

/** Calls those waiting (onSkeletonsCome) once every outline asked for is worked out. */
function tellIfAllCome(): void {
  if (queue.length) return;
  const calls = [...callsWhenAllCome];
  callsWhenAllCome.clear();
  for (const call of calls) call();
}

/** Sends the next outline in turn to the worker, unless one is with it already; with no worker, a new one is started first. */
function sendNext(): void {
  if (timer || !queue.length) return;
  if (!worker) {
    restartWorker();
    return;
  }
  sentId += 1;
  const request: SkeletonRequest = {id: sentId, outlines: queue[0].outlines};
  worker.postMessage(request);
  timer = setTimeout(giveUp, TIME_LIMIT);
}

/** The outlines with the worker are worked out: their skeleton kept, and the next ones sent. */
function answered(chosen: ChosenSkeleton | null): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const done = queue.shift();
  if (done) keep(done.key, chosen);
  sendNext();
  tellIfAllCome();
}

/**
 * The outline with the worker took too long (or the worker broke on it): it gets no roof, the worker is stopped, and a new
 * one is started for the outlines after it.
 */
function giveUp(): void {
  // the worker broke before its time was up: the time limit is not waited for
  if (timer) clearTimeout(timer);
  timer = null;
  worker?.terminate();
  worker = null;
  const done = queue.shift();
  if (done) {
    keep(done.key, null);
    console.warn('Home Twin: a part of the roof took too long to work out and is left out.');
  }
  sendNext();
  tellIfAllCome();
}

let restarting = false;

/** Starts a new worker for the outlines in turn (after one was stopped); if none starts, they get no roof this time. */
function restartWorker(): void {
  if (restarting || !workerUrl) return;
  restarting = true;
  startWorker(workerUrl).then(
    () => {
      restarting = false;
      sendNext();
    },
    () => {
      restarting = false;
      for (const left of queue.splice(0)) keep(left.key, null);
      tellIfAllCome();
    },
  );
}

/** Starts a worker on the module's file; resolved once it is ready, rejected when it cannot start. */
function startWorker(url: URL): Promise<void> {
  return new Promise((resolve, reject) => {
    let started: Worker;
    try {
      started = new Worker(url, {type: 'module'});
    } catch (error) {
      reject(error);
      return;
    }
    let isReady = false;
    const notStarted = (why: string): void => {
      clearTimeout(startTimer);
      started.terminate();
      reject(new Error(why));
    };
    const startTimer = setTimeout(() => notStarted('the worker did not say it is ready'), START_LIMIT);
    started.onmessage = (event: MessageEvent<SkeletonAnswer>) => {
      const answer = event.data;
      if ('ready' in answer) {
        clearTimeout(startTimer);
        isReady = true;
        worker = started;
        resolve();
        return;
      }
      if ('failed' in answer) {
        notStarted(answer.failed);
        return;
      }
      // an answer for an outline given up on already is let go
      if (started === worker && answer.id === sentId) answered(answer.chosen);
    };
    started.onerror = event => {
      event.preventDefault();
      if (!isReady) {
        notStarted(event.message || 'the worker did not start');
        return;
      }
      if (started === worker) giveUp();
    };
  });
}

/** The builder through the worker: outlines worked out already at once, new ones asked about (undefined until they come). */
const throughWorker: SkeletonOf = outlines => {
  const key = JSON.stringify(outlines);
  if (skeletons.has(key)) {
    const chosen = skeletons.get(key) ?? null;
    keep(key, chosen);
    return chosen;
  }
  if (!queue.some(waiting => waiting.key === key)) queue.push({key, outlines});
  sendNext();
  return undefined;
};

/** The builder on the page, where no worker can start: CGAL runs there, as it did before workers. */
async function onThePage(url: URL): Promise<SkeletonOf> {
  const module = (await import(/* the file beside the script, not bundled */ url.href)) as SkeletonModule;
  await module.init();
  return outlines => firstSkeleton(outlines, rings => module.buildFromPolygon(rings));
}

/**
 * The skeleton builder, loaded once; a failing outline gives null, not an error. Found beside the script itself, not the
 * page: in Home Assistant the page is HA's own and the script lies at /home_twin_static/<build>/; on the site and in a
 * built dist/index.html the script is the page's (or the file it was split into), beside it too.
 */
export function loadSkeleton(): Promise<SkeletonOf> {
  loading ??= (async () => {
    const url = new URL(SKELETON_FILE, import.meta.url);
    if (attempts) url.searchParams.set('attempt', String(attempts));
    try {
      await startWorker(url);
      workerUrl = url;
      ready = throughWorker;
    } catch {
      ready = await onThePage(url);
    }
    failed = false;
    return ready;
  })();
  // a module that did not come (offline, an old build's folder gone after an update) is asked for again a while later
  const tried = loading;
  tried.catch(() => {
    failed = true;
    lastFailed = tried;
    setTimeout(() => {
      if (loading === tried) loading = null;
    }, RETRY_AFTER);
  });
  return loading;
}

/**
 * Asks for the module again now, after it could not load (the roof panel's Try again): at once, not RETRY_AFTER later, when
 * the connection is back; a loading still under way is waited for, not started twice.
 */
export function retrySkeleton(): Promise<SkeletonOf> {
  if (loading && loading === lastFailed) {
    attempts += 1;
    loading = null;
  }
  return loadSkeleton();
}

/** The builder if it has loaded already; null until then. */
export function skeletonNow(): SkeletonOf | null {
  return ready;
}

/** A flat or a shed roof is built with no skeleton (roof-shape.ts roofShape): its builder never gives one. */
const NO_SKELETON: SkeletonOf = () => null;

/** Whether a roof of this form is built on the skeleton: a gable or a hip roof, not a flat or a shed one. */
export const needsSkeleton = (roof: RoofPlan): boolean => roof.form !== 'flat' && roof.form !== 'shed';

/**
 * The builder a roof wants: the module's once it has loaded; until then one that gives no skeleton for a flat or a shed
 * roof, which need none (they waited for the module, and where it could not load they never came), and null for the others.
 */
export function skeletonFor(roof: RoofPlan | null): SkeletonOf | null {
  if (ready) return ready;
  return roof && !needsSkeleton(roof) ? NO_SKELETON : null;
}

/** Whether the module could not be loaded when last asked for, and has not come since: a gable or a hip roof cannot be built. */
export function skeletonFailed(): boolean {
  return failed && !ready;
}

/** Whether an outline asked for is still being worked out: the roof built meanwhile lacks its part. */
export function skeletonsPending(): boolean {
  return queue.length > 0;
}

/**
 * Calls `again` once every outline asked for is worked out (at once when none is waiting), to build the roof again; the same
 * function given twice before then is called once.
 */
export function onSkeletonsCome(again: () => void): void {
  if (!queue.length) {
    again();
    return;
  }
  callsWhenAllCome.add(again);
}
