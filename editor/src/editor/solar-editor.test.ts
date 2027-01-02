import assert from 'node:assert/strict';
import test from 'node:test';
import {readPlan} from '../core/plan-file.ts';
import {roofShapes} from '../core/roof.ts';
import {laidSolar} from '../core/solar-panels.ts';
import type {Point} from '../core/types.ts';
import {setUnits, unitChoice} from '../core/units.ts';
import type {Editor} from './editor-types.ts';
import {moved, nudgeStep} from './nudge.ts';
import {createSolarEditor} from './solar-editor.ts';

for (const kind of [undefined, 'plate'] as const) {
  test(`arrows keep inch steps on a flat roof for a ${kind ?? 'panel'} while dragging still rounds to centimetres`, t => {
    const plan = readPlan(
      JSON.stringify({
        rooms: [
          {
            id: 'room',
            polygon: [
              [0, 0],
              [10, 0],
              [10, 6],
              [0, 6],
            ],
          },
        ],
        roof: {form: 'flat', solar: {blocks: [{kind, at: [5, 3], rows: 1, perRow: 1}]}},
      }),
    );
    const roof = roofShapes(plan, plan.roof!, () => null);
    const shapes = (): typeof roof => roof;
    // The editor registers window listeners for 3D drags. Here we select and move on the plan.
    const original = Object.getOwnPropertyDescriptor(globalThis, 'addEventListener');
    const before = unitChoice();
    t.after(() => {
      setUnits(before);
      if (original) Object.defineProperty(globalThis, 'addEventListener', original);
      else Reflect.deleteProperty(globalThis, 'addEventListener');
    });
    const noop = (): void => {};
    Object.defineProperty(globalThis, 'addEventListener', {value: noop, configurable: true});
    const ed = {
      plan,
      update: noop,
      mode: {refresh: noop},
      draw: noop,
      commit: noop,
      commitNudge: noop,
    } as unknown as Editor;
    const solar = createSolarEditor({ed, shapes, addTo: shapes, isIn3d: () => false});
    const press = (key: string, shiftKey = false): void => {
      const step = nudgeStep({key, shiftKey, altKey: false, ctrlKey: false, metaKey: false});
      assert.ok(step && solar.nudge(step));
    };
    const check = (expected: Point): void => {
      const group = plan.roof!.solar!;
      assert.deepEqual(group.blocks[0].at, expected);
      assert.deepEqual(laidSolar(roof, group)[0].place, expected);
    };
    setUnits('ft');
    assert.ok(solar.down({} as PointerEvent, [5, 3]));
    solar.dropped();
    ed.drag = null;
    press('ArrowRight');
    check([5.0254, 3]);
    for (let i = 1; i < 12; i++) press('ArrowRight');
    check([5.3048, 3]);
    press('ArrowLeft', true);
    check([5, 3]);
    press('ArrowDown');
    setUnits('m');
    press('ArrowRight');
    press('ArrowUp', true);
    check([5.01, 3.0746]);
    const reopened = readPlan(JSON.stringify(plan));
    assert.deepEqual(reopened.roof!.solar!.blocks[0].at, [5.01, 3.0746]);

    assert.ok(solar.down({} as PointerEvent, [5.01, 3.0746]));
    solar.move([5.1234, 3.4567]);
    solar.up();
    check([5.12, 3.46]);
  });
}

test('arrows pressed on at the edge of a flat roof do not take a block along it', () => {
  const polygon: Point[] = [
    [0, 0],
    [10, 0],
    [10, 6],
    [0, 6],
  ];
  for (const kind of [undefined, 'plate'] as const) {
    const pushes: Array<[axis: 0 | 1, step: Point]> = [
      [0, [0.3048, 0]],
      [0, [-0.3048, 0]],
      [1, [0, 0.3048]],
      [1, [0, -0.3048]],
    ];
    for (const [axis, step] of pushes) {
      const at: Point = [5.0254, 3.0254];
      const plan = readPlan(
        JSON.stringify({
          rooms: [{id: 'room', polygon}],
          roof: {form: 'flat', solar: {blocks: [{kind, at, rows: 1, perRow: 1}]}},
        }),
      );
      const roof = roofShapes(plan, plan.roof!, () => null);
      const block = plan.roof!.solar!.blocks[0];
      for (let i = 0; i < 60; i++) block.at = moved(laidSolar(roof, plan.roof!.solar)[0].place, step);
      const {place} = laidSolar(roof, plan.roof!.solar)[0];
      assert.ok(Math.abs(place[axis] - at[axis]) > 1, 'it went as far as the edge');
      assert.ok(Math.abs(place[1 - axis] - at[1 - axis]) < 1e-4, `${kind ?? 'panel'} ${step}: ${place}`);
    }
  }
});

for (const form of ['flat', 'shed'] as const) {
  test(`arrows pressed on against another block leave a block still on a ${form} roof`, () => {
    for (const [key, x] of [
      ['ArrowLeft', 2.5],
      ['ArrowRight', 7.5],
    ] as const) {
      for (const step of [0.01, 0.1, 0.0254, 0.3048]) {
        const plan = readPlan(
          JSON.stringify({
            rooms: [
              {
                id: 'room',
                polygon: [
                  [0, 0],
                  [10, 0],
                  [10, 6],
                  [0, 6],
                ],
              },
            ],
            roof: {
              form,
              solar: {
                blocks: [
                  {at: [x, 3], rows: 1, perRow: 1},
                  {at: [5, 3], rows: 1, perRow: 2},
                ],
              },
            },
          }),
        );
        const roof = roofShapes(plan, plan.roof!, () => null);
        const {solar} = plan.roof!;
        const block = solar!.blocks[1];
        const way = key === 'ArrowLeft' ? -1 : 1;
        const places = Array.from({length: 120}, () => {
          block.at = moved(laidSolar(roof, solar)[1].place, [way * step, 0]);
          return block.at;
        });
        const last = places.slice(-12);
        assert.ok(
          last.every(at => at[0] === last[0][0] && at[1] === last[0][1]),
          `${key} ${step}: ${last.map(at => at.join()).join(' ')}`,
        );
      }
    }
  });
}
