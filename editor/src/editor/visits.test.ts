// What the editor tells the service for the statistics: a visitor id kept in this browser, and on our site's first event only
// the domain of the site that linked here and the link's ref; never the full address, never in Home Assistant's panel.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {linkRef, referrerDomain, visitNote, visitorId} from './visits.ts';

/** This browser's storage and page, as the visits read them. */
function freshPage(referrer: string, href: string): void {
  const store = new Map<string, string>();
  const storage = {
    getItem: (name: string) => store.get(name) ?? null,
    setItem: (name: string, value: string) => void store.set(name, value),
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
  const first = visitorId();
  assert.match(first!, /^[A-Za-z0-9_-]{16}$/);
  assert.equal(visitorId(), first);
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => {
        throw new Error('closed');
      },
    },
  });
  assert.equal(visitorId(), null);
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
