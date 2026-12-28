// The user's own models (custom-models.ts): what is taken from the service's answer, and a model as a card of the catalog.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  customCard,
  customKey,
  customModelsFrom,
  freeModelsFrom,
  inGardenGroup,
  isBeingMade,
  oneCustomModel,
} from './custom-models.ts';
import {searchCatalog} from './catalog-search.ts';
import type {CustomModel} from './custom-models.ts';
import type {PartsItem} from './types.ts';

const lamp: PartsItem = {
  w: 0.4,
  d: 0.4,
  h: 0.6,
  materials: {brass: {color: '#b08d57'}},
  parts: [{kind: 'box', mat: 'brass', size: [0.4, 0.6, 0.4], at: [0, 0, 0]}],
};
const answer = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'm1',
  name: 'Brass lantern',
  place: 'home',
  group: '',
  state: 'ready',
  error: null,
  paused: null,
  photos: true,
  parts: lamp,
  lift: 0,
  ...fields,
});
const modelOf = (fields: Record<string, unknown> = {}): CustomModel => {
  const model = oneCustomModel(answer(fields));
  assert.ok(model);
  return model;
};

test('only what is a model is taken from the answer', () => {
  assert.deepEqual(customModelsFrom(null), []);
  assert.deepEqual(customModelsFrom({models: []}), []);
  const taken = customModelsFrom([
    answer(),
    null,
    'm2',
    answer({id: ''}),
    answer({name: 7}),
    answer({state: 'new'}),
  ]);
  assert.deepEqual(
    taken.map(model => model.id),
    ['m1'],
  );
});

test('a ready model this editor cannot draw counts as not made, with nothing to place', () => {
  const model = modelOf({parts: {...lamp, parts: [{kind: 'sphere-of-tomorrow'}]}});
  assert.equal(model.state, 'failed');
  assert.equal(model.error, 'FAILED');
  assert.equal(model.parts, null);
  assert.equal(customCard(model), null);
});

test('a model whose change failed keeps the one before', () => {
  const model = modelOf({state: 'failed', error: 'UNCLEAR'});
  assert.equal(model.error, 'UNCLEAR');
  assert.deepEqual(model.parts, lamp);
  assert.ok(!isBeingMade(model));
  assert.ok(isBeingMade(modelOf({state: 'making', parts: null})));
});

test('only a saved model offers a return to the previous drawing, even after its photos expire', () => {
  const saved = {restoreToken: 'v1', photos: false};
  assert.equal(modelOf(saved).restoreToken, 'v1');
  const kept = modelOf({...saved, state: 'failed', error: 'UNCONFIRMED'});
  assert.equal(kept.error, 'UNCONFIRMED');
  assert.deepEqual(kept.parts, lamp);
  assert.equal(kept.restoreToken, 'v1');
  for (const state of ['waiting', 'making']) assert.equal(modelOf({...saved, state}).restoreToken, null);
  for (const restoreToken of [undefined, 1, ' ']) assert.equal(modelOf({restoreToken}).restoreToken, null);
  assert.equal(modelOf({...saved, parts: null}).restoreToken, null);
});

test('the garden shows a model in the group it was made in, one made for a room under Leisure', () => {
  const grill = modelOf({place: 'garden', group: 'kitchen'});
  assert.ok(inGardenGroup(grill, 'kitchen'));
  assert.ok(!inGardenGroup(grill, 'leisure'));
  for (const model of [modelOf(), modelOf({place: 'garden', group: 'toString'})]) {
    assert.ok(inGardenGroup(model, 'leisure'));
    assert.ok(!inGardenGroup(model, 'kitchen'));
  }
});

test('a model is a card of its own size and height, found by its name', () => {
  const model = modelOf({lift: 1.4});
  const card = customCard(model);
  assert.ok(card);
  assert.equal(card.key, customKey(model));
  assert.deepEqual([card.w, card.d, card.h, card.z], [0.4, 0.4, 0.6, 1.4]);
  assert.deepEqual(card.parts, lamp);
  assert.equal(customCard(modelOf({lift: 99}))?.z, undefined);
  assert.equal(searchCatalog([card], 'lantern').length, 1);
  assert.equal(searchCatalog([card], 'sofa').length, 0);
});

test('what is free is read place by place; an answer that says nothing of it is one where nothing is paid for', () => {
  assert.equal(freeModelsFrom(undefined), null);
  assert.equal(freeModelsFrom(null), null);
  assert.deepEqual(freeModelsFrom({home: 'available', garden: 'day-full'}), {
    home: 'available',
    garden: 'day-full',
  });
  // a word this editor does not know promises nothing
  assert.deepEqual(freeModelsFrom({home: 'soon'}), {home: 'used', garden: 'used'});
  assert.deepEqual([modelOf().free, modelOf({free: true}).free], [false, true]);
});
