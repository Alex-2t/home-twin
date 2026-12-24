// The glass the readings are lit under (solar-display3d.ts): on every kind of panel and collector the piece chosen for the words is
// all glass, with no roofing, tank or walk between racks in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {glassOf, type SolarGlass} from './solar-display3d.ts';
import {SOLAR_UNITS, type SolarKind} from './solar-kinds.ts';
import {laidSolar, type LaidBlock} from './solar-panels.ts';
import {axesOf} from './solar-pieces3d.ts';
import type {RoofShape} from './roof-shape.ts';
import type {Point, SolarBlock} from './types.ts';

const KINDS = Object.keys(SOLAR_UNITS) as SolarKind[];

/** A roof of one plane, its low side at the bottom of the plan; `width` at its foot and at its top, metres. */
function slopeOf(rise: number, foot = 14, top = foot): RoofShape {
  const at = (x: number, y: number): [number, number, number] => [x, y, 3 + rise * y];
  const inset = (foot - top) / 2;
  const points = [at(0, 0), at(foot, 0), at(foot - inset, 8), at(inset, 8)];
  const outline = points.map(([x, y]): Point => [x, y]);
  const nothing = {walls: [], copings: [], eaves: [], rakes: [], ridges: [], valleys: [], edges: []};
  const plane = {points, holes: [], along: [1, 0] as Point, up: [0, 1] as Point, slope: rise};
  return {planes: [plane], ...nothing, outline: [outline]};
}

function laid(shape: RoofShape, block: Partial<SolarBlock>): LaidBlock {
  const [first] = laidSolar([shape], {blocks: [{at: [7, 4], rows: 1, perRow: 1, ...block}]});
  assert.ok(first);
  return first;
}

/** Whether a point of the glass is over one of the block's units, a little over its underside; between two of them counts. */
function isOverUnit(block: LaidBlock, spot: THREE.Vector3): boolean {
  const {gap} = SOLAR_UNITS[block.kind];
  return block.panels.some(panel => {
    const {x, y, z} = spot.clone().applyMatrix4(axesOf(panel).invert());
    const reach = gap / 2 + 0.01;
    return (
      Math.abs(x) <= panel.width / 2 + reach && Math.abs(y) <= panel.length / 2 + reach && z > 0 && z < 0.15
    );
  });
}

function spotsOf({axes, width, height}: SolarGlass): THREE.Vector3[] {
  const shares = [-0.5, -0.25, 0, 0.25, 0.5];
  return shares.flatMap(x => shares.map(y => new THREE.Vector3(x * width, y * height, 0).applyMatrix4(axes)));
}

test('on every kind, on a slope and on a flat roof, the glass lies over the block’s units all of it', () => {
  for (const kind of KINDS)
    for (const rise of [0, 0.6]) {
      const own = kind === 'panel' ? {} : {kind};
      const block = laid(slopeOf(rise), {...own, rows: 2, perRow: 3});
      for (const [way, glass] of Object.entries(glassOf(block)))
        for (const spot of spotsOf(glass))
          assert.ok(isOverUnit(block, spot), `${kind}, rise ${rise}, ${way}`);
    }
});

test('panels side by side are one glass; heaters with a tank are read one by one, below the tank', () => {
  const field = glassOf(laid(slopeOf(0.6), {rows: 2, perRow: 6})).along;
  const {width, length, gap} = SOLAR_UNITS.panel;
  assert.ok(Math.abs(field.width - (6 * width + 5 * gap)) < 1e-6);
  assert.ok(Math.abs(field.height - (2 * length + gap)) < 1e-6);
  const heater = glassOf(laid(slopeOf(0.6), {perRow: 3, kind: 'plateTank'})).along;
  assert.equal(heater.width, SOLAR_UNITS.plateTank.width);
  assert.ok(heater.height <= 2);
});

test('where some panels of a block had no room the glass is a whole rectangle of those that are there', () => {
  const block = laid(slopeOf(0.6, 14, 2), {at: [7, 4], rows: 3, perRow: 10});
  assert.ok(block.panels.length < 30, 'the slope narrows: some are left out');
  for (const glass of Object.values(glassOf(block)))
    for (const spot of spotsOf(glass)) assert.ok(isOverUnit(block, spot));
});

test('on a flat roof the words are on one row of the racks', () => {
  const {along} = glassOf(laid(slopeOf(0), {rows: 2, perRow: 3}));
  assert.equal(along.height, SOLAR_UNITS.panel.width);
});
