import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  isNameArea,
  NAME_AREA_PREFIX,
  roomNameChoices,
  takeNameLinksOff,
  withNameLinks,
} from './ai-name-links.ts';
import {emptyPlan} from '../core/plan.ts';
import type {Plan, Room} from '../core/types.ts';

function room(id: string, name: string, more: Partial<Room> = {}): Room {
  const square: Room['polygon'] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  return {id, name, polygon: square, ...more} as Room;
}

test('the room names offered: those the rooms are linked to first, then the common ones none of them is', () => {
  const plan: Plan = {
    ...emptyPlan(),
    rooms: [
      room('r1', 'Bedroom', {area: `${NAME_AREA_PREFIX}Bedroom`}),
      room('r2', 'Kitchen/Living room', {area: `${NAME_AREA_PREFIX}Kitchen/Living room`}),
      room('r3', 'Room'),
    ],
  };
  const choices = roomNameChoices(plan);
  assert.deepEqual(choices.slice(0, 2), [
    {area_id: 'name:Bedroom', name: 'Bedroom'},
    {area_id: 'name:Kitchen/Living room', name: 'Kitchen/Living room'},
  ]);
  // The common names, the bedroom not twice.
  const names = choices.map(choice => choice.name);
  assert.equal(names.filter(name => name === 'Bedroom').length, 1);
  assert.ok(names.includes('Kitchen') && names.includes('Bathroom') && names.includes("Kids' room"));
  assert.ok(choices.every(choice => isNameArea(choice.area_id)));
  assert.equal(isNameArea('kitchen'), false);
});

test('a plan with no room linked to a name gets each named room linked to its name: a room of no kind, a shaft and a name twice are not', () => {
  const plan: Plan = {
    ...emptyPlan(),
    rooms: [
      room('r1', 'Bedroom'),
      room('r2', 'Room'),
      room('r3', 'Shaft', {solid: true}),
      room('r4', 'Kitchen'),
      room('r5', 'Kitchen'),
    ],
  };
  const linked = withNameLinks(plan);
  assert.deepEqual(
    linked.rooms.map(each => each.area ?? null),
    ['name:Bedroom', null, null, 'name:Kitchen', null],
  );
  // The plan given is left as it was; one already linked to names comes back as it is.
  assert.equal(plan.rooms[0].area, undefined);
  assert.equal(withNameLinks(linked), linked);
});

test('when the rooms check closes, the names linked as areas come off the plan; the names and real areas stay', () => {
  const plan: Plan = {
    ...emptyPlan(),
    rooms: [room('r1', 'Bedroom', {area: 'name:Bedroom'}), room('r2', 'Kitchen', {area: 'kitchen'})],
  };
  assert.equal(takeNameLinksOff(plan), true);
  assert.deepEqual(
    plan.rooms.map(each => [each.name, each.area ?? null]),
    [
      ['Bedroom', null],
      ['Kitchen', 'kitchen'],
    ],
  );
  assert.equal(takeNameLinksOff(plan), false);
});
