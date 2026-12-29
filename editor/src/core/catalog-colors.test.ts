import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG, byId, colorsOf} from './catalog.ts';

const fronts = ['oak', 'walnut', 'white', 'graphite', 'beige', 'sage', 'navy'];

test('all kitchen fronts offer Olive and Terracotta after Navy and still start in White', () => {
  const kitchen = CATALOG.filter(entry => entry.fronts === 'kitchen');
  assert.ok(kitchen.length > 0);
  for (const entry of kitchen) {
    assert.deepEqual(colorsOf(entry), [...fronts, 'olive', 'terracotta'], entry.id);
    assert.equal(entry.color, 'white', entry.id);
  }
});

test('Nightstand keeps its own swatches after Navy', () => {
  const nightstand = byId('nightstand');
  assert.ok(nightstand);
  assert.deepEqual(colorsOf(nightstand), [...fronts, 'grey', 'black']);
  assert.equal(nightstand.color, 'oak');
});
