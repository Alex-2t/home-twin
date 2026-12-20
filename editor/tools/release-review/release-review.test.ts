// The release review's parts that need no call to Claude: which commits are asked of, the environment that keeps the
// call on the subscription, reading Claude's output, the questions and the report.
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readClaudeOutput, subscriptionEnvironment} from './claude.ts';
import {manualEvidenceProblem, noteEvidenceProblem} from './evidence.ts';
import {isToolingOnly} from './git.ts';
import {questionKey, recall, remember} from './memory.ts';
import type {RememberedReview} from './memory.ts';
import {countFindings, renderReport} from './report.ts';
import type {ReviewReport} from './report.ts';
import {
  commitPrompt,
  notesCountProblems,
  readCommitAnswer,
  readNotesAnswer,
  readVerdict,
  releaseNotes,
  verifyManualPrompt,
  verifyNotePrompt,
} from './tasks.ts';
import type {
  ClaudeRun,
  CommitAnswer,
  CommitInfo,
  FindingCheck,
  ManualFinding,
  NoteClaim,
  NotesAnswer,
} from './types.ts';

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
  manual: [{kind: 'missing', file: 'docs/manual/dashboard.md', code: [], text: 'No page tells of the tap.'}],
};

const WRONG: ManualFinding = {
  kind: 'wrong',
  file: 'docs/manual/keyboard.md',
  line: 2,
  quote: 'The furniture catalog is a grid: all four arrows move in it.',
  code: [{file: 'editor/src/editor/app.ts', line: 2}],
  text: 'Each group of the catalog is a grid of its own.',
};

const CLAIM: NoteClaim = {
  line: 'Tap a lamp in the 3D to switch it.',
  verdict: 'wrong',
  why: 'Only in an opened room.',
  code: [{file: 'editor/src/editor/app.ts', line: 1}],
};

/** A call that answered. */
function answered<Answer>(answer: Answer): ClaudeRun<Answer> {
  return {answer, error: null, limitReached: false, minutes: 1, tokens: 1000};
}

/** A release's files for the evidence: a page of the manual and a file of code. */
function evidenceTree(): string {
  const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'release-review-'));
  madeFolders.push(tree);
  fs.mkdirSync(path.join(tree, 'docs/manual'), {recursive: true});
  fs.mkdirSync(path.join(tree, 'editor/src/editor'), {recursive: true});
  fs.writeFileSync(
    path.join(tree, 'docs/manual/keyboard.md'),
    '## Without a mouse\n\n- A list is one Tab stop. The **furniture catalog** is a\n  grid: all four arrows move in it.\n',
  );
  fs.writeFileSync(path.join(tree, 'editor/src/editor/app.ts'), 'one\ntwo\nthree\n');
  return tree;
}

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
    claims: [{line: 'Lamps switch at a tap.', verdict: 'true', why: 'lamp-tap.ts', code: []}],
    leftOut: [],
  };
  assert.deepEqual(readNotesAnswer(notes), notes);
  assert.equal(
    readNotesAnswer({claims: [{line: 'x', verdict: 'maybe', why: '', code: []}], leftOut: []}),
    null,
  );
  // a "wrong" without the lines of code is not in the shape asked for
  assert.equal(readCommitAnswer({...ANSWER, manual: [{kind: 'wrong', file: 'x', text: 'y'}]}), null);
  assert.deepEqual(readCommitAnswer({...ANSWER, manual: [WRONG]}), {...ANSWER, manual: [WRONG]});
  assert.deepEqual(readVerdict({verdict: 'refuted', why: 'True.'}), {verdict: 'refuted', why: 'True.'});
  assert.equal(readVerdict({verdict: 'perhaps', why: ''}), null);
});

test('release review: a "wrong" counts only when its words are on the page and its lines of code are there', () => {
  const tree = evidenceTree();
  assert.equal(manualEvidenceProblem(tree, WRONG), null);
  // across the page's line break and its bold, and shortened with "…"
  const shortened = {...WRONG, quote: 'The furniture **catalog** is a grid … arrows move in it'};
  assert.equal(manualEvidenceProblem(tree, shortened), null);
  const misquoted = {...WRONG, quote: 'The catalog is a list.'};
  assert.match(manualEvidenceProblem(tree, misquoted) ?? '', /not on docs\/manual\/keyboard\.md/);
  const unquoted: ManualFinding = {kind: 'wrong', file: WRONG.file, code: WRONG.code, text: WRONG.text};
  assert.match(manualEvidenceProblem(tree, unquoted) ?? '', /quotes nothing/);
  const pastTheEnd = {...WRONG, code: [{file: 'editor/src/editor/app.ts', line: 99}]};
  assert.match(manualEvidenceProblem(tree, pastTheEnd) ?? '', /has no line 99/);
  const noFile = {...WRONG, code: [{file: 'editor/src/editor/nope.ts', line: 1}]};
  assert.match(manualEvidenceProblem(tree, noFile) ?? '', /not a file of the release/);
  const outside = {...WRONG, code: [{file: '../outside.ts', line: 1}]};
  assert.match(manualEvidenceProblem(tree, outside) ?? '', /not a file of the release/);
  assert.match(manualEvidenceProblem(tree, {...WRONG, code: []}) ?? '', /no line of the code/);
  // a line of the notes must be one of them
  assert.equal(noteEvidenceProblem(tree, CLAIM, [CLAIM.line, 'Two.']), null);
  const invented = {...CLAIM, line: 'Lamps fly.'};
  assert.match(noteEvidenceProblem(tree, invented, [CLAIM.line]) ?? '', /not one of the notes/);
});

test('release review: the second reading is given the words, the first reading and the lines it points to', () => {
  const prompt = verifyManualPrompt(WRONG);
  assert.ok(prompt.includes('docs/manual/keyboard.md:2'));
  assert.ok(prompt.includes(`“${WRONG.quote}”`));
  assert.ok(prompt.includes(WRONG.text));
  assert.ok(prompt.includes('editor/src/editor/app.ts:2'));
  assert.match(prompt, /may be mistaken/);
  assert.ok(verifyNotePrompt('0.8.0', CLAIM).includes(`“${CLAIM.line}”`));
});

test('release review: a commit is remembered for the same question only, and a spoilt memory is none', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'release-review-'));
  madeFolders.push(folder);
  const key = questionKey(['tasks', 'instructions', 'opus', 'high']);
  assert.notEqual(key, questionKey(['tasks, changed', 'instructions', 'opus', 'high']));
  assert.notEqual(key, questionKey(['tasks', 'instructions', 'opus', 'medium']));
  assert.equal(recall(folder, 'abc1234def', key), null);
  const refuted: FindingCheck = {
    unsupported: null,
    verification: answered({verdict: 'refuted', why: 'Each group is a grid.'}),
  };
  const review: RememberedReview = {
    asked: '2026-12-20T18:13:00.000Z',
    report: '/reports/release-review-0.8.0.md',
    answer: {...ANSWER, manual: [...ANSWER.manual, WRONG]},
    checks: [null, refuted],
  };
  remember(folder, 'abc1234def', key, review);
  assert.deepEqual(recall(folder, 'abc1234def', key), review);
  assert.equal(recall(folder, 'abc1234def', questionKey(['another question'])), null);
  fs.writeFileSync(path.join(folder, 'review-commits', `abc1234def-${key}.json`), '{"asked": 1}');
  assert.equal(recall(folder, 'abc1234def', key), null);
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

test('release review: only a confirmed "wrong" stops the tag; a missing is to read, a refuted one is dropped', () => {
  const confirmed: FindingCheck = {
    unsupported: null,
    verification: answered({verdict: 'confirmed', why: 'app.ts:2 sets up each group.'}),
  };
  const refuted: FindingCheck = {
    unsupported: null,
    verification: answered({verdict: 'refuted', why: 'It is one grid.'}),
  };
  const unsupported: FindingCheck = {
    unsupported: 'the words it quotes are not on the page',
    verification: null,
  };
  const firstReading: CommitAnswer = {...ANSWER, manual: [...ANSWER.manual, WRONG, WRONG, WRONG]};
  const notesAnswer: NotesAnswer = {
    claims: [CLAIM, {...CLAIM, line: 'Two.', verdict: 'true'}],
    leftOut: [{commit: 'abc1234', text: 'The star.'}],
  };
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
      {
        commit: COMMIT,
        run: answered(firstReading),
        checks: [null, confirmed, refuted, unsupported],
        remembered: null,
      },
      {commit: {...COMMIT, short: 'bbb1111'}, run: null, checks: [], remembered: null},
      {
        commit: {...COMMIT, short: 'ccc2222'},
        run: null,
        checks: [],
        remembered: {asked: '2026-12-20T18:13:00.000Z', report: '/r.md', answer: ANSWER, checks: [null]},
      },
    ],
    // the notes' "wrong" was not read a second time: the review is unfinished
    notes: {notes: [CLAIM.line, 'Two.'], run: answered(notesAnswer), checks: [null, null], countProblems: []},
  };
  const page = renderReport(report);
  assert.match(page, /^# Release review of 0\.8\.0/);
  assert.match(page, /- to read · missing `docs\/manual\/dashboard\.md`: No page tells of the tap\./);
  assert.match(
    page,
    /- \*\*stops the tag\*\* · wrong `docs\/manual\/keyboard\.md:2`: “The furniture catalog/,
  );
  assert.match(page, /Second reading, confirmed: app\.ts:2 sets up each group\./);
  assert.match(page, /- not confirmed · wrong [^\n]*Second reading, refuted: It is one grid\./);
  assert.match(
    page,
    /- not confirmed · wrong [^\n]*evidence does not hold: the words it quotes are not on the page/,
  );
  assert.match(page, /tooling only: `fff0000`/);
  assert.match(page, /## `bbb1111`[^\n]*\n\nNot asked/);
  assert.match(page, /## `ccc2222`[^\n]*\n\nAsked before \(2026-12-20 18:13 UTC, \/r\.md\)/);
  assert.match(page, /- \*\*unfinished\*\* · wrong: “Tap a lamp/);
  assert.match(page, /- to read · left out \(`abc1234`\): The star\./);
  // stops: the confirmed one; to read: two missing (one remembered) and the left out; dropped: the refuted and the
  // unsupported; unfinished: the notes' line without its second reading
  assert.deepEqual(countFindings(report), {stopping: 1, toRead: 3, dropped: 2, unfinished: 1});
});
