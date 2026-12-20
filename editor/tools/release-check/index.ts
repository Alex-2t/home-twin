// The release check: one command before a release is tagged, everything that can be checked without judgement, on the
// commit being released (HEAD, unpacked on its own), not on the working tree.
//   node tools/release-check/index.ts 0.8.0          (npm run release-check -- 0.8.0)
//     1. what is released: the commits since the last tag, whether they are pushed, what is left out;
//     2. the sync check with the release's notes (editor/tools/sync-check);
//     3. the zip made as release.yml makes it (npm ci, the build), and checked;
//     4. the editor's npm run check, the integration's ruff;
//     5. the zip in a fresh Home Assistant of each version (Docker): installed, added, the reference plans saved, the
//        frontend served;
//     6. the site's server names every file the editor's page fetches beside itself (with the service's repository).
//   --ha 2024.7.4,stable   the Home Assistant versions (the oldest supported and the newest by default); --no-ha: none
//   --keep-ha              leave them running to look at
//   --service <folder>     the AI build service's repository (or HOME_TWIN_SERVICE_REPO), for step 6
//   --ref v0.8.0           check that commit instead of HEAD (after a deploy, HEAD may have moved on)
//   --site                 after a deploy: twin.sync.md serves this release's editor and files (HOME_TWIN_SITE for another)
// What needs judgement (is the manual right, are the notes fair) is the release review's, not this check's.
import os from 'node:os';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {runChecks} from '../sync-check/index.ts';
import {checkInHomeAssistant} from './ha.ts';
import {run, tail} from './process.ts';
import {buildSiteEditor, checkServiceNamesFiles, checkSiteServes, SITE} from './site.ts';
import {resolveSha, writeStamp} from './stamp.ts';
import {describeRelease, unpackHead} from './tree.ts';
import type {ReleaseContext, ReleaseZip, StepResult} from './types.ts';
import {buildReleaseZip} from './zip.ts';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DEFAULT_HA_VERSIONS = '2024.7.4,stable';
const FIRST_HA_PORT = 8391;
const STATUS_MARK: Record<StepResult['status'], string> = {
  pass: 'ok  ',
  fail: 'FAIL',
  warn: 'warn',
  skip: 'skip',
};

interface Options {
  version: string;
  haVersions: string[];
  keepHa: boolean;
  service: string | null;
  site: boolean;
  ref: string;
}

function readOptions(): Options {
  const {values, positionals} = parseArgs({
    allowPositionals: true,
    options: {
      ha: {type: 'string', default: DEFAULT_HA_VERSIONS},
      'no-ha': {type: 'boolean', default: false},
      'keep-ha': {type: 'boolean', default: false},
      service: {type: 'string'},
      site: {type: 'boolean', default: false},
      ref: {type: 'string', default: 'HEAD'},
    },
  });
  const version = (positionals[0] ?? '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Name the version being released: node tools/release-check/index.ts 0.8.0');
  }
  const haVersions = values['no-ha'] ? [] : values.ha.split(',').filter(Boolean);
  const service = values.service ?? process.env.HOME_TWIN_SERVICE_REPO ?? null;
  return {version, haVersions, keepHa: values['keep-ha'], service, site: values.site, ref: values.ref};
}

/** A step's result printed as it comes: the HA steps take minutes. */
function report(name: string, result: StepResult): void {
  console.log(`\n[${STATUS_MARK[result.status]}] ${name}`);
  for (const line of result.lines) console.log(`       ${line.split('\n').join('\n       ')}`);
}

async function step(
  results: Array<[string, StepResult]>,
  name: string,
  work: () => StepResult | Promise<StepResult>,
) {
  let result: StepResult;
  try {
    result = await work();
  } catch (error) {
    result = {status: 'fail', lines: [error instanceof Error ? error.message : String(error)]};
  }
  results.push([name, result]);
  report(name, result);
}

function syncStep(context: ReleaseContext): StepResult {
  const findings = runChecks({root: context.tree, release: context.version});
  if (findings.length === 0)
    return {status: 'pass', lines: ['The manual, the README and the notes are in step.']};
  const lines = findings.map(
    finding => `${finding.file}${finding.line ? `:${finding.line}` : ''}  ${finding.text}`,
  );
  return {status: 'fail', lines};
}

function commandStep(command: string, args: string[], cwd: string, passed: string): StepResult {
  const result = run(command, args, {cwd});
  if (result.code === 0) return {status: 'pass', lines: [passed]};
  return {status: 'fail', lines: [tail(result.output)]};
}

async function main(): Promise<void> {
  const options = readOptions();
  const workFolder = path.join(os.tmpdir(), `home-twin-release-${options.version}`);
  const context: ReleaseContext = {
    version: options.version,
    repository: REPOSITORY_ROOT,
    tree: path.join(workFolder, 'tree'),
    workFolder,
  };
  const results: Array<[string, StepResult]> = [];
  // the commit as it is now: a branch may move while the check runs, the stamp is for what was checked
  const sha = resolveSha(context.repository, options.ref);
  console.log(`Release check of ${options.version} at ${sha.slice(0, 7)}: ${workFolder}`);

  await step(results, 'What is released', () =>
    describeRelease(context.repository, context.version, options.ref),
  );
  await step(results, 'The commit unpacked', () => {
    unpackHead(context.repository, context.tree, sha);
    return {status: 'pass', lines: [context.tree]};
  });
  await step(results, 'Sync check with the release notes', () => syncStep(context));
  // the build comes first, as in release.yml: it writes src/gen/, which the types and the tests read
  let zip: ReleaseZip | null = null;
  await step(results, 'The release zip', () => {
    const built = buildReleaseZip(context);
    zip = built.zip;
    return built.result;
  });
  const editorFolder = path.join(context.tree, 'editor');
  await step(results, 'Editor: npm run check', () =>
    commandStep('npm', ['run', 'check'], editorFolder, 'Format, tsc, tests, English only: all pass.'),
  );
  const hasUv = run('uvx', ['--version']).code === 0;
  await step(results, 'Integration: ruff', () =>
    hasUv
      ? commandStep('uvx', ['ruff', 'check', '.'], context.tree, 'ruff: no findings.')
      : {status: 'skip', lines: ['uvx is not installed.']},
  );

  for (const [index, tag] of options.haVersions.entries()) {
    await step(results, `Home Assistant ${tag}`, () => {
      if (!zip) return {status: 'skip', lines: ['No zip to install.']};
      return checkInHomeAssistant(context, zip, tag, FIRST_HA_PORT + index, {keep: options.keepHa});
    });
  }

  // last: the site's build writes the integration's frontend again, without the release's stamp
  const siteSteps = options.service !== null || options.site;
  const dist = siteSteps ? buildSiteEditor(context) : '';
  await step(results, "The site's server names the page's files", () =>
    options.service
      ? checkServiceNamesFiles(dist, path.resolve(options.service))
      : {status: 'skip', lines: ['No service repository given (--service or HOME_TWIN_SERVICE_REPO).']},
  );
  if (options.site) await step(results, `${SITE} after the deploy`, () => checkSiteServes(dist));

  console.log('\nRelease check:');
  for (const [name, result] of results) console.log(`  [${STATUS_MARK[result.status]}] ${name}`);
  const failed = results.filter(([, result]) => result.status === 'fail').length;
  console.log(failed === 0 ? `Ready to release ${options.version}.` : `${failed} failed: not ready.`);
  if (failed > 0) process.exitCode = 1;
  // a check without Home Assistant is not the whole check: only the whole one lets the tag's push through
  if (failed === 0 && options.haVersions.length > 0) {
    const lines = results.map(([name, result]) => `${result.status} ${name}`);
    const stamp = writeStamp(context.repository, options.version, sha, 'check', lines);
    console.log(
      `The push of the tag v${options.version} at ${sha.slice(0, 7)} will not run it again: ${stamp}`,
    );
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
