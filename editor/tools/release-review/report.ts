// The review's report: a Markdown page for the maintainer, the findings first by commit, then the notes, and a count
// of them for the terminal. Only a "wrong" whose evidence holds and that a second reading confirmed stops the tag; a
// "missing", a "left out" and an "unclear" are there to be read, and stop nothing.
import type {RememberedReview} from './memory.ts';
import type {ClaudeRun, CommitAnswer, CommitInfo, FindingCheck, ManualFinding, NotesAnswer} from './types.ts';

export interface CommitReview {
  commit: CommitInfo;
  /** This run's call; null when it was not asked: remembered from before, or the subscription's limit came first. */
  run: ClaudeRun<CommitAnswer> | null;
  /** One a finding of the answer, in its order: what became of a "wrong"; null for a "missing". */
  checks: Array<FindingCheck | null>;
  /** Asked before with the same question, nothing in it stopping the tag (memory.ts). */
  remembered: RememberedReview | null;
}

export interface NotesReview {
  /** The English lines, or null when the release has none yet. */
  notes: string[] | null;
  run: ClaudeRun<NotesAnswer> | null;
  /** One a line of the answer's claims, in its order: what became of a "wrong"; null for the others. */
  checks: Array<FindingCheck | null>;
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
  /** Confirmed "wrong"s, and notes with fewer or more lines in a language: what stops the tag. */
  stopping: number;
  /** "missing", "left out" and "unclear": for the maintainer to read; they stop nothing. */
  toRead: number;
  /** "wrong"s whose evidence did not hold, or that the second reading refuted. */
  dropped: number;
  /** Calls that gave no answer, first readings or second, and "wrong"s left without a second reading. */
  unfinished: number;
}

/** Where a "wrong" stands: it stops the tag, it was dropped, or it has no second reading yet. */
export type CheckState = 'stops' | 'dropped' | 'open';

export function checkState(check: FindingCheck | null): CheckState {
  if (!check) return 'open';
  if (check.unsupported !== null) return 'dropped';
  const verdict = check.verification?.answer?.verdict;
  if (verdict === 'confirmed') return 'stops';
  if (verdict === 'refuted') return 'dropped';
  return 'open';
}

/** The commit's answer: this run's, else the remembered one. */
export function answerOf(review: CommitReview): CommitAnswer | null {
  return review.run?.answer ?? review.remembered?.answer ?? null;
}

function checksOf(review: CommitReview): Array<FindingCheck | null> {
  return review.run ? review.checks : (review.remembered?.checks ?? []);
}

export function countFindings(report: ReviewReport): FindingCounts {
  const counts: FindingCounts = {stopping: 0, toRead: 0, dropped: 0, unfinished: 0};
  const countWrong = (check: FindingCheck | null): void => {
    const state = checkState(check);
    if (state === 'stops') counts.stopping += 1;
    else if (state === 'dropped') counts.dropped += 1;
    else counts.unfinished += 1;
  };
  for (const review of report.commits) {
    if (review.run && !review.run.answer) counts.unfinished += 1;
    const answer = answerOf(review);
    if (!answer) continue;
    const checks = checksOf(review);
    answer.manual.forEach((finding, index) => {
      if (finding.kind === 'missing') counts.toRead += 1;
      else countWrong(checks[index] ?? null);
    });
  }
  const notes = report.notes;
  if (notes?.run && !notes.run.answer) counts.unfinished += 1;
  const notesAnswer = notes?.run?.answer;
  if (notes && notesAnswer) {
    notesAnswer.claims.forEach((claim, index) => {
      if (claim.verdict === 'unclear') counts.toRead += 1;
      if (claim.verdict === 'wrong') countWrong(notes.checks[index] ?? null);
    });
    counts.toRead += notesAnswer.leftOut.length;
  }
  counts.stopping += notes?.countProblems.length ?? 0;
  return counts;
}

export function renderReport(report: ReviewReport): string {
  const runs = allRuns(report);
  const minutes = runs.reduce((sum, run) => sum + run.minutes, 0);
  const tokens = runs.reduce((sum, run) => sum + run.tokens, 0);
  const counts = countFindings(report);
  const files = report.workingTree ? 'the checkout as it is, uncommitted files too' : 'the committed files';
  const lines = [
    `# Release review of ${report.version}`,
    '',
    `- What: \`${report.refSha.slice(0, 7)}\` (${report.refName}) since ${report.from}, ${files}.`,
    `- Asked: Claude ${report.model}, effort ${report.effort}, on the ${report.plan} subscription; ${runs.length} calls,`,
    `  ${minutes.toFixed(1)} minutes, ${formatTokens(tokens)} tokens.`,
    `- Stops the tag: ${counts.stopping}. To read: ${counts.toRead}. Not confirmed: ${counts.dropped}. ` +
      `Unfinished: ${counts.unfinished}.`,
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
  if (review.run && !review.run.answer)
    return [...lines, `The call failed: ${review.run.error ?? 'no answer'}`];
  const answer = answerOf(review);
  if (!answer) return [...lines, 'Not asked: the subscription’s limit was reached first.'];
  if (!review.run && review.remembered) {
    const when = review.remembered.asked.slice(0, 16).replace('T', ' ');
    lines.push(`Asked before (${when} UTC, ${review.remembered.report}); nothing in it stopped the tag.`, '');
  }
  lines.push(
    answer.userFacing ? `What a user sees: ${answer.summary}` : `Nothing a user sees. ${answer.summary}`,
  );
  lines.push('');
  lines.push('**The manual**');
  lines.push('');
  if (answer.manual.length === 0) lines.push('- Nothing wrong or missing.');
  const checks = checksOf(review);
  answer.manual.forEach((finding, index) => {
    lines.push(renderFinding(finding, checks[index] ?? null));
  });
  return lines;
}

function renderFinding(finding: ManualFinding, check: FindingCheck | null): string {
  const where = finding.line ? `${finding.file}:${finding.line}` : finding.file;
  if (finding.kind === 'missing') return `- to read · missing \`${where}\`: ${finding.text}`;
  const quoted = finding.quote ? ` “${finding.quote}”` : '';
  return `- ${describeCheck(check)} · wrong \`${where}\`:${quoted} ${finding.text}${checkReason(check)}`;
}

function describeCheck(check: FindingCheck | null): string {
  const state = checkState(check);
  if (state === 'stops') return '**stops the tag**';
  if (state === 'dropped') return 'not confirmed';
  return '**unfinished**';
}

function checkReason(check: FindingCheck | null): string {
  if (!check) return ' (No second reading.)';
  if (check.unsupported !== null) return ` (Its evidence does not hold: ${check.unsupported}.)`;
  const run = check.verification;
  if (!run) return ' (Not read again: the subscription’s limit came first.)';
  if (!run.answer) return ` (The second reading failed: ${run.error ?? 'no answer'})`;
  return ` (Second reading, ${run.answer.verdict}: ${run.answer.why})`;
}

function renderNotes(version: string, review: NotesReview): string[] {
  const lines = [`## The notes of ${version}`, ''];
  if (!review.notes) return [...lines, 'None yet: the sync check names them (npm run sync -- --release).'];
  for (const problem of review.countProblems) lines.push(`- **stops the tag** · ${problem}`);
  if (!review.run) return [...lines, 'Not asked: the subscription’s limit was reached first.'];
  const answer = review.run.answer;
  if (!answer) return [...lines, `The call failed: ${review.run.error ?? 'no answer'}`];
  answer.claims.forEach((claim, index) => {
    if (claim.verdict === 'wrong') {
      const check = review.checks[index] ?? null;
      lines.push(`- ${describeCheck(check)} · wrong: “${claim.line}” ${claim.why}${checkReason(check)}`);
    } else {
      const label = claim.verdict === 'unclear' ? 'to read · unclear' : 'true';
      lines.push(`- ${label}: “${claim.line}” ${claim.why}`);
    }
  });
  for (const left of answer.leftOut) lines.push(`- to read · left out (\`${left.commit}\`): ${left.text}`);
  if (answer.claims.length === 0 && answer.leftOut.length === 0) lines.push('- Nothing to say.');
  return lines;
}

/** This run's calls, the second readings among them. */
function allRuns(report: ReviewReport): Array<ClaudeRun<unknown>> {
  const runs: Array<ClaudeRun<unknown>> = [];
  for (const review of report.commits) {
    if (!review.run) continue;
    runs.push(review.run);
    for (const check of review.checks) if (check?.verification) runs.push(check.verification);
  }
  if (report.notes?.run) runs.push(report.notes.run);
  for (const check of report.notes?.checks ?? []) if (check?.verification) runs.push(check.verification);
  return runs;
}

function formatTokens(tokens: number): string {
  const TOKENS_PER_THOUSAND = 1000;
  if (tokens < TOKENS_PER_THOUSAND) return String(tokens);
  return `${Math.round(tokens / TOKENS_PER_THOUSAND)}k`;
}
