import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan, migrate, PLAN_VERSION} from './plan.ts';
import {FloorIdError, readPlan} from './plan-file.ts';
import type {Plan} from './types.ts';

const plan = () =>
  migrate({
    rooms: [
      {
        id: 'r',
        name: 'Room',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 5],
          [0, 5],
        ],
      },
    ],
    openings: [{kind: 'door', a: [1, 0], b: [1.8, 0]}],
  });
test('the file keeps finishes, the lights draft, sensors, the view and wizard steps', () => {
  const p = plan();
  Object.assign(p.rooms[0], {
    floor: 'oak',
    floorTint: '#123456',
    wall: 'paint',
    wf: [{k: 'tile', tint: '#eeeeee'}],
    wt: [0.2, null, 0.12],
    zone: {a: [3, 0], b: [3, 5], area: 'kitchen', left: true},
  });
  p.lights = [
    {
      id: 'l',
      room: 'r',
      points: [[2, 2]],
      segments: [],
      draft: true,
      placed: true,
      was: {
        k: 'r',
        s: JSON.stringify([
          ['id', 'l'],
          ['placed', false],
          ['points', []],
          ['segments', []],
        ]),
      },
    },
  ];
  p.sensors = [{id: 's', entity: 'sensor.temp', room: 'r', at: [1, 0], under: 'another', label: 'T', k: 1.5}];
  p.sensorSkip = ['sensor.humidity'];
  p.view = {t: [1, 0, 2], theta: 0.2, phi: 0.8, fit: [8, 5]};
  // an object form no code writes: the file keeps whatever its steps hold
  Object.assign(p, {onboarding: {steps: {lights: {status: 'in_progress'}}}});
  assert.deepEqual(readPlan(JSON.stringify(p)), p);
});
test('old files with coordinate openings and an empty plan are supported', () => {
  const p = readPlan(
    JSON.stringify({
      rooms: [
        {
          id: 'r',
          polygon: [
            [0, 0],
            [6, 0],
            [6, 5],
            [0, 5],
          ],
        },
      ],
      openings: [{kind: 'door', a: [1, 0], b: [1.8, 0]}],
    }),
  );
  assert.equal(p.openings[0].at.room, 'r');
  assert.ok(p.id);
  assert.deepEqual(readPlan(JSON.stringify(emptyPlan())).rooms, []);
});
test('older unit hints disappear on import without rescaling or changing the source', () => {
  const home = {...plan(), docArea: 62.37};
  assert.equal('units' in emptyPlan(), false);
  assert.equal('units' in home, false);
  assert.deepEqual(readPlan(JSON.stringify(home)), home);
  for (const units of ['m', 'ft']) {
    const saved = {...structuredClone(home), units};
    assert.deepEqual(readPlan(JSON.stringify(saved)), home);
    assert.deepEqual(migrate(saved), home);
    assert.equal(saved.units, units);
  }
});
test('foreign JSON, invalid data and future versions are rejected before opening', () => {
  for (const text of ['{', 'null', 'true', '42', '"hello"', '[]', '{}', '{"hello":"world"}'])
    assert.throws(() => readPlan(text), text);
  // Each change breaks the plan; Object.assign puts in the values a plan's type does not allow.
  const bad: Array<(p: Plan) => unknown> = [
    p => (p.version = PLAN_VERSION + 1),
    p => Object.assign(p, {units: 'cm'}),
    p => Object.assign(p, {rooms: null}),
    p => p.rooms.push({...p.rooms[0]}),
    p => (p.rooms[0].polygon = [[0, 0]]),
    p => Object.assign(p.rooms[0].polygon, {0: ['0', 0]}),
    p => Object.assign(p, {furniture: [null]}),
    p => Object.assign(p, {furniture: [{id: 'f', model: 'bed', x: '2', y: 1, w: 2, d: 1, h: 1}]}),
    p => Object.assign(p, {lights: [{id: 'l', points: [null]}]}),
    p => Object.assign(p, {lights: [{id: 'l', was: {s: 'broken'}}]}),
    p => (p.openings[0].at.edge = 99),
    p => Object.assign(p.openings[0].at, {s0: null}),
    p => Object.assign(p, {sensors: [{id: 's', at: 1}]}),
    p => Object.assign(p, {onboarding: {steps: null}}),
    p => Object.assign(p, {view: {t: [0, 0, 0], fit: 2}}),
  ];
  for (const change of bad) {
    const p = plan();
    change(p);
    assert.throws(() => readPlan(JSON.stringify(p)));
  }
  // A device that is not an object, and null for an optional number: the file's own error, not one the check trips over.
  const malformed: Array<(p: Plan) => unknown> = [
    p => Object.assign(p, {devices: [null]}),
    p => Object.assign(p, {devices: [5]}),
    p => Object.assign(p.openings[0], {bottom: null}),
    p => Object.assign(p, {docArea: null}),
    p => Object.assign(p, {wall: {outer: null}}),
  ];
  for (const change of malformed) {
    const p = plan();
    change(p);
    assert.throws(() => readPlan(JSON.stringify(p)), {message: 'Invalid plan file'}, change.toString());
  }
});
test('furniture colors: named and custom #rrggbb (a rug also has a border color) are kept; malformed ones are rejected', () => {
  const rug = {id: 'f', model: 'rug', x: 2, y: 2, w: 2, d: 1.4, h: 0.012, rot: 0};
  const p = plan();
  p.furniture = [
    {...rug, color: '#b8b1a5', color2: '#978E80'},
    {...rug, id: 'g', model: 'bed', color: 'oak'},
    {...rug, id: 'h', model: 'tv'},
  ];
  assert.deepEqual(readPlan(JSON.stringify(p)), p);
  for (const bad of ['#b8b1a', '#b8b1a5ff', 'b8b1a5', '#gggggg', 'rgb(1,2,3)', 'Oak', '', 5, true, {}])
    for (const k of ['color', 'color2']) {
      const q = plan();
      q.furniture = [{...rug, [k]: bad}];
      assert.throws(() => readPlan(JSON.stringify(q)), `${k}: ${JSON.stringify(bad)}`);
    }
});
test("a rug's pattern is kept, one this editor does not know too (drawn as its own look); a pattern that is not text is rejected", () => {
  const rug = {id: 'f', model: 'rug', x: 2, y: 2, w: 2, d: 1.4, h: 0.012, rot: 0};
  const p = plan();
  p.furniture = [
    {...rug, pat: 'tiles', color2: '#3a4a6b'},
    {...rug, id: 'g', pat: 'paisley'},
  ];
  assert.deepEqual(readPlan(JSON.stringify(p)), p);
  for (const bad of [5, true, {}, ['tiles']]) {
    // written as a file would have it: the plan's types do not allow it
    const file = JSON.stringify({...plan(), furniture: [{...rug, pat: bad}]});
    assert.throws(() => readPlan(file), `pat: ${JSON.stringify(bad)}`);
  }
});
test("a rug's own pattern is kept as it is, odd values in it too (left out when drawn); one that is not an object is rejected", () => {
  const rug = {id: 'f', model: 'rug', x: 2, y: 2, w: 2, d: 1.4, h: 0.012, rot: 0};
  const p = plan();
  p.furniture = [
    {...rug, pat: 'oriental', patSpec: {layers: [{shape: 'medallion', color: 1, form: 'circle', size: 0.3}]}},
    {...rug, id: 'g', pat: 'lattice', patSpec: {layers: [{shape: 'paisley', size: 'big'}]} as never},
  ];
  assert.deepEqual(readPlan(JSON.stringify(p)), p);
  for (const bad of [5, true, 'oriental', [{shape: 'dots'}]]) {
    const file = JSON.stringify({...plan(), furniture: [{...rug, patSpec: bad}]});
    assert.throws(() => readPlan(file), `patSpec: ${JSON.stringify(bad)}`);
  }
});
test("a kitchen's fronts are kept, a style this editor does not know too (drawn plain); fronts that are not text are rejected", () => {
  const sink = {id: 'f', model: 'kitchenSink', x: 2, y: 2, w: 0.6, d: 0.6, h: 0.9, rot: 0};
  const p = plan();
  p.furniture = [
    {...sink, fronts: 'fluted'},
    {...sink, id: 'g', fronts: 'shaker'},
  ];
  assert.deepEqual(readPlan(JSON.stringify(p)), p);
  for (const bad of [5, true, {}, ['panel']]) {
    // written as a file would have it: the plan's types do not allow it
    const file = JSON.stringify({...plan(), furniture: [{...sink, fronts: bad}]});
    assert.throws(() => readPlan(file), `fronts: ${JSON.stringify(bad)}`);
  }
});
test("a sofa bed's style is kept, one this editor does not know too (drawn as its own look); a style that is not text is rejected", () => {
  const sofaBed = {id: 'f', model: 'sofaBed', x: 2, y: 2, w: 2, d: 1, h: 0.85, rot: 0};
  const p = plan();
  p.furniture = [
    {...sofaBed, style: 'scandi'},
    {...sofaBed, id: 'g', style: 'futon'},
  ];
  assert.deepEqual(readPlan(JSON.stringify(p)), p);
  for (const bad of [5, true, {}, ['low']]) {
    // written as a file would have it: the plan's types do not allow it
    const file = JSON.stringify({...plan(), furniture: [{...sofaBed, style: bad}]});
    assert.throws(() => readPlan(file), `style: ${JSON.stringify(bad)}`);
  }
});
test('overlapping rooms can be opened and fixed; the file check does not replace the geometry check', () => {
  const p = plan();
  p.rooms.push({...p.rooms[0], id: 'overlap'});
  assert.equal(readPlan(JSON.stringify(p)).rooms.length, 2);
});

test('floor IDs must identify exactly one floor before a file can replace the home', () => {
  const file = (id: string) =>
    JSON.stringify({rooms: [], storeys: [{id, name: 'Other', level: 1, rooms: []}]});
  for (const id of ['main', '', 'a/b', '..', 'a\n', 'a'.repeat(65)])
    assert.throws(() => readPlan(file(id)), FloorIdError);
  for (const id of ['s1', 'ground', 'Upper_Floor-1', 'a'.repeat(64)])
    assert.equal(readPlan(file(id)).storeys?.[0].id, id);
  assert.throws(
    () => readPlan(JSON.stringify({rooms: [], storey: {id: 'ground'}, storeys: [{id: 'ground'}]})),
    FloorIdError,
  );
});
