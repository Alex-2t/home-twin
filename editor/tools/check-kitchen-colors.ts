// After npm run build, run node tools/check-kitchen-colors.ts with Chrome installed.
// A wide material row used to push the last kitchen colours out of the panel on phones.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {connect, evaluate, startChrome, waitFor} from './headless-chrome.ts';

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kitchen-colors-'));
const height = 844;
const loadTimeoutMs = 30000;
const chrome = await startChrome(profile, 1440, height);
try {
  const browser = await connect(chrome.socketUrl);
  const {targetId} = await browser.call('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await browser.call('Target.attachToTarget', {targetId, flatten: true});
  assert.ok(typeof sessionId === 'string');
  await browser.call('Network.enable', {}, sessionId);
  await browser.call('Network.setBlockedURLs', {urls: ['http://*', 'https://*']}, sessionId);
  const url = pathToFileURL('dist/index.html').href + '?lang=en#/example/altbau/furniture';
  await browser.call('Page.navigate', {url}, sessionId);
  await waitFor(
    browser,
    sessionId,
    "document.querySelector('#side .foot .row') && !document.querySelector('#loading')?.offsetWidth",
    loadTimeoutMs,
  );
  // Placed follows the plan's furniture order. Pick the base cabinet under the fruit bowl.
  await evaluate(
    browser,
    sessionId,
    `(() => {
    const plan = JSON.parse(localStorage['home-twin-editor:plan']);
    const index = plan.furniture.findIndex(item => item.id === 'k4');
    document.querySelectorAll('#side .foot .row')[index].click();
    if (!document.querySelector('#side').classList.contains('closed')) document.querySelector('#side-head').click();
  })()`,
  );
  await waitFor(browser, sessionId, "document.querySelector('#ctx .sw[title=Olive]')", loadTimeoutMs);
  for (const width of [320, 360, 390, 1440]) {
    await browser.call(
      'Emulation.setDeviceMetricsOverride',
      {width, height, deviceScaleFactor: 1, mobile: false},
      sessionId,
    );
    const hidden: string[] = await evaluate<string[]>(
      browser,
      sessionId,
      `(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const panel = document.querySelector('#ctx');
      const bounds = panel.getBoundingClientRect();
      const row = panel.querySelector('.sw[title=Olive]').parentElement;
      return ['Olive', 'Terracotta', 'Custom color'].filter(title => {
        const button = [...row.querySelectorAll('.sw')].find(element => element.title === title);
        if (!button) return true;
        const box = button.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return box.left < bounds.left || box.right > bounds.right || !button.contains(hit);
      });
    })()`,
    );
    console.log(width, 'hidden swatches', hidden);
    assert.deepEqual(
      hidden,
      [],
      'All kitchen colours should be visible and reachable without scrolling at ' + width,
    );
  }
  browser.close();
} finally {
  await chrome.stop();
  fs.rmSync(profile, {recursive: true, force: true});
}
