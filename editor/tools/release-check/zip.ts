// The release's zip made as .github/workflows/release.yml makes it (the editor built with HOME_TWIN_VERSION, the version put
// into manifest.json, custom_components/home_twin zipped), then checked: what HACS will install is what was tested.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {runOrThrow} from './process.ts';
import type {ReleaseContext, ReleaseZip, StepResult} from './types.ts';

const INTEGRATION_FOLDER = 'custom_components/home_twin';
// what the panel and the card need beside the integration's Python
const FRONTEND_FILES = ['panel.js', 'card.js', 'card-app.js', 'roof-skeleton.js', 'build.json'];

/** Builds the editor of the release and zips the integration; the zip and its build id, with what was checked. */
export function buildReleaseZip(context: ReleaseContext): {zip: ReleaseZip | null; result: StepResult} {
  const lines: string[] = [];
  const editorFolder = path.join(context.tree, 'editor');
  runOrThrow('node', ['build.ts'], {cwd: editorFolder, env: {HOME_TWIN_VERSION: `v${context.version}`}});
  const integration = path.join(context.tree, INTEGRATION_FOLDER);
  const manifestFile = path.join(integration, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Record<string, unknown>;
  manifest.version = context.version;
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');

  const problems = checkFrontend(integration, context.version);
  const zipFile = path.join(context.workFolder, 'home_twin.zip');
  fs.rmSync(zipFile, {force: true});
  runOrThrow('zip', ['-qr', zipFile, '.', '-x', '__pycache__/*', '*.pyc'], {cwd: integration});
  const sizeMegabytes = (fs.statSync(zipFile).size / 1024 / 1024).toFixed(1);
  const buildInfo = JSON.parse(fs.readFileSync(path.join(integration, 'frontend', 'build.json'), 'utf8')) as {
    build: string;
  };
  lines.push(`${zipFile}: ${sizeMegabytes} MB, manifest ${context.version}, build ${buildInfo.build}`);
  lines.push(...problems);
  return {
    zip: {file: zipFile, build: buildInfo.build},
    result: {status: problems.length > 0 ? 'fail' : 'pass', lines},
  };
}

/** What is wrong with the built frontend: a file missing, a file not as build.json says, the release not stamped. */
function checkFrontend(integration: string, version: string): string[] {
  const problems: string[] = [];
  const frontend = path.join(integration, 'frontend');
  for (const name of FRONTEND_FILES) {
    if (!fs.existsSync(path.join(frontend, name))) problems.push(`frontend/${name} is missing.`);
  }
  if (problems.length > 0) return problems;
  const buildInfo = JSON.parse(fs.readFileSync(path.join(frontend, 'build.json'), 'utf8')) as {
    files: Record<string, string>;
  };
  for (const [name, expected] of Object.entries(buildInfo.files)) {
    const actual = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(frontend, name)))
      .digest('hex');
    if (actual !== expected) problems.push(`frontend/${name} is not the file build.json names.`);
  }
  // the editor knows its release (src/gen/release.gen.js), so an older one can tell of a newer
  const panel = fs.readFileSync(path.join(frontend, 'panel.js'), 'utf8');
  const stamped = panel.includes(`"${version}"`) || panel.includes(`'${version}'`);
  if (!stamped) problems.push(`panel.js does not carry the release ${version} (HOME_TWIN_VERSION).`);
  return problems;
}
