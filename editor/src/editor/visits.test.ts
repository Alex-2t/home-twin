// What the editor tells the service for the statistics: a visitor id kept in this browser, and on our site's first event only
// the domain of the site that linked here and the link's ref; never the full address, never in Home Assistant's panel.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {
  MOST_PLACED_PER_NOTE,
  linkRef,
  notePlaced,
  placedNotes,
  referrerDomain,
  startVisits,
  visitNote,
  visitorId,
  watchBuilder,
} from './visits.ts';
import type {BuilderNote, PlacedCount, VisitNote} from './visits.ts';

/** What the page tells when it goes out of sight or back (startVisits hangs it on the document, once per page load). */
let onSight: (() => void) | null = null;

/** This browser's storage and page, as the visits read them. */
function freshPage(referrer: string, href: string): void {
  const store = new Map<string, string>();
  const storage = {
    getItem: (name: string) => store.get(name) ?? null,
    setItem: (name: string, value: string) => void store.set(name, value),
    removeItem: (name: string) => void store.delete(name),
  };
  const address = new URL(href);
  Object.assign(globalThis, {
    localStorage: storage,
    document: {referrer},
    location: {hostname: address.hostname, search: address.search},
  });
}

beforeEach(() => {
  freshPage('', 'https://twin.sync.md/');
});

test('a visitor id is made once and kept; with storage closed there is none', () => {
  const first = visitorId(false);
  assert.match(first!, /^[A-Za-z0-9_-]{16}$/);
  assert.equal(visitorId(false), first);
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => {
        throw new Error('closed');
      },
    },
  });
  assert.equal(visitorId(false), null);
});

test('the site that linked here is told by its domain only; our own site and no referrer tell nothing', () => {
  assert.equal(
    referrerDomain('https://www.reddit.com/r/homeassistant/comments/abc?x=1', 'twin.sync.md'),
    'www.reddit.com',
  );
  assert.equal(referrerDomain('https://twin.sync.md/?ai=new', 'twin.sync.md'), undefined);
  assert.equal(referrerDomain('', 'twin.sync.md'), undefined);
  assert.equal(referrerDomain('not an address', 'twin.sync.md'), undefined);
});

test("a link's ref, else its utm_source, when it is a plain word", () => {
  assert.equal(linkRef('?ref=forum'), 'forum');
  assert.equal(linkRef('?utm_source=reddit&utm_medium=post'), 'reddit');
  assert.equal(linkRef('?ref=forum&utm_source=reddit'), 'forum');
  assert.equal(linkRef('?ref=<script>'), undefined);
  assert.equal(linkRef(''), undefined);
});

test("where the visitor came from goes with our site's first event only, never from Home Assistant's panel", () => {
  freshPage('https://community.home-assistant.io/t/home-twin/123', 'https://twin.sync.md/?ref=forum');
  const first = visitNote('open', false, 'en', true);
  assert.equal(first.from, 'community.home-assistant.io');
  assert.equal(first.ref, 'forum');
  assert.equal(first.event, 'open');
  assert.equal(first.lang, 'en');
  assert.ok(first.visitor);
  const later = visitNote('3d', false, 'en', false);
  assert.equal(later.from, undefined);
  assert.equal(later.ref, undefined);
  const inHa = visitNote('open', true, 'de', true);
  assert.equal(inHa.from, undefined);
  assert.equal(inHa.ref, undefined);
});

test('the pieces placed go in notes of at most MOST_PLACED_PER_NOTE lines', () => {
  const lines: PlacedCount[] = Array.from({length: MOST_PLACED_PER_NOTE * 2 + 1}, (_, index) => ({
    card: `model${index}`,
    room: 'bed',
    count: 1,
  }));
  const notes = placedNotes(lines);
  assert.deepEqual(
    notes.map(note => note.length),
    [MOST_PLACED_PER_NOTE, MOST_PLACED_PER_NOTE, 1],
  );
  assert.deepEqual(notes.flat(), lines);
  assert.deepEqual(placedNotes([]), []);
});

test('the first piece placed is told at once; the next ones go together when the page goes out of sight', () => {
  const sent: VisitNote[] = [];
  Object.assign(globalThis, {
    fetch: (_address: string, init: {body: string}) => {
      sent.push(JSON.parse(init.body) as VisitNote);
      return Promise.resolve();
    },
    setInterval: () => 0,
    document: {
      referrer: '',
      visibilityState: 'visible',
      addEventListener: (_kind: string, listener: () => void) => {
        onSight = listener;
      },
    },
  });
  notePlaced('sofa', 'living'); // before the editor starts telling: nothing
  assert.equal(sent.length, 0);
  startVisits({api: 'https://api.example'});
  assert.deepEqual(
    sent.map(note => note.event),
    ['open'],
  );
  notePlaced('sofa:chesterfield', 'living');
  assert.equal(sent.length, 2);
  assert.equal(sent[1].event, 'furniture');
  assert.deepEqual(sent[1].placed, [{card: 'sofa:chesterfield', room: 'living', count: 1}]);
  notePlaced('bed', 'bed');
  notePlaced('bed', 'bed');
  notePlaced('sofa:chesterfield', 'living');
  assert.equal(sent.length, 2);
  (globalThis.document as {visibilityState: string}).visibilityState = 'hidden';
  onSight!();
  assert.equal(sent.length, 3);
  assert.equal(sent[2].event, 'furniture');
  assert.deepEqual(sent[2].placed, [
    {card: 'bed', room: 'bed', count: 2},
    {card: 'sofa:chesterfield', room: 'living', count: 1},
  ]);
  onSight!(); // nothing placed since, and out of sight: nothing goes
  assert.equal(sent.length, 3);
});

test('where the home stands in the builder goes when it changed, and never while no home of the visitor is open', () => {
  assert.ok(onSight, 'the page is telling (the test before started it)');
  const sent: VisitNote[] = [];
  Object.assign(globalThis, {
    fetch: (_address: string, init: {body: string}) => {
      sent.push(JSON.parse(init.body) as VisitNote);
      return Promise.resolve();
    },
  });
  let note: BuilderNote | null = null;
  watchBuilder(() => note);
  onSight!();
  assert.equal(sent.length, 0, 'no home of theirs open: nothing');
  note = {
    steps: {rect: 'done'},
    dashboard: null,
    counts: {rooms: 4, furniture: 0, lights: 0, devices: 0, sensors: 0},
  };
  onSight!();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].event, 'builder');
  assert.deepEqual(sent[0].builder, note);
  onSight!();
  assert.equal(sent.length, 1, 'the same again is not told');
  note = {...note, steps: {rect: 'done', split: 'started'}};
  onSight!();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].builder?.steps, {rect: 'done', split: 'started'});
  watchBuilder(() => {
    throw new Error('a plan half loaded');
  });
  assert.doesNotThrow(() => onSight!(), 'the statistics never break the editor');
});
