// Running the commands the release check is made of: git, npm, docker, uvx.
import {spawnSync} from 'node:child_process';
import type {CommandResult} from './types.ts';

// a test run of the whole editor writes a few megabytes of output
const OUTPUT_LIMIT_BYTES = 64 * 1024 * 1024;
const TAIL_LINES = 30;

/** Runs a command to its end; its output (stdout and stderr together) comes back, never thrown. */
export function run(
  command: string,
  args: string[],
  options: {cwd?: string; env?: NodeJS.ProcessEnv} = {},
): CommandResult {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: {...process.env, ...options.env},
    encoding: 'utf8',
    maxBuffer: OUTPUT_LIMIT_BYTES,
  });
  if (result.error) return {code: -1, output: result.error.message};
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return {code: result.status ?? -1, output};
}

/** Runs a command that has to succeed and gives back its output; a failure throws with the output's end. */
export function runOrThrow(
  command: string,
  args: string[],
  options: {cwd?: string; env?: NodeJS.ProcessEnv} = {},
): string {
  const result = run(command, args, options);
  if (result.code !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${tail(result.output)}`);
  }
  return result.output;
}

/** The last lines of a long output, where a failure says what failed. */
export function tail(output: string, lines = TAIL_LINES): string {
  return output.trimEnd().split('\n').slice(-lines).join('\n');
}
