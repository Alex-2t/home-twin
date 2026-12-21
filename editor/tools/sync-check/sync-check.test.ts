// The sync check on a small made-up repository: each kind of drift it is there to find, and none where there is none.
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {checkCoverage, readEntry} from './coverage.ts';
import {runChecks} from './index.ts';
import {checkManual, headingSlugs, isNotALabel, isUiLabel, makeLabels} from './manual.ts';
import {checkServerCalls, statisticsFingerprint} from './server-calls.ts';
import {checkReleaseNotes} from './whats-new.ts';
import type {Finding} from './types.ts';

const TYPES = [
  '// ---------- the plan file: rooms and openings ----------',
  'export interface Room {',
  '  id: string;',
  '  name?: string;',
  '  wall?: {outer?: number};',
  '}',
  'export interface Part {',
  '  w: number;',
  '}',
  "// ---------- what the plan's geometry gives back ----------",
  'export interface Later {',
  '  notAField: number;',
  '}',
].join('\n');

const COVERAGE = {
  features: {
    'Room.id': 'internal',
    'Room.name': 'rooms.md',
    'Room.wall': 'rooms.md',
    'Room.wall.outer': 'rooms.md',
    'Part.*': 'internal',
    'step:rooms': 'rooms.md',
  },
};

const ROOMS_PAGE = [
  '# Rooms',
  '',
  '## Rename a room',
  '',
  'Select it, then tap **Rename** and type. The note **Other switches · N** shows, and **Sending',
  'command…** while it goes. See [renaming](#rename-a-room) and [the format](../plan-format.md).',
  '',
  '- **Take off**: tap the bin. **15°** and **⋯** are no labels.',
].join('\n');

const VISITS = 'export interface VisitNote {\n  kind: string;\n}\n';
const CALLER =
  'export const go = (api: string) => fetch(`${api}/api/feedback`);\n// GET <api>/api/told-in-a-comment\n';

const madeRepositories: string[] = [];
after(() => {
  for (const root of madeRepositories) fs.rmSync(root, {recursive: true, force: true});
});

/** A small repository with every check passing; `change` edits it before it is checked. */
function makeRepository(change?: (root: string) => void): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-check-'));
  madeRepositories.push(root);
  const write = (file: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
    fs.writeFileSync(path.join(root, file), text);
  };
  write('editor/src/core/types.ts', TYPES);
  write('editor/src/editor/modes/rooms.ts', '');
  write('editor/src/editor/visits.ts', VISITS);
  write('editor/src/editor/caller.ts', CALLER);
  write(
    'editor/src/i18n/keys.json',
    JSON.stringify({'Rename|a room': [], 'Other switches · {0}': [], 'Sending command…': []}),
  );
  write('editor/src/i18n/whats-new/en.json', JSON.stringify({'0.8.0': ['Rooms rename.']}));
  write('editor/src/i18n/whats-new/ru.json', JSON.stringify({'0.8.0': ['Rooms rename.']}));
  write('docs/plan-format.md', '# The plan format\n');
  write('docs/manual/README.md', '# Manual\n\n- [Rooms](rooms.md)\n');
  write('docs/manual/rooms.md', ROOMS_PAGE);
  write('docs/manual/coverage.json', JSON.stringify(COVERAGE));
  const statistics = statisticsFingerprint(root);
  write('README.md', `# Home Twin\n\n<!-- sync-check: server calls feedback; statistics ${statistics} -->\n`);
  change?.(root);
  return root;
}

function edit(root: string, file: string, from: string, to: string): void {
  const full = path.join(root, file);
  const text = fs.readFileSync(full, 'utf8');
  assert.ok(text.includes(from), `${file} has no “${from}”`);
  fs.writeFileSync(full, text.replace(from, to));
}

function texts(findings: Finding[]): string[] {
  return findings.map(finding => `${finding.kind} ${finding.file}:${finding.line ?? ''} ${finding.text}`);
}

test('sync check: a repository in step has nothing to report', () => {
  const root = makeRepository();
  assert.deepEqual(texts(runChecks({root, release: '0.8.0'})), []);
});

test('sync check: the anchors are those GitHub gives the headings', () => {
  const slugs = headingSlugs(
    "# Doors\n## More door options (⋯)\n## Set a window's sill\n## Questions\n## Questions\n```\n## Not a heading\n```\n",
  );
  assert.deepEqual(
    [...slugs],
    ['doors', 'more-door-options-', 'set-a-windows-sill', 'questions', 'questions-1'],
  );
});

test('sync check: a bold label is matched as the editor shows it', () => {
  const labels = makeLabels([
    'Rename|a room',
    'Select (V)',
    'Other switches · {0}',
    '“{0}” is a light now',
    'Door',
  ]);
  assert.equal(isUiLabel('Rename', labels), true);
  assert.equal(isUiLabel('Select', labels), true);
  assert.equal(isUiLabel('Other switches · N', labels), true);
  assert.equal(isUiLabel('“Name” is a light now.', labels), true);
  assert.equal(isUiLabel('DOOR', labels), true);
  assert.equal(isUiLabel('Renamed', labels), false);
  assert.equal(isUiLabel('door', labels), false);
  // leads, values and signs are not labels
  assert.equal(isNotALabel('Take off', '- '), true);
  assert.equal(isNotALabel('Move:', '  1. '), true);
  assert.equal(isNotALabel('80 cm', 'set it to '), true);
  assert.equal(isNotALabel('⋯', 'open '), true);
  assert.equal(isNotALabel('Rename', 'tap '), false);
});

test('sync check: a renamed button, a gone heading and a page not written are found in the manual', () => {
  const root = makeRepository(repository => {
    edit(repository, 'docs/manual/rooms.md', '**Rename**', '**Rename it**');
    edit(repository, 'docs/manual/rooms.md', '(#rename-a-room)', '(#renaming)');
    edit(
      repository,
      'docs/manual/rooms.md',
      '[the format](../plan-format.md)',
      '[lights](lights.md) [x](../nowhere.md)',
    );
  });
  const found = texts(checkManual({root}));
  assert.equal(found.length, 4, found.join('\n'));
  assert.match(found[0], /^wrong docs\/manual\/rooms.md:6 The link to #renaming names a heading/);
  assert.match(
    found[1],
    /^missing docs\/manual\/rooms.md:6 The link to lights.md leads to a page not written yet/,
  );
  assert.match(found[2], /^wrong docs\/manual\/rooms.md:6 The link to ..\/nowhere.md leads to no file/);
  assert.match(found[3], /^wrong docs\/manual\/rooms.md:5 \*\*Rename it\*\* is no text the editor shows/);
});

test('sync check: a new field is found, and so are stale and finished entries of coverage.json', () => {
  const root = makeRepository(repository => {
    edit(repository, 'editor/src/core/types.ts', '  name?: string;', '  name?: string;\n  glow?: boolean;');
    const coverage = structuredClone(COVERAGE) as {features: Record<string, string>};
    coverage.features['Room.gone'] = 'rooms.md';
    coverage.features['Room.id'] = 'later: rooms.md';
    coverage.features['Room.name'] = 'names.md';
    coverage.features['Room.*'] = 'rooms.md';
    fs.writeFileSync(path.join(repository, 'docs/manual/coverage.json'), JSON.stringify(coverage, null, 2));
  });
  const found = texts(checkCoverage({root}));
  assert.equal(found.length, 5, found.join('\n'));
  assert.match(found[0], /^missing editor\/src\/core\/types.ts:5 Room.glow is in no page of the manual/);
  assert.ok(found.some(text => /^missing .* rooms.md is written now: tell of Room.id there/.test(text)));
  assert.ok(
    found.some(text => /^missing .* Room.name is mapped to names.md, which is not written yet/.test(text)),
  );
  assert.ok(found.some(text => /^wrong .* Room.gone is mapped, but the code no longer has it/.test(text)));
  assert.ok(found.some(text => /^wrong .* Room.\*: a whole type can only be "internal"/.test(text)));
});

test('sync check: coverage.json values are a page, a page to come or internal', () => {
  assert.deepEqual(readEntry('roof.md'), {kind: 'page', page: 'roof.md'});
  assert.deepEqual(readEntry('roof.md#put-a-roof-on'), {kind: 'page', page: 'roof.md#put-a-roof-on'});
  assert.deepEqual(readEntry('later: lights.md'), {kind: 'later', page: 'lights.md'});
  assert.deepEqual(readEntry('internal: the camera'), {kind: 'internal'});
  assert.equal(readEntry('Roof page'), null);
});

test('sync check: before the manual is in the repository, its checks wait', () => {
  const root = makeRepository(repository => fs.rmSync(path.join(repository, 'docs/manual/README.md')));
  assert.deepEqual(checkManual({root}), []);
  assert.deepEqual(checkCoverage({root}), []);
});

test('sync check: a new call to our server and a change of the statistics are found', () => {
  const root = makeRepository(repository => {
    edit(
      repository,
      'editor/src/editor/caller.ts',
      '/api/feedback`',
      '/api/feedback`);\nfetch(`/api/photos-out`',
    );
    edit(repository, 'editor/src/editor/visits.ts', 'kind: string;', 'kind: string;\n  rooms: string[];');
  });
  const found = texts(checkServerCalls({root}));
  assert.equal(found.length, 2, found.join('\n'));
  assert.match(found[0], /^missing editor\/src\/editor\/caller.ts:2 The editor calls \/api\/photos-out/);
  assert.match(found[1], /^missing editor\/src\/editor\/visits.ts: What the usage statistics carry changed/);
  // a call only told of in a comment is no call
  assert.ok(!found.some(text => text.includes('told-in-a-comment')));
});

test('sync check: a release needs its notes in every language', () => {
  const root = makeRepository(repository => {
    fs.writeFileSync(
      path.join(repository, 'editor/src/i18n/whats-new/ru.json'),
      JSON.stringify({'0.7.0': ['Old.']}),
    );
  });
  assert.deepEqual(checkReleaseNotes({root}), []);
  const found = texts(checkReleaseNotes({root, release: 'v0.8.0'}));
  assert.deepEqual(found, [
    'missing editor/src/i18n/whats-new/ru.json:1 No notes for 0.8.0: add a line or two for it at the top, as in every other language.',
  ]);
});

test('sync check: a release line the popup would cut is found', () => {
  const root = makeRepository(repository => {
    fs.writeFileSync(
      path.join(repository, 'editor/src/i18n/whats-new/ru.json'),
      JSON.stringify({'0.8.0': ['Short.', 'x'.repeat(301), 'Three.', 'Four.']}),
    );
  });
  const found = texts(checkReleaseNotes({root, release: '0.8.0'}));
  assert.deepEqual(found, [
    'wrong editor/src/i18n/whats-new/ru.json:1 0.8.0: 4 lines: the popup shows 3.',
    'wrong editor/src/i18n/whats-new/ru.json:1 0.8.0: line 2 has 301 characters: the popup cuts it at 300.',
  ]);
});

test('sync check: every check reads this repository without failing', () => {
  const root = path.resolve(import.meta.dirname, '..', '..', '..');
  const failed = runChecks({root}).filter(finding => finding.text.startsWith('Checking '));
  assert.deepEqual(texts(failed), []);
});
