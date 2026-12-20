// One question to Claude Code, asked as `claude -p` on the maintainer's own Claude subscription: never an API key, and
// never in CI (the review runs where Claude Code is signed in). Claude may only read: Read, Grep and Glob, nothing else.
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {ClaudeRun} from './types.ts';

const CLAUDE = 'claude';
const READ_ONLY_TOOLS = 'Read,Grep,Glob';
const CALL_TIMEOUT_MS = 25 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;
// the subscription's login, as `claude auth status` names it; an API key or a cloud provider is refused
const SUBSCRIPTION_LOGIN = 'claude.ai';
export const INSTRUCTIONS_FILE = path.join(import.meta.dirname, 'instructions.md');

/**
 * The environment without what would take Claude Code off the subscription: an API key or token, a proxy's address, and
 * the variables a host sets when it runs Claude Code inside itself (bb, an editor), whose login the child cannot use.
 */
export function subscriptionEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(environment)) {
    const hostVariable =
      name === 'CLAUDECODE' ||
      name.startsWith('CLAUDE_CODE_') ||
      name === 'CLAUDE_AGENT_SDK_VERSION' ||
      name === 'CLAUDE_PID' ||
      name === 'CLAUDE_EFFORT';
    if (name.startsWith('ANTHROPIC_') || hostVariable) continue;
    kept[name] = value;
  }
  return kept;
}

/** How Claude Code is signed in, as `claude auth status` tells it without the host's variables. */
interface Login {
  loggedIn?: unknown;
  authMethod?: unknown;
  subscriptionType?: unknown;
}

/** The subscription the review runs on ("max", "pro"), or why it cannot run here. */
export function checkSubscription(): {plan: string} | {problem: string} {
  const status = spawnSync(CLAUDE, ['auth', 'status'], {
    env: subscriptionEnvironment(process.env),
    encoding: 'utf8',
  });
  if (status.error) return {problem: 'Claude Code is not installed (the claude command).'};
  let login: Login;
  try {
    login = JSON.parse(status.stdout) as Login;
  } catch {
    return {problem: `claude auth status said: ${`${status.stdout}${status.stderr}`.slice(0, 200)}`};
  }
  if (login.loggedIn !== true) {
    return {problem: 'Claude Code is not signed in: run claude, then /login with your subscription.'};
  }
  if (login.authMethod !== SUBSCRIPTION_LOGIN) {
    const method = String(login.authMethod);
    return {
      problem: `Claude Code is signed in with ${method}: the review runs only on a Claude subscription.`,
    };
  }
  const plan = typeof login.subscriptionType === 'string' ? login.subscriptionType : 'subscription';
  return {plan};
}

export interface Question<Answer> {
  prompt: string;
  schema: object;
  /** The release's files: Claude's working directory. */
  tree: string;
  /** The diffs and messages, outside the tree. */
  inputs: string;
  model: string;
  effort: string;
  read: (value: unknown) => Answer | null;
}

/** Asks one question with `claude -p` and takes back the answer the schema shapes. */
export function askClaude<Answer>(question: Question<Answer>): Promise<ClaudeRun<Answer>> {
  const args = [
    '--print',
    '--model',
    question.model,
    '--effort',
    question.effort,
    '--tools',
    READ_ONLY_TOOLS,
    '--allowedTools',
    READ_ONLY_TOOLS,
    '--add-dir',
    question.inputs,
    '--append-system-prompt',
    fs.readFileSync(INSTRUCTIONS_FILE, 'utf8'),
    '--json-schema',
    JSON.stringify(question.schema),
    '--output-format',
    'json',
    // nothing of the maintainer's own setup: no MCP servers, plugins, hooks or skills, no saved session
    '--strict-mcp-config',
    '--setting-sources',
    'project',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--no-chrome',
  ];
  const started = Date.now();
  return new Promise(resolve => {
    const child = spawn(CLAUDE, args, {
      cwd: question.tree,
      env: subscriptionEnvironment(process.env),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    let errors = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), CALL_TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      errors += chunk.toString();
    });
    child.on('close', code => {
      clearTimeout(timer);
      const minutes = (Date.now() - started) / MS_PER_MINUTE;
      const parsed = readClaudeOutput(output, question.read);
      if (parsed.answer === null && parsed.error === null) {
        parsed.error = `claude ended with ${code}: ${(errors || output).trim().slice(0, 300)}`;
      }
      resolve({...parsed, minutes});
    });
    // the prompt goes in on stdin: a long one would not fit the command line
    child.stdin.end(question.prompt);
  });
}

/** What `claude -p --output-format json` printed: the structured answer, or the reason there is none. */
export function readClaudeOutput<Answer>(
  output: string,
  read: (value: unknown) => Answer | null,
): Omit<ClaudeRun<Answer>, 'minutes'> {
  let result: unknown;
  try {
    result = JSON.parse(output);
  } catch {
    return {answer: null, error: null, limitReached: false, tokens: 0};
  }
  const record = result as {
    is_error?: unknown;
    result?: unknown;
    api_error?: unknown;
    structured_output?: unknown;
    usage?: Record<string, unknown>;
  };
  const tokens = countTokens(record.usage ?? {});
  const said = typeof record.result === 'string' ? record.result : '';
  if (record.api_error === 'usage_limit_reached') {
    return {answer: null, error: said || 'The subscription limit is reached.', limitReached: true, tokens};
  }
  if (record.is_error === true) {
    return {answer: null, error: said || String(record.api_error), limitReached: false, tokens};
  }
  const answer = read(record.structured_output);
  if (answer === null) {
    return {
      answer: null,
      error: `The answer is not in the shape asked for: ${said.slice(0, 300)}`,
      limitReached: false,
      tokens,
    };
  }
  return {answer, error: null, limitReached: false, tokens};
}

function countTokens(usage: Record<string, unknown>): number {
  const names = ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'];
  let total = 0;
  for (const name of names) {
    const value = usage[name];
    if (typeof value === 'number') total += value;
  }
  return total;
}
