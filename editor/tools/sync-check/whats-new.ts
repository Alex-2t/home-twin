// A release's notes (the "Home Twin X is out" popup, editor/src/editor/whats-new.ts) are written before it is tagged, in
// every language: the service reads them from main once the release is out, and a release without them tells nothing.
// whats-new.test.ts already checks that every language has the same versions; this checks the one being released.
import fs from 'node:fs';
import path from 'node:path';
import type {CheckContext, Finding} from './types.ts';

const NOTES_FOLDER = 'editor/src/i18n/whats-new';
// The service gives the popup at most this many lines of a release, each cut at this many characters (the ai-build
// repository's tools/whats-new.ts, MOST_LINES and MOST_LINE_CHARS).
const MOST_LINES = 3;
const MOST_LINE_CHARS = 300;

/** What would be lost of a release's lines: the lines past the third, and each line longer than the service gives whole. */
function notesCut(lines: unknown[]): string[] {
  const texts = lines.filter((line): line is string => typeof line === 'string' && line.trim() !== '');
  const problems: string[] = [];
  if (texts.length > MOST_LINES) problems.push(`${texts.length} lines: the popup shows ${MOST_LINES}`);
  texts.forEach((line, index) => {
    const length = line.trim().length;
    if (length > MOST_LINE_CHARS)
      problems.push(`line ${index + 1} has ${length} characters: the popup cuts it at ${MOST_LINE_CHARS}`);
  });
  return problems;
}

/** With a release given, every language's notes have one to three lines for it, each short enough to be shown whole. */
export function checkReleaseNotes(context: CheckContext): Finding[] {
  if (!context.release) return [];
  const version = context.release.replace(/^v/, '');
  const folder = path.join(context.root, NOTES_FOLDER);
  const files = fs
    .readdirSync(folder)
    .filter(name => name.endsWith('.json'))
    .sort();
  const findings: Finding[] = [];
  for (const name of files) {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
    const notes =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)[version] : undefined;
    const written =
      Array.isArray(notes) && notes.some(note => typeof note === 'string' && note.trim() !== '');
    if (written) {
      for (const problem of notesCut(notes))
        findings.push({
          kind: 'wrong',
          file: `${NOTES_FOLDER}/${name}`,
          line: 1,
          text: `${version}: ${problem}.`,
        });
      continue;
    }
    findings.push({
      kind: 'missing',
      file: `${NOTES_FOLDER}/${name}`,
      line: 1,
      text: `No notes for ${version}: add a line or two for it at the top, as in every other language.`,
    });
  }
  return findings;
}
