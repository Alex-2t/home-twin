// A release's notes (the "Home Twin X is out" popup, editor/src/editor/whats-new.ts) are written before it is tagged, in
// every language: the service reads them from main once the release is out, and a release without them tells nothing.
// whats-new.test.ts already checks that every language has the same versions; this checks the one being released.
import fs from 'node:fs';
import path from 'node:path';
import type {CheckContext, Finding} from './types.ts';

const NOTES_FOLDER = 'editor/src/i18n/whats-new';

/** With a release given, every language's notes have at least one line for it. */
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
    if (written) continue;
    findings.push({
      kind: 'missing',
      file: `${NOTES_FOLDER}/${name}`,
      line: 1,
      text: `No notes for ${version}: add a line or two for it at the top, as in every other language.`,
    });
  }
  return findings;
}
