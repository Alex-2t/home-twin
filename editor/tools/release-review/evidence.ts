// What the script checks of a "wrong" before it is asked about again: that the words it calls false are on the page
// (or are a line of the notes), and that every line of code it points to is there. Claude's first reading can quote what
// a page does not say or point to a line that does not exist; such a finding stops nothing.
import fs from 'node:fs';
import path from 'node:path';
import type {CodePlace, ManualFinding, NoteClaim} from './types.ts';

// a quote may be shortened: "Open … and click"
const ELLIPSIS = /…|\.\.\./;
// a part of a shortened quote shorter than this says nothing of where it is
const SHORTEST_PART = 3;
// "editor/src/x.ts:12" where only the file was asked for
const LINE_SUFFIX = /:\d+(-\d+)?$/;

/** Text as compared: no Markdown marks, plain quotation marks, one space between words, lower case. */
export function plainText(text: string): string {
  return text
    .replace(/[*`]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Whether the quote is in the text, across its line breaks; one shortened with "…" counts when its parts are, in order. */
export function quoteIsIn(quote: string, text: string): boolean {
  const plain = plainText(text);
  const parts = quote
    .split(ELLIPSIS)
    .map(plainText)
    .filter(part => part.length >= SHORTEST_PART);
  if (parts.length === 0) return false;
  let from = 0;
  for (const part of parts) {
    const found = plain.indexOf(part, from);
    if (found < 0) return false;
    from = found + part.length;
  }
  return true;
}

/** A file of the release by its path from the repository's root (or inside the tree); null when it is not one. */
function releaseFile(tree: string, file: string): string | null {
  const full = path.resolve(tree, file.replace(LINE_SUFFIX, ''));
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  const realTree = fs.realpathSync(tree);
  const realFile = fs.realpathSync(full);
  if (!realFile.startsWith(realTree + path.sep)) return null;
  return realFile;
}

/** Why the places in the code do not hold, or null when each is a line of a file of the release. */
export function codeProblem(tree: string, places: CodePlace[]): string | null {
  if (places.length === 0) return 'it points to no line of the code';
  for (const place of places) {
    const full = releaseFile(tree, place.file);
    if (!full) return `${place.file} is not a file of the release`;
    const lineCount = fs.readFileSync(full, 'utf8').split('\n').length;
    if (place.line < 1 || place.line > lineCount) return `${place.file} has no line ${place.line}`;
  }
  return null;
}

/** Why a "wrong" of the manual cannot stop the tag as it is, or null when its evidence holds. */
export function manualEvidenceProblem(tree: string, finding: ManualFinding): string | null {
  const page = releaseFile(tree, finding.file);
  if (!page) return `${finding.file} is not a file of the release`;
  if (!finding.quote) return 'it quotes nothing of the page';
  if (!quoteIsIn(finding.quote, fs.readFileSync(page, 'utf8'))) {
    return `the words it quotes are not on ${finding.file}`;
  }
  return codeProblem(tree, finding.code);
}

/** Why a "wrong" of the notes cannot stop the tag as it is, or null when its evidence holds. */
export function noteEvidenceProblem(tree: string, claim: NoteClaim, notes: string[]): string | null {
  if (!notes.some(line => quoteIsIn(claim.line, line))) return 'the line it names is not one of the notes';
  return codeProblem(tree, claim.code);
}
