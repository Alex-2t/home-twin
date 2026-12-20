// The editor on the company's site (twin.sync.md): its server (a private repository) serves the editor's built page and the
// files the build puts beside it, and a new one of those (the roof's skeleton in 0.7.0) needs its own route there. Before a
// deploy: every such file is named in the service's code. After it: the site serves this release's script and files, byte
// for byte.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {runOrThrow} from './process.ts';
import type {ReleaseContext, StepResult} from './types.ts';

export const SITE = process.env.HOME_TWIN_SITE || 'https://twin.sync.md';
// the page itself and its inlined bundle are served as the page; the rest of dist/ is fetched beside it
const NOT_FETCHED = new Set(['index.html', 'bundle.js']);
// as the service names the page's script (its editor-page.ts): the first 16 hex of the script's sha256
const MODULE_SCRIPT_OPEN = '<script type="module">';
const SCRIPT_CLOSE = '</script>';
const SCRIPT_HASH_CHARS = 16;
const SITE_PAGES = ['/llms.txt', '/api/health'];
// an ISO time as the build writes one: 2026-12-17T13:44:19.579Z
const BUILD_TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g;

/** The editor built as the site builds it (no release stamp, the typical home as its demo): its dist/ folder. */
export function buildSiteEditor(context: ReleaseContext): string {
  const editorFolder = path.join(context.tree, 'editor');
  runOrThrow('node', ['build.ts', '--demo=typical'], {cwd: editorFolder, env: {HOME_TWIN_VERSION: ''}});
  return path.join(editorFolder, 'dist');
}

/** The files of dist/ the page fetches beside itself, as paths from dist/ (`roof-skeleton.js`, `showcase/x.webp`). */
export function filesBesideThePage(dist: string): string[] {
  const files: string[] = [];
  const walk = (folder: string): void => {
    for (const entry of fs.readdirSync(folder, {withFileTypes: true})) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(path.relative(dist, full));
    }
  };
  walk(dist);
  return files.filter(file => !NOT_FETCHED.has(file) && !file.endsWith('.map')).sort();
}

/** The page's inline module script, which the site serves as a file of its own; null when there is none. */
export function editorScript(html: string): string | null {
  const open = html.indexOf(MODULE_SCRIPT_OPEN);
  const close = open < 0 ? -1 : html.indexOf(SCRIPT_CLOSE, open + MODULE_SCRIPT_OPEN.length);
  if (close < 0) return null;
  return html.slice(open + MODULE_SCRIPT_OPEN.length, close);
}

/** The address the site gives the page's script: /editor-<hash>.js. */
export function editorScriptPath(html: string): string | null {
  const script = editorScript(html);
  if (script === null) return null;
  const hash = crypto.createHash('sha256').update(script).digest('hex').slice(0, SCRIPT_HASH_CHARS);
  return `/editor-${hash}.js`;
}

/**
 * The script with the times the build wrote into it left out: the examples' Home Assistant states say "since three days
 * ago" from the moment of the build (demo/kit.ts), so two builds of one commit never match byte for byte.
 */
export function withoutBuildTimes(script: string): string {
  return script.replace(BUILD_TIME, '<time>');
}

/** Before a deploy: each file or folder beside the page is named in the service's server code. */
export function checkServiceNamesFiles(dist: string, serviceRepository: string): StepResult {
  const serverCode = fs
    .readdirSync(path.join(serviceRepository, 'tools'))
    .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map(name => fs.readFileSync(path.join(serviceRepository, 'tools', name), 'utf8'))
    .join('\n');
  // a folder (showcase/) is served as one route; a file at the top by its own name
  const names = [...new Set(filesBesideThePage(dist).map(file => file.split(path.sep)[0]))];
  const unnamed = names.filter(name => !serverCode.includes(name));
  const lines = [`Beside the page: ${names.join(', ')}.`];
  if (unnamed.length === 0) return {status: 'pass', lines: [...lines, 'The service names each one.']};
  return {
    status: 'fail',
    lines: [
      ...lines,
      `The service's tools/*.ts never name ${unnamed.join(', ')}: the site would not serve them.`,
    ],
  };
}

/** After a deploy: the site serves this release's script (its build times aside) and every file beside the page, byte for byte. */
export async function checkSiteServes(dist: string): Promise<StepResult> {
  const lines: string[] = [];
  const problems: string[] = [];
  const page = await (await fetch(`${SITE}/`, {cache: 'no-store'})).text();
  const localScript = editorScript(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')) ?? '';
  const servedPath = /\/editor-[0-9a-f]{16}\.js/.exec(page)?.[0];
  if (!servedPath) {
    problems.push(`${SITE}/ names no editor script.`);
  } else {
    const servedScript = await (await fetch(`${SITE}${servedPath}`)).text();
    if (withoutBuildTimes(servedScript) === withoutBuildTimes(localScript)) {
      lines.push(`${SITE} serves this release's editor (${servedPath}; the times its build wrote in aside).`);
    } else {
      problems.push(
        `${SITE} serves ${servedPath}, which is not this release's editor: not deployed yet, or other code.`,
      );
    }
  }
  for (const file of filesBesideThePage(dist)) {
    const address = `${SITE}/${file.split(path.sep).join('/')}`;
    const answer = await fetch(address, {cache: 'no-store'});
    if (!answer.ok) {
      problems.push(`${address}: ${answer.status}`);
      continue;
    }
    const served = Buffer.from(await answer.arrayBuffer());
    const local = fs.readFileSync(path.join(dist, file));
    if (!served.equals(local)) problems.push(`${address} is not this release's file.`);
  }
  lines.push(`${filesBesideThePage(dist).length} files beside the page compared.`);
  for (const sitePage of SITE_PAGES) {
    const answer = await fetch(`${SITE}${sitePage}`, {cache: 'no-store'});
    if (!answer.ok) problems.push(`${SITE}${sitePage}: ${answer.status}`);
  }
  return {status: problems.length > 0 ? 'fail' : 'pass', lines: [...lines, ...problems]};
}
