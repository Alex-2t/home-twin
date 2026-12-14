// The AI build's plan check (ai-plan-check.ts): where the photo goes under the plan, the guessed areas put on, the note on
// the guesses and on the zones to divide again, and the markers on the windows the video did not confirm and on the
// staircases read too short.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  drawingGaps,
  planCheckNote,
  planWithGuesses,
  readPlanFrame,
  readPlanGuesses,
  readUnsureWindows,
  readZonesLost,
  shortStairsSpots,
  underlayPlace,
  unsureWindowSpots,
  videoCoverageNote,
} from './ai-plan-check.ts';
import {emptyPlan} from '../core/plan.ts';
import type {Plan} from '../core/types.ts';

/** Three rooms side by side, 2 × 2 m: r1 linked to the kitchen area, r2 and r3 not; r4 a shaft. */
function threeRooms(): Plan {
  const square = (x: number): Plan['rooms'][number]['polygon'] => [
    [x, 0],
    [x + 2, 0],
    [x + 2, 2],
    [x, 2],
  ];
  return {
    ...emptyPlan(),
    rooms: [
      {id: 'r1', name: 'Kitchen', area: 'kitchen', polygon: square(0)},
      {id: 'r2', name: 'Room', polygon: square(2)},
      {id: 'r3', name: 'Room', polygon: square(4)},
      {id: 'r4', name: 'Shaft', solid: true, polygon: square(6)},
    ],
  };
}

test("the plan photo goes under the plan where the build read it: the photo's pixels at the plan's metres, y turned over", () => {
  const frame = readPlanFrame({pixelsPerMetre: 100, lowestY: 900, width: 1200, height: 1000});
  assert.ok(frame);
  // The editor keeps the photo half as wide: a pixel of it is two of the build's.
  const {a, b} = underlayPlace(frame, 600);
  const world = (u: number, v: number): [number, number] => [a[0] * u + b[0], a[0] * -v + b[1]];
  assert.deepEqual(world(100, 300), [2, 3]);
  assert.deepEqual(world(0, 450), [0, 0]);
  assert.equal(readPlanFrame({pixelsPerMetre: 0, lowestY: 900, width: 1200, height: 1000}), null);
  assert.equal(readPlanFrame({pixelsPerMetre: 100, width: 1200, height: 1000}), null);
  assert.equal(readPlanFrame(null), null);
});

test('the areas the build guessed are put on the rooms it left unlinked, as the rooms step links them; each area once', () => {
  const guesses = readPlanGuesses([
    {room: 'r2', area: 'bedroom', name: 'Bedroom'},
    {room: 'r3', area: 'kitchen', name: 'Kitchen'},
    {room: 'r3', area: 'bedroom', name: 'Bedroom'},
    {room: 'r4', area: 'kids_room', name: 'Kids room'},
    {room: 'r3', area: 7},
  ]);
  assert.equal(guesses.length, 4, 'a guess not well-formed is dropped');
  assert.deepEqual(readPlanGuesses({}), []);
  const plan = threeRooms();
  const linked = planWithGuesses(plan, guesses);
  assert.deepEqual(
    linked.rooms.map(room => [room.id, room.area ?? null, room.name]),
    [
      ['r1', 'kitchen', 'Kitchen'],
      ['r2', 'bedroom', 'Bedroom'],
      ['r3', null, 'Room'],
      ['r4', null, 'Shaft'],
    ],
  );
  assert.equal(plan.rooms[1].area, undefined, 'the plan as sent stays as it was');
});

test('the note asks for the zones that did not stay through a reading again, after the guesses; none, no note', () => {
  assert.deepEqual(readZonesLost(['Hall', '', 3, null, 'Kitchen']), ['Hall', 'Kitchen']);
  assert.deepEqual(readZonesLost({error: 'no such file'}), []);
  assert.equal(planCheckNote([], []), null);
  assert.equal(planCheckNote([], ['Hall']), 'Split Hall into two areas again: the room was read anew.');
  const guessed = planCheckNote([{room: 'r2', area: 'bedroom', name: 'Bedroom'}], ['Hall', 'Kitchen']);
  assert.equal(
    guessed,
    'We linked the rooms to your areas as we think: check them. Split Hall, Kitchen into two areas again: the room was read anew.',
  );
});

test('a bathroom the plan still lacks after a reading again comes first in the note, asking for a pin', () => {
  assert.equal(
    planCheckNote([], [], ['bathroom']),
    'The plan seems to have no bathroom: put a pin where it is.',
  );
  assert.equal(
    planCheckNote([{room: 'r2', area: 'bedroom', name: 'Bedroom'}], [], ['bathroom']),
    'The plan seems to have no bathroom: put a pin where it is. We linked the rooms to your areas as we think: check them.',
  );
  assert.equal(planCheckNote([], [], []), null);
});

test('the windows the video did not confirm: a marker at the middle of each still on the plan, half way up; a note asks to tap', () => {
  const plan = threeRooms();
  plan.openings = [
    {id: 'o1', kind: 'window', at: {room: 'r1', edge: 0, s0: 0.5, s1: 1.5, d: 0}, bottom: 0.9, top: 2.1},
    {id: 'o2', kind: 'door', at: {room: 'r2', edge: 0, s0: 0.5, s1: 1.4, d: 0}, bottom: 0, top: 2.1},
    {id: 'o3', kind: 'window', at: {room: 'r3', edge: 0, s0: 0.5, s1: 1.5, d: 0}},
  ];
  assert.deepEqual(readUnsureWindows(['o1', 'o2', 'o3', 'o9', 4]), ['o1', 'o2', 'o3', 'o9']);
  assert.deepEqual(readUnsureWindows(null), []);
  // A door is no window; a window gone from the plan (taken off by a tap) has no marker; heights missing: the usual window's.
  assert.deepEqual(unsureWindowSpots(plan, ['o1', 'o2', 'o3', 'o9']), [
    {id: 'o1', x: 1, y: 0, z: 1.5},
    {id: 'o3', x: 5, y: 0, z: 1.475},
  ]);
  assert.equal(
    planCheckNote([], [], [], 2),
    'Windows marked ? did not show on the video: tap one that is not there to remove it.',
  );
  assert.equal(
    planCheckNote([], [], ['bathroom'], 1),
    'The plan seems to have no bathroom: put a pin where it is. Windows marked ? did not show on the video: tap one that is not there to remove it.',
  );
  assert.equal(planCheckNote([], [], [], 0), null);
});

test('the staircases read too short: a marker at the middle of each still on the plan, half way up; a note asks for a pin', () => {
  const plan = threeRooms();
  plan.furniture = [
    {id: 'f1', model: 'stairs', x: 1, y: 1, w: 0.9, d: 2, h: 2.82, rot: 0, color: 'white'},
    {id: 'f2', model: 'sofa', x: 3, y: 1, w: 2, d: 0.9, h: 0.8, rot: 0, color: 'white'},
  ];
  // A sofa is no staircase; one gone from the plan has no marker.
  assert.deepEqual(shortStairsSpots(plan, ['f1', 'f2', 'f9']), [{id: 'f1', x: 1, y: 1, z: 1.41}]);
  assert.equal(planCheckNote([], [], [], 0, 1), 'Stairs marked ? may be longer: if so, put a pin on them.');
  assert.equal(planCheckNote([], [], [], 0, 0), null);
});

test('a drawing with no sizes or no windows (a sketch by hand) asks for pins, after a missing bathroom; a sized one, nothing', () => {
  const plan = threeRooms();
  const sized = readPlanFrame({pixelsPerMetre: 100, lowestY: 900, width: 1200, height: 1000});
  const sketch = readPlanFrame({pixelsPerMetre: 100, lowestY: 900, width: 1200, height: 1000, sized: false});
  assert.ok(sized && sketch);
  // a build before the flag says nothing of sizes: taken as sized
  assert.equal(sized.sized, true);
  assert.equal(sketch.sized, false);
  assert.deepEqual(drawingGaps(plan, sketch), {noSizes: true, noWindows: true});
  plan.openings = [{id: 'o1', kind: 'window', at: {room: 'r1', edge: 0, s0: 0.5, s1: 1.5, d: 0}}];
  assert.deepEqual(drawingGaps(plan, sized), {noSizes: false, noWindows: false});
  assert.equal(planCheckNote([], [], [], 0, 0, {noSizes: false, noWindows: false}), null);
  assert.equal(
    planCheckNote([], [], ['bathroom'], 0, 0, {noSizes: true, noWindows: true}),
    'The plan seems to have no bathroom: put a pin where it is. ' +
      'Your plan has no sizes, so we guessed them: pin a room that is off and write its size. ' +
      'Your plan shows no windows: pin each wall that has one.',
  );
});

test('the rooms check says how many rooms the video shows when it is under half of them; closets and shafts do not count', () => {
  const plan = threeRooms();
  // a closet of 1 m² the video need not show
  plan.rooms.push({
    id: 'c1',
    name: 'Closet',
    polygon: [
      [8, 0],
      [9, 0],
      [9, 1],
      [8, 1],
    ],
  });
  assert.equal(
    videoCoverageNote(plan, new Set(['r1'])),
    'Your video shows 1 of 3 rooms: the rest stay empty. To furnish them, film every room and start again.',
  );
  assert.equal(videoCoverageNote(plan, new Set(['r1', 'r2'])), null);
  assert.equal(videoCoverageNote(plan, new Set(['r1', 'r2', 'r3', 'c1'])), null);
  assert.equal(videoCoverageNote({rooms: []}, new Set()), null);
});
