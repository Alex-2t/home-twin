// The release check's own logic, without Docker or the network: how it names the site's script, which files it expects the
// site to serve, and what it finds missing in the service's code.
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {checkServiceNamesFiles, editorScriptPath, filesBesideThePage, withoutBuildTimes} from './site.ts';

const madeFolders: string[] = [];
after(() => {
  for (const folder of madeFolders) fs.rmSync(folder, {recursive: true, force: true});
});

function makeFolder(files: Record<string, string>): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'release-check-'));
  madeFolders.push(folder);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), {recursive: true});
    fs.writeFileSync(path.join(folder, name), text);
  }
  return folder;
}

test('release check: the script is named as the site names it, by the sha256 of the inline module', () => {
  const script = 'console.log("editor");';
  const html = `<html><head><script type="module">${script}</script></head></html>`;
  const hash = crypto.createHash('sha256').update(script).digest('hex').slice(0, 16);
  assert.equal(editorScriptPath(html), `/editor-${hash}.js`);
  assert.equal(editorScriptPath('<html>no script</html>'), null);
});

test('release check: the files beside the page leave out the page, its bundle and source maps', () => {
  const dist = makeFolder({
    'index.html': '',
    'bundle.js': '',
    'bundle.js.map': '',
    'roof-skeleton.js': '',
    'showcase/examples.json': '',
    'showcase/loft-1a2b.webp': '',
  });
  assert.deepEqual(filesBesideThePage(dist), [
    'roof-skeleton.js',
    path.join('showcase', 'examples.json'),
    path.join('showcase', 'loft-1a2b.webp'),
  ]);
});

test("release check: a file beside the page that the service's code never names is found", () => {
  const dist = makeFolder({
    'index.html': '',
    'roof-skeleton.js': '',
    'stairs-worker.js': '',
    'showcase/a.json': '',
  });
  const service = makeFolder({
    'tools/build-server.ts': "const ROOF = 'roof-skeleton.js';\nconst SHOWCASE = '/showcase/';",
    'tools/build-server.test.ts': "'stairs-worker.js'",
  });
  const result = checkServiceNamesFiles(dist, service);
  assert.equal(result.status, 'fail');
  assert.match(result.lines.at(-1) ?? '', /never name stairs-worker\.js/);
});

test("release check: two builds of one commit match once the build's own times are left out", () => {
  const first = 'const HA={"camera.entrance":{last_changed:"2026-12-16T14:46:49.682Z"}};';
  const second = 'const HA={"camera.entrance":{last_changed:"2026-12-17T13:44:19.579Z"}};';
  const otherCode = 'const HA={"camera.porch":{last_changed:"2026-12-17T13:44:19.579Z"}};';
  assert.equal(withoutBuildTimes(first), withoutBuildTimes(second));
  assert.notEqual(withoutBuildTimes(first), withoutBuildTimes(otherCode));
});
