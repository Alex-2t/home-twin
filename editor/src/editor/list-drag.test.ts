// A row dragged from the list (list-drag.ts): a press that moves carries it, one that does not is a click, a held finger picks
// it up, Esc or the browser taking the pointer puts nothing.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {listDrag} from './list-drag.ts';
import type {ListDrag} from './list-drag.ts';

type Listener = (event: Record<string, unknown>) => void;

interface Bench {
  drag: ListDrag<string>;
  log: string[];
  send(type: string, x?: number, y?: number, id?: number): {prevented: boolean};
  press(item: string, pointerType?: string): void;
  chips(): number;
}

function bench(): Bench {
  const listeners = new Map<string, Listener[]>();
  let chips = 0;
  const log: string[] = [];
  const target = {
    addEventListener(type: string, listener: Listener): void {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    document: {
      createElement: () => ({
        style: {},
        remove(): void {
          chips -= 1;
        },
      }),
      body: {
        append(): void {
          chips += 1;
        },
      },
    },
  };
  const drag = listDrag<string>(
    {
      start: item => void log.push(`start ${item}`),
      move: (item, pointer) => {
        log.push(`move ${item} ${pointer.clientX}`);
        return pointer.clientX > 100;
      },
      drop: (item, pointer) => void log.push(`drop ${item} ${pointer.clientX}`),
      cancel: item => void log.push(`cancel ${item}`),
      chip: item => item,
    },
    target as unknown as Window,
  );
  return {
    drag,
    log,
    chips: () => chips,
    send(type, x = 0, y = 0, id = 1) {
      const event = {
        pointerId: id,
        clientX: x,
        clientY: y,
        cancelable: true,
        prevented: false,
        preventDefault(): void {
          event.prevented = true;
        },
      };
      for (const listener of listeners.get(type) ?? []) listener(event);
      return event;
    },
    press(item, pointerType = 'mouse') {
      drag.press(item, {
        button: 0,
        pointerType,
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        preventDefault: () => {},
      });
    },
  };
}

test('a press that moves is a drag: a chip goes along, the click after it is not a click on the row', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {drag, log, send, press, chips} = bench();
  press('t');
  send('pointermove', 13, 10);
  assert.deepEqual([drag.carried(), chips()], [null, 0], 'a few pixels are still a click');
  send('pointermove', 40, 10);
  assert.deepEqual([drag.carried(), chips()], ['t', 1]);
  send('pointermove', 200, 10, 2);
  send('pointerup', 200, 10);
  assert.deepEqual(log, ['start t', 'move t 40', 'drop t 200'], 'another pointer does not move it');
  assert.deepEqual([drag.carried(), chips(), drag.endsDrag()], [null, 0, true]);
  mock.timers.tick(1);
  assert.equal(drag.endsDrag(), false, 'the next click is a click');
  mock.timers.reset();
});

test('a press that does not move is a click', () => {
  const {drag, log, send, press} = bench();
  press('t');
  send('pointerup', 11, 10);
  assert.deepEqual([log, drag.endsDrag()], [[], false]);
});

test('a finger held on a row picks it up, the list does not scroll with it', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {drag, log, send, press} = bench();
  press('t', 'touch');
  assert.equal(send('touchmove').prevented, false, 'the list scrolls');
  mock.timers.tick(400);
  assert.equal(drag.carried(), 't');
  assert.equal(send('touchmove').prevented, true);
  send('pointermove', 10, 90);
  send('pointerup', 10, 90);
  assert.deepEqual(log, ['start t', 'move t 10', 'drop t 10']);
  mock.timers.reset();
});

test('a finger that goes up or down scrolls the list, one that goes sideways carries the row', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {drag, log, send, press} = bench();
  press('t', 'touch');
  send('pointermove', 14, 40);
  assert.equal(send('touchmove').prevented, false, 'the browser hears of the move after us, and may scroll');
  mock.timers.tick(400);
  assert.equal(drag.carried(), null, 'a finger on its way does not rest on the row');
  send('pointercancel');
  press('t', 'touch');
  send('pointermove', 40, 14);
  assert.equal(drag.carried(), 't');
  assert.equal(send('touchmove').prevented, true);
  assert.deepEqual(log, ['start t', 'move t 40']);
  mock.timers.reset();
});

test('the browser scrolls the list: nothing is picked up, then or later', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {drag, log, send, press} = bench();
  press('t', 'touch');
  send('pointercancel');
  mock.timers.tick(400);
  assert.deepEqual([drag.carried(), log], [null, []]);
  mock.timers.reset();
});

test('Esc ends the drag with nothing put', () => {
  const {drag, log, send, press, chips} = bench();
  assert.equal(drag.cancel(), false, 'no drag: Esc is for something else');
  press('t');
  send('pointermove', 60, 10);
  assert.equal(drag.cancel(), true);
  send('pointerup', 60, 10);
  assert.deepEqual([log, chips()], [['start t', 'move t 60', 'cancel t'], 0]);
});
