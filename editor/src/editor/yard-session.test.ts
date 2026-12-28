import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan} from '../core/plan.ts';
import type {Plan, Yard} from '../core/types.ts';
import {createHistory, type PlanHistory} from './history.ts';
import {yardSession} from './yard-session.ts';

function setup(existing: boolean): {
  ed: {plan: Plan; history: PlanHistory; commit(): void};
  yard: Yard;
  writes: Plan[];
  session: ReturnType<typeof yardSession>;
} {
  const plan = emptyPlan();
  const yard: Yard = {
    boundary: [
      [0, 0],
      [12, 0],
      [12, 10],
      [0, 10],
    ],
    surface: 'grass',
    height: 1.5,
    stonePosts: false,
    fences: ['wood', 'wood', 'wood', 'wood'],
    plants: [],
    beds: [],
    gates: [],
  };
  if (existing) plan.yard = structuredClone(yard);
  const history = createHistory();
  const writes: Plan[] = [];
  history.save = value => {
    writes.push(structuredClone(value));
    return true;
  };
  history.reset(plan);
  const ed = {plan, history, commit: () => history.commit(plan)};
  return {ed, yard, writes, session: yardSession(ed, yard)};
}

test('completed edits are saved, an unfinished move is not, and Apply groups them for undo', () => {
  const {ed, yard, writes, session} = setup(true);
  yard.height = 2;
  session.save(yard);
  yard.boundary[0][0] = -1;
  assert.equal(ed.plan.yard?.boundary[0][0], 0);
  assert.equal(writes.at(-1)?.yard?.height, 2);
  session.save(yard);
  assert.equal(writes.at(-1)?.yard?.boundary[0][0], -1);
  assert.equal(ed.history.size().steps, 1);
  session.apply(yard);
  assert.equal(ed.history.size().steps, 2);
  assert.equal(ed.history.undo()?.yard?.height, 1.5);
  assert.deepEqual(ed.history.redo()?.yard, yard);
});

test('cancelling, undoing the first edit or deleting a new plot removes its autosave without a house step', () => {
  for (const action of ['cancel', 'undo', 'delete']) {
    const {session, ed, writes, yard} = setup(false);
    assert.equal(ed.plan.yard, undefined);
    const initial = structuredClone(yard);
    yard.stonePosts = true;
    session.save(yard);
    assert.equal(writes.at(-1)?.yard?.stonePosts, true);
    if (action === 'cancel') session.cancel();
    if (action === 'undo') session.save(initial);
    if (action === 'delete') session.apply();
    assert.equal(writes.at(-1)?.yard, undefined);
    assert.equal(ed.plan.yard, undefined);
    assert.equal(ed.history.size().steps, 1);
  }
});

test('Cancel restores the original plot, and only the plot', () => {
  const {ed, yard, writes, session} = setup(true);
  yard.height = 2;
  session.save(yard);
  ed.plan.id = 'same-plan';
  session.cancel();
  assert.equal(writes.at(-1)?.yard?.height, 1.5);
  assert.equal(writes.at(-1)?.id, 'same-plan');
});

test('a replaced plan or plot is never overwritten by save, cancel or apply', () => {
  for (const replacePlan of [true, false]) {
    const {ed, yard, writes, session} = setup(true);
    yard.height = 2;
    session.save(yard);
    if (replacePlan) ed.plan = {...ed.plan};
    else ed.plan.yard = {...yard, height: 3};
    assert.equal(session.current(), false);
    session.save(yard);
    session.cancel();
    session.apply(yard);
    assert.equal(writes.length, 2);
    assert.equal(ed.plan.yard?.height, replacePlan ? 2 : 3);
    assert.equal(ed.history.size().steps, 1);
  }
});
