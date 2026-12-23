// In Home Assistant's panel the statistics go only after a yes (hacs/default#16050): not asked yet, nothing goes and no
// visitor id is made; a yes starts them with 'open'; a no stops them at once, the heartbeat too, and forgets the visitor id.
// A browser that said yes before starts telling as the panel opens. This file has its own process (node --test), so the
// statistics start here as the panel's, apart from visits.test.ts (our site's).
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import type {VisitNote} from './visits.ts';

type Visits = typeof import('./visits.ts');

/** Where the panel keeps its visitor id, and where releases before 0.9.1 kept it (sent with the account's session). */
const PANEL_VISITOR = 'home-twin:stats-visitor';
const OLD_VISITOR = 'home-twin:visitor';

/** This browser's storage, as the statistics read it. */
const store = new Map<string, string>();
/** What went to the service. */
const sent: VisitNote[] = [];
/** The heartbeat timers running now. */
const timers = new Set<number>();
let nextTimer = 1;
/** What the page tells when it goes out of sight or back (startVisits hangs it on the document). */
let onSight: (() => void) | null = null;

before(() => {
  Object.assign(globalThis, {
    localStorage: {
      getItem: (name: string) => store.get(name) ?? null,
      setItem: (name: string, value: string) => void store.set(name, value),
      removeItem: (name: string) => void store.delete(name),
    },
    location: {hostname: 'homeassistant.local', search: ''},
    document: {
      referrer: '',
      visibilityState: 'visible',
      addEventListener: (_kind: string, listener: () => void) => {
        onSight = listener;
      },
    },
    fetch: (_address: string, init: {body: string}) => {
      sent.push(JSON.parse(init.body) as VisitNote);
      return Promise.resolve();
    },
    setInterval: () => {
      const timer = nextTimer++;
      timers.add(timer);
      return timer;
    },
    clearInterval: (timer: number) => void timers.delete(timer),
  });
});

/** The statistics as a page load of their own: a fresh copy of the module. */
async function freshVisits(load: string): Promise<Visits> {
  return (await import(`./visits.ts?${load}`)) as Visits;
}

test('the answer is kept in this browser; not asked yet is null, and closed storage is a no', async () => {
  const visits = await freshVisits('choice');
  store.clear();
  assert.equal(visits.statsChoice(), null);
  store.set('home-twin:stats', 'yes');
  assert.equal(visits.statsChoice(), 'yes');
  store.set('home-twin:stats', 'maybe');
  assert.equal(visits.statsChoice(), null);
  const open = globalThis.localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => {
        throw new Error('closed');
      },
    },
  });
  assert.equal(visits.statsChoice(), 'no');
  Object.assign(globalThis, {localStorage: open});
});

test('in the panel nothing goes before a yes; a yes starts, a no stops at once and forgets the visitor id', async () => {
  store.clear();
  sent.length = 0;
  const visits = await freshVisits('panel');
  visits.watchBuilder(() => ({
    steps: {rect: 'done'},
    dashboard: false,
    counts: {rooms: 3, furniture: 0, lights: 0, devices: 0, sensors: 0},
  }));
  visits.startVisits({api: 'https://proxy', inHa: true});
  visits.noteVisit('own-plan');
  visits.notePlaced('sofa', 'living');
  onSight!();
  assert.equal(sent.length, 0, 'not asked yet: nothing');
  assert.equal(timers.size, 0, 'no heartbeat');
  assert.equal(store.has(PANEL_VISITOR), false, 'no visitor id made');

  visits.setStatsChoice('yes');
  assert.equal(store.get('home-twin:stats'), 'yes');
  assert.deepEqual(
    sent.map(note => note.event),
    ['open'],
  );
  assert.equal(timers.size, 1, 'the heartbeat runs');
  const visitor = sent[0].visitor;
  assert.ok(visitor);
  visits.notePlaced('sofa', 'living');
  onSight!();
  assert.deepEqual(
    sent.map(note => note.event),
    ['open', 'furniture', 'builder', 'here'],
  );

  sent.length = 0;
  visits.notePlaced('bed', 'bed'); // waits for the next note
  visits.setStatsChoice('no');
  assert.equal(store.get('home-twin:stats'), 'no');
  assert.equal(timers.size, 0, 'the heartbeat stopped');
  assert.equal(store.has(PANEL_VISITOR), false, 'the visitor id is forgotten');
  visits.noteVisit('3d');
  visits.notePlaced('sofa', 'living');
  onSight!();
  assert.equal(sent.length, 0, 'after a no: nothing, not even what waited');

  visits.setStatsChoice('yes');
  assert.deepEqual(
    sent.map(note => note.event),
    ['open'],
    'a yes again starts from the opening',
  );
  assert.notEqual(sent[0].visitor, visitor, 'with a new visitor id');
  visits.setStatsChoice('no');
});

test('a browser that said yes before tells as the panel opens', async () => {
  store.clear();
  store.set('home-twin:stats', 'yes');
  sent.length = 0;
  const visits = await freshVisits('said-yes');
  visits.startVisits({api: 'https://proxy', inHa: true});
  assert.deepEqual(
    sent.map(note => note.event),
    ['open'],
  );
  visits.setStatsChoice('no');
});

test('the visitor id of a release before 0.9.1, which the service may know with an account, is never sent again', async () => {
  store.clear();
  store.set('home-twin:stats', 'yes');
  store.set(OLD_VISITOR, 'kept-from-before');
  sent.length = 0;
  const visits = await freshVisits('older-id');
  visits.startVisits({api: 'https://proxy', inHa: true});
  assert.equal(sent.length, 1);
  assert.ok(sent[0].visitor);
  assert.notEqual(sent[0].visitor, 'kept-from-before');
  assert.equal(store.get(PANEL_VISITOR), sent[0].visitor, 'a new id, kept for the panel');
  assert.equal(store.has(OLD_VISITOR), false, 'the old one is forgotten');
  visits.setStatsChoice('no');
  assert.equal(store.has(PANEL_VISITOR), false);
});

test('a browser that said no is not told', async () => {
  store.clear();
  store.set('home-twin:stats', 'no');
  store.set(OLD_VISITOR, 'kept-from-before');
  sent.length = 0;
  const visits = await freshVisits('said-no');
  visits.startVisits({api: 'https://proxy', inHa: true});
  visits.noteVisit('3d');
  onSight!();
  assert.equal(sent.length, 0);
});
