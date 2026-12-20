// Every feature of the code is told of in a page of the manual, is to be told of in a page not written yet, or is not
// something a user sees. docs/manual/coverage.json says which, feature by feature, so a new plan field or a new step is
// noticed the day it is made, not when someone reads the manual and finds it missing.
import fs from 'node:fs';
import path from 'node:path';
import {codeFeatures} from './features.ts';
import type {CheckContext, CoverageEntry, Feature, Finding} from './types.ts';

export const MANUAL_FOLDER = 'docs/manual';
export const COVERAGE_FILE = `${MANUAL_FOLDER}/coverage.json`;
// the manual is there once its contents page is: until then nothing in it can be checked
export const MANUAL_CONTENTS = `${MANUAL_FOLDER}/README.md`;
const LATER = 'later: ';
const INTERNAL = 'internal';
// `Type.*`: every field of a type at once, allowed only for `internal` (a page has to name what it tells of, field by field)
const WHOLE_TYPE = /^([A-Za-z]+)\.\*$/;

/** One value of coverage.json read: a page (`roof.md`), a page to come (`later: lights.md`) or `internal`. */
export function readEntry(value: string): CoverageEntry | null {
  if (value === INTERNAL || value.startsWith(`${INTERNAL}:`)) return {kind: 'internal'};
  if (value.startsWith(LATER)) return {kind: 'later', page: value.slice(LATER.length).trim()};
  if (/^[a-z0-9-]+\.md(#[a-z0-9-]+)?$/.test(value)) return {kind: 'page', page: value};
  return null;
}

/** What coverage.json maps, checked against the features of the code. */
export function checkCoverage(context: CheckContext): Finding[] {
  if (!fs.existsSync(path.join(context.root, MANUAL_CONTENTS))) return [];
  const coveragePath = path.join(context.root, COVERAGE_FILE);
  if (!fs.existsSync(coveragePath)) {
    return [
      {
        kind: 'missing',
        file: COVERAGE_FILE,
        text: 'The manual has no coverage.json: it says which page tells of each feature of the code.',
      },
    ];
  }
  const text = fs.readFileSync(coveragePath, 'utf8');
  const mapped = readMap(text);
  const features = codeFeatures(context.root);
  return [...unmappedFeatures(features, mapped), ...entriesChecked(context.root, features, mapped, text)];
}

function readMap(text: string): Map<string, string> {
  const parsed: unknown = JSON.parse(text);
  const features =
    parsed && typeof parsed === 'object' && 'features' in parsed
      ? (parsed as {features: unknown}).features
      : null;
  if (!features || typeof features !== 'object') {
    throw new Error(`${COVERAGE_FILE} has no "features" object`);
  }
  const map = new Map<string, string>();
  for (const [id, value] of Object.entries(features)) {
    if (typeof value === 'string') map.set(id, value);
  }
  return map;
}

/** True when the feature is mapped by its own id or, for an internal type, by `Type.*`. */
function isMapped(feature: Feature, mapped: Map<string, string>): boolean {
  if (mapped.has(feature.id)) return true;
  const typeName = feature.id.split('.')[0];
  return mapped.get(`${typeName}.*`) === INTERNAL;
}

function unmappedFeatures(features: Feature[], mapped: Map<string, string>): Finding[] {
  return features
    .filter(feature => !isMapped(feature, mapped))
    .map(feature => ({
      kind: 'missing',
      file: feature.file,
      line: feature.line,
      text:
        `${feature.id} is in no page of the manual. Tell of it in its page (docs/manual/), then map it in ` +
        `${COVERAGE_FILE}: "page.md", "later: page.md" while that page is not written, or "internal" when no user ` +
        'sees or sets it.',
    }));
}

function entriesChecked(
  root: string,
  features: Feature[],
  mapped: Map<string, string>,
  text: string,
): Finding[] {
  const known = new Set(features.map(feature => feature.id));
  const knownTypes = new Set(features.map(feature => feature.id.split('.')[0]));
  const findings: Finding[] = [];
  for (const [id, value] of mapped) {
    const line = lineOf(text, `"${id}"`);
    const where = {file: COVERAGE_FILE, line};
    const wholeType = WHOLE_TYPE.exec(id);
    const entry = readEntry(value);
    if (!entry) {
      findings.push({
        kind: 'wrong',
        ...where,
        text: `${id}: "${value}" is not "page.md", "later: page.md" or "internal".`,
      });
      continue;
    }
    if (wholeType && entry.kind !== 'internal') {
      findings.push({
        kind: 'wrong',
        ...where,
        text: `${id}: a whole type can only be "internal"; name its fields.`,
      });
      continue;
    }
    const inCode = wholeType ? knownTypes.has(wholeType[1]) : known.has(id);
    if (!inCode) {
      findings.push({
        kind: 'wrong',
        ...where,
        text: `${id} is mapped, but the code no longer has it: remove or rename it.`,
      });
      continue;
    }
    if (entry.kind === 'internal') continue;
    const pageName = entry.page.split('#')[0];
    const written = fs.existsSync(path.join(root, MANUAL_FOLDER, pageName));
    if (entry.kind === 'page' && !written) {
      findings.push({
        kind: 'missing',
        ...where,
        text: `${id} is mapped to ${pageName}, which is not written yet.`,
      });
    }
    if (entry.kind === 'later' && written) {
      findings.push({
        kind: 'missing',
        ...where,
        text: `${pageName} is written now: tell of ${id} there and map it to "${pageName}" (or "internal").`,
      });
    }
  }
  return findings;
}

function lineOf(text: string, needle: string): number | undefined {
  const index = text.indexOf(needle);
  if (index < 0) return undefined;
  return text.slice(0, index).split('\n').length;
}
