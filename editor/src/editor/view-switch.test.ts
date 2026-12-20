import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {LookEditor} from './editor-types.ts';
import {firstFrame, switchWithFeedback} from './view-switch.ts';

globalThis.requestAnimationFrame ??= callback => setTimeout(callback, 0);

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return {promise, resolve};
}

test('the dashboard waits for the island and a real draw, even after another animation frame', async () => {
  const textures = signal();
  const drawn = signal();
  const requested = signal();
  const ed = {
    plan: {},
    island: {ready: textures.promise},
    view: {
      nextFrame: () => {
        requested.resolve();
        return drawn.promise;
      },
    },
  } as unknown as LookEditor;
  let ready = false;
  const result = firstFrame(ed).then(() => {
    ready = true;
  });
  await new Promise(resolve => requestAnimationFrame(resolve));
  assert.equal(ready, false);
  textures.resolve();
  await requested.promise;
  assert.equal(ready, false);
  drawn.resolve();
  await result;
  assert.equal(ready, true);
});

test('a second click cannot start a second floor change, and a closed view cancels a pending one', async () => {
  const ed = {plan: {}, view: {nextFrame: async () => {}}} as unknown as LookEditor;
  const wait = {hidden: true, isConnected: true, querySelector: () => ({}), closest: () => null};
  const overlay = wait as unknown as HTMLElement;
  const visits: string[] = [];
  const open = (name: string) => switchWithFeedback(ed, overlay, name, () => visits.push(name));
  const pending = open('Upstairs');
  assert.equal(wait.hidden, false);
  await open('Downstairs');
  await pending;
  assert.deepEqual(visits, ['Upstairs']);
  assert.equal(wait.hidden, true);
  const canceled = open('Downstairs');
  wait.isConnected = false;
  await canceled;
  assert.deepEqual(visits, ['Upstairs']);
  assert.equal(wait.hidden, true);
});
