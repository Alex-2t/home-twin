// After npm run build, run node tools/check-kitchen-colors.ts with Chrome installed.
// A wide material row used to push the last kitchen colours out of the panel on phones.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {connect, evaluate, pause, startChrome, waitFor} from './headless-chrome.ts';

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
  const viewport = async (width: number, height: number): Promise<void> => {
    await browser.call(
      'Emulation.setDeviceMetricsOverride',
      {width, height, deviceScaleFactor: 1, mobile: false},
      sessionId,
    );
    await evaluate(
      browser,
      sessionId,
      'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))',
    );
  };
  for (const width of [1440, 641, 640, 390, 360, 320]) {
    await viewport(width, height);
    for (const open of [false, true]) {
      const problems: string[] = await evaluate<string[]>(
        browser,
        sessionId,
        `(async () => {
        const panel = document.querySelector('#ctx');
        const catalog = document.querySelector('#side');
        if (catalog.classList.contains('closed') === ${open}) document.querySelector('#side-head').click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        // Software rendering may show a one-time picture warning after the first draw.
        document.querySelector('#banner.pop button.primary')?.click();
        await new Promise(resolve => setTimeout(resolve, 180));
        const problems = [];
        const bounds = panel.getBoundingClientRect();
        const side = catalog.getBoundingClientRect();
        if (side.right > bounds.left && side.bottom > bounds.top) problems.push('Catalog overlap');
        if (panel.scrollWidth > panel.clientWidth) problems.push('horizontal scroll');
        const rows = [...panel.querySelectorAll('.prop-v')].filter(row => row.querySelector('.sw'));
        const counts = rows.map(row => row.querySelectorAll('.sw').length);
        if (counts.join() !== '10,23,6,19') problems.push('missing choices: ' + counts);
        const colors = [...rows[0].querySelectorAll('.sw')].map(s => s.title);
        if (colors.slice(-4).join() !== 'Navy,Olive,Terracotta,Custom color') problems.push('colour order');
        const start = rows[0].firstElementChild.getBoundingClientRect().x;
        for (const row of rows) {
          const capacity = Math.floor(row.getBoundingClientRect().width / 26);
          if ((innerWidth === 1440 && capacity !== 14) || (innerWidth === 320 && capacity !== 10))
            problems.push('unexpected column count: ' + capacity);
          const top = row.firstElementChild.getBoundingClientRect().y;
          for (const [i, button] of [...row.querySelectorAll('.sw')].entries()) {
            const r = button.getBoundingClientRect();
            const name = button.title || button.ariaLabel;
            if (r.width !== 18 || r.height !== 18 || r.x !== start + i % capacity * 26 ||
                r.y !== top + Math.floor(i / capacity) * 26) problems.push('misaligned ' + name);
            for (const dx of [-12, 0, 12]) {
              if (!button.contains(document.elementFromPoint(r.x + 9 + dx, r.y + 9)))
                problems.push('unreachable ' + name);
            }
          }
        }
        const buttons = [...panel.querySelectorAll('.mats small button')];
        if (buttons.map(b => b.ariaLabel).join() !== 'Material Auto,Worktop material Auto') problems.push('Auto names');
        for (const auto of buttons) {
          const text = document.createRange();
          text.selectNodeContents(auto.previousSibling);
          const gap = auto.getBoundingClientRect().left - text.getBoundingClientRect().right;
          if (Math.round(gap) !== 6) problems.push('Auto gap: ' + gap);
        }
        return problems;
      })()`,
      );
      console.log(width, open ? 'Catalog open' : 'Catalog closed', problems);
      assert.deepEqual(problems, []);
    }
  }
  // HT-6-UI-02: pan with a wall warning after narrowing the plan. The warning used to take the
  // last seven worktop swatches' clicks. Use real pointer events so the warning cannot be bypassed.
  const mouse = async (type: string, x: number, y: number, buttons: number): Promise<void> => {
    await browser.call(
      'Input.dispatchMouseEvent',
      {type, x, y, buttons, button: 'left', clickCount: 1},
      sessionId,
    );
  };
  const click = async (x: number, y: number): Promise<void> => {
    await mouse('mouseMoved', x, y, 0);
    await mouse('mousePressed', x, y, 1);
    await mouse('mouseReleased', x, y, 0);
  };
  await viewport(1440, 900);
  const card = await evaluate<[number, number]>(
    browser,
    sessionId,
    `(() => {
      const search = document.querySelector('#side input[type=search]');
      search.value = 'Corner cabinet';
      search.dispatchEvent(new Event('input', {bubbles: true}));
      const box = document.querySelector('#side .item[data-id=kitchenCorner]').getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    })()`,
  );
  await click(...card);
  await click(968, 550);
  const warning = "document.querySelector('#pill:not([hidden])')?.textContent.includes('wall')";
  await waitFor(browser, sessionId, warning, loadTimeoutMs);
  await viewport(641, height);
  const space = {key: ' ', code: 'Space', windowsVirtualKeyCode: 32};
  await browser.call('Input.dispatchKeyEvent', {...space, type: 'keyDown'}, sessionId);
  await mouse('mousePressed', 185, 500, 1);
  await mouse('mouseMoved', 185, 640, 1);
  await mouse('mouseMoved', 185, 780, 1);
  await mouse('mouseReleased', 185, 780, 0);
  await browser.call('Input.dispatchKeyEvent', {...space, type: 'keyUp'}, sessionId);
  await pause(500);
  assert.ok(await evaluate<boolean>(browser, sessionId, warning));
  const oak = '#ctx .mats:last-child [aria-label="White oak"]';
  const point = await evaluate<[number, number]>(
    browser,
    sessionId,
    `(() => {
      const box = document.querySelector('${oak}').getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    })()`,
  );
  await click(...point);
  assert.equal(
    await evaluate(browser, sessionId, `document.querySelector('${oak}').ariaPressed`),
    'true',
    'White oak under wall warning',
  );
  console.log('641 Catalog open, wall warning, White oak selected');
  browser.close();
} finally {
  await chrome.stop();
  fs.rmSync(profile, {recursive: true, force: true});
}
