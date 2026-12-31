import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PLAN_VERSION, newerPlanText} from '../core/plan-format.ts';
import {planFileOpener} from './open-plan-file.ts';
import {dismissibleBanner} from './ui.ts';
import type {EditorFlows} from './editor-types.ts';

function driveway(drop: number, version = PLAN_VERSION): File {
  const polygon = [
    [0, 0],
    [6, 0],
    [6, 8],
    [0, 8],
  ];
  const yard = {
    boundary: polygon,
    surface: 'grass',
    fences: ['wood', 'wood', 'wood', 'wood'],
    height: 1.6,
    stonePosts: true,
    gates: [],
    plants: [],
    beds: [{polygon, surface: 'paving', ramp: {edge: 2, drop}}],
  };
  return new File([JSON.stringify({version, rooms: [], yard})], 'plan.json');
}

function editor(takePlan: EditorFlows['takePlan']) {
  let message = '';
  let gotIt: (() => void) | undefined;
  const banner = dismissibleBanner((text, buttons) => {
    message = text ?? '';
    const button = buttons?.[0];
    gotIt = Array.isArray(button) ? button[1] : undefined;
  });
  return {open: planFileOpener(banner, takePlan), banner, message: () => message, dismiss: () => gotIt?.()};
}

test('the file error stays on rejection or cancel and goes when the corrected plan opens', async () => {
  const opened: number[] = [];
  const ed = editor(async (plan, why) => {
    assert.equal(why, 'file');
    assert.equal(ed.message(), "This isn't a plan file.");
    opened.push(plan.yard!.beds[0].ramp!.drop);
  });
  await ed.open(driveway(9));
  await ed.open(driveway(9));
  await ed.open();
  assert.deepEqual(opened, []);
  assert.equal(ed.message(), "This isn't a plan file.");
  await ed.open(driveway(2.8));
  assert.deepEqual(opened, [2.8]);
  assert.equal(ed.message(), '');
});

test('a newer format has its own warning and a valid retry also clears it', async () => {
  let opened = 0;
  const ed = editor(async () => {
    opened++;
  });
  await ed.open(driveway(2.8, PLAN_VERSION + 1));
  assert.equal(opened, 0);
  assert.equal(ed.message(), newerPlanText());
  await ed.open(driveway(2.8));
  assert.equal(opened, 1);
  assert.equal(ed.message(), '');
});

test('a retry never dismisses another hint, even after Got it or while replacing the plan', async () => {
  for (const dismiss of [false, true]) {
    const ed = editor(async () => {
      ed.banner('Another hint');
    });
    await ed.open(driveway(9));
    if (dismiss) {
      ed.dismiss();
      assert.equal(ed.message(), '');
    }
    await ed.open(driveway(2.8));
    assert.equal(ed.message(), 'Another hint');
  }
});

test('a failed replacement keeps the rejection and a late success leaves a newer rejection alone', async () => {
  let fail = true;
  const ed = editor(async () => {
    if (fail) throw new Error('Replacement failed');
    await ed.open(driveway(2.8, PLAN_VERSION + 1));
  });
  await ed.open(driveway(9));
  await assert.rejects(ed.open(driveway(2.8)), /Replacement failed/);
  assert.equal(ed.message(), "This isn't a plan file.");
  fail = false;
  await ed.open(driveway(2.8));
  assert.equal(ed.message(), newerPlanText());
  ed.dismiss();
  assert.equal(ed.message(), '');
});

test('invalid and duplicate floor IDs preserve the home until a valid file replaces it', async () => {
  const opened: string[] = [];
  const ed = editor(async plan => {
    assert.ok(plan.name);
    opened.push(plan.name);
  });
  const file = (fields: object) =>
    new File([JSON.stringify({name: 'Garden', rooms: [], ...fields})], 'plan.json');
  await ed.open(file({storey: {id: 'bad id'}}));
  const warning = 'Check the floor IDs. The current plan is unchanged.';
  assert.equal(ed.message(), warning);
  await ed.open(file({storeys: [{id: 'main', rooms: []}]}));
  await ed.open();
  assert.equal(ed.message(), warning);
  assert.deepEqual(opened, []);
  await ed.open(file({storey: {id: 'ground'}}));
  assert.deepEqual(opened, ['Garden']);
  assert.equal(ed.message(), '');
});
