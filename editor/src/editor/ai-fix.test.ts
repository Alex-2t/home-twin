// A corrected layout on offer comes in the build's status, from the service: only what is one gets to the page, and the pins
// it names are numbers there.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layoutChoiceFrom} from './ai-fix.ts';

test('a corrected layout is read as the service gives it', () => {
  const choice = {round: 2, id: 'layout-2', pins: [1, 4], state: 'open'};
  assert.deepEqual(layoutChoiceFrom(choice), choice);
});

test('pins that are not numbers are left out, so no markup comes with them', () => {
  const choice = layoutChoiceFrom({
    round: 2,
    id: 'layout-2',
    pins: [3, '<img src=x onerror=alert(1)>', null, 1.5],
    state: 'taken',
  });
  assert.deepEqual(choice?.pins, [3]);
  assert.deepEqual(layoutChoiceFrom({round: 2, id: 'a', pins: 'all', state: 'open'})?.pins, []);
});

test('what is not a corrected layout is not offered', () => {
  assert.equal(layoutChoiceFrom(undefined), null);
  assert.equal(layoutChoiceFrom('layout-2'), null);
  assert.equal(layoutChoiceFrom({round: '2', id: 'a', pins: [], state: 'open'}), null);
  assert.equal(layoutChoiceFrom({round: 2, pins: [], state: 'open'}), null);
  assert.equal(layoutChoiceFrom({round: 2, id: 'a', pins: [], state: 'new'}), null);
});
