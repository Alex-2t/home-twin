// What stands in the 3D, moved by hand (model-drag.ts): a mouse on a thing carries it, past them it turns the view; a finger
// turns the view until it has rested on a thing; a press that does not move is a click.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {modelDrag} from './model-drag.ts';
import type {ModelDrag} from './model-drag.ts';

type Listener = (event: Record<string, unknown>) => void;

interface Bench {
  drag: ModelDrag;
  log: string[];
  controls: {enabled: boolean};
  send(type: string, x: number, more?: Record<string, unknown>): void;
}

/** A 3D with a sofa left of x = 100, and nothing past it. */
function bench(isHeld = false): Bench {
  const listeners = new Map<string, Listener[]>();
  const log: string[] = [];
  const canvas = {style: {}, setPointerCapture: (): void => {}};
  const controls = {enabled: true};
  const target = {
    addEventListener(type: string, listener: Listener): void {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    requestAnimationFrame: (): number => 1,
  };
  const drag = modelDrag<string>(
    {renderer: {domElement: canvas as unknown as HTMLCanvasElement}, controls},
    {
      isOn: () => true,
      at: ({clientX}) => (clientX < 100 ? 'sofa' : null),
      isHeld: () => isHeld,
      click: thing => void log.push(`click ${thing}`),
      start: thing => void log.push(`start ${thing}`),
      move: (thing, {clientX}) => void log.push(`move ${thing} ${clientX}`),
      drop: thing => void log.push(`drop ${thing}`),
      cancel: thing => void log.push(`cancel ${thing}`),
    },
    {target: target as unknown as Window},
  );
  return {
    drag,
    log,
    controls,
    send(type, x, more = {}) {
      const event = {
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        buttons: 1,
        shiftKey: false,
        clientX: x,
        clientY: 10,
        target: canvas,
        ...more,
      };
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
}

test('a mouse on a thing carries it, and the view stands still', () => {
  const {log, controls, send} = bench();
  send('pointerdown', 50);
  assert.equal(controls.enabled, false);
  send('pointermove', 52);
  assert.deepEqual(log, [], 'a few pixels are still a click');
  send('pointermove', 150);
  send('pointerup', 150);
  assert.deepEqual(log, ['start sofa', 'move sofa 150', 'drop sofa']);
  assert.equal(controls.enabled, true, 'the view turns again');
});

test('past the things, with Shift or another button the press is the view’s', () => {
  const {log, controls, send} = bench();
  send('pointerdown', 150);
  assert.equal(controls.enabled, true);
  send('pointermove', 50);
  send('pointerup', 50);
  for (const more of [{shiftKey: true}, {button: 2}]) {
    send('pointerdown', 50, more);
    assert.equal(controls.enabled, true);
    send('pointermove', 90, more);
    send('pointerup', 90, more);
  }
  assert.deepEqual(log, []);
});

test('a press that does not move is a click, on a thing or past them', () => {
  const {log, controls, send} = bench();
  for (const x of [50, 150]) {
    send('pointerdown', x);
    send('pointerup', x);
  }
  assert.deepEqual(log, ['click sofa', 'click null']);
  assert.equal(controls.enabled, true);
});

test('a finger turns the view; rested on a thing it picks the thing up', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {log, controls, send} = bench();
  const finger = {pointerType: 'touch'};
  send('pointerdown', 50, finger);
  send('pointermove', 80, finger);
  mock.timers.tick(400);
  send('pointerup', 80, finger);
  assert.deepEqual([log, controls.enabled], [[], true], 'moved at once: the view turns');
  send('pointerdown', 50, finger);
  mock.timers.tick(400);
  assert.deepEqual([log, controls.enabled], [['start sofa'], false]);
  send('pointermove', 80, finger);
  send('pointerup', 80, finger);
  assert.deepEqual([log.slice(1), controls.enabled], [['move sofa 80', 'drop sofa'], true]);
  mock.timers.reset();
});

test('a mouse too rests on what is held; moved at once it turns the view', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {log, controls, send} = bench(true);
  send('pointerdown', 50);
  assert.equal(controls.enabled, true);
  send('pointermove', 80);
  mock.timers.tick(400);
  send('pointerup', 80);
  assert.deepEqual([log, controls.enabled], [[], true]);
  send('pointerdown', 50);
  mock.timers.tick(400);
  send('pointermove', 80);
  assert.deepEqual([log, controls.enabled], [['start sofa', 'move sofa 80'], false]);
  send('pointerup', 80);
  assert.equal(controls.enabled, true);
  send('pointerdown', 50);
  send('pointerup', 50);
  assert.deepEqual(log.slice(2), ['drop sofa', 'click sofa']);
  mock.timers.reset();
});

test('a second finger is a pinch: nothing is picked up', () => {
  mock.timers.enable({apis: ['setTimeout']});
  const {log, send} = bench();
  send('pointerdown', 50, {pointerType: 'touch'});
  send('pointerdown', 90, {pointerType: 'touch', pointerId: 2, isPrimary: false});
  mock.timers.tick(400);
  send('pointerup', 50, {pointerType: 'touch'});
  assert.deepEqual(log, []);
  mock.timers.reset();
});

test('Esc, or the browser taking the pointer, puts the thing back', () => {
  const {drag, log, controls, send} = bench();
  assert.equal(drag.cancel(), false, 'nothing in hand: Esc is for something else');
  send('pointerdown', 50);
  send('pointermove', 70);
  assert.equal(drag.cancel(), true);
  send('pointerup', 70);
  send('pointerdown', 50);
  send('pointermove', 70);
  send('pointercancel', 70);
  assert.deepEqual(
    log.filter(line => !line.startsWith('move')),
    ['start sofa', 'cancel sofa', 'start sofa', 'cancel sofa'],
  );
  assert.equal(controls.enabled, true);
});
