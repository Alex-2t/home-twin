// After npm run build, run node tools/check-photo-restore.ts with Chrome installed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {connect, evaluate, startChrome, waitFor} from './headless-chrome.ts';

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-restore-'));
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

  const run = async (code: string): Promise<unknown> =>
    evaluate(
      browser,
      sessionId,
      `(async () => {
    const ed = window.editor.ed;
    const u = ed.underlay;
    const put = async (colour,x) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = colour;
      ctx.fillRect(0,0,80,40);
      await u.set(canvas.toDataURL(), {place: () => { u.a = [0.1,0]; u.b = [x,0]; }});
    };
    ${code}
  })()`,
    );
  const loaded = async (): Promise<void> =>
    waitFor(browser, sessionId, 'window.editor.ed.underlay.ready', loadTimeoutMs);
  for (const same of [false, true]) {
    await run(`
      ed.setPlan({id:'two', rooms:[],storey:{id:'ground',name:'Ground',level:0},storeys:[{id:'basement',name:'Basement',rooms:[],level:-1}]});
      await put('red',1);
      window.groundVersion = [structuredClone(ed.plan),u.snapshot()];
      u.b = [4,0];
      u.save();
      ed.showStorey('basement');
      await put('${same ? 'red' : 'blue'}',5);
      ed.commit();
      u.b = [9,0];
      u.save();
      ed.applyPlan(...window.groundVersion);
    `);
    await loaded();
    assert.deepEqual(
      await run('return [ed.plan.storey.id, u.b, u.snapshot().ph === window.groundVersion[1].ph]'),
      ['ground', [1, 0], true],
    );
    await run('ed.undo();');
    await loaded();
    assert.deepEqual(await run('return [ed.plan.storey.id, u.b]'), ['basement', [9, 0]]);
    await run('ed.redo();');
    await loaded();
    assert.deepEqual(await run('return [ed.plan.storey.id, u.b]'), ['ground', [1, 0]]);
    await run("u.b = [3,0]; u.save(); ed.showStorey('basement');");
    await loaded();
    assert.deepEqual(await run('return u.b'), [9, 0]);
    await run("ed.showStorey('ground');");
    await loaded();
    assert.deepEqual(await run('return u.b'), [3, 0]);
  }
  console.log('Cross-floor restore, undo, redo and next move, distinct and shared drawings: OK');
  assert.deepEqual(
    await run(`
    const file = async id => {
      const input = document.getElementById('file-json');
      const plan = {id, name:id, rooms:[], storey:{id:'ground',name:'Ground',level:0},
        storeys:[{id:'basement',name:'Basement',rooms:[],level:-1}]};
      const data = new DataTransfer();
      data.items.add(new File([JSON.stringify(plan)],id+'.json'));
      input.files = data.files;
      await input.onchange({target:input});
    };
    await file('house-a');
    await put('red',1);
    const original = u.src;
    ed.showStorey('basement');
    await put('blue',9);
    await file('house-b');
    const empty = !u.ready;
    await put('green',4);
    await file('house-a');
    const restored = u.src === original;
    const down = await ed.photoOf('basement');
    await file('house-b');
    const position = u.b;
    await u.clear();
    await file('house-a');
    return [empty, restored, down.place.b, position, u.src === original, u.b];
  `),
    [true, true, [9, 0], [4, 0], true, [1, 0]],
  );
  console.log('Same floor IDs across two homes, replacement, removal and reopen: OK');
  browser.close();
} finally {
  await chrome.stop();
  fs.rmSync(profile, {recursive: true, force: true});
}
