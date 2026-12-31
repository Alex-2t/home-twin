// After npm run build, run node tools/check-file-warning.ts with Chrome installed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {connect, evaluate, startChrome, waitFor} from './headless-chrome.ts';

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'file-warning-'));
const chrome = await startChrome(profile, 1440, 900);
try {
  const browser = await connect(chrome.socketUrl);
  const {targetId} = await browser.call('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await browser.call('Target.attachToTarget', {targetId, flatten: true});
  assert.ok(typeof sessionId === 'string');
  await browser.call('Network.enable', {}, sessionId);
  await browser.call('Network.setBlockedURLs', {urls: ['http://*', 'https://*']}, sessionId);
  const url = pathToFileURL('dist/index.html').href + '?lang=en#/example/altbau/plan';
  await browser.call('Page.navigate', {url}, sessionId);
  const loadTimeoutMs = 30000;
  await waitFor(browser, sessionId, 'document.body.dataset.ready === "true"', loadTimeoutMs);

  // Await the real input handler so even two consecutive rejections have finished before checking the bar.
  const open = async (plan: object): Promise<string> =>
    evaluate(
      browser,
      sessionId,
      `(async () => {
      const input = document.getElementById('file-json');
      const transfer = new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(JSON.stringify(plan))}], 'plan.json'));
      input.files = transfer.files;
      await input.onchange({target: input});
      const banner = document.getElementById('banner');
      return banner.hidden ? '' : banner.textContent;
    })()`,
    );
  const home = {id: 'house', name: 'First home', rooms: []};
  const warning = /Check the floor IDs/;
  for (const id of ['house', 'other']) {
    await open(home);
    assert.match(await open({...home, storey: {id: 'bad id'}}), warning);
    assert.match(await open({...home, storeys: [{id: 'main', rooms: []}]}), warning);
    assert.doesNotMatch(await open({...home, id, name: 'Next plan'}), warning);
    assert.equal(
      await evaluate(browser, sessionId, "document.getElementById('plan-name').textContent"),
      'Next plan',
    );
  }
  // An unrelated notice may replace the file error before the next plan opens.
  assert.match(await open({...home, storey: {id: 'bad id'}}), warning);
  await evaluate(browser, sessionId, "window.editor.ed.banner('Connection warning')");
  assert.equal(await open(home), 'Connection warning');
  console.log('Repeated rejections, same and different homes, unrelated notice: OK');
  browser.close();
} finally {
  await chrome.stop();
  fs.rmSync(profile, {recursive: true, force: true});
}
