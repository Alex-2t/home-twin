// What the review reads from git: the commits of the release, each with its message and its diff written to a file
// Claude may read, and the release's files, unpacked on their own or the checkout as it is.
import fs from 'node:fs';
import path from 'node:path';
import {runOrThrow} from '../release-check/process.ts';
import type {CommitInfo} from './types.ts';

const SHORT_SHA_LENGTH = 7;
const SUBJECT_LENGTH = 110;

// Files no user and no assistant meets: a commit that changes only these is the maintainers' tooling, not reviewed.
const TOOLING_FILES: RegExp[] = [
  /^editor\/tools\//,
  /^\.githooks\//,
  /^\.github\//,
  /^CLAUDE\.md$/,
  /^AGENTS\.md$/,
  /^CONTRIBUTING\.md$/,
  /^docs\/code-style\.md$/,
  /^docs\/manual\/coverage\.json$/,
  /^integration\/README\.md$/,
  /^editor\/README\.md$/,
  /\.test\.ts$/,
];

// Files a user meets, where some lines are still only the maintainers': a script of the editor's package (its value is
// a command, where a dependency's is a version) and the sync check's marker in the README.
const TOOLING_LINES: Record<string, RegExp> = {
  'editor/package.json': /^\s+"[^"]+": "(node|npm|prettier|tsc) /,
  'README.md': /^<!-- sync-check: /,
};

/** The release before `ref`: the last v* tag before it (a tagged `ref` is that release, not the one before). */
export function previousTag(repository: string, ref: string): string {
  return runOrThrow('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*', `${ref}^`], {
    cwd: repository,
  }).trim();
}

export function resolveCommit(repository: string, ref: string): string {
  return runOrThrow('git', ['rev-parse', '--verify', `${ref}^{commit}`], {cwd: repository}).trim();
}

/** The commits after `from` up to `ref`, oldest first, merges left out; each one's diff written into `inputs`. */
export function releaseCommits(repository: string, from: string, ref: string, inputs: string): CommitInfo[] {
  fs.mkdirSync(inputs, {recursive: true});
  const list = runOrThrow('git', ['rev-list', '--reverse', '--no-merges', `${from}..${ref}`], {
    cwd: repository,
  });
  const shas = list.split('\n').filter(Boolean);
  return shas.map(sha => {
    const message = runOrThrow('git', ['show', '-s', '--format=%B', sha], {cwd: repository}).trim();
    const names = runOrThrow('git', ['show', '--name-only', '--format=', sha], {cwd: repository});
    const short = sha.slice(0, SHORT_SHA_LENGTH);
    const diffFile = path.join(inputs, `${short}.diff`);
    const diff = runOrThrow('git', ['show', '--format=', '--patch', sha], {cwd: repository});
    fs.writeFileSync(diffFile, diff);
    const files = names.split('\n').filter(Boolean);
    return {
      sha,
      short,
      subject: firstSentence(message),
      message,
      files,
      diffFile,
      toolingOnly: isToolingOnly(files, diff),
    };
  });
}

/** Whether a commit changes only what no user and no assistant meets, by its files and, for some, its lines. */
export function isToolingOnly(files: string[], diff: string): boolean {
  return files.every(
    file => TOOLING_FILES.some(pattern => pattern.test(file)) || onlyToolingLines(file, diff),
  );
}

function onlyToolingLines(file: string, diff: string): boolean {
  const pattern = TOOLING_LINES[file];
  if (!pattern) return false;
  const section = diff.split(/^diff --git /m).find(part => part.startsWith(`a/${file} `)) ?? '';
  const changed = section
    .split('\n')
    .filter(line => /^[+-]/.test(line) && !/^(\+\+\+|---) /.test(line))
    .map(line => line.slice(1));
  return changed.length > 0 && changed.every(line => pattern.test(line));
}

/** The messages of all the commits in one file, for the question on the notes. */
export function writeMessages(commits: CommitInfo[], inputs: string): string {
  const file = path.join(inputs, 'messages.md');
  const text = commits.map(commit => `## ${commit.short}\n\n${commit.message}\n`).join('\n');
  fs.writeFileSync(file, text);
  return file;
}

/** The release's files unpacked into `folder`, so that what the checkout has not committed plays no part. */
export function unpackRelease(repository: string, ref: string, folder: string): void {
  fs.rmSync(folder, {recursive: true, force: true});
  fs.mkdirSync(folder, {recursive: true});
  const archive = `${folder}.tar`;
  runOrThrow('git', ['archive', '--output', archive, ref], {cwd: repository});
  runOrThrow('tar', ['-xf', archive, '-C', folder]);
  fs.rmSync(archive);
}

function firstSentence(message: string): string {
  const firstLine = message.split('\n')[0];
  const sentenceEnd = firstLine.search(/[.!?](\s|$)/);
  const sentence = sentenceEnd > 0 ? firstLine.slice(0, sentenceEnd + 1) : firstLine;
  if (sentence.length <= SUBJECT_LENGTH) return sentence;
  return `${sentence.slice(0, SUBJECT_LENGTH - 1)}…`;
}
