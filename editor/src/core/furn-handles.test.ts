// A press on a selected thing: its handle or the thing itself (core/furn-handles.ts).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {takesHandle} from './furn-handles.ts';
import type {Point} from './types.ts';

test('a small thing is dragged by its middle and stretched by its edge', () => {
  // a stool 0.4 m wide on a plan zoomed out: a press counts from 0.5 m away
  const reach = 0.5;
  const edge: Point = [0.2, 0];
  assert.equal(takesHandle([0, 0], edge, reach, true), false, 'the middle drags it');
  assert.equal(takesHandle([0.05, 0.02], edge, reach, true), false);
  assert.equal(takesHandle([0.18, 0], edge, reach, true), true, 'the edge stretches it');
  assert.equal(takesHandle([0.4, 0], edge, reach, false), true, 'and so does a press just past the edge');
  assert.equal(takesHandle([-0.18, 0], edge, reach, true), false, 'the other side drags it');
});

test('a large thing keeps its handle within reach', () => {
  const edge: Point = [1.1, 0];
  assert.equal(takesHandle([1.0, 0.05], edge, 0.15, true), true);
  assert.equal(takesHandle([0.9, 0], edge, 0.15, true), false);
  assert.equal(takesHandle([1.2, 0], edge, 0.15, false), true);
});
