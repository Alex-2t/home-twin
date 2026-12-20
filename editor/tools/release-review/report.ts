// The review's report: a Markdown page for the maintainer, the findings first by commit, then the notes, and a count
// of them for the terminal.
import type {ClaudeRun, CommitAnswer, CommitInfo, NotesAnswer} from './types.ts';

export interface CommitReview {
  commit: CommitInfo;
  /** null: not asked, the subscription's limit was reached before it. */
  run: ClaudeRun<CommitAnswer> | null;
}

export interface NotesReview {
  /** The English lines, or null when the release has none yet. */
  notes: string[] | null;
  run: ClaudeRun<NotesAnswer> | null;
  countProblems: string[];
}

export interface ReviewReport {
  version: string;
  refName: string;
  refSha: string;
  from: string;
  workingTree: boolean;
  model: string;
  effort: string;
  plan: string;
  tooling: CommitInfo[];
  commits: CommitReview[];
  notes: NotesReview | null;
}

export interface FindingCounts {
  manual: number;
  notes: number;
  failedCalls: number;
}

export function countFindings(report: ReviewReport): FindingCounts {
  let manual = 0;
  let notes = 0;
  let failedCalls = 0;
  for (const review of report.commits) {
    const answer = review.run?.answer;
    if (review.run && !answer) failedCalls += 1;
    if (!answer) continue;
    manual += answer.manual.length;
  }
  const notesRun = report.notes?.run;
  if (notesRun && !notesRun.answer) failedCalls += 1;
  if (notesRun?.answer) {
    notes += notesRun.answer.claims.filter(claim => claim.verdict !== 'true').length;
    notes += notesRun.answer.leftOut.length;
  }
  notes += report.notes?.countProblems.length ?? 0;
  return {manual, notes, failedCalls};
}

export function renderReport(report: ReviewReport): string {
  const runs = allRuns(report);
  const minutes = runs.reduce((sum, run) => sum + run.minutes, 0);
  const tokens = runs.reduce((sum, run) => sum + run.tokens, 0);
  const files = report.workingTree ? 'the checkout as it is, uncommitted files too' : 'the committed files';
  const lines = [
    `# Release review of ${report.version}`,
    '',
    `- What: \`${report.refSha.slice(0, 7)}\` (${report.refName}) since ${report.from}, ${files}.`,
    `- Asked: Claude ${report.model}, effort ${report.effort}, on the ${report.plan} subscription; ${runs.length} calls,`,
    `  ${minutes.toFixed(1)} minutes, ${formatTokens(tokens)} tokens.`,
  ];
  if (report.tooling.length > 0) {
    const shorts = report.tooling.map(commit => `\`${commit.short}\``).join(', ');
    lines.push(`- Not asked, the maintainers' tooling only: ${shorts}.`);
  }
  lines.push('');
  for (const review of report.commits) lines.push(...renderCommit(review), '');
  if (report.notes) lines.push(...renderNotes(report.version, report.notes), '');
  return lines.join('\n');
}

function renderCommit(review: CommitReview): string[] {
  const lines = [`## \`${review.commit.short}\` ${review.commit.subject}`, ''];
  if (!review.run) return [...lines, 'Not asked: the subscription’s limit was reached first.'];
  const answer = review.run.answer;
  if (!answer) return [...lines, `The call failed: ${review.run.error ?? 'no answer'}`];
  lines.push(
    answer.userFacing ? `What a user sees: ${answer.summary}` : `Nothing a user sees. ${answer.summary}`,
  );
  lines.push('');
  lines.push('**The manual**');
  lines.push('');
  if (answer.manual.length === 0) lines.push('- Nothing wrong or missing.');
  for (const finding of answer.manual) {
    const where = finding.line ? `${finding.file}:${finding.line}` : finding.file;
    lines.push(`- ${finding.kind} \`${where}\`: ${finding.text}`);
  }
  return lines;
}

function renderNotes(version: string, review: NotesReview): string[] {
  const lines = [`## The notes of ${version}`, ''];
  if (!review.notes) return [...lines, 'None yet: the sync check names them (npm run sync -- --release).'];
  for (const problem of review.countProblems) lines.push(`- ${problem}`);
  if (!review.run) return [...lines, 'Not asked: the subscription’s limit was reached first.'];
  const answer = review.run.answer;
  if (!answer) return [...lines, `The call failed: ${review.run.error ?? 'no answer'}`];
  for (const claim of answer.claims) lines.push(`- ${claim.verdict}: “${claim.line}” ${claim.why}`);
  for (const left of answer.leftOut) lines.push(`- left out (\`${left.commit}\`): ${left.text}`);
  if (answer.claims.length === 0 && answer.leftOut.length === 0) lines.push('- Nothing to say.');
  return lines;
}

function allRuns(report: ReviewReport): Array<ClaudeRun<unknown>> {
  const runs: Array<ClaudeRun<unknown>> = [];
  for (const review of report.commits) if (review.run) runs.push(review.run);
  if (report.notes?.run) runs.push(report.notes.run);
  return runs;
}

function formatTokens(tokens: number): string {
  const TOKENS_PER_THOUSAND = 1000;
  if (tokens < TOKENS_PER_THOUSAND) return String(tokens);
  return `${Math.round(tokens / TOKENS_PER_THOUSAND)}k`;
}
