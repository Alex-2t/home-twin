// The manual's pages against the code: every link leads somewhere (a page, a heading of it, a file of the repository), and
// every **bold** label is a text the editor shows. The manual's own rule is that bold is the editor's English UI string,
// so a button renamed in the code and not in the manual is found here.
import fs from 'node:fs';
import path from 'node:path';
import {MANUAL_CONTENTS, MANUAL_FOLDER} from './coverage.ts';
import type {CheckContext, Finding} from './types.ts';

const UI_STRINGS_FILE = 'editor/src/i18n/keys.json';
const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
// within a paragraph: a bold may wrap onto the next line, never past an empty one
const BOLD = /\*\*((?:[^*\n]|\n(?![ \t]*\n))+?)\*\*/g;
// a bold that opens a line or a list item is a lead of the text ("- **Move:** drag it"), not a label
const LEAD_BEFORE = /^\s*(?:[-*+]|\d+\.)?\s*(?:>\s*)?$/;
// a key's placeholder ({0}, {name}) stands for any text; so does a capital N in the manual ("Other switches · N")
const PLACEHOLDER = /\\\{[a-z0-9]+\\\}/gi;
const CONTEXT_SUFFIX = /\|.*$/;
const CODE_BLOCK = /```[\s\S]*?```/g;
const INLINE_CODE = /`[^`]*`/g;

/** Every page of the manual checked: links, headings they point at, bold labels. */
export function checkManual(context: CheckContext): Finding[] {
  if (!fs.existsSync(path.join(context.root, MANUAL_CONTENTS))) return [];
  const folder = path.join(context.root, MANUAL_FOLDER);
  const pages = fs
    .readdirSync(folder)
    .filter(name => name.endsWith('.md'))
    .sort();
  const labels = uiLabels(context.root);
  const findings: Finding[] = [];
  for (const page of pages) {
    const file = `${MANUAL_FOLDER}/${page}`;
    const text = fs.readFileSync(path.join(folder, page), 'utf8');
    findings.push(...checkLinks(context.root, file, text));
    if (page !== 'README.md') findings.push(...checkLabels(file, text, labels));
  }
  return findings;
}

/** The editor's English UI strings, read from keys.json (i18n-scan writes it from every t() and the static markup). */
export function uiLabels(root: string): UiLabels {
  const parsed: unknown = JSON.parse(fs.readFileSync(path.join(root, UI_STRINGS_FILE), 'utf8'));
  const keys = parsed && typeof parsed === 'object' ? Object.keys(parsed) : [];
  return makeLabels(keys);
}

/** The UI strings as the label check matches them: exactly, or with a placeholder standing for any text. */
export interface UiLabels {
  exact: Set<string>;
  lowerCase: Set<string>;
  patterns: RegExp[];
}

export function makeLabels(keys: string[]): UiLabels {
  const exact = new Set<string>();
  const lowerCase = new Set<string>();
  const patterns: RegExp[] = [];
  for (const key of keys) {
    const shown = normalize(key.replace(CONTEXT_SUFFIX, ''));
    exact.add(shown);
    lowerCase.add(shown.toLowerCase());
    // a tooltip with its key in brackets ("Select (V)") is written in the manual without it
    exact.add(shown.replace(/ \([^)]{1,12}\)$/, ''));
    if (/\{[a-z0-9]+\}/i.test(shown)) {
      const escaped = shown.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(PLACEHOLDER, '.+');
      patterns.push(new RegExp(`^${escaped}$`));
    }
  }
  return {exact, lowerCase, patterns};
}

/** True when a bold text of the manual is one the editor shows. */
export function isUiLabel(bold: string, labels: UiLabels): boolean {
  const label = normalize(bold);
  const candidates = [label, label.replace(/[.:]$/, '')];
  const shown = (text: string): boolean =>
    labels.exact.has(text) || labels.patterns.some(pattern => pattern.test(text));
  if (candidates.some(shown)) return true;
  // the editor shows some texts in capitals (a sensor's DOOR over a door): the manual writes them as they look
  const inCapitals = label === label.toUpperCase() && label !== label.toLowerCase();
  return inCapitals && labels.lowerCase.has(label.toLowerCase());
}

/**
 * A bold text the label check leaves alone: a lead that opens a line, a value (a size, an angle, "On · 35 W"), signs
 * with no word (⋯, ✕).
 */
export function isNotALabel(bold: string, textBefore: string): boolean {
  if (LEAD_BEFORE.test(textBefore)) return true;
  if (/\d/.test(bold)) return true;
  return !/\p{L}{2}/u.test(bold);
}

function normalize(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

function checkLabels(file: string, text: string, labels: UiLabels): Finding[] {
  const findings: Finding[] = [];
  const page = withoutCode(text);
  // a bold label may wrap onto the next line of its paragraph
  for (const match of page.matchAll(BOLD)) {
    const bold = match[1];
    const start = match.index;
    const lineStart = page.lastIndexOf('\n', start - 1) + 1;
    const textBefore = page.slice(lineStart, start);
    if (isNotALabel(bold, textBefore)) continue;
    if (isUiLabel(bold, labels)) continue;
    findings.push({
      kind: 'wrong',
      file,
      line: page.slice(0, start).split('\n').length,
      text:
        `**${normalize(bold)}** is no text the editor shows (editor/src/i18n/keys.json). Write the label as the editor ` +
        'shows it, or drop the bold if it is not a label.',
    });
  }
  return findings;
}

function checkLinks(root: string, file: string, text: string): Finding[] {
  const findings: Finding[] = [];
  const lines = withoutCode(text).split('\n');
  lines.forEach((line, index) => {
    for (const match of line.matchAll(LINK)) {
      const target = match[1];
      const problem = linkProblem(root, file, target);
      if (problem) findings.push({...problem, file, line: index + 1});
    }
  });
  return findings;
}

function linkProblem(root: string, file: string, target: string): Pick<Finding, 'kind' | 'text'> | null {
  if (/^[a-z]+:/i.test(target)) return null;
  const [pathPart, anchor] = target.split('#');
  const targetFile = pathPart ? path.join(path.dirname(file), pathPart) : file;
  const absolute = path.join(root, targetFile);
  if (!fs.existsSync(absolute)) {
    const isManualPage = targetFile.startsWith(`${MANUAL_FOLDER}/`) && targetFile.endsWith('.md');
    if (isManualPage) {
      return {kind: 'missing', text: `The link to ${pathPart} leads to a page not written yet.`};
    }
    return {kind: 'wrong', text: `The link to ${target} leads to no file of the repository.`};
  }
  if (!anchor || !targetFile.endsWith('.md')) return null;
  const headings = headingSlugs(fs.readFileSync(absolute, 'utf8'));
  if (headings.has(anchor)) return null;
  return {
    kind: 'wrong',
    text: `The link to ${target} names a heading ${path.basename(targetFile)} does not have.`,
  };
}

/** The anchors GitHub gives a page's headings: lower case, signs left out, spaces as hyphens, repeats numbered. */
export function headingSlugs(text: string): Set<string> {
  const slugs = new Set<string>();
  const counts = new Map<string, number>();
  for (const line of withoutCode(text).split('\n')) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!heading) continue;
    const base = heading[1]
      .replace(INLINE_CODE, code => code.slice(1, -1))
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const seen = counts.get(base) ?? 0;
    slugs.add(seen === 0 ? base : `${base}-${seen}`);
    counts.set(base, seen + 1);
  }
  return slugs;
}

// code is left out (a link or a bold inside it is an example), keeping the lines where they were
function withoutCode(text: string): string {
  return text
    .replace(CODE_BLOCK, block => block.replace(/[^\n]/g, ' '))
    .replace(INLINE_CODE, code => ' '.repeat(code.length));
}
