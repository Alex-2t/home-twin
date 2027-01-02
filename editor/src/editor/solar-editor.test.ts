import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {readPlan} from '../core/plan-file.ts';
import {roofShapes} from '../core/roof.ts';
import {laidSolar} from '../core/solar-panels.ts';
import type {Plan, Point, RoofPlan, SolarBlock} from '../core/types.ts';
import {setUnits, unitChoice} from '../core/units.ts';
import type {Editor} from './editor-types.ts';
import {nudgeStep} from './nudge.ts';
import {createSolarEditor, type SolarEditor} from './solar-editor.ts';

interface Bench {
  plan: Plan;
  solar: SolarEditor;
  /** A block as the plan keeps it. */
  saved: (index: number) => Point;
  /** Where a block lies. */
  place: (index: number) => Point;
  press: (key: string, shiftKey?: boolean) => void;
  /** The steps the arrows have given the history. */
  steps: () => number;
}

/** The last block of a 10 × 6 m roof chosen on the plan, for the arrows. */
function bench(t: TestContext, form: RoofPlan['form'], blocks: SolarBlock[]): Bench {
  const polygon: Point[] = [
    [0, 0],
    [10, 0],
    [10, 6],
    [0, 6],
  ];
  const plan = readPlan(JSON.stringify({rooms: [{id: 'room', polygon}], roof: {form, solar: {blocks}}}));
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
  let steps = 0;
  const ed = {
    plan,
    update: noop,
    mode: {refresh: noop},
    draw: noop,
    commit: noop,
    commitNudge: () => steps++,
  } as unknown as Editor;
  const solar = createSolarEditor({ed, shapes, addTo: shapes, isIn3d: () => false});
  const laid = (index: number) => laidSolar(roof, plan.roof!.solar).find(block => block.index === index)!;
  const [x, y] = laid(blocks.length - 1).panels[0].middle;
  assert.ok(solar.down({} as PointerEvent, [x, y]));
  solar.dropped();
  ed.drag = null;
  return {
    plan,
    solar,
    saved: index => plan.roof!.solar!.blocks[index].at,
    place: index => laid(index).place,
    press(key, shiftKey = false) {
      const step = nudgeStep({key, shiftKey, altKey: false, ctrlKey: false, metaKey: false});
      assert.ok(step && solar.nudge(step));
    },
    steps: () => steps,
  };
}

for (const kind of [undefined, 'plate'] as const) {
  test(`arrows keep inch steps on a flat roof for a ${kind ?? 'panel'} while dragging still rounds to centimetres`, t => {
    const {plan, solar, saved, place, press} = bench(t, 'flat', [{kind, at: [5, 3], rows: 1, perRow: 1}]);
    const check = (expected: Point): void => {
      assert.deepEqual(saved(0), expected);
      assert.deepEqual(place(0), expected);
    };
    setUnits('ft');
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

const ARROW_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'] as const;

for (const units of ['ft', 'm'] as const) {
  test(`arrows pressed on at the edge of a flat roof take a block there and leave it still, in ${units}`, t => {
    for (const kind of [undefined, 'plate'] as const) {
      for (const key of ARROW_KEYS) {
        const at: Point = [5.0254, 3.0254];
        const {saved, place, press, steps} = bench(t, 'flat', [{kind, at, rows: 1, perRow: 1}]);
        const axis = key === 'ArrowLeft' || key === 'ArrowRight' ? 0 : 1;
        setUnits(units);
        for (let i = 0; i < 60; i++) press(key, true);
        const [there, kept, made] = [place(0), saved(0), steps()];
        const name = `${kind ?? 'panel'} ${key}: ${there}`;
        assert.ok(Math.abs(there[axis] - at[axis]) > 1, `it went as far as the edge, ${name}`);
        assert.ok(Math.abs(there[1 - axis] - at[1 - axis]) < 1e-4, `it kept its line, ${name}`);
        assert.deepEqual(
          kept,
          [+kept[0].toFixed(4), +kept[1].toFixed(4)],
          `to a tenth of a millimetre, ${name}`,
        );
        for (let i = 0; i < 5; i++) press(key, true);
        assert.deepEqual(saved(0), kept, name);
        assert.equal(steps(), made, `a press that moves nothing is nothing to undo, ${name}`);
      }
    }
  });
}

for (const form of ['flat', 'shed'] as const) {
  test(`arrows pressed on against another block leave a block still on a ${form} roof`, t => {
    for (const units of ['ft', 'm'] as const) {
      for (const shiftKey of [false, true]) {
        for (const [key, x] of [
          ['ArrowLeft', 1.5],
          ['ArrowRight', 8.5],
        ] as const) {
          const {saved, place, press} = bench(t, form, [
            {at: [x, 3], rows: 1, perRow: 1},
            {at: [5, 3], rows: 1, perRow: 2},
          ]);
          setUnits(units);
          for (let i = 0; i < 200; i++) press(key, shiftKey);
          const [there, kept] = [place(1), saved(1)];
          const name = `${units} ${key} ${shiftKey}: ${there}`;
          assert.ok(Math.abs(there[0] - 5) > 0.5, `it went as far as the other, ${name}`);
          assert.ok(Math.abs(there[1] - 3) < 1e-4, `it kept its line, ${name}`);
          for (let i = 0; i < 12; i++) {
            press(key, shiftKey);
            assert.deepEqual(saved(1), kept, name);
          }
        }
      }
    }
  });
}
