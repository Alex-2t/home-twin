// What the pre-push hook asks before a release's tag goes out: did the release check, and the release review, pass for
// this very commit. Each leaves a stamp when it does, in the repository's own git folder (shared by its worktrees, never
// committed), so a tag pushed again for the same commit is not checked twice. The hook (.githooks/pre-push) reads the
// same paths.
import fs from 'node:fs';
import path from 'node:path';
import {runOrThrow} from './process.ts';

export type StampKind = 'check' | 'review';

const STAMP_FOLDER = 'home-twin-release';

/** `<git folder>/home-twin-release`: the stamps, and the release review's memory of commits. */
export function releaseFolder(repository: string): string {
  const gitFolder = runOrThrow('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: repository,
  }).trim();
  return path.join(gitFolder, STAMP_FOLDER);
}

/** `<git folder>/home-twin-release/<version>-<commit>.<kind>` */
export function stampFile(repository: string, version: string, sha: string, kind: StampKind): string {
  return path.join(releaseFolder(repository), `${version}-${sha}.${kind}`);
}

/** Leaves the stamp, with what passed in it for a reader; gives back its path. */
export function writeStamp(
  repository: string,
  version: string,
  sha: string,
  kind: StampKind,
  lines: string[],
): string {
  const file = stampFile(repository, version, sha, kind);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    [`${kind} of ${version} at ${sha}, ${new Date().toISOString()}`, ...lines, ''].join('\n'),
  );
  return file;
}

export function resolveSha(repository: string, ref: string): string {
  return runOrThrow('git', ['rev-parse', '--verify', `${ref}^{commit}`], {cwd: repository}).trim();
}
