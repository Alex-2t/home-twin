// The release review's parts that need no call to Claude: which commits are asked of, the environment that keeps the
// call on the subscription, reading Claude's output, the questions and the report.
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readClaudeOutput, subscriptionEnvironment} from './claude.ts';
import {isToolingOnly} from './git.ts';
import {countFindings, renderReport} from './report.ts';
import type {ReviewReport} from './report.ts';
import {commitPrompt, notesCountProblems, readCommitAnswer, readNotesAnswer, releaseNotes} from './tasks.ts';
import type {CommitAnswer, CommitInfo} from './types.ts';

const madeFolders: string[] = [];
after(() => {
  for (const folder of madeFolders) fs.rmSync(folder, {recursive: true, force: true});
});

const COMMIT: CommitInfo = {
  sha: 'abc1234def',
  short: 'abc1234',
  subject: 'A lamp switches at a tap.',
  message: 'A lamp switches at a tap. More words.',
  files: ['editor/src/look/lamp-tap.ts'],
  diffFile: '/tmp/inputs/abc1234.diff',
  toolingOnly: false,
};

const ANSWER: CommitAnswer = {
  userFacing: true,
  summary: 'A tap on a lamp in the 3D switches it.',
  manual: [{kind: 'missing', file: 'docs/manual/dashboard.md', text: 'No page tells of the tap.'}],
};

test('release review: a commit of tooling only is not asked of', () => {
  assert.equal(
    isToolingOnly(['editor/tools/sync-check/index.ts', '.githooks/pre-push', 'CLAUDE.md', 'AGENTS.md'], ''),
    true,
  );
  assert.equal(isToolingOnly(['editor/src/core/plan-file.test.ts', 'docs/manual/coverage.json'], ''), true);
  assert.equal(isToolingOnly(['editor/tools/release-check/ha.ts', 'editor/src/core/types.ts'], ''), false);
  // a page of the manual is what a user reads: it is asked of
  assert.equal(isToolingOnly(['docs/manual/lights.md'], ''), false);
  // the editor's package: a new script is tooling, a new dependency is not
  const packageDiff = (line: string): string =>
    `diff --git a/editor/package.json b/editor/package.json\n--- a/editor/package.json\n+++ b/editor/package.json\n` +
    `@@ -5,3 +5,4 @@\n     "build": "node build.ts",\n+${line}\n`;
  const script = packageDiff('    "release-review": "node tools/release-review/index.ts",');
  const dependency = packageDiff('    "suncalc": "2.1.4",');
  assert.equal(isToolingOnly(['editor/package.json', 'editor/tools/x.ts'], script), true);
  assert.equal(isToolingOnly(['editor/package.json'], dependency), false);
  // the README's sync-check marker is tooling; any other line of it is read by users
  const readmeDiff = (line: string): string =>
    `diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1,2 +1,2 @@\n-${line}x\n+${line}\n`;
  assert.equal(
    isToolingOnly(['README.md'], readmeDiff('<!-- sync-check: server calls a; statistics 1 -->')),
    true,
  );
  assert.equal(isToolingOnly(['README.md'], readmeDiff('Home Twin draws your home.')), false);
});

test('release review: the call leaves out what would take it off the subscription', () => {
  const kept = subscriptionEnvironment({
    PATH: '/usr/bin',
    HOME: '/Users/someone',
    CLAUDE_CONFIG_DIR: '/Users/someone/.claude',
    ANTHROPIC_API_KEY: 'sk-…',
    ANTHROPIC_AUTH_TOKEN: 'token',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:1234',
    CLAUDECODE: '1',
    CLAUDE_CODE_ENTRYPOINT: 'sdk-ts',
    CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST: '1',
    CLAUDE_AGENT_SDK_VERSION: '1.0.0',
  });
  assert.deepEqual(Object.keys(kept).sort(), ['CLAUDE_CONFIG_DIR', 'HOME', 'PATH']);
});

test('release review: claude -p output gives the answer, or why there is none', () => {
  const answered = readClaudeOutput(
    JSON.stringify({
      is_error: false,
      result: '',
      structured_output: ANSWER,
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 0,
      },
    }),
    readCommitAnswer,
  );
  assert.deepEqual(answered, {answer: ANSWER, error: null, limitReached: false, tokens: 115});

  const limited = readClaudeOutput(
    JSON.stringify({
      is_error: true,
      api_error: 'usage_limit_reached',
      result: "You've hit your 5-hour limit",
    }),
    readCommitAnswer,
  );
  assert.equal(limited.limitReached, true);
  assert.match(limited.error ?? '', /5-hour limit/);

  const signedOut = readClaudeOutput(
    JSON.stringify({is_error: true, api_error: 'no_credential', result: 'Not logged in'}),
    readCommitAnswer,
  );
  assert.deepEqual([signedOut.limitReached, signedOut.error], [false, 'Not logged in']);

  const misshapen = readClaudeOutput(
    JSON.stringify({is_error: false, structured_output: {manual: 'x'}}),
    readCommitAnswer,
  );
  assert.match(misshapen.error ?? '', /not in the shape/);
});

test('release review: answers are read into their types, and a wrong shape is refused', () => {
  assert.deepEqual(readCommitAnswer(ANSWER), ANSWER);
  assert.equal(readCommitAnswer({...ANSWER, manual: [{kind: 'bad', file: 'x', text: 'y'}]}), null);
  assert.equal(readCommitAnswer({...ANSWER, userFacing: 'yes'}), null);
  const notes = {
    claims: [{line: 'Lamps switch at a tap.', verdict: 'true', why: 'lamp-tap.ts'}],
    leftOut: [],
  };
  assert.deepEqual(readNotesAnswer(notes), notes);
  assert.equal(readNotesAnswer({claims: [{line: 'x', verdict: 'maybe', why: ''}], leftOut: []}), null);
});

test('release review: the question on a commit carries its message and its diff', () => {
  const prompt = commitPrompt(COMMIT);
  assert.ok(prompt.includes(COMMIT.message));
  assert.ok(prompt.includes(COMMIT.diffFile));
  assert.match(prompt, /docs\/manual\/README\.md/);
});

test('release review: every language has as many lines of notes as English, counted, not asked', () => {
  const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'release-review-'));
  madeFolders.push(tree);
  const folder = path.join(tree, 'editor/src/i18n/whats-new');
  fs.mkdirSync(folder, {recursive: true});
  fs.writeFileSync(
    path.join(folder, 'en.json'),
    JSON.stringify({'0.8.0': ['One.', 'Two.'], '0.7.0': ['Old.']}),
  );
  fs.writeFileSync(path.join(folder, 'de.json'), JSON.stringify({'0.8.0': ['Eins.', 'Zwei.']}));
  fs.writeFileSync(path.join(folder, 'ru.json'), JSON.stringify({'0.8.0': ['One only.']}));
  assert.deepEqual(releaseNotes(tree, '0.8.0'), ['One.', 'Two.']);
  assert.equal(releaseNotes(tree, '0.9.0'), null);
  assert.deepEqual(notesCountProblems(tree, '0.8.0', 2), [
    'editor/src/i18n/whats-new/ru.json has 1 lines for 0.8.0; en.json has 2.',
  ]);
});

test('release review: the report lists each finding and counts the gaps', () => {
  const report: ReviewReport = {
    version: '0.8.0',
    refName: 'HEAD',
    refSha: 'abc1234def',
    from: 'v0.7.0',
    workingTree: false,
    model: 'opus',
    effort: 'high',
    plan: 'max',
    tooling: [{...COMMIT, short: 'fff0000'}],
    commits: [
      {commit: COMMIT, run: {answer: ANSWER, error: null, limitReached: false, minutes: 2, tokens: 1500}},
      {commit: {...COMMIT, short: 'bbb1111'}, run: null},
    ],
    notes: {notes: ['One.'], run: null, countProblems: []},
  };
  const page = renderReport(report);
  assert.match(page, /^# Release review of 0\.8\.0/);
  assert.match(page, /- missing `docs\/manual\/dashboard\.md`: No page tells of the tap\./);
  assert.match(page, /tooling only: `fff0000`/);
  assert.match(page, /## `bbb1111`[^\n]*\n\nNot asked/);
  assert.deepEqual(countFindings(report), {manual: 1, notes: 0, failedCalls: 0});
});
