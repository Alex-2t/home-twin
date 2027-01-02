// A plan shown in feet or in metres is one and the same plan: switching the units, opening its fields and its lists changes none
// of its numbers, and a size chosen or typed in feet is kept as it was meant.
import {beforeEach, test} from 'node:test';
import assert from 'node:assert/strict';
import {clampCeiling, setCeiling} from '../core/ceiling.ts';
import {ceilingOf} from '../core/geometry.ts';
import {emptyPlan, migrate, setOpeningWidth, setWallThickness, wallDefaults, wallInfo} from '../core/plan.ts';
import {FOOT, INCH, setUnits, fmtLenFine, nudgeLength, shownArea, shownLength} from '../core/units.ts';
import {onPlotGrid} from '../core/yard-move.ts';
import type {Plan} from '../core/types.ts';
import {innerThicks, lengthChoices, outerThicks} from './building-panel.ts';

let plan: Plan;

beforeEach(() => {
  setUnits('m');
  plan = migrate({
    ...emptyPlan(),
    docArea: 62.37,
    rooms: [
      {
        id: 'r',
        name: 'Room',
        polygon: [
          [0.0333, 0],
          [6.1234, 0],
          [6.1234, 5.0071],
          [0.0333, 5.0071],
        ],
      },
    ],
    openings: [{kind: 'door', a: [1.0003, 0], b: [1.8339, 0]}],
  });
});

const sideOf = ({rooms}: Plan, i: number): number => {
  const {polygon} = rooms[0];
  const [a, b] = [polygon[i], polygon[(i + 1) % polygon.length]];
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

test('a hundred switches, with every field opened and confirmed as it was, leave every number as it was', () => {
  assert.equal('units' in plan, false);
  const before = JSON.stringify(plan);
  for (let i = 0; i < 100; i++) {
    setUnits(i % 2 ? 'm' : 'ft');
    const area = shownArea(plan.docArea);
    plan.docArea = area.read(area.text) ?? undefined;
    const {s0, s1} = plan.openings[0].at;
    const width = shownLength(s1 - s0);
    assert.equal(width.read(width.text), s1 - s0);
    for (const side of [0, 1, 2, 3]) {
      const length = shownLength(sideOf(plan, side));
      assert.equal(length.read(length.text), sideOf(plan, side));
    }
  }
  assert.equal(JSON.stringify(plan), before);
});

test('the lists offer usual sizes of the units, and always hold the plan’s own, chosen exactly', () => {
  for (const units of ['m', 'ft'] as const) {
    setUnits(units);
    for (const own of [0.1, 0.12, 0.1143, 0.163, 0.1651, 0.25, 0.3, 0.333]) {
      for (const choices of [innerThicks(), outerThicks()]) {
        const offered = lengthChoices(choices, own, 'cm');
        const labels = offered.map(([label]) => label);
        const values = offered.map(([, metres]) => metres);
        assert.equal(values.filter(metres => metres === own).length, 1, `${units} ${own}`);
        assert.equal(new Set(labels).size, labels.length, `${units}: two alike in ${labels.join(', ')}`);
        assert.deepEqual(
          values,
          [...values].sort((a, b) => a - b),
        );
      }
    }
  }
  setUnits('ft');
  assert.deepEqual(
    outerThicks().map(metres => fmtLenFine(metres)),
    ['6½ in', '8 in', '10½ in'],
  );
  assert.deepEqual(
    innerThicks().map(metres => fmtLenFine(metres)),
    ['4½ in', '6½ in'],
  );
});

test('an 8 ft ceiling is 8 ft: kept to a tenth of a millimetre, and once in the list', () => {
  setUnits('ft');
  setCeiling(plan, 8 * FOOT);
  assert.equal(ceilingOf(plan), 2.4384);
  assert.equal(clampCeiling(2.6), 2.6);
  const labels = lengthChoices(
    [8, 9, 10].map(feet => feet * FOOT),
    ceilingOf(plan),
    'm',
  ).map(([label]) => label);
  assert.deepEqual(labels, ['8 ft', '9 ft', '10 ft']);
});

test('a width and a thickness in inches are kept to a tenth of a millimetre', () => {
  const [door] = plan.openings;
  setOpeningWidth(plan, door, 32 * INCH);
  assert.ok(Math.abs(door.at.s1 - door.at.s0 - 32 * INCH) < 1.01e-4, `${door.at.s1 - door.at.s0}`);
  const wall = wallInfo(plan, plan.rooms[0], 1);
  setWallThickness(plan, wall, 6.5 * INCH);
  assert.equal(wallInfo(plan, plan.rooms[0], 1).t, 0.1651);
  assert.equal(wallDefaults(plan).outer, wallDefaults(emptyPlan()).outer);
});

test('twelve presses of an arrow take a thing as far as one with Shift', () => {
  setUnits('ft');
  let at = 1.0003;
  for (let press = 0; press < 12; press++) at = +(at + nudgeLength(false)).toFixed(4);
  assert.ok(Math.abs(at - (1.0003 + nudgeLength(true))) < 1e-9, `${at}`);
});

test('things of the plot are dragged by 10 cm, or by half a foot', () => {
  assert.deepEqual(onPlotGrid([1.04, 7.26]), [1, 7.3]);
  setUnits('ft');
  for (const metres of onPlotGrid([1.04, 7.26])) {
    const steps = metres / (FOOT / 2);
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9, `${metres} m is ${steps} half feet`);
  }
});
