// The catalog's cards and groups (catalog-cards.ts): every model in one group, a card for each kind people look for by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogCards,
  catalogGroups,
  cardsOf,
  popularCards,
  shownModels,
  tileCards,
  variantSize,
} from './catalog-cards.ts';
import {searchCatalog} from './catalog-search.ts';
import {TOP, byId} from './catalog.ts';
import type {CatalogEntry} from './types.ts';

const entry = (id: string): CatalogEntry => {
  const found = byId(id);
  assert.ok(found, id);
  return found;
};

test('every model the panel shows is in one group, once; no group names a hidden model', () => {
  const inGroups = catalogGroups(null).flatMap(group => group.cards.map(card => card.entry.id));
  const models = [...new Set(inGroups)];
  const shown = shownModels().map(model => model.id);
  assert.deepEqual([...models].sort(), [...shown].sort());
  // a model's cards stand together, so it is in one group only
  for (const id of models) {
    const groupsWithIt = catalogGroups(null).filter(group => group.cards.some(card => card.entry.id === id));
    assert.equal(groupsWithIt.length, 1, id);
  }
});

test("a variant card places a variant its model has; the first variant is the model's own card", () => {
  const cards = catalogCards();
  const keys = cards.map(card => card.key);
  assert.equal(new Set(keys).size, keys.length, 'one card a key');
  for (const card of cards) {
    if (!card.v) {
      assert.equal(card.key, card.entry.id);
      continue;
    }
    const variants = (card.entry.vars ?? []).map(([key]) => key);
    assert.ok(variants.includes(card.v), card.key);
    assert.notEqual(card.v, variants[0], `${card.key}: the first variant is the model's own card`);
    assert.equal(card.key, `${card.entry.id}:${card.v}`);
    assert.ok(card.name.trim(), card.key);
  }
});

test('the plants, the sofas and the bathtubs show each of their kinds; a pot or a fold stays in the item panel', () => {
  // the names as shown, without the soft hyphens a long word carries for the card
  const names = (id: string): string[] => cardsOf(entry(id)).map(card => card.name.replace(/\u00ad/g, ''));
  assert.deepEqual(names('pottedPlant'), [
    'Monstera',
    'Fiddle-leaf fig',
    'Palm',
    'Snake plant',
    'Hydrangea',
    'Olive tree',
    'Peace lily',
    'Spider plant',
  ]);
  assert.deepEqual(names('loungeSofa'), [
    'Sofa',
    'Scandinavian sofa',
    'Low sofa',
    'Chesterfield sofa',
    'Curved sofa',
    'Cloud sofa',
    'Channel-tufted sofa',
  ]);
  assert.deepEqual(names('bathFree'), ['Freestanding bathtub', 'Stone bathtub', 'Clawfoot bathtub']);
  assert.deepEqual(names('car'), ['Sedan', 'SUV', 'Pickup']);
  assert.deepEqual(names('sofaBed'), ['Sofa bed']);
  assert.deepEqual(names('toilet'), ['Toilet']);
});

test("a variant card's item has the size the item panel gives that variant", () => {
  // the variant's own size: a round mirror is as high as it is wide
  assert.deepEqual(variantSize(entry('mirror'), 'round'), {w: 0.8, d: 0.03, h: 0.8});
  // a size the variant does not give is the model's
  const washer = entry('washer');
  const topLoad = variantSize(washer, 'top');
  const topLoadSize = washer.vars?.find(([key]) => key === 'top')?.[2];
  assert.ok(topLoadSize && typeof topLoadSize === 'object');
  assert.equal(topLoad.w, topLoadSize.w ?? washer.w);
  assert.equal(topLoad.h, topLoadSize.h ?? washer.h);
  // a number: deeper than the first variant by it (an unfolded sofa bed)
  const sofaBed = entry('sofaBed');
  const unfolded = sofaBed.vars?.find(([key]) => key === 'night')?.[2];
  assert.equal(typeof unfolded, 'number');
  assert.equal(variantSize(sofaBed, 'night').d, Math.round((sofaBed.d + (unfolded as number)) * 1000) / 1000);
  // no variant, or one the model has not got: the model's size
  assert.deepEqual(variantSize(entry('bed'), undefined), {
    w: entry('bed').w,
    d: entry('bed').d,
    h: entry('bed').h,
  });
  assert.deepEqual(variantSize(entry('bed'), 'spaceship'), {
    w: entry('bed').w,
    d: entry('bed').d,
    h: entry('bed').h,
  });
});

test("a room's tab has the groups of its things; a group of one card joins the last, Other", () => {
  const living = catalogGroups('Living room');
  assert.deepEqual(
    living.map(group => group.key),
    ['sofas', 'armchairs', 'smallTables', 'media', 'heating', 'other'],
  );
  assert.deepEqual(
    living.at(-1)?.cards.map(card => card.entry.id),
    ['sleepingCat'],
  );
  for (const group of living.slice(0, -1)) assert.ok(group.cards.length >= 2, group.key);
  // a model shown in other rooms too (a built-in wardrobe: the bedroom, storage, the hallway) is in each of their tabs
  for (const room of ['Bedroom', 'Storage', 'Hallway']) {
    const cards = catalogGroups(room).flatMap(group => group.cards);
    assert.ok(
      cards.some(card => card.entry.id === 'wardrobeRun'),
      room,
    );
  }
});

test('the search finds a kind by its own name: an olive tree is the olive, not the plant that places a monstera', () => {
  const found = (query: string): string[] => searchCatalog(catalogCards(), query).map(card => card.key);
  assert.equal(found('olive')[0], 'pottedPlant:olive');
  assert.deepEqual(found('chesterfield'), [
    'loungeSofa:chesterfield',
    'chaise:chesterfield',
    'loungeChair:chesterfield',
    'ottoman:tufted',
  ]);
  // the model's name finds every kind of it
  assert.ok(found('plant').includes('pottedPlant:spider'));
});

test("Popular is the most used models' own cards", () => {
  assert.deepEqual(
    popularCards().map(card => card.key),
    TOP,
  );
});

test("a group's tile shows each of its models before a second kind of one", () => {
  const sofas = catalogGroups(null).find(group => group.key === 'sofas');
  assert.ok(sofas);
  assert.deepEqual(
    tileCards(sofas, 4).map(card => card.key),
    ['loungeSofa', 'sofaCorner', 'sofaU', 'sofaBed'],
  );
  // a group of fewer models fills the tile with more kinds of them, in the group's order
  const oneModel = {key: 'test', name: 'test', cards: cardsOf(entry('loungeSofa')).slice(0, 3)};
  assert.deepEqual(
    tileCards(oneModel, 4).map(card => card.key),
    ['loungeSofa', 'loungeSofa:scandi', 'loungeSofa:low'],
  );
});
