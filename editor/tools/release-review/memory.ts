// The review's memory of commits. Each reading of the same commit finds other details, so a review that asked every
// commit again after the fixes would never come to an end: a commit asked before with the same question, and found to
// hold nothing that stops the tag, is not asked again, and a review after fixes asks only of the new commits. The
// question is the same while the review's own questions (tasks.ts, instructions.md), the model and the effort are;
// a change in any of them asks every commit anew, and so does --again. Kept beside the release's stamps, in the
// repository's own git folder, never committed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {readCommitAnswer, readVerdict} from './tasks.ts';
import type {ClaudeRun, CommitAnswer, FindingCheck, Verdict} from './types.ts';

const MEMORY_FOLDER = 'review-commits';
const KEY_LENGTH = 12;

/** A commit's review as it was answered before. */
export interface RememberedReview {
  /** When, as an ISO time. */
  asked: string;
  /** The report it was in. */
  report: string;
  answer: CommitAnswer;
  checks: Array<FindingCheck | null>;
}

/** What makes two askings the same question: the question's own files, the model and the effort. */
export function questionKey(parts: string[]): string {
  const hash = crypto.createHash('sha256');
  for (const part of parts) hash.update(part).update('\0');
  return hash.digest('hex').slice(0, KEY_LENGTH);
}

function memoryFile(releaseFolder: string, sha: string, key: string): string {
  return path.join(releaseFolder, MEMORY_FOLDER, `${sha}-${key}.json`);
}

/** The commit's review asked before with the same question, or null. */
export function recall(releaseFolder: string, sha: string, key: string): RememberedReview | null {
  const file = memoryFile(releaseFolder, sha, key);
  if (!fs.existsSync(file)) return null;
  try {
    return readRemembered(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

export function remember(releaseFolder: string, sha: string, key: string, review: RememberedReview): void {
  const file = memoryFile(releaseFolder, sha, key);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify(review, null, 1));
}

function readRemembered(value: unknown): RememberedReview | null {
  if (!isRecord(value) || typeof value.asked !== 'string' || typeof value.report !== 'string') return null;
  const answer = readCommitAnswer(value.answer);
  if (!answer || !Array.isArray(value.checks)) return null;
  const checks = value.checks.map(readCheck);
  if (checks.includes(undefined)) return null;
  // every check was read: none is undefined
  return {asked: value.asked, report: value.report, answer, checks: checks as Array<FindingCheck | null>};
}

/** A check as written: null for a "missing", undefined when the shape is not one. */
function readCheck(value: unknown): FindingCheck | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const unsupported = value.unsupported;
  if (unsupported !== null && typeof unsupported !== 'string') return undefined;
  const run = value.verification;
  if (run === null) return {unsupported, verification: null};
  if (!isRecord(run) || typeof run.minutes !== 'number' || typeof run.tokens !== 'number') return undefined;
  const verification: ClaudeRun<Verdict> = {
    answer: run.answer === null ? null : readVerdict(run.answer),
    error: typeof run.error === 'string' ? run.error : null,
    limitReached: run.limitReached === true,
    minutes: run.minutes,
    tokens: run.tokens,
  };
  return {unsupported, verification};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
