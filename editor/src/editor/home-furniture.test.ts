import assert from 'node:assert/strict';
import test from 'node:test';
import {searchCatalog} from '../core/catalog-search.ts';
import {migrate} from '../core/plan.ts';
import type {FurnitureItem} from '../core/types.ts';
import {homeCards, homePreview} from './home-furniture.ts';

function chair(id: string, x: number): FurnitureItem {
  return {
    id,
    x,
    y: 1,
    z: 0.1,
    rot: 90,
    w: 0.6,
    d: 0.45,
    h: 0.8,
    model: 'parts',
    name: 'Blue chair',
    parts: {
      w: 0.6,
      d: 0.45,
      h: 0.8,
      materials: {blue: {color: '#3344ff', rough: 0.7}},
      parts: [{kind: 'box', mat: 'blue', size: [0.6, 0.8, 0.45], at: [0, 0, 0]}],
    },
  };
}

test('the home section follows the floor and keeps identical pieces separately selectable', () => {
  const plan = migrate({
    id: 'home',
    rooms: [
      {
        id: 'room',
        name: 'Loft',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
      },
    ],
    furniture: [chair('left', 1), chair('right', 3), {...chair('box', 2), model: 'custom', parts: undefined}],
  });
  const cards = homeCards(plan);
  assert.deepEqual(
    cards.map(c => c.key),
    ['home:left', 'home:right'],
  );
  assert.deepEqual(
    cards.map(c => c.name),
    ['1 · Blue chair', '2 · Blue chair'],
  );
  assert.equal(plan.furniture[0].name, 'Blue chair');
  assert.equal(cards[1].source, plan.furniture[1]);
  assert.equal(cards[1].w, 0.6);
  assert.equal(searchCatalog(cards, 'loft').length, 2);
  assert.equal(searchCatalog(cards, 'blue chair').length, 2);
  plan.furniture.splice(0, 2);
  assert.deepEqual(homeCards(plan), []);
});

test('drag preview leaves the original in place and a copy owns its shape and materials', () => {
  const source = chair('first', 1);
  const preview = homePreview(source);
  preview.x = 2;
  assert.equal(source.x, 1);
  assert.equal(source.id, preview.id);
  const copy = homePreview(source, 'another');
  assert.deepEqual(copy, {...source, id: 'another'});
  copy.parts!.materials.blue.color = '#001144';
  assert.equal(source.parts!.materials.blue.color, '#3344ff');
});
