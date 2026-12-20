// What is being released: the commit (HEAD, or the --ref given), unpacked on its own, so that what other work in the checkout has not committed
// plays no part; and what git says of it (the last release, whether it is pushed, what is left out).
import fs from 'node:fs';
import path from 'node:path';
import {run, runOrThrow} from './process.ts';
import type {StepResult} from './types.ts';

const MAIN_BRANCH = 'main';
const LISTED_COMMITS = 20;

/**
 * HEAD unpacked into `folder`, its editor's packages installed from its own lockfile (npm ci), as release.yml and the
 * site's build do. Not the checkout's node_modules by a link: esbuild would write the link's real path (/Users/…) into
 * the bundles' comments, and they would differ from the ones CI and the site build.
 */
export function unpackHead(repository: string, folder: string, ref: string): void {
  fs.rmSync(folder, {recursive: true, force: true});
  fs.mkdirSync(folder, {recursive: true});
  const archive = path.join(path.dirname(folder), `${path.basename(folder)}.tar`);
  runOrThrow('git', ['archive', '--output', archive, ref], {cwd: repository});
  runOrThrow('tar', ['-xf', archive, '-C', folder]);
  fs.rmSync(archive);
  // a repository of its own, with every file added: the English-only check lists the files git tracks
  runOrThrow('git', ['init', '--quiet'], {cwd: folder});
  runOrThrow('git', ['add', '--all'], {cwd: folder});
  const editorFolder = path.join(folder, 'editor');
  runOrThrow('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund'], {cwd: editorFolder});
}

/** What git says of the release: the commit, the release before it, what came since, and what is not in it. */
export function describeRelease(repository: string, version: string, ref: string): StepResult {
  const git = (...args: string[]): string => run('git', args, {cwd: repository}).output.trim();
  const lines: string[] = [];
  let status: StepResult['status'] = 'pass';
  const commit = git('rev-parse', '--short', `${ref}^{commit}`);
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const released = ref === 'HEAD';
  lines.push(released ? `HEAD ${commit} on ${branch}` : `${ref}: ${commit}`);
  if (released && branch !== MAIN_BRANCH) {
    status = 'warn';
    lines.push(`A release is made from ${MAIN_BRANCH}; this is ${branch}.`);
  }
  const tagExists =
    run('git', ['rev-parse', '--verify', '--quiet', `refs/tags/v${version}`], {cwd: repository}).code === 0;
  if (released && tagExists) {
    status = 'fail';
    lines.push(`v${version} is tagged already.`);
  }
  if (!released) return {status, lines};
  const lastTag = git('describe', '--tags', '--abbrev=0', '--match', 'v*');
  if (lastTag) {
    const commits = git('log', '--format=%h %s', `${lastTag}..HEAD`).split('\n').filter(Boolean);
    lines.push(`${commits.length} commits since ${lastTag}:`);
    for (const commit of commits.slice(0, LISTED_COMMITS)) lines.push(`  ${commit.slice(0, 110)}`);
    if (commits.length > LISTED_COMMITS) lines.push(`  … and ${commits.length - LISTED_COMMITS} more`);
  }
  // GitHub makes the release from its own main: what is not pushed is not in it
  run('git', ['fetch', '--quiet', 'origin', MAIN_BRANCH], {cwd: repository});
  const notPushed = git('rev-list', '--count', `origin/${MAIN_BRANCH}..HEAD`);
  if (notPushed !== '0') {
    status = status === 'fail' ? status : 'warn';
    lines.push(`${notPushed} commits are not pushed: GitHub releases what origin/${MAIN_BRANCH} has.`);
  }
  const uncommitted = git('status', '--porcelain', '--untracked-files=no').split('\n').filter(Boolean);
  if (uncommitted.length > 0) {
    lines.push(
      `${uncommitted.length} files have changes not committed: they are not in the release (checked: HEAD only).`,
    );
  }
  return {status, lines};
}
