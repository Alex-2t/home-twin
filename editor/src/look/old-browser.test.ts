import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {kindName, roomKind} from '../core/overview.ts';
import {isWaterValve} from '../core/devices.ts';
import {floorGuess} from '../core/surfaces.ts';
import {browserTooOld} from './old-browser.ts';
import type {Room} from '../core/types.ts';

const SRC = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const asIs = (text: string): string => text;

// every script of the panel, the card and the editor: the tests are left out, they run in Node only
function scripts(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...scripts(file));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) files.push(file);
  }
  return files;
}

test('no regex looks behind: a Safari before 16.4 cannot read the script, and the panel stays blank', () => {
  const lookbehind = /\(\?<[!=]/;
  const found: string[] = [];
  for (const file of scripts(SRC)) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      const comment = /^\s*(\/\/|\*)/.test(line);
      if (!comment && lookbehind.test(line)) found.push(`${path.relative(SRC, file)}:${index + 1}`);
    });
  }
  assert.deepEqual(found, []);
});

test('the build writes its scripts for Safari 15.4 too', () => {
  const build = fs.readFileSync(path.join(SRC, '..', 'build.ts'), 'utf8');
  assert.match(build, /target: \['es2022', 'safari15\.4'\]/);
});

test('the words once matched by what stands before them match as they did', () => {
  assert.equal(roomKind('Küche'), 'kitchen');
  assert.equal(roomKind('Große Küche'), 'kitchen');
  assert.notEqual(roomKind('Waschküche'), 'kitchen');
  assert.equal(roomKind('Keuken'), 'kitchen');
  assert.notEqual(roomKind('Bijkeuken'), 'kitchen');
  assert.equal(kindName('Сад', asIs), 'Garden'); // allow-cyrillic: a Russian room name
  assert.equal(kindName('Зимний сад', asIs), 'Garden'); // allow-cyrillic: a Russian room name
  assert.equal(roomKind('Рассада'), 'room'); // allow-cyrillic: the word for a garden inside another word
  assert.equal(isWaterValve({domain: 'cover', name: 'Кран воды'}), true); // allow-cyrillic: a Russian device name
  assert.equal(isWaterValve({domain: 'cover', name: 'Экран проектора'}), false); // allow-cyrillic: "screen" holds "tap"
  const room = (name: string): Room => ({id: 'r', name, polygon: []});
  assert.equal(floorGuess(room('Задний двор')), 'grass'); // allow-cyrillic: a Russian room name
  assert.equal(floorGuess(room('Сад')), 'stone'); // allow-cyrillic: a Russian room name
});

test('a browser without container queries or color-mix is too old', () => {
  const global = globalThis as {CSS?: {supports(condition: string): boolean}};
  const containerQueries = 'container-type: size';
  const colorMix = 'color: color-mix(in srgb, red, blue)';
  const browser = (...supported: string[]): void => {
    global.CSS = {supports: condition => supported.includes(condition)};
  };
  try {
    browser(containerQueries, colorMix);
    assert.equal(browserTooOld(), false);
    // Safari 16.0 and 16.1
    browser(containerQueries);
    assert.equal(browserTooOld(), true);
    // Safari 15
    browser();
    assert.equal(browserTooOld(), true);
  } finally {
    delete global.CSS;
  }
});
