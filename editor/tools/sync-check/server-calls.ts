// What the panel sends to our server is told in the README ("How it works") and in the site's privacy page; the HACS
// review asked about it twice. A new call to the service, or a change of what the usage statistics carry, has to be told
// there too. The README keeps a marker of what it was last checked against, so either change is found here:
//   <!-- sync-check: server calls account-plan builds …; statistics 1a2b3c4d5e6f -->
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type {CheckContext, Finding} from './types.ts';

const README = 'README.md';
const SOURCE_FOLDER = 'editor/src';
const STATISTICS_FILE = 'editor/src/editor/visits.ts';
const MARKER = /<!-- sync-check: server calls ([a-z0-9 -]*); statistics ([0-9a-f]+) -->/;
// a call to the service: `${api}/api/feedback`; Home Assistant's own /api/home_twin/… is not one
const SERVICE_CALL = /\/api\/([a-z][a-z0-9-]*)/g;
const HOME_ASSISTANT_OWN = new Set(['home_twin', 'home']);
const FINGERPRINT_LENGTH = 12;

/** The README's marker checked against the service calls and the statistics the code has now. */
export function checkServerCalls(context: CheckContext): Finding[] {
  const readmePath = path.join(context.root, README);
  const readme = fs.readFileSync(readmePath, 'utf8');
  const calls = serviceCalls(context.root);
  const statistics = statisticsFingerprint(context.root);
  const markerLine = `<!-- sync-check: server calls ${[...calls.keys()].join(' ')}; statistics ${statistics} -->`;
  const marker = MARKER.exec(readme);
  if (!marker) {
    return [
      {
        kind: 'missing',
        file: README,
        text: `The README has no marker of the server calls it tells of. After its "How it works" paragraph: ${markerLine}`,
      },
    ];
  }
  const told = new Set(marker[1].split(' ').filter(Boolean));
  const line = readme.slice(0, marker.index).split('\n').length;
  const findings: Finding[] = [];
  const tellThem =
    'Tell it in the README ("How it works") and on the privacy page of twin.sync.md (the service\'s repository, ' +
    `site/legal), then set the marker to: ${markerLine}`;
  for (const [call, where] of calls) {
    if (told.has(call)) continue;
    findings.push({
      kind: 'missing',
      file: where.file,
      line: where.line,
      text: `The editor calls /api/${call}. ${tellThem}`,
    });
  }
  for (const call of told) {
    if (calls.has(call)) continue;
    findings.push({
      kind: 'wrong',
      file: README,
      line,
      text: `The editor no longer calls /api/${call}. ${tellThem}`,
    });
  }
  if (marker[2] !== statistics) {
    findings.push({
      kind: 'missing',
      file: STATISTICS_FILE,
      text: `What the usage statistics carry changed (the types of visits.ts). ${tellThem}`,
    });
  }
  return findings;
}

/** The service's paths the editor calls (`feedback` for /api/feedback), each with the first place it is called from. */
export function serviceCalls(root: string): Map<string, {file: string; line: number}> {
  const calls = new Map<string, {file: string; line: number}>();
  for (const file of sourceFiles(path.join(root, SOURCE_FOLDER))) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      // a comment that tells of a call is not one; the call itself is in the code
      const isComment = /^\s*(\/\/|\*|\/\*)/.test(line);
      if (isComment) return;
      for (const match of line.matchAll(SERVICE_CALL)) {
        const call = match[1];
        if (HOME_ASSISTANT_OWN.has(call) || calls.has(call)) continue;
        calls.set(call, {file: path.relative(root, file), line: index + 1});
      }
    });
  }
  return new Map([...calls].sort(([a], [b]) => a.localeCompare(b)));
}

/** A fingerprint of every type and interface of visits.ts (what an event carries), comments and spacing left out. */
export function statisticsFingerprint(root: string): string {
  const source = fs.readFileSync(path.join(root, STATISTICS_FILE), 'utf8');
  const file = ts.createSourceFile(STATISTICS_FILE, source, ts.ScriptTarget.Latest, true);
  const declarations = file.statements
    .filter(statement => ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement))
    .map(statement => statement.getText(file))
    .join('\n');
  const code = declarations
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return crypto.createHash('sha256').update(code).digest('hex').slice(0, FINGERPRINT_LENGTH);
}

// the editor's own code: the tests and the generated files left out
function sourceFiles(folder: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(folder, {withFileTypes: true})) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'gen') files.push(...sourceFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      files.push(full);
    }
  }
  return files.sort();
}
