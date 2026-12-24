import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stopTapThrough} from './tap-through.ts';

interface Sent {
  type: string;
  target: object;
  pointerType?: string;
  detail?: number;
}

/** A page with the rule on: what each event sent comes to (true: it reaches the page). */
function page(): (sent: Sent) => boolean {
  const listeners = new Map<string, (event: Event) => void>();
  stopTapThrough({
    addEventListener: (type: string, listener: unknown): void => {
      listeners.set(type, listener as (event: Event) => void);
    },
  });
  return ({type, target, pointerType, detail = 1}) => {
    let reaches = true;
    listeners.get(type)?.({
      pointerType,
      detail,
      composedPath: () => [target],
      preventDefault: () => undefined,
      stopImmediatePropagation: () => {
        reaches = false;
      },
    } as unknown as Event);
    return reaches;
  };
}

const plan = {localName: 'canvas'};
const swatch = {localName: 'button'};

test('a tap on the plan does not press the panel it has opened under the finger', () => {
  const send = page();
  assert.ok(send({type: 'pointerdown', target: plan, pointerType: 'touch'}));
  assert.equal(send({type: 'mousedown', target: swatch}), false);
  assert.equal(send({type: 'click', target: swatch}), false);
});

test('a tap on the plan itself, and the next tap on the panel, are pressed as ever', () => {
  const send = page();
  send({type: 'pointerdown', target: plan, pointerType: 'touch'});
  assert.ok(send({type: 'mousedown', target: plan}));
  assert.ok(send({type: 'click', target: plan}));
  send({type: 'pointerdown', target: swatch, pointerType: 'touch'});
  assert.ok(send({type: 'click', target: swatch}));
});

test('a mouse and a click of the keyboard or of the code are left alone', () => {
  const send = page();
  send({type: 'pointerdown', target: plan, pointerType: 'mouse'});
  assert.ok(send({type: 'click', target: swatch}));
  send({type: 'pointerdown', target: plan, pointerType: 'touch'});
  assert.ok(send({type: 'click', target: swatch, detail: 0}));
});
