// The release review: what needs judgement before a release, asked of Claude Code (`claude -p`) on the maintainer's own
// subscription, after the release check (editor/tools/release-check) has passed what can be checked without it.
//   node tools/release-review/index.ts 0.8.0          (npm run release-review -- 0.8.0)
//     for each commit since the last release (the maintainers' tooling left out), one call: is what the manual says of
//       it true of the code, and does a page tell of all a user sees;
//     and one call on the release's notes: is each line true, is anything a user would notice left out.
//   --working-tree      read the checkout as it is, uncommitted pages too, instead of the committed --ref
//   --ref v0.8.0        the commit to review (HEAD by default); --from v0.7.0: the release before (its last tag)
//   --only commits|notes ask only those
//   --model opus --effort high --parallel 2
//   --out <folder>      where the report goes (or HOME_TWIN_REVIEW_FOLDER); a folder of its own in the temp by default
//   --list              only say which commits would be asked of, and ask nothing
// Claude only reads (Read, Grep, Glob); the review changes nothing and stops nothing: it lists, the maintainer decides.
// It runs only where Claude Code is signed in with a subscription, never on an API key, and never in CI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {askClaude, checkSubscription} from './claude.ts';
import type {Question} from './claude.ts';
import {previousTag, releaseCommits, resolveCommit, unpackRelease, writeMessages} from './git.ts';
import {writeStamp} from '../release-check/stamp.ts';
import {countFindings, renderReport} from './report.ts';
import type {CommitReview, NotesReview, ReviewReport} from './report.ts';
import {
  COMMIT_SCHEMA,
  commitPrompt,
  NOTES_SCHEMA,
  notesCountProblems,
  notesPrompt,
  readCommitAnswer,
  readNotesAnswer,
  releaseNotes,
} from './tasks.ts';
import type {ClaudeRun, ReviewOptions, ReviewPart} from './types.ts';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DEFAULT_MODEL = 'opus';
const DEFAULT_EFFORT = 'high';
// two at a time: the subscription's limits are shared with the maintainer's other sessions
const DEFAULT_PARALLEL = 2;
const PARTS: ReviewPart[] = ['commits', 'notes'];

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
  };
}

/** Jobs run `parallel` at a time; once `stopped` says so, the ones not started are left (null). */
async function runLimited<Result>(
  jobs: Array<() => Promise<Result>>,
  parallel: number,
  stopped: () => boolean,
): Promise<Array<Result | null>> {
  const results: Array<Result | null> = jobs.map(() => null);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length && !stopped()) {
      const index = next;
      next += 1;
      results[index] = await jobs[index]();
    }
  };
  const workers = Array.from({length: Math.min(parallel, jobs.length)}, () => worker());
  await Promise.all(workers);
  return results;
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
  if (options.list) {
    for (const commit of allCommits) {
      console.log(
        `  ${commit.toolingOnly ? 'tooling, not asked' : 'asked'.padEnd(18)}  ${commit.short} ${commit.subject}`,
      );
    }
    console.log(`${reviewed.length} calls on the commits.`);
    return;
  }
  const subscription = checkSubscription();
  if ('problem' in subscription) throw new Error(subscription.problem);
  console.log(
    `Release review of ${options.version}: ${refSha.slice(0, 7)} since ${from}, ${reviewed.length} commits to ask of ` +
      `(${tooling.length} tooling only), on the ${subscription.plan} subscription.`,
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

  const commitJobs = options.only.includes('commits')
    ? reviewed.map(
        commit => () =>
          ask(`${commit.short} ${commit.subject}`, {
            ...common,
            prompt: commitPrompt(commit),
            schema: COMMIT_SCHEMA,
            read: readCommitAnswer,
          }),
      )
    : [];
  let notes: NotesReview | null = null;
  const notesLines = releaseNotes(tree, options.version);
  const notesJobs: Array<() => Promise<ClaudeRun<unknown>>> = [];
  if (options.only.includes('notes')) {
    const countProblems = notesLines ? notesCountProblems(tree, options.version, notesLines.length) : [];
    notes = {notes: notesLines, run: null, countProblems};
    if (notesLines) {
      const messagesFile = writeMessages(allCommits, inputs);
      notesJobs.push(() =>
        ask(`the notes of ${options.version}`, {
          ...common,
          prompt: notesPrompt(options.version, allCommits, messagesFile),
          schema: NOTES_SCHEMA,
          read: readNotesAnswer,
        }),
      );
    }
  }

  const jobs: Array<() => Promise<ClaudeRun<unknown>>> = [...commitJobs, ...notesJobs];
  const runs = await runLimited(jobs, options.parallel, () => limitReached);
  const commitReviews: CommitReview[] = commitJobs.map((_, index) => ({
    commit: reviewed[index],
    run: runs[index] as CommitReview['run'],
  }));
  if (notes && notesJobs.length > 0) notes.run = runs[commitJobs.length] as NotesReview['run'];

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
  const stamp = localStamp(new Date());
  const reportFile = path.join(outFolder, `release-review-${options.version}-${stamp}.md`);
  fs.writeFileSync(reportFile, renderReport(report));

  const counts = countFindings(report);
  console.log(`\nThe manual: ${counts.manual} findings; the notes: ${counts.notes} findings.`);
  if (limitReached)
    console.log('The subscription’s limit was reached: what was not asked is marked in the report.');
  console.log(`Report: ${reportFile}`);
  if (counts.failedCalls > 0 || limitReached) process.exitCode = 1;
  // only a whole review of the committed release with nothing found lets the tag's push through by itself
  const nothingFound = counts.manual === 0 && counts.notes === 0 && counts.failedCalls === 0 && !limitReached;
  const whole = options.only.length === PARTS.length && !options.workingTree;
  if (nothingFound && whole) {
    const stamp = writeStamp(REPOSITORY_ROOT, options.version, refSha, 'review', [`report ${reportFile}`]);
    console.log(`Nothing found: the push of the tag v${options.version} will not ask again (${stamp}).`);
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
