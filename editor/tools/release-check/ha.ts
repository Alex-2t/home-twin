// The release's zip in a fresh Home Assistant (Docker), as a user gets it: installed from the zip, added with its one
// button, the reference plans saved (every field of the format: editor/demo/plan-archive), the panel and the frontend
// served.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {run, runOrThrow, tail} from './process.ts';
import type {ReleaseContext, ReleaseZip, StepResult} from './types.ts';

const IMAGE = 'ghcr.io/home-assistant/home-assistant';
const USER = {name: 'Release check', username: 'dev', password: 'devdevdev', language: 'en'};
const START_TIMEOUT_MS = 6 * 60 * 1000;
const FLOW_TIMEOUT_MS = 2 * 60 * 1000;
const POLL_MS = 2000;
const WEBSOCKET_TIMEOUT_MS = 60 * 1000;
// the AI build's service, which the panel talks to through the integration: a test HA must never reach the real one
const NO_SERVICE = 'http://127.0.0.1:9';
const PLAN_ARCHIVE = 'editor/demo/plan-archive/v1';

interface HaSession {
  url: string;
  token: string;
}

/** One Home Assistant version (`2024.7.4`, `stable`) with the release installed and checked. */
export async function checkInHomeAssistant(
  context: ReleaseContext,
  zip: ReleaseZip,
  tag: string,
  port: number,
  options: {keep: boolean},
): Promise<StepResult> {
  const container = `ht-release-check-${tag.replace(/[^a-z0-9]+/gi, '-')}`;
  const folder = path.join(context.workFolder, container);
  const lines: string[] = [];
  const problems: string[] = [];
  startContainer(container, folder, `${IMAGE}:${tag}`, port, zip);
  try {
    const url = `http://localhost:${port}`;
    await waitFor(
      async () => (await fetch(`${url}/api/onboarding`)).ok,
      START_TIMEOUT_MS,
      'Home Assistant to start',
    );
    const version = run('docker', [
      'exec',
      container,
      'python3',
      '-c',
      'import homeassistant.const as c; print(c.__version__)',
    ]);
    lines.push(`Home Assistant ${version.output.trim()} on ${url}`);
    const session = await onboard(url);
    await addIntegration(session, 'home_twin');
    lines.push('Home Twin added from the zip.');

    const panels = (await websocket(session, [{type: 'get_panels'}]))[0] as Record<string, unknown>;
    if (!panels['home-twin']) problems.push('No "home-twin" panel after adding the integration.');
    problems.push(
      ...(await checkFrontendServed(session, zip, path.join(context.tree, 'custom_components/home_twin'))),
    );

    const plans = archivePlans(context.tree);
    for (const [name, plan] of plans) {
      const saved = await savePlan(session, plan);
      if (!isDeepStrictEqual(saved, plan))
        problems.push(`${name}: the plan read back is not the plan saved.`);
    }
    lines.push(`${plans.length} reference plans saved and read back (${PLAN_ARCHIVE}).`);
    problems.push(...homeTwinErrors(container));
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
    problems.push(...homeTwinErrors(container));
  } finally {
    if (options.keep) {
      lines.push(`Kept running: http://localhost:${port} (dev / devdevdev); docker rm -f ${container}`);
    } else {
      run('docker', ['rm', '-f', container]);
    }
  }
  return {status: problems.length > 0 ? 'fail' : 'pass', lines: [...lines, ...problems]};
}

function startContainer(
  container: string,
  folder: string,
  image: string,
  port: number,
  zip: ReleaseZip,
): void {
  // only this check's own container, by its own name
  run('docker', ['rm', '-f', container]);
  fs.rmSync(folder, {recursive: true, force: true});
  const integration = path.join(folder, 'config', 'custom_components', 'home_twin');
  fs.mkdirSync(integration, {recursive: true});
  fs.writeFileSync(
    path.join(folder, 'config', 'configuration.yaml'),
    'default_config:\nhomeassistant:\n  language: en\n',
  );
  runOrThrow('unzip', ['-q', zip.file, '-d', integration]);
  runOrThrow('docker', [
    'run',
    '--detach',
    '--name',
    container,
    '--publish',
    `${port}:8123`,
    '--env',
    'TZ=UTC',
    '--env',
    `HOME_TWIN_AI_SERVICE=${NO_SERVICE}`,
    '--volume',
    `${path.join(folder, 'config')}:/config`,
    image,
  ]);
}

async function waitFor(ready: () => Promise<boolean>, timeoutMs: number, what: string): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if (await ready()) return;
    } catch {
      // not up yet
    }
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`Waited ${timeoutMs / 1000} s for ${what}.`);
}

async function json(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.url}: ${response.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/** The owner's account made through onboarding, and a long-lived token for it. */
async function onboard(url: string): Promise<HaSession> {
  const client = `${url}/`;
  const user = (await json(
    await fetch(`${url}/api/onboarding/users`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({client_id: client, ...USER}),
    }),
  )) as {auth_code: string};
  const tokens = (await json(
    await fetch(`${url}/auth/token`, {
      method: 'POST',
      headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type: 'authorization_code', code: user.auth_code, client_id: client}),
    }),
  )) as {access_token: string};
  const headers = {authorization: `Bearer ${tokens.access_token}`, 'content-type': 'application/json'};
  const steps: Array<[string, object]> = [
    ['core_config', {}],
    ['analytics', {}],
    ['integration', {client_id: client, redirect_uri: `${client}?auth_callback=1`}],
  ];
  for (const [step, body] of steps) {
    await fetch(`${url}/api/onboarding/${step}`, {method: 'POST', headers, body: JSON.stringify(body)});
  }
  const shortSession = {url, token: tokens.access_token};
  const longLived = await websocket(shortSession, [
    {type: 'auth/long_lived_access_token', client_name: 'release-check', lifespan: 1},
  ]);
  return {url, token: String(longLived[0])};
}

/** An integration added through its config flow, as its "Add" button does (no form to fill). */
async function addIntegration(session: HaSession, domain: string): Promise<void> {
  const headers = {authorization: `Bearer ${session.token}`, 'content-type': 'application/json'};
  let flowId = '';
  await waitFor(
    async () => {
      const answer = await fetch(`${session.url}/api/config/config_entries/flow`, {
        method: 'POST',
        headers,
        body: JSON.stringify({handler: domain}),
      });
      const flow = (await answer.json()) as {flow_id?: string; type?: string};
      flowId = flow.flow_id ?? '';
      return flowId !== '' || flow.type === 'create_entry';
    },
    FLOW_TIMEOUT_MS,
    `the config flow of ${domain}`,
  );
  if (!flowId) return;
  const result = (await json(
    await fetch(`${session.url}/api/config/config_entries/flow/${flowId}`, {
      method: 'POST',
      headers,
      body: '{}',
    }),
  )) as {type?: string};
  if (result.type !== 'create_entry')
    throw new Error(`Adding ${domain} ended as ${JSON.stringify(result).slice(0, 300)}`);
}

/** Commands sent one after another over Home Assistant's WebSocket API; their results in order. */
function websocket(session: HaSession, commands: object[]): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${session.url.replace(/^http/, 'ws')}/api/websocket`);
    const results: unknown[] = [];
    let sent = 0;
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('Home Assistant did not answer over the WebSocket.'));
    }, WEBSOCKET_TIMEOUT_MS);
    const sendNext = (): void => {
      if (sent === commands.length) {
        clearTimeout(timer);
        socket.close();
        resolve(results);
        return;
      }
      sent += 1;
      socket.send(JSON.stringify({id: sent, ...commands[sent - 1]}));
    };
    socket.onmessage = event => {
      const message = JSON.parse(String(event.data)) as {
        type: string;
        success?: boolean;
        result?: unknown;
        error?: unknown;
      };
      if (message.type === 'auth_required') {
        socket.send(JSON.stringify({type: 'auth', access_token: session.token}));
      } else if (message.type === 'auth_ok') {
        sendNext();
      } else if (message.type === 'auth_invalid') {
        clearTimeout(timer);
        reject(new Error('Home Assistant refused the token.'));
      } else if (message.type === 'result') {
        if (!message.success) {
          clearTimeout(timer);
          socket.close();
          reject(
            new Error(
              `${JSON.stringify(commands[sent - 1]).slice(0, 120)}: ${JSON.stringify(message.error)}`,
            ),
          );
          return;
        }
        results.push(message.result);
        sendNext();
      }
    };
    socket.onerror = () => {
      clearTimeout(timer);
      reject(new Error('The WebSocket to Home Assistant failed.'));
    };
  });
}

/** The panel's files are served at the build's own address, each as build.json names it. */
async function checkFrontendServed(
  session: HaSession,
  zip: ReleaseZip,
  integration: string,
): Promise<string[]> {
  const problems: string[] = [];
  const buildInfo = JSON.parse(fs.readFileSync(path.join(integration, 'frontend', 'build.json'), 'utf8')) as {
    files: Record<string, string>;
  };
  for (const [name, expected] of Object.entries(buildInfo.files)) {
    const answer = await fetch(`${session.url}/home_twin_static/${zip.build}/${name}`);
    if (!answer.ok) {
      problems.push(`/home_twin_static/${zip.build}/${name}: ${answer.status}`);
      continue;
    }
    const served = crypto
      .createHash('sha256')
      .update(Buffer.from(await answer.arrayBuffer()))
      .digest('hex');
    if (served !== expected)
      problems.push(`/home_twin_static/${zip.build}/${name} is not the file of this build.`);
  }
  return problems;
}

function archivePlans(tree: string): Array<[string, unknown]> {
  const folder = path.join(tree, PLAN_ARCHIVE);
  return fs
    .readdirSync(folder)
    .filter(name => name.endsWith('.json'))
    .sort((a, b) => a.localeCompare(b))
    .map(name => [name, JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'))]);
}

/** Saves a plan as the editor does and reads it back as the card does. */
async function savePlan(session: HaSession, plan: unknown): Promise<unknown> {
  const results = await websocket(session, [
    {type: 'home_twin/plan/save', plan},
    {type: 'home_twin/plan/get'},
  ]);
  return (results[1] as {plan: unknown}).plan;
}

/** Errors Home Assistant logged about Home Twin. */
function homeTwinErrors(container: string): string[] {
  const logs = run('docker', ['logs', container]).output;
  const errors = logs
    .split('\n')
    .filter(line => /home_twin/.test(line) && /\b(ERROR|CRITICAL)\b|Traceback|Exception/.test(line));
  if (errors.length === 0) return [];
  return [`Home Assistant logged errors about Home Twin:\n${tail(errors.join('\n'), 10)}`];
}
