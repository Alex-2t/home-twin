import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isNewer, releasesSince, shouldTell, versionNumbers, type WhatsNew} from './whats-new.ts';
import {LANGS} from '../i18n/i18n.ts';

const answer: WhatsNew = {
  latest: '0.6.2',
  releases: [
    {version: '0.6.3', notes: ['not out yet']},
    {version: '0.6.2', notes: ['two']},
    {version: '0.6.1', notes: ['one']},
    {version: '0.6.0', notes: ['zero']},
    {version: '0.5.7', notes: ['old']},
  ],
};

test('whats-new: versions read and compared by their numbers, not as text', () => {
  assert.deepEqual(versionNumbers('v0.6.10'), [0, 6, 10]);
  assert.equal(versionNumbers(''), null);
  assert.equal(versionNumbers('0.6'), null);
  assert.equal(isNewer('0.6.10', '0.6.9'), true);
  assert.equal(isNewer('0.6.9', '0.6.10'), false);
  assert.equal(isNewer('1.0.0', '0.99.99'), true);
  assert.equal(isNewer('0.6.2', '0.6.2'), false);
  assert.equal(isNewer('0.6.2', ''), false);
});

test('whats-new: told only to an older release, once for each newest release', () => {
  assert.equal(shouldTell(answer, '0.6.1', null), true);
  assert.equal(shouldTell(answer, '0.6.2', null), false);
  assert.equal(shouldTell(answer, '0.6.3', null), false);
  // closed for 0.6.2: not again, but again for the next one
  assert.equal(shouldTell(answer, '0.6.1', '0.6.2'), false);
  assert.equal(shouldTell({...answer, latest: '0.6.3'}, '0.6.1', '0.6.2'), true);
  // a build that is no release (a copy put into a test Home Assistant), or a service that knows no release
  assert.equal(shouldTell(answer, '', null), false);
  assert.equal(shouldTell({latest: null, releases: []}, '0.6.1', null), false);
});

test('whats-new: the releases since this one up to the newest, newest first, a few at most', () => {
  assert.deepEqual(
    releasesSince(answer, '0.6.0').map(release => release.version),
    ['0.6.2', '0.6.1'],
  );
  assert.deepEqual(
    releasesSince(answer, '0.4.0').map(release => release.version),
    ['0.6.2', '0.6.1', '0.6.0'],
  );
  assert.deepEqual(releasesSince(answer, '0.6.2'), []);
});

// The service cuts a longer line (the ai-build repository's tools/whats-new.ts, MOST_LINE_CHARS): the popup then showed the
// 0.8.0 notes broken off mid-word ("Creatures appea").
const SERVICE_LINE_CHARS = 300;

test('whats-new: the notes say the same releases in every language, a line or two each', () => {
  const read = (lang: string): Record<string, string[]> =>
    JSON.parse(fs.readFileSync(new URL(`../i18n/whats-new/${lang}.json`, import.meta.url), 'utf8'));
  const english = read('en');
  for (const version of Object.keys(english)) {
    assert.ok(versionNumbers(version), `${version} is a version`);
    assert.ok(english[version].length >= 1 && english[version].length <= 3, `${version}: 1–3 lines`);
  }
  for (const [lang] of LANGS) {
    const notes = read(lang);
    assert.deepEqual(Object.keys(notes), Object.keys(english), `${lang}: the same releases as English`);
    for (const version of Object.keys(english)) {
      assert.equal(notes[version].length, english[version].length, `${lang} ${version}: as many lines`);
      for (const line of notes[version]) {
        const length = line.trim().length;
        assert.ok(
          length <= SERVICE_LINE_CHARS,
          `${lang} ${version}: a line of ${length} characters is cut at 300`,
        );
      }
    }
  }
});
