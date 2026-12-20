// The release review: what needs judgement before a release, asked of Claude Code (`claude -p`) on the maintainer's own
// subscription, after the release check (editor/tools/release-check) has passed what can be checked without it.
//   node tools/release-review/index.ts 0.8.0          (npm run release-review -- 0.8.0)
//     for each commit since the last release (the maintainers' tooling left out), one call: is what the manual says of
//       it true of the code, and does a page tell of all a user sees;
//     and one call on the release's notes: is each line true, is anything a user would notice left out.
// Only what is false stops the release's tag: a "wrong" of the manual or of the notes, whose evidence holds (the words
// it calls false are on the page, the lines of code it points to are there: evidence.ts) and that a second reading,
// asked afresh, confirms. A "missing", a "left out" and an "unclear" are listed for the maintainer to read. A commit
// asked before with the same question, with nothing in it that stopped the tag, is not asked again (memory.ts).
//   --working-tree      read the checkout as it is, uncommitted pages too, instead of the committed --ref
//   --ref v0.8.0        the commit to review (HEAD by default); --from v0.7.0: the release before (its last tag)
//   --only commits|notes ask only those
//   --again             ask every commit anew, even one asked before
//   --model opus --effort high --parallel 2
//   --out <folder>      where the report goes (or HOME_TWIN_REVIEW_FOLDER); a folder of its own in the temp by default
//   --list              only say which commits would be asked of, and ask nothing
// Claude only reads (Read, Grep, Glob); the review changes nothing. When nothing stops the tag in a whole review of the
// committed release, it leaves the stamp the tag's push looks for (.githooks/pre-push).
// It runs only where Claude Code is signed in with a subscription, never on an API key, and never in CI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {askClaude, checkSubscription, INSTRUCTIONS_FILE} from './claude.ts';
import type {Question} from './claude.ts';
import {manualEvidenceProblem, noteEvidenceProblem} from './evidence.ts';
import {previousTag, releaseCommits, resolveCommit, unpackRelease, writeMessages} from './git.ts';
import {questionKey, recall, remember} from './memory.ts';
import type {RememberedReview} from './memory.ts';
import {releaseFolder, writeStamp} from '../release-check/stamp.ts';
import {checkState, countFindings, renderReport} from './report.ts';
import type {CommitReview, NotesReview, ReviewReport} from './report.ts';
import {
  COMMIT_SCHEMA,
  commitPrompt,
  NOTES_SCHEMA,
  notesCountProblems,
  notesPrompt,
  readCommitAnswer,
  readNotesAnswer,
  readVerdict,
  releaseNotes,
  VERDICT_SCHEMA,
  verifyManualPrompt,
  verifyNotePrompt,
} from './tasks.ts';
import type {ClaudeRun, FindingCheck, ReviewOptions, ReviewPart} from './types.ts';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DEFAULT_MODEL = 'opus';
const DEFAULT_EFFORT = 'high';
// two at a time: the subscription's limits are shared with the maintainer's other sessions
const DEFAULT_PARALLEL = 2;
const PARTS: ReviewPart[] = ['commits', 'notes'];
// the review's own questions: a change in them asks every commit anew (memory.ts)
const TASKS_FILE = path.join(import.meta.dirname, 'tasks.ts');

function readOptions(): ReviewOptions {
  const {values, positionals} = parseArgs({
    allowPositionals: true,
    options: {
      ref: {type: 'string', default: 'HEAD'},
      from: {type: 'string'},
      'working-tree': {type: 'boolean', default: false},
      only: {type: 'string'},
      model: {type: 'string', default: DEFAULT_MODEL},
      effort: {type: 'string', default: DEFAULT_EFFORT},
      parallel: {type: 'string', default: String(DEFAULT_PARALLEL)},
      out: {type: 'string'},
      list: {type: 'boolean', default: false},
      again: {type: 'boolean', default: false},
    },
  });
  const version = (positionals[0] ?? '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Name the version being released: node tools/release-review/index.ts 0.8.0');
  }
  const only = values.only ? values.only.split(',') : PARTS;
  const unknownPart = only.find(part => !PARTS.includes(part as ReviewPart));
  if (unknownPart) throw new Error(`--only takes ${PARTS.join(', ')}, not ${unknownPart}.`);
  const parallel = Number(values.parallel);
  if (!Number.isInteger(parallel) || parallel < 1) throw new Error('--parallel takes a whole number from 1.');
  return {
    version,
    ref: values.ref,
    from: values.from ?? null,
    workingTree: values['working-tree'],
    only: only as ReviewPart[],
    model: values.model,
    effort: values.effort,
    parallel,
    out: values.out ?? process.env.HOME_TWIN_REVIEW_FOLDER ?? null,
    list: values.list,
    again: values.again,
  };
}

/** Jobs run `parallel` at a time; once `stopped` says so, the ones not started are left (null). */
async function runLimited(
  jobs: Array<() => Promise<void>>,
  parallel: number,
  stopped: () => boolean,
): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length && !stopped()) {
      const index = next;
      next += 1;
      await jobs[index]();
    }
  };
  const workers = Array.from({length: Math.min(parallel, jobs.length)}, () => worker());
  await Promise.all(workers);
}

/** 20261220-2022: the machine's own time, as the maintainer reads it. */
function localStamp(date: Date): string {
  const two = (value: number): string => String(value).padStart(2, '0');
  const day = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`;
  return `${day}-${two(date.getHours())}${two(date.getMinutes())}`;
}

function describeRun(run: ClaudeRun<unknown>): string {
  const outcome = run.answer ? 'answered' : `failed: ${run.error ?? 'no answer'}`;
  return `${run.minutes.toFixed(1)} min, ${outcome}`;
}

async function main(): Promise<void> {
  const options = readOptions();

  const workFolder = path.join(os.tmpdir(), `home-twin-review-${options.version}`);
  const inputs = path.join(workFolder, 'inputs');
  fs.rmSync(inputs, {recursive: true, force: true});
  const refSha = resolveCommit(REPOSITORY_ROOT, options.ref);
  const from = options.from ?? previousTag(REPOSITORY_ROOT, refSha);
  let tree = REPOSITORY_ROOT;
  if (!options.workingTree) {
    tree = path.join(workFolder, 'tree');
    unpackRelease(REPOSITORY_ROOT, refSha, tree);
  }
  const allCommits = releaseCommits(REPOSITORY_ROOT, from, refSha, inputs);
  const tooling = allCommits.filter(commit => commit.toolingOnly);
  const reviewed = allCommits.filter(commit => !commit.toolingOnly);

  // a commit asked before with the same question, nothing in it stopping the tag, is not asked again
  const key = questionKey([
    fs.readFileSync(TASKS_FILE, 'utf8'),
    fs.readFileSync(INSTRUCTIONS_FILE, 'utf8'),
    options.model,
    options.effort,
  ]);
  const memoryFolder = releaseFolder(REPOSITORY_ROOT);
  const useMemory = !options.again && !options.workingTree;
  const remembered = new Map<string, RememberedReview>();
  for (const commit of useMemory ? reviewed : []) {
    const earlier = recall(memoryFolder, commit.sha, key);
    if (earlier) remembered.set(commit.sha, earlier);
  }
  const toAsk = reviewed.filter(commit => !remembered.has(commit.sha));

  if (options.list) {
    for (const commit of allCommits) {
      let status = 'asked';
      if (commit.toolingOnly) status = 'tooling, not asked';
      else if (remembered.has(commit.sha)) status = 'asked before';
      console.log(`  ${status.padEnd(18)}  ${commit.short} ${commit.subject}`);
    }
    console.log(
      `${toAsk.length} calls on the commits; ${remembered.size} asked before (--again asks them too).`,
    );
    return;
  }
  const subscription = checkSubscription();
  if ('problem' in subscription) throw new Error(subscription.problem);
  console.log(
    `Release review of ${options.version}: ${refSha.slice(0, 7)} since ${from}, ${toAsk.length} commits to ask of ` +
      `(${remembered.size} asked before, ${tooling.length} tooling only), on the ${subscription.plan} subscription.`,
  );

  let limitReached = false;
  const ask = async <Answer>(title: string, question: Question<Answer>): Promise<ClaudeRun<Answer>> => {
    console.log(`  asking: ${title}`);
    const run = await askClaude(question);
    if (run.limitReached) limitReached = true;
    console.log(`  ${title}: ${describeRun(run)}`);
    return run;
  };
  const common = {tree, inputs, model: options.model, effort: options.effort};

  // the first readings: each commit not asked before, and the notes
  const commitReviews: CommitReview[] = options.only.includes('commits')
    ? reviewed.map(commit => ({
        commit,
        run: null,
        checks: [],
        remembered: remembered.get(commit.sha) ?? null,
      }))
    : [];
  const asking = commitReviews.filter(review => !review.remembered);
  const firstJobs: Array<() => Promise<void>> = asking.map(review => async () => {
    review.run = await ask(`${review.commit.short} ${review.commit.subject}`, {
      ...common,
      prompt: commitPrompt(review.commit),
      schema: COMMIT_SCHEMA,
      read: readCommitAnswer,
    });
  });
  let notes: NotesReview | null = null;
  const notesLines = releaseNotes(tree, options.version);
  if (options.only.includes('notes')) {
    const countProblems = notesLines ? notesCountProblems(tree, options.version, notesLines.length) : [];
    const notesReview: NotesReview = {notes: notesLines, run: null, checks: [], countProblems};
    notes = notesReview;
    if (notesLines) {
      const messagesFile = writeMessages(allCommits, inputs);
      firstJobs.push(async () => {
        notesReview.run = await ask(`the notes of ${options.version}`, {
          ...common,
          prompt: notesPrompt(options.version, allCommits, messagesFile),
          schema: NOTES_SCHEMA,
          read: readNotesAnswer,
        });
      });
    }
  }
  await runLimited(firstJobs, options.parallel, () => limitReached);

  // each "wrong": its evidence checked here, then a second reading asked afresh; only a confirmed one stops the tag
  const secondJobs: Array<() => Promise<void>> = [];
  const secondReading = (title: string, check: FindingCheck, prompt: string): void => {
    if (check.unsupported !== null) return;
    secondJobs.push(async () => {
      check.verification = await ask(title, {...common, prompt, schema: VERDICT_SCHEMA, read: readVerdict});
    });
  };
  for (const review of asking) {
    const answer = review.run?.answer;
    if (!answer) continue;
    review.checks = answer.manual.map(finding => {
      if (finding.kind !== 'wrong') return null;
      const check: FindingCheck = {unsupported: manualEvidenceProblem(tree, finding), verification: null};
      const where = finding.line ? `${finding.file}:${finding.line}` : finding.file;
      secondReading(`second reading: ${review.commit.short} ${where}`, check, verifyManualPrompt(finding));
      return check;
    });
  }
  const notesAnswer = notes?.run?.answer;
  if (notes && notesAnswer && notesLines) {
    notes.checks = notesAnswer.claims.map((claim, index) => {
      if (claim.verdict !== 'wrong') return null;
      const check: FindingCheck = {
        unsupported: noteEvidenceProblem(tree, claim, notesLines),
        verification: null,
      };
      secondReading(
        `second reading: line ${index + 1} of the notes`,
        check,
        verifyNotePrompt(options.version, claim),
      );
      return check;
    });
  }
  await runLimited(secondJobs, options.parallel, () => limitReached);

  const report: ReviewReport = {
    version: options.version,
    refName: options.ref,
    refSha,
    from,
    workingTree: options.workingTree,
    model: options.model,
    effort: options.effort,
    plan: subscription.plan,
    tooling,
    commits: commitReviews,
    notes,
  };
  const outFolder = options.out ?? workFolder;
  fs.mkdirSync(outFolder, {recursive: true});
  const reportFile = path.join(outFolder, `release-review-${options.version}-${localStamp(new Date())}.md`);
  fs.writeFileSync(reportFile, renderReport(report));

  // a commit answered with nothing that stops the tag is not asked again
  for (const review of useMemory ? asking : []) {
    const answer = review.run?.answer;
    if (!answer) continue;
    const settled = review.checks.every(check => check === null || checkState(check) === 'dropped');
    if (!settled) continue;
    remember(memoryFolder, review.commit.sha, key, {
      asked: new Date().toISOString(),
      report: reportFile,
      answer,
      checks: review.checks,
    });
  }

  const counts = countFindings(report);
  console.log(
    `\nStops the tag: ${counts.stopping}. To read: ${counts.toRead}. Not confirmed: ${counts.dropped}. ` +
      `Unfinished: ${counts.unfinished}.`,
  );
  if (limitReached)
    console.log('The subscription’s limit was reached: what was not asked is marked in the report.');
  console.log(`Report: ${reportFile}`);
  const passed = counts.stopping === 0 && counts.unfinished === 0 && !limitReached;
  if (!passed) process.exitCode = 1;
  // only a whole review of the committed release lets the tag's push through by itself
  const whole = options.only.length === PARTS.length && !options.workingTree;
  if (passed && whole) {
    const stamp = writeStamp(REPOSITORY_ROOT, options.version, refSha, 'review', [`report ${reportFile}`]);
    console.log(`Nothing stops the tag: the push of v${options.version} will not ask again (${stamp}).`);
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
