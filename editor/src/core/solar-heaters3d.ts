// The collectors that heat water, in 3D: flat ones, vacuum tubes, either with its tank over it, and black mats for a pool
// (core/solar-kinds.ts has their sizes, core/solar-panels.ts where each lies). Made as the real ones are: pipes from one
// collector to the next and down into the roof at the row's ends, tubes silvered at their tips, a tank on its cradles.

import * as THREE from 'three';
import type {LaidPanel} from './solar-panels.ts';
import type {SolarKind, SolarUnit} from './solar-kinds.ts';
import type {SolarSurface} from './solar-surfaces3d.ts';
import {barAt, boxAt, faceAt, pipeThrough, trayAt, type SolarPieces, type Spot} from './solar-pieces3d.ts';

/** One collector to be made: where it lies, its axes in the 3D, and whether another stands beside it in its row. */
export interface HeaterPlace {
  panel: LaidPanel;
  axes: THREE.Matrix4;
  unit: SolarUnit;
  hasNext: boolean;
  hasBefore: boolean;
}

/** A flat collector: its frame's edge and how much its glass lies under it. */
const COLLECTOR_EDGE = 0.028;
const GLASS_UNDER_EDGE = 0.004;
/** The pipes in the rubber they are wrapped in, and how far past a row's end one goes before it turns into the roof. */
const PIPE_RADIUS = 0.022;
const PIPE_PAST_END = 0.09;
/** Vacuum tubes: how far apart, their radius, the silvered tip, the box they all end in. */
const TUBE_PITCH = 0.078;
const TUBE_RADIUS = 0.029;
const TUBE_TIP = 0.07;
const HEADER = {length: 0.15, height: 0.13};
/** How high the tubes' middle is over the unit's underside. */
const TUBE_MIDDLE = 0.075;
/** The two collectors under a tank, and the tanks. */
const UNDER_TANK = {width: 1.03, length: 2};
const PLATE_TANK = {radius: 0.25, length: 1.66};
const TUBE_TANK = {radius: 0.225, length: 1.72};
const TANK_DOME = 0.07;
/** A pool mat's header pipes and the straps that hold it down. */
const MAT_HEADER_RADIUS = 0.025;
const MAT_STRAPS = [-0.28, 0.28];

/** A pipe from a row's end down into the roof, at this place along the unit's length. */
function endPipe(pieces: SolarPieces, place: HeaterPlace, side: 1 | -1, y: number, z: number): void {
  const {panel, axes, unit} = place;
  const end = (side * panel.width) / 2;
  const past = end + side * PIPE_PAST_END;
  const spots: Spot[] = [
    [end - side * 0.02, y, z],
    [past - side * 0.03, y, z],
    [past, y, z - 0.03],
    [past, y, -unit.over - 0.04],
  ];
  pieces.add('pipe', pipeThrough(axes, spots, PIPE_RADIUS));
}

/** The pipes of a collector in a row: on to the next one, or into the roof at the row's ends. */
function rowPipes(pieces: SolarPieces, place: HeaterPlace, high: number, low: number, z: number): void {
  const {panel, axes, unit, hasNext, hasBefore} = place;
  if (hasNext) {
    const middle = panel.width / 2 + unit.gap / 2;
    for (const y of [high, low])
      pieces.add('pipe', barAt(axes, 'row', [middle, y, z], PIPE_RADIUS, unit.gap + 0.03));
  } else endPipe(pieces, place, 1, high, z);
  if (!hasBefore) endPipe(pieces, place, -1, low, z);
}

function flatCollector(
  pieces: SolarPieces,
  axes: THREE.Matrix4,
  [x, y]: [x: number, y: number],
  width: number,
  long: number,
  thickness: number,
): void {
  pieces.add('metal', ...trayAt(axes, [x, y], width, long, thickness, COLLECTOR_EDGE));
  const inside = 2 * COLLECTOR_EDGE;
  pieces.add(
    'absorber',
    faceAt(axes, [x, y, thickness - GLASS_UNDER_EDGE], width - inside, long - inside, width > long),
  );
}

/** The tubes side by side, from `top` down to `bottom`, on a light frame. */
function tubes(pieces: SolarPieces, place: HeaterPlace, top: number, bottom: number): void {
  const {panel, axes} = place;
  const count = Math.floor((panel.width - 0.05) / TUBE_PITCH);
  const long = top - bottom;
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * TUBE_PITCH;
    const glass = long - TUBE_TIP;
    pieces.add('tube', barAt(axes, 'length', [x, top - glass / 2, TUBE_MIDDLE], TUBE_RADIUS, glass, 12));
    pieces.add(
      'tubeEnd',
      barAt(axes, 'length', [x, bottom + TUBE_TIP / 2, TUBE_MIDDLE], TUBE_RADIUS * 0.97, TUBE_TIP, 12),
    );
  }
  // what holds their tips, and the frame under them: dark, or it shows between the tubes from afar as rows of dots
  pieces.add('metal', boxAt(axes, [0, bottom, TUBE_MIDDLE - 0.01], [panel.width, 0.045, 0.075]));
  const rail = panel.width / 2 - 0.05;
  for (const x of [-rail, rail])
    pieces.add('blackMetal', boxAt(axes, [x, (top + bottom) / 2, 0.015], [0.035, long, 0.03]));
  for (const share of [0.35, 0.7])
    pieces.add(
      'blackMetal',
      boxAt(axes, [0, bottom + long * share, 0.02], [panel.width - 0.06, 0.03, 0.025]),
    );
}

/** A tank lying along the row, its ends domed, held by two bands. */
function tank(
  pieces: SolarPieces,
  axes: THREE.Matrix4,
  [x, y, z]: Spot,
  {radius, length: long}: {radius: number; length: number},
): void {
  const steps = 7;
  const outline: THREE.Vector2[] = [];
  const straight = long / 2 - TANK_DOME;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * (Math.PI / 2);
    outline.push(new THREE.Vector2(radius * Math.sin(angle), -straight - TANK_DOME * Math.cos(angle)));
  }
  for (let i = steps; i >= 0; i--) {
    const angle = (i / steps) * (Math.PI / 2);
    outline.push(new THREE.Vector2(radius * Math.sin(angle), straight + TANK_DOME * Math.cos(angle)));
  }
  const body = new THREE.LatheGeometry(outline, 36).rotateZ(Math.PI / 2);
  pieces.add('tank', body.translate(x, y, z).applyMatrix4(axes));
  for (const side of [-1, 1]) {
    const at = x + side * long * 0.3;
    // Brushed end caps and a dark gasket where each band meets the tank.
    const rim = x + side * (straight - 0.012);
    pieces.add('metal', barAt(axes, 'row', [rim, y, z], radius + 0.003, 0.025, 36));
    pieces.add('blackMetal', barAt(axes, 'row', [at, y, z], radius + 0.004, 0.052, 36));
    pieces.add('support', barAt(axes, 'row', [at, y, z], radius + 0.006, 0.032, 36));
    // the cradle under it, down to the frame
    pieces.add('metal', boxAt(axes, [at, y, (z - radius * 0.6) / 2], [0.05, radius * 1.3, z - radius * 0.6]));
  }
}

function plates(pieces: SolarPieces, place: HeaterPlace): void {
  const {panel, axes, unit} = place;
  flatCollector(pieces, axes, [0, 0], panel.width, panel.length, unit.thickness);
  const end = panel.length / 2 - 0.09;
  rowPipes(pieces, place, end, -end, unit.thickness / 2);
}

function vacuumTubes(pieces: SolarPieces, place: HeaterPlace): void {
  const {panel, axes} = place;
  const top = panel.length / 2;
  const header: Spot = [panel.width, HEADER.length, HEADER.height];
  tubes(pieces, place, top - HEADER.length + 0.02, -top + 0.03);
  const z = TUBE_MIDDLE + 0.01;
  pieces.add('metal', boxAt(axes, [0, top - HEADER.length / 2, z], header));
  // its cover's lip, over the tubes
  pieces.add(
    'support',
    boxAt(
      axes,
      [0, top - HEADER.length / 2, z + HEADER.height / 2],
      [panel.width + 0.01, HEADER.length + 0.02, 0.008],
    ),
  );
  // both of its pipes are at the top, in the box the tubes end in
  rowPipes(pieces, place, top - 0.05, top - 0.1, z);
}

function platesWithTank(pieces: SolarPieces, place: HeaterPlace): void {
  const {panel, axes, unit} = place;
  const bottom = -panel.length / 2;
  const middle = bottom + UNDER_TANK.length / 2;
  const apart = (panel.width - UNDER_TANK.width) / 2;
  for (const side of [-1, 1])
    flatCollector(pieces, axes, [side * apart, middle], UNDER_TANK.width, UNDER_TANK.length, unit.thickness);
  const tankY = panel.length / 2 - PLATE_TANK.radius - 0.02;
  const tankZ = unit.thickness + PLATE_TANK.radius + 0.03;
  for (const side of [-1, 1]) pieces.add('metal', boxAt(axes, [side * 0.5, tankY, 0.02], [0.05, 0.62, 0.04]));
  tank(pieces, axes, [0, tankY, tankZ], PLATE_TANK);
  // hot water goes up into the tank from the collectors' top, cold comes down to their foot
  const top = bottom + UNDER_TANK.length;
  const edge = panel.width / 2;
  const end = PLATE_TANK.length / 2 - 0.02;
  const z = unit.thickness / 2;
  pieces.add(
    'pipe',
    pipeThrough(
      axes,
      [
        [end, tankY, tankZ + 0.06],
        [edge - 0.06, tankY - 0.02, tankZ],
        [edge + 0.04, top + 0.06, z + 0.12],
        [edge + 0.045, top - 0.06, z + 0.01],
        [edge - 0.02, top - 0.1, z],
      ],
      PIPE_RADIUS,
    ),
    pipeThrough(
      axes,
      [
        [-end, tankY, tankZ - 0.1],
        [-edge + 0.05, tankY - 0.05, tankZ - 0.16],
        [-edge - 0.045, top - 0.05, z + 0.02],
        [-edge - 0.05, middle, z],
        [-edge - 0.045, bottom + 0.16, z],
        [-edge + 0.02, bottom + 0.1, z],
      ],
      PIPE_RADIUS,
    ),
  );
}

function tubesWithTank(pieces: SolarPieces, place: HeaterPlace): void {
  const {panel, axes} = place;
  const tankY = panel.length / 2 - TUBE_TANK.radius - 0.01;
  // the tubes are plugged right into the tank
  tubes(pieces, place, tankY - TUBE_TANK.radius * 0.75, -panel.length / 2 + 0.03);
  const rail = panel.width / 2 - 0.05;
  for (const x of [-rail, rail]) pieces.add('metal', boxAt(axes, [x, tankY, 0.015], [0.035, 0.6, 0.03]));
  tank(pieces, axes, [0, tankY, TUBE_MIDDLE + TUBE_TANK.radius * 0.7], TUBE_TANK);
}

function poolMat(pieces: SolarPieces, place: HeaterPlace): void {
  const {panel, axes, unit} = place;
  const {width, length: long} = panel;
  const isLying = width > long;
  pieces.add('blackMetal', boxAt(axes, [0, 0, unit.thickness / 2], [width, long, unit.thickness - 0.002]));
  pieces.add('mat', faceAt(axes, [0, 0, unit.thickness], width, long, isLying));
  const across = isLying ? long : width;
  const end = (isLying ? width : long) / 2 - MAT_HEADER_RADIUS;
  for (const side of [-1, 1]) {
    const middle: Spot = isLying ? [side * end, 0, 0.028] : [0, side * end, 0.028];
    const way = isLying ? 'length' : 'row';
    pieces.add('pipe', barAt(axes, way, middle, MAT_HEADER_RADIUS, across + unit.gap, 12));
  }
  for (const share of MAT_STRAPS) {
    const size: Spot = isLying ? [0.025, long, 0.004] : [width, 0.025, 0.004];
    const middle: Spot = isLying
      ? [share * width, 0, unit.thickness + 0.003]
      : [0, share * long, unit.thickness + 0.003];
    pieces.add('blackMetal', boxAt(axes, middle, size));
  }
  if (isLying) return;
  if (!place.hasNext) endPipe(pieces, place, 1, end, 0.028);
  if (!place.hasBefore) endPipe(pieces, place, -1, -end, 0.028);
}

const MAKERS: Partial<Record<SolarKind, (pieces: SolarPieces, place: HeaterPlace) => void>> = {
  plate: plates,
  tubes: vacuumTubes,
  plateTank: platesWithTank,
  tubesTank: tubesWithTank,
  pool: poolMat,
};

/** Makes one collector of the kind; false: the kind heats no water. */
export function addHeater(pieces: SolarPieces, kind: SolarKind, place: HeaterPlace): boolean {
  const make = MAKERS[kind];
  make?.(pieces, place);
  return !!make;
}

/** What holds a kind up. Between tubes it shows, and from afar a light one there breaks into rows of dots: it is dark. */
export function supportOf(kind: SolarKind): SolarSurface {
  return kind === 'tubes' || kind === 'tubesTank' ? 'blackMetal' : 'support';
}

/** What a collector stands on, on a flat roof: legs under its high end, a foot along each side, a brace between the legs. */
export function addStand(pieces: SolarPieces, kind: SolarKind, {panel, axes, unit}: HeaterPlace): void {
  if (!unit.tilt) return;
  const surface = supportOf(kind);
  const across = new THREE.Vector3().setFromMatrixColumn(axes, 0);
  const upright = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Matrix4().makeBasis(
    across,
    upright,
    new THREE.Vector3().crossVectors(across, upright),
  );
  const beam = 0.045;
  for (const side of [-1, 1]) {
    const x = side * (panel.width / 2 - 0.12);
    const top = new THREE.Vector3(x, panel.length / 2 - 0.08, 0).applyMatrix4(axes);
    const low = new THREE.Vector3(x, -panel.length / 2, 0).applyMatrix4(axes);
    const deck = low.y - unit.over;
    const height = top.y - deck;
    const run = Math.hypot(top.x - low.x, top.z - low.z);
    pieces.add(
      surface,
      new THREE.BoxGeometry(beam, height, beam).applyMatrix4(turn).translate(top.x, deck + height / 2, top.z),
      new THREE.BoxGeometry(beam, beam, run)
        .applyMatrix4(turn)
        .translate((top.x + low.x) / 2, deck + beam / 2, (top.z + low.z) / 2),
      boxAt(axes, [x, 0, -beam / 2], [beam, panel.length, beam]),
    );
    if (side < 0) continue;
    const between = panel.width - 0.24;
    pieces.add(
      surface,
      new THREE.BoxGeometry(between, beam * 0.7, beam * 0.7)
        .applyMatrix4(turn)
        .translate(top.x - (across.x * between) / 2, deck + height * 0.55, top.z - (across.z * between) / 2),
    );
  }
}
