import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  builderNote,
  stepFacts,
  stepStatus,
  recordStep,
  stepReadyToFinish,
  lampWaits,
  lightsSkippedWhenDecided,
  setupStepOf,
  setupLeftOn,
} from './wizard-state.ts';
import {emptyPlan, migrate} from '../core/plan.ts';
import {createPath} from './wizard-path.ts';
import type {FurnitureItem, Plan, PlanLight, Room} from '../core/types.ts';
import type {Editor, PathStep} from './editor-types.ts';

// The tests give lamps, openings and the editor only the fields the code under test reads.
const lamp = (fields: Partial<PlanLight>): PlanLight => fields as PlanLight;
const fakeEditor = (fields: object): Editor => fields as Editor;

const room = (): Room => ({
  id: 'r',
  area: 'bedroom',
  polygon: [
    [0, 0],
    [6, 0],
    [6, 6],
    [0, 6],
  ],
});
test('finish hint: all rooms linked; undoing the last link removes it', () => {
  const p: Plan = {
    ...emptyPlan(),
    rooms: Array.from({length: 6}, (_, i) => ({
      ...room(),
      id: 'r' + i,
      area: i === 5 ? undefined : 'area' + i,
    })),
  };
  assert.equal(stepReadyToFinish(p, 'names'), false);
  p.rooms[5].noArea = true;
  assert.equal(stepReadyToFinish(p, 'names'), false);
  p.rooms[5].area = 'area5';
  assert.equal(stepReadyToFinish(p, 'names'), true);
  p.rooms[5].area = undefined;
  assert.equal(stepReadyToFinish(p, 'names'), false);
});
test('finish hint counts both zones and does not require linking shafts', () => {
  const r = room();
  const p: Plan = {...emptyPlan(), rooms: [r, {...room(), id: 'shaft', solid: true, area: undefined}]};
  r.zone = {a: [3, 0], b: [3, 6], left: true, area: null};
  assert.equal(stepReadyToFinish(p, 'names'), false);
  r.zone.area = 'kitchen';
  assert.equal(stepReadyToFinish(p, 'names'), true);
});
test('lights finish hint waits for confirmation and does not count skipped lamps as done', () => {
  const p: Plan = {...emptyPlan(), lights: [lamp({placed: true}), lamp({placed: true, draft: true})]};
  assert.equal(stepReadyToFinish(p, 'lights'), false);
  delete p.lights[1].draft;
  assert.equal(stepReadyToFinish(p, 'lights'), true);
  p.lights[1] = lamp({placed: false, skip: true});
  assert.equal(stepReadyToFinish(p, 'lights'), false);
});
test('an empty list and stages without an exact count do not prompt to finish', () => {
  const p = emptyPlan();
  assert.equal(stepReadyToFinish(p, 'names'), false);
  assert.equal(stepReadyToFinish(p, 'lights'), false);
  Object.assign(p, {rooms: [room()], openings: [{}], furniture: [{}], sensors: [{}], view: {}});
  const steps: PathStep[] = ['rect', 'split', 'open', 'furniture', 'sensors', 'fin'];
  for (const k of steps) assert.equal(stepReadyToFinish(p, k), false, k);
});
test('one insertion does not finish the whole stage; confirmation and deferral survive loading', () => {
  // a whole item: migrate leaves out one without a model or a place (plan-mend.ts)
  const bed: FurnitureItem = {id: 'bed', model: 'bed', x: 2, y: 2, w: 1.6, d: 2, h: 0.5, rot: 0};
  const p: Plan = {...emptyPlan(), rooms: [room()], furniture: [bed]};
  assert.equal(stepStatus(p, 'furniture'), 'in_progress');
  recordStep(p, 'furniture', 'confirmed');
  recordStep(p, 'open', 'deferred');
  const loaded = migrate(JSON.parse(JSON.stringify(p)));
  assert.equal(stepStatus(loaded, 'furniture'), 'confirmed');
  assert.equal(stepStatus(loaded, 'open'), 'deferred');
  loaded.furniture = [];
  assert.equal(stepStatus(loaded, 'furniture'), 'in_progress');
});
test('a draft and a skipped lamp do not count as confirmed lights', () => {
  const p: Plan = {
    ...emptyPlan(),
    lights: [lamp({placed: true, draft: true}), lamp({placed: false, skip: true})],
  };
  assert.equal(stepFacts(p, 'lights').ready, 0);
  assert.equal(stepFacts(p, 'lights').complete, false);
  recordStep(p, 'lights', 'confirmed');
  assert.equal(stepStatus(p, 'lights'), 'in_progress');
  p.lights = [lamp({placed: true})];
  assert.equal(stepStatus(p, 'lights'), 'confirmed');
  p.lights.push(lamp({placed: false}));
  assert.equal(stepStatus(p, 'lights'), 'in_progress');
});
test('linking counts both zones, and a skip does not turn into a link', () => {
  const r = room();
  const p: Plan = {...emptyPlan(), rooms: [r]};
  r.zone = {a: [3, 0], b: [3, 6], left: true, area: null};
  assert.deepEqual(stepFacts(p, 'names'), {total: 2, ready: 1, complete: false, started: true});
  r.zone.noArea = true;
  assert.equal(stepFacts(p, 'names').complete, false);
  r.zone.area = 'kitchen';
  assert.equal(stepFacts(p, 'names').complete, true);
});
test('shafts and small parts do not require linking, an empty lights list is allowed', () => {
  const p: Plan = {
    ...emptyPlan(),
    rooms: [
      room(),
      {...room(), solid: true, area: undefined},
      {
        id: 'tiny',
        polygon: [
          [0, 0],
          [0.1, 0],
          [0.1, 0.1],
          [0, 0.1],
        ],
      },
    ],
  };
  assert.equal(stepFacts(p, 'names').total, 1);
  assert.equal(stepFacts(p, 'names').complete, true);
  assert.equal(stepFacts(p, 'lights').complete, true);
  assert.equal(stepStatus(p, 'lights'), 'not_started');
  recordStep(p, 'lights', 'confirmed');
  assert.equal(stepStatus(p, 'lights'), 'confirmed');
});
test('the outline is finished by drawing, a single room requires explicit confirmation', () => {
  const p: Plan = {...emptyPlan(), rooms: [room()]};
  assert.equal(stepStatus(p, 'rect'), 'confirmed');
  assert.equal(stepStatus(p, 'split'), 'in_progress');
  recordStep(p, 'split', 'confirmed');
  assert.equal(stepStatus(p, 'split'), 'confirmed');
});

test('navigation goes forward, resume returns to deferred steps, migration does not count partial lights as done', () => {
  const p: Plan = {...emptyPlan(), id: 'p', rooms: [room()], lights: [lamp({placed: true, draft: true})]};
  const ed = fakeEditor({
    plan: p,
    hints: {count: (k: string) => (k === 'pass:p:lights' ? 1 : 0)},
    wizard: {get: () => null},
    history: {amend: () => {}},
    modes: {rooms: {}, lights: {}, furniture: {}, sensors: {}},
  });
  const path = createPath(ed);
  let next: string | undefined;
  path.go = k => (next = k);
  path.finale = () => (next = 'fin');
  assert.equal(path.status('lights'), 'deferred');
  path.after('open', {defer: true});
  assert.equal(next, 'names');
  assert.equal(path.status('open'), 'deferred');
  path.after('split');
  path.resume();
  assert.equal(next, 'open');
  path.after('lights', {defer: true});
  assert.equal(next, 'fin');
  path.after('sensors');
  assert.equal(next, 'fin');
});

test('after the main steps — a question about readings on the walls; once skipped, it is not asked again', () => {
  const p: Plan = {...emptyPlan(), id: 'p', rooms: [room()]};
  const ed = fakeEditor({
    plan: p,
    hints: {count: () => 0},
    wizard: {get: () => null},
    history: {amend: () => {}},
    modes: {rooms: {}, lights: {}, furniture: {}, sensors: {available: () => true}},
  });
  const path = createPath(ed);
  let next: string | undefined;
  path.go = k => (next = k);
  path.finale = () => (next = 'fin');
  path.ask = () => (next = 'ask');
  path.after('lights', {defer: true});
  assert.equal(next, 'ask');
  path.resume();
  assert.equal(next, 'split'); // mandatory steps not passed — go to them first
  recordStep(p, 'sensors', 'deferred');
  path.after('lights');
  assert.equal(next, 'fin'); // “Skip” — the step is deferred
  ed.modes.sensors.available = () => false;
  recordStep(p, 'sensors', 'in_progress');
  path.after('lights');
  assert.equal(next, 'fin'); // nothing to show — does not ask
});

test('after the lights, devices and readings already done (the AI build placed them) are opened in turn, then the summary', () => {
  // one device and one reading on the plan: the steps are done, not only marked
  const p: Plan = {
    ...emptyPlan(),
    id: 'p',
    rooms: [room()],
    devices: [{id: 'ac'}] as Plan['devices'],
    sensors: [{id: 't'}] as Plan['sensors'],
  };
  recordStep(p, 'devices', 'confirmed');
  recordStep(p, 'sensors', 'confirmed');
  const ed = fakeEditor({
    plan: p,
    hints: {count: () => 0},
    wizard: {get: () => null},
    history: {amend: () => {}},
    modes: {
      rooms: {},
      lights: {},
      furniture: {},
      devices: {available: () => true},
      sensors: {available: () => true},
    },
  });
  const path = createPath(ed);
  let next: string | undefined;
  path.go = k => (next = k);
  path.finale = () => (next = 'fin');
  path.after('lights');
  assert.equal(next, 'devices');
  path.after('devices');
  assert.equal(next, 'sensors');
  path.after('sensors');
  assert.equal(next, 'fin');
  // a skipped one is not opened again
  recordStep(p, 'devices', 'deferred');
  path.after('lights');
  assert.equal(next, 'sensors');
});

test('lights: lamps from areas that are not on the plan do not block finishing the step', () => {
  const p: Plan = {
    ...emptyPlan(),
    rooms: [
      {
        id: 'r',
        area: 'bed',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3],
        ],
      },
    ],
    lights: [
      lamp({area: 'bed', placed: true}),
      lamp({area: 'kids', placed: false}),
      lamp({area: 'bed', placed: false}),
    ],
  };
  assert.deepEqual(
    [stepFacts(p, 'lights').ready, stepFacts(p, 'lights').total],
    [1, 2],
    'the kids room lamp waits for its room',
  );
  assert.equal(lampWaits(p, p.lights[1]), true);
  assert.equal(lampWaits(p, p.lights[2]), false);
  p.lights[2].placed = true;
  assert.equal(stepFacts(p, 'lights').complete, true);
  p.rooms.push({
    id: 'k',
    area: 'kids',
    polygon: [
      [4, 0],
      [8, 0],
      [8, 3],
      [4, 3],
    ],
  });
  assert.equal(stepFacts(p, 'lights').complete, false, 'the kids room is linked — its lamp counts again');
});

test('skipping a lamp of a room that is not on the plan does not add it to the count', () => {
  const p: Plan = {
    ...emptyPlan(),
    rooms: [
      {
        id: 'bed',
        area: 'bed',
        polygon: [
          [0, 0],
          [3, 0],
          [3, 3],
          [0, 3],
        ],
      } as Room,
    ],
    lights: [lamp({area: 'bed', placed: true}), lamp({area: 'kids', placed: false})],
  };
  assert.equal(stepFacts(p, 'lights').total, 1);
  p.lights[1].skip = true;
  assert.equal(stepFacts(p, 'lights').total, 1, 'still one: the kids room lamp still waits for its room');
  assert.equal(lampWaits(p, p.lights[1]), true);
});

test('lights all decided with some skipped: the summary counts the skipped ones; a light still open: none', () => {
  const p: Plan = {...emptyPlan(), lights: [lamp({placed: true}), lamp({placed: false, skip: true})]};
  assert.equal(lightsSkippedWhenDecided(p), 1);
  p.lights.push(lamp({placed: true, draft: true}));
  assert.equal(lightsSkippedWhenDecided(p), 0, 'a draft is still open');
  p.lights = [lamp({placed: true})];
  assert.equal(lightsSkippedWhenDecided(p), 0, 'nothing skipped: the usual summary');
});

test("a floor's saved place in the setup names its step", () => {
  assert.equal(setupStepOf({}), 'split');
  assert.equal(setupStepOf({open: true, names: false}), 'open');
  assert.equal(setupStepOf({open: true, names: true}), 'names');
  assert.equal(setupStepOf({furn: true}), 'furniture');
  assert.equal(setupStepOf({lights: true, at: 'light.lamp'}), 'lights');
  assert.equal(setupStepOf({dev: true}), 'devices');
  assert.equal(setupStepOf({sens: true, viewSkip: true}), 'sensors');
});

test('a floor still to set up: nothing drawn, or a main step neither done nor put off', () => {
  const steps = ['split', 'open', 'names'] as const;
  assert.equal(setupLeftOn(emptyPlan(), steps), true);
  // drawn by the AI build, its plan steps marked done, the rooms not linked yet
  const built: Plan = {...emptyPlan(), rooms: [room()], openings: [{id: 'o'} as Plan['openings'][number]]};
  built.rooms[0].area = undefined;
  recordStep(built, 'split', 'confirmed');
  recordStep(built, 'open', 'confirmed');
  assert.equal(setupLeftOn(built, steps), true);
  // linking put off: passed
  recordStep(built, 'names', 'deferred');
  assert.equal(setupLeftOn(built, steps), false);
});

test("the statistics get the steps' statuses and the whole home's counts, never a name or a place", () => {
  const bed = {id: 'f1', model: 'bed', room: 'r'} as FurnitureItem;
  const p: Plan = {
    ...emptyPlan(),
    name: 'Flat on Main Street',
    rooms: [{...room(), name: "Anna's room"}],
    furniture: [bed],
    lights: [lamp({placed: true}), lamp({placed: false})],
  };
  recordStep(p, 'rect', 'confirmed');
  recordStep(p, 'split', 'confirmed');
  recordStep(p, 'open', 'deferred');
  recordStep(p, 'names', 'in_progress');
  p.storeys = [
    {
      ...emptyPlan(),
      id: 'up',
      name: 'First floor',
      level: 1,
      rooms: [{...room(), id: 'r2'}],
      furniture: [bed, bed],
    },
  ];
  const note = builderNote(p, false);
  assert.deepEqual(note, {
    steps: {
      rect: 'done',
      split: 'done',
      open: 'later',
      names: 'started',
      furniture: 'started',
      lights: 'started',
    },
    dashboard: false,
    counts: {rooms: 2, furniture: 3, lights: 1, devices: 0, sensors: 0},
  });
  const told = JSON.stringify(note);
  assert.ok(!told.includes('Main Street') && !told.includes('Anna'), 'no name of the home or a room');
  assert.equal(builderNote(emptyPlan(), null).dashboard, null, 'the site has no dashboard');
  assert.deepEqual(builderNote(emptyPlan(), null).steps, {}, 'nothing begun');
});
