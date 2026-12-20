// The questions the review asks Claude, the JSON its answers must take, and the answers read back into their types.
// What can be counted (does every language have as many lines of notes) is counted here, not asked.
import fs from 'node:fs';
import path from 'node:path';
import type {CommitAnswer, CommitInfo, LeftOut, ManualFinding, NoteClaim, NotesAnswer} from './types.ts';

const WHATS_NEW_FOLDER = 'editor/src/i18n/whats-new';
const NOTES_LANGUAGE = 'en.json';

const MANUAL_QUESTION = [
  'The manual (docs/manual/, its contents in docs/manual/README.md) is how users and AI assistants learn the editor.',
  'For what this commit changes that a user sees or does: does a page of the manual tell of it, and is what the pages',
  'say about it true of the code? Check the steps, the labels (bold in the manual is the editor’s English text of a',
  'label), the limits and the defaults against the code. Report as "wrong" what a page says that the code does not do,',
  'and as "missing" what the code does that no page tells, naming the page it belongs on. When docs/manual/README.md',
  'does not exist, the manual is not in this release yet: report nothing for it.',
].join(' ');

const NOTES_QUESTIONS = [
  '1. Is each line of the notes true of the release? A line that promises what the code does not do, or tells it',
  'wrongly, is "wrong"; one you cannot confirm from the code is "unclear"; give every line a verdict.',
  '2. Is anything a user would notice left out: a new feature, a changed behaviour, something taken away? The notes are',
  'short on purpose, a line or two a release, so report only what a user would miss, not detail.',
].join(' ');

const MANUAL_FINDING_SCHEMA = {
  type: 'object',
  properties: {
    kind: {enum: ['wrong', 'missing']},
    file: {type: 'string'},
    line: {type: 'integer'},
    text: {type: 'string'},
  },
  required: ['kind', 'file', 'text'],
};

export const COMMIT_SCHEMA = {
  type: 'object',
  properties: {
    userFacing: {type: 'boolean'},
    summary: {type: 'string'},
    manual: {type: 'array', items: MANUAL_FINDING_SCHEMA},
  },
  required: ['userFacing', 'summary', 'manual'],
};

export const NOTES_SCHEMA = {
  type: 'object',
  properties: {
    claims: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line: {type: 'string', description: 'The line of the notes, word for word.'},
          verdict: {enum: ['true', 'wrong', 'unclear']},
          why: {type: 'string', description: 'What in the code shows it, with the file and line.'},
        },
        required: ['line', 'verdict', 'why'],
      },
    },
    leftOut: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          commit: {type: 'string', description: 'The short id of the commit.'},
          text: {type: 'string', description: 'What a user would miss.'},
        },
        required: ['commit', 'text'],
      },
    },
  },
  required: ['claims', 'leftOut'],
};

/** The question on one commit: is the manual true of it. */
export function commitPrompt(commit: CommitInfo): string {
  return [
    `The commit ${commit.short} is in this release. Its message:`,
    '',
    commit.message,
    '',
    `Its diff is ${commit.diffFile}: read the parts you need, it may be long.`,
    '',
    MANUAL_QUESTION,
    '',
    'Answer in the JSON asked for: "userFacing" (does a user of the editor, the panel or the card see or do anything new',
    'or different because of this commit), "summary" (one sentence: what) and "manual".',
  ].join('\n');
}

/** The question on the release's notes, against all its commits. */
export function notesPrompt(version: string, commits: CommitInfo[], messagesFile: string): string {
  const listed = commits.map(commit => `- ${commit.short} ${commit.subject} (diff: ${commit.diffFile})`);
  return [
    `The notes of the release ${version} are the lines under "${version}" at the top of`,
    `${WHATS_NEW_FOLDER}/${NOTES_LANGUAGE}. The editor shows them once to a user who updates from an older release. The`,
    'other files there are their translations: leave them out.',
    '',
    `The commits of the release (their messages in ${messagesFile}):`,
    ...listed,
    '',
    NOTES_QUESTIONS,
    '',
    'Answer in the JSON asked for: "claims" (each line of the notes word for word, its verdict, and why) and "leftOut"',
    '(the commit and what a user would miss).',
  ].join('\n');
}

/** The release's notes in English, or null when there are none yet (the sync check names that). */
export function releaseNotes(tree: string, version: string): string[] | null {
  const file = path.join(tree, WHATS_NEW_FOLDER, NOTES_LANGUAGE);
  if (!fs.existsSync(file)) return null;
  const notes = (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)[version];
  if (!Array.isArray(notes) || notes.length === 0) return null;
  return notes.map(String);
}

/** Languages whose notes for the release have not as many lines as the English ones. */
export function notesCountProblems(tree: string, version: string, englishLines: number): string[] {
  const folder = path.join(tree, WHATS_NEW_FOLDER);
  const problems: string[] = [];
  for (const name of fs
    .readdirSync(folder)
    .filter(file => file.endsWith('.json'))
    .sort()) {
    const notes = (JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')) as Record<string, unknown>)[
      version
    ];
    const lines = Array.isArray(notes) ? notes.length : 0;
    if (lines !== englishLines) {
      problems.push(
        `${WHATS_NEW_FOLDER}/${name} has ${lines} lines for ${version}; ${NOTES_LANGUAGE} has ${englishLines}.`,
      );
    }
  }
  return problems;
}

export function readCommitAnswer(value: unknown): CommitAnswer | null {
  if (!isRecord(value)) return null;
  if (typeof value.userFacing !== 'boolean' || typeof value.summary !== 'string') return null;
  if (!Array.isArray(value.manual)) return null;
  const manual = value.manual.map(readManualFinding);
  if (manual.includes(null)) return null;
  return {userFacing: value.userFacing, summary: value.summary, manual: manual as ManualFinding[]};
}

export function readNotesAnswer(value: unknown): NotesAnswer | null {
  if (!isRecord(value) || !Array.isArray(value.claims) || !Array.isArray(value.leftOut)) return null;
  const claims = value.claims.map(readClaim);
  const leftOut = value.leftOut.map(readLeftOut);
  if (claims.includes(null) || leftOut.includes(null)) return null;
  return {claims: claims as NoteClaim[], leftOut: leftOut as LeftOut[]};
}

function readManualFinding(value: unknown): ManualFinding | null {
  if (!isRecord(value)) return null;
  if (value.kind !== 'wrong' && value.kind !== 'missing') return null;
  if (typeof value.file !== 'string' || typeof value.text !== 'string') return null;
  const finding: ManualFinding = {kind: value.kind, file: value.file, text: value.text};
  if (typeof value.line === 'number') finding.line = value.line;
  return finding;
}

function readClaim(value: unknown): NoteClaim | null {
  if (!isRecord(value)) return null;
  if (value.verdict !== 'true' && value.verdict !== 'wrong' && value.verdict !== 'unclear') return null;
  if (typeof value.line !== 'string' || typeof value.why !== 'string') return null;
  return {line: value.line, verdict: value.verdict, why: value.why};
}

function readLeftOut(value: unknown): LeftOut | null {
  if (!isRecord(value) || typeof value.commit !== 'string' || typeof value.text !== 'string') return null;
  return {commit: value.commit, text: value.text};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
