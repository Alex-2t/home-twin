// The sync check: what follows the code (the manual, the README's word on what goes to our server, a release's notes) is
// checked against the code, so a feature is not shipped with its parts forgotten. Each check is deterministic: it reads
// files and compares; what needs judgement (is the page right, is the note fair) is left to the release review.
//   node tools/sync-check/index.ts                  the working tree; exits with 1 when something is found
//   node tools/sync-check/index.ts --release 0.8.0  also the notes of that release
//   node tools/sync-check/index.ts --warn-only      tells, never fails (npm run check, CI)
//   node tools/sync-check/index.ts --root <dir>     another tree (the pre-push hook unpacks the commit being pushed)
//   --github                                        CI: warnings on the lines, a table in the job's summary
// SKIP_SYNC_CHECK=1 makes it tell only, like --warn-only: the maintainer's way past it (.githooks/pre-push).
import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {checkCoverage} from './coverage.ts';
import {checkManual} from './manual.ts';
import {checkServerCalls} from './server-calls.ts';
import {checkReleaseNotes} from './whats-new.ts';
import type {CheckContext, Finding} from './types.ts';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const SKIP_VARIABLE = 'SKIP_SYNC_CHECK';

interface Check {
  name: string;
  run: (context: CheckContext) => Finding[];
}

const CHECKS: Check[] = [
  {name: 'the manual', run: checkManual},
  {name: 'the manual against the features', run: checkCoverage},
  {name: 'the server calls the README tells of', run: checkServerCalls},
  {name: 'the release notes', run: checkReleaseNotes},
];

/** Every check run; a check that cannot read what it needs is a finding too, not a crash. */
export function runChecks(context: CheckContext): Finding[] {
  const findings: Finding[] = [];
  for (const check of CHECKS) {
    try {
      findings.push(...check.run(context));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      findings.push({
        kind: 'wrong',
        file: 'editor/tools/sync-check',
        text: `Checking ${check.name} failed: ${message}`,
      });
    }
  }
  return findings;
}

function where(finding: Finding): string {
  return finding.line ? `${finding.file}:${finding.line}` : finding.file;
}

function printFindings(findings: Finding[]): void {
  const groups: Array<[string, Finding[]]> = [
    [
      'Wrong: the text says what the code no longer has',
      findings.filter(finding => finding.kind === 'wrong'),
    ],
    [
      'Missing: the code has what the text does not tell yet',
      findings.filter(finding => finding.kind === 'missing'),
    ],
  ];
  for (const [title, group] of groups) {
    if (group.length === 0) continue;
    console.log(`\n${title} (${group.length}):`);
    for (const finding of group) console.log(`  ${where(finding)}\n    ${finding.text}`);
  }
}

// GitHub's workflow commands: a warning on the line, and the list in the job's summary
function reportToGitHub(findings: Finding[]): void {
  for (const finding of findings) {
    const line = finding.line ? `,line=${finding.line}` : '';
    const text = finding.text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A');
    console.log(`::warning file=${finding.file}${line},title=Sync check::${text}`);
  }
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryFile) return;
  const rows = findings.map(
    finding => `| ${finding.kind} | \`${where(finding)}\` | ${finding.text.replace(/\|/g, '\\|')} |`,
  );
  const summary = [
    '### Sync check',
    findings.length === 0
      ? 'Nothing found.'
      : `${findings.length} found (the pre-push hook stops a push on these):`,
    '',
    ...(findings.length === 0 ? [] : ['| Kind | Where | What to do |', '| --- | --- | --- |', ...rows]),
    '',
  ];
  fs.appendFileSync(summaryFile, summary.join('\n'));
}

function main(): void {
  const {values} = parseArgs({
    options: {
      root: {type: 'string'},
      release: {type: 'string'},
      'warn-only': {type: 'boolean', default: false},
      github: {type: 'boolean', default: false},
    },
  });
  const skipped = process.env[SKIP_VARIABLE] === '1';
  const context: CheckContext = {root: path.resolve(values.root ?? REPOSITORY_ROOT), release: values.release};
  const findings = runChecks(context);
  if (values.github) reportToGitHub(findings);
  if (findings.length === 0) {
    console.log('Sync check: the manual, the README and the notes are in step with the code.');
    return;
  }
  printFindings(findings);
  const failing = !values['warn-only'] && !skipped;
  console.log(
    `\nSync check: ${findings.length} found.` +
      (skipped ? ` Let through: ${SKIP_VARIABLE}=1.` : '') +
      (failing ? ` Fix them; only the maintainer may let them through (${SKIP_VARIABLE}=1).` : ''),
  );
  if (failing) process.exitCode = 1;
}

if (import.meta.main) main();
