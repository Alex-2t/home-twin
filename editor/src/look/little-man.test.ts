import test from 'node:test';
import assert from 'node:assert/strict';
import {migrate} from '../core/plan.ts';
import {floorToStepOnto, littleMan, roomsToStepInto} from './little-man.ts';
import type {LittleMan, ManPointer} from './little-man.ts';
import type {Outline, Plan, Room} from '../core/types.ts';

const at = (x: number, y: number, more: Partial<ManPointer> = {}): ManPointer => ({
  pointerId: 1,
  pointerType: 'mouse',
  clientX: x,
  clientY: y,
  button: 0,
  ...more,
});

function dragged(): {man: LittleMan; said: string[]; clock: {now: number}} {
  const said: string[] = [];
  const clock = {now: 0};
  const man = littleMan(
    {
      over: (x, y) => said.push(`over ${x},${y}`),
      drop: (x, y) => said.push(`drop ${x},${y}`),
      end: () => said.push('end'),
    },
    () => clock.now,
  );
  return {man, said, clock};
}

test('a press that hardly moves is a tap: nothing is dragged, and the click counts', () => {
  const {man, said} = dragged();
  man.down(at(20, 500));
  assert.equal(man.move(at(23, 498)), false);
  man.up(at(23, 498));
  assert.deepEqual(said, []);
  assert.equal(man.justDragged(), false);
});

test('dragged onto the 3D he is put down there, and the click that follows is no tap', () => {
  const {man, said, clock} = dragged();
  man.down(at(20, 500));
  assert.equal(man.move(at(300, 300)), true);
  man.up(at(310, 290));
  assert.deepEqual(said, ['over 300,300', 'end', 'drop 310,290']);
  assert.equal(man.justDragged(), true);
  clock.now = 1000;
  assert.equal(man.justDragged(), false);
});

test('under a finger his feet are over it, where one sees them', () => {
  const {man, said} = dragged();
  const finger = {pointerType: 'touch'};
  man.down(at(20, 500, finger));
  man.move(at(200, 300, finger));
  assert.deepEqual(said, ['over 200,254']);
});

test('given up, he is put down nowhere; another finger does not move him', () => {
  const {man, said} = dragged();
  man.down(at(20, 500));
  man.move(at(200, 300));
  assert.equal(man.move(at(400, 400, {pointerId: 2})), false);
  man.up(at(400, 400, {pointerId: 2}));
  man.cancel();
  man.up(at(200, 300));
  assert.deepEqual(said, ['over 200,300', 'end']);
});

test('brought back to his button he is given up, under a finger too', () => {
  const {man, said} = dragged();
  const finger = {pointerType: 'touch'};
  man.down(at(20, 500, finger));
  man.move(at(200, 300, finger));
  man.move(at(24, 495, finger));
  man.up(at(24, 495, finger));
  assert.deepEqual(said, ['over 200,254', 'end', 'end']);
  assert.equal(man.justDragged(), true);
});

test('the right button takes no one along', () => {
  const {man, said} = dragged();
  man.down(at(20, 500, {button: 2}));
  man.move(at(200, 300, {button: 2}));
  assert.deepEqual(said, []);
});

const box = (width: number, depth: number): Outline => [
  [0, 0],
  [width, 0],
  [width, depth],
  [0, depth],
];
const room = (name: string, width: number, more: Partial<Room> = {}): Room =>
  ({id: name, name, polygon: box(width, 3), ...more}) as Room;

test('a tap with no room open leads into the living room, else the largest one', () => {
  const names = (rooms: Room[]): Array<string | undefined> => roomsToStepInto(rooms).map(({name}) => name);
  assert.deepEqual(names([room('Hallway', 2), room('Garage', 7), room('Living room', 5)]), [
    'Living room',
    'Garage',
    'Hallway',
  ]);
  assert.deepEqual(names([room('Bath', 2), room('Shaft', 9, {solid: true}), room('Bedroom', 4)]), [
    'Bedroom',
    'Bath',
  ]);
});

test('from the whole home one steps onto the ground floor, not into the cellar', () => {
  const plan = {
    ...migrate({rooms: [room('Bedroom', 4)]}),
    storey: {id: 'up', name: 'Upper floor', level: 1},
    storeys: [
      {id: 'cellar', name: 'Cellar', level: -1, rooms: [room('Store', 4)]},
      {id: 'ground', name: 'Ground floor', level: 0, rooms: [room('Living room', 4)]},
    ],
  } as unknown as Plan;
  assert.equal(floorToStepOnto(plan), 'ground');
  plan.storeys![1].rooms = [];
  assert.equal(floorToStepOnto(plan), 'up', 'a floor with no room is passed over');
});
