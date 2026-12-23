// "Report a problem": the facts that go with a report say where the user was (site or Home Assistant, mode, setup step,
// Preview, the floor of a home of several) and carry the page's errors.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contextWithoutPlan, reportContext} from './report-problem.ts';
import type {Editor} from './editor-types.ts';
import type {Plan} from '../core/types.ts';

// the browser's window, as the dialog reads it
Object.assign(globalThis, {innerWidth: 1280, innerHeight: 800, devicePixelRatio: 2});

/** An editor as far as the facts read it. */
function editorWith(plan: Partial<Plan>, more: {step?: string | null; look?: boolean} = {}): Editor {
  const fake = {
    plan: {rooms: [], ...plan},
    mode: {id: 'furniture'},
    path: {cur: () => more.step ?? null},
    look: () => more.look ?? false,
    themeName: () => 'dark',
  };
  return fake as unknown as Editor;
}

test('the facts of a home of one floor on our site: mode, step, rooms, no floor', () => {
  const ed = editorWith({rooms: [{id: 'r1'}, {id: 'r2'}] as Plan['rooms']}, {step: 'furniture'});
  const context = reportContext(ed, {}, ['TypeError: x']);
  assert.equal(context.where, 'site');
  assert.equal(context.mode, 'furniture');
  assert.equal(context.step, 'furniture');
  assert.equal(context.look, false);
  assert.equal(context.rooms, 2);
  assert.equal(context.floor, undefined);
  assert.equal(context.screen, '1280×800 @2x');
  assert.equal(context.theme, 'dark');
  assert.deepEqual(context.errors, ['TypeError: x']);
});

test('in Home Assistant, in Preview, on a floor of two: the floor shown and the AI build the home came from', () => {
  const plan = {
    rooms: [{id: 'r1'}] as Plan['rooms'],
    storey: {id: 'f0', name: 'Ground floor', level: 0},
    storeys: [{id: 'f1', name: 'Upstairs', level: 1, rooms: [{id: 'r2'}]}] as Plan['storeys'],
    source: {build: 'home-abc', round: 0},
  };
  const context = reportContext(editorWith(plan, {look: true}), {inHa: true}, []);
  assert.equal(context.where, 'ha');
  assert.equal(context.look, true);
  assert.equal(context.floor, 'Ground floor');
  assert.equal(context.floors, 2);
  assert.equal(context.rooms, 2);
  assert.equal(context.source, 'home-abc');
  assert.equal(context.step, undefined);
});

test('without the plan, the facts name nothing of the home: no floor name, no AI build', () => {
  const plan = {
    rooms: [{id: 'r1'}] as Plan['rooms'],
    storey: {id: 'f0', name: "Ann's floor", level: 0},
    storeys: [{id: 'f1', name: 'Upstairs', level: 1, rooms: []}] as unknown as Plan['storeys'],
    source: {build: 'home-abc', round: 0},
  };
  const context = contextWithoutPlan(reportContext(editorWith(plan), {inHa: true}, []));
  assert.equal(context.floor, undefined);
  assert.equal(context.source, undefined);
  assert.equal(context.floors, 2);
  assert.equal(context.rooms, 1);
});
