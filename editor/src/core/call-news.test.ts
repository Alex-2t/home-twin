import assert from 'node:assert/strict';
import test from 'node:test';
import {CallWatch} from './call-news.ts';
import type {CallNews} from './call-news.ts';

/** A view whose solid things' version goes up as scene.ts has it, and what each call to it changed. */
function watched(): {call: (name: string, ...args: unknown[]) => CallNews; moveDoor: () => void} {
  let version = 0;
  const watch = new CallWatch(() => version);
  return {
    call(name, ...args) {
      let told: CallNews = 'none';
      watch.called(name, args, news => {
        told = news;
        if (news === 'solid') version += 1;
      });
      return told;
    },
    moveDoor() {
      version += 1;
    },
  };
}

const sofa = {id: 'sofa', model: 'loungeSofa', x: 1, y: 1, rot: 0};
const dryer = (number: number, on: boolean = true): object => ({
  id: 'dryer',
  model: 'parts',
  x: 2,
  y: 1,
  rot: 0,
  power: {on, ok: true, icon: 'power', level: number / 100, live: {isShown: true, values: {state: {number}}}},
});

test('told the same again and again, the view draws nothing', () => {
  const {call} = watched();
  const round = (): CallNews[] => [
    call('setYard', undefined, 0, []),
    call('setFurniture', [sofa]),
    call('setSensors', [{id: 't', items: [21]}]),
    call('setDoors', []),
  ];
  assert.deepEqual(round(), ['solid', 'solid', 'over', 'solid']);
  // each is placed once more after what came with it
  assert.deepEqual(round(), ['again', 'again', 'again', 'none']);
  assert.deepEqual(round(), ['none', 'none', 'none', 'none']);
});

test('only what changed is drawn, and the others once after it', () => {
  const {call, moveDoor} = watched();
  call('setFurniture', [sofa]);
  call('setSensors', [{id: 't', items: [21]}]);
  call('setFurniture', [sofa]);
  assert.equal(call('setSensors', [{id: 't', items: [22]}]), 'over');
  assert.equal(call('setFurniture', [sofa]), 'again');
  assert.equal(call('setFurniture', [sofa]), 'none');
  assert.equal(call('setFurniture', [{...sofa, x: 2}]), 'solid');
  // the walls came: the readings are placed on them
  assert.equal(call('set', {}), 'solid');
  assert.equal(call('setSensors', [{id: 't', items: [22]}]), 'again');
  moveDoor();
  assert.equal(call('setSensors', [{id: 't', items: [22]}]), 'again');
  assert.equal(call('setSensors', [{id: 't', items: [22]}]), 'none');
});

test("a thing's own reading is no news of the furniture; the thing moved is", () => {
  const {call} = watched();
  call('setFurniture', [sofa, dryer(68)]);
  assert.equal(call('setFurniture', [sofa, dryer(69)]), 'none');
  assert.equal(call('setFurniture', [sofa, dryer(69, false)]), 'none');
  assert.equal(call('setFurniture', [sofa, {...dryer(69), x: 3}]), 'solid');
  // unlinked
  assert.equal(call('setFurniture', [sofa, {...dryer(69), x: 3, power: undefined}]), 'solid');
});

test('a picked reading and what is not plain data are always drawn', () => {
  const {call} = watched();
  assert.equal(call('pickReading', 't'), 'over');
  assert.equal(call('pickReading', 't'), 'over');
  const loop: Record<string, unknown> = {};
  loop.self = loop;
  assert.equal(call('setClimate', [loop]), 'over');
  assert.equal(call('setClimate', [loop]), 'over');
  assert.equal(call('setGlow', 'kitchen'), 'solid');
  assert.equal(call('setGlow', 'kitchen'), 'solid');
});
