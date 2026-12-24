// The solar panels and the collectors on the roof in 3D (D-153): core/solar-panels.ts says where each lies, this file makes
// them: a panel is a dark glass face with its cells and thin wires, a frame round it, the rails under it on a slope, a rack on
// a flat roof; what heats water is in solar-heaters3d.ts. They are one group that stands with the roof and goes with it
// (scene.ts setSolar), with a group of its own for what makes power and what heats water: each has its sign.

import * as THREE from 'three';
import {SOLAR_UNITS, type SolarKind, type SolarUse} from './solar-kinds.ts';
import type {LaidBlock, LaidPanel} from './solar-panels.ts';
import {addHeater, addStand, supportOf, type HeaterPlace} from './solar-heaters3d.ts';
import {axesOf, boxAt, faceAt, solarPieces, toWorld, trayAt, type SolarPieces} from './solar-pieces3d.ts';

/** The frame's edge seen round the glass, metres. */
const FRAME_EDGE = 0.012;
/** How much the glass lies under the frame's top, metres. */
const GLASS_UNDER_FRAME = 0.002;
/** The rails under a row: their width and height, metres, where they run (a share of the panel's length), how far past it. */
const RAIL_WIDTH = 0.04;
const RAIL_HEIGHT = 0.04;
const RAIL_AT = [0.22, 0.78];
const RAIL_PAST_PANEL = 0.05;
/** The mark round the block chosen in the editor: how far out from its panels and over them, metres, and how wide. */
const MARK_WIDTH = 0.05;
const MARK_OVER = 0.03;

/** A panel that makes power: its glass and its frame. */
function addPanel(pieces: SolarPieces, kind: SolarKind, panel: LaidPanel, axes: THREE.Matrix4): void {
  const {thickness} = SOLAR_UNITS[kind];
  const {width, length: long} = panel;
  const isBlack = kind === 'black';
  const inside = 2 * FRAME_EDGE;
  pieces.add(
    isBlack ? 'blackCells' : 'cells',
    faceAt(axes, [0, 0, thickness - GLASS_UNDER_FRAME], width - inside, long - inside, width > long),
  );
  pieces.add(isBlack ? 'blackMetal' : 'metal', ...trayAt(axes, [0, 0], width, long, thickness, FRAME_EDGE));
}

/** On a slope: the two rails under a panel, running on under the next one of its row. */
function railGeometry(panel: LaidPanel, axes: THREE.Matrix4): THREE.BufferGeometry[] {
  return RAIL_AT.map(share =>
    boxAt(
      axes,
      [0, (share - 0.5) * panel.length, -RAIL_HEIGHT / 2],
      [panel.width + 2 * RAIL_PAST_PANEL, RAIL_WIDTH, RAIL_HEIGHT],
    ),
  );
}

/** On a flat roof: the sheet closing a panel's rack at its high back, and a foot along each side. */
function rackGeometry(panel: LaidPanel, axes: THREE.Matrix4, over: number): THREE.BufferGeometry[] {
  const top = new THREE.Vector3(0, panel.length / 2, 0).applyMatrix4(axes);
  const low = new THREE.Vector3(0, -panel.length / 2, 0).applyMatrix4(axes);
  const across = new THREE.Vector3().setFromMatrixColumn(axes, 0);
  const deck = low.y - over;
  const turn = new THREE.Matrix4().makeBasis(
    across,
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3().crossVectors(across, new THREE.Vector3(0, 1, 0)),
  );
  const height = top.y - deck;
  const back = new THREE.BoxGeometry(panel.width, height, 0.01)
    .applyMatrix4(turn)
    .translate(top.x, deck + height / 2, top.z);
  const run = Math.hypot(top.x - low.x, top.z - low.z);
  const feet = [-1, 1].map(side => {
    const shift = across.clone().multiplyScalar((side * panel.width) / 2.4);
    return new THREE.BoxGeometry(0.06, 0.05, run)
      .applyMatrix4(turn)
      .translate((top.x + low.x) / 2 + shift.x, deck + 0.025, (top.z + low.z) / 2 + shift.z);
  });
  return [back, ...feet];
}

/** The mark of the block chosen: a bright line round each of its panels. */
function markGeometry(panel: LaidPanel, axes: THREE.Matrix4, thickness: number): THREE.BufferGeometry[] {
  const height = thickness + MARK_OVER / 2;
  const side = panel.width / 2;
  const end = panel.length / 2;
  return [
    boxAt(axes, [-side, 0, height], [MARK_WIDTH, panel.length + MARK_WIDTH, MARK_OVER]),
    boxAt(axes, [side, 0, height], [MARK_WIDTH, panel.length + MARK_WIDTH, MARK_OVER]),
    boxAt(axes, [0, -end, height], [panel.width, MARK_WIDTH, MARK_OVER]),
    boxAt(axes, [0, end, height], [panel.width, MARK_WIDTH, MARK_OVER]),
  ];
}

/** Whether another collector of the block stands right beside this one, on this side of it as the 3D sees it. */
function hasBeside({panels}: LaidBlock, panel: LaidPanel, axes: THREE.Matrix4, side: 1 | -1): boolean {
  const way = new THREE.Vector3().setFromMatrixColumn(axes, 0);
  const from = toWorld(panel.middle);
  return panels.some(other => {
    const step = toWorld(other.middle).sub(from);
    const along = step.dot(way) * side;
    return along > 0.1 && along < panel.width * 1.5 && step.length() < panel.width * 1.5;
  });
}

/** One block's panels or collectors, with what they stand on. */
function addBlock(pieces: SolarPieces, block: LaidBlock, isChosen: boolean): void {
  const {kind, panels, onRacks} = block;
  const unit = SOLAR_UNITS[kind];
  for (const panel of panels) {
    const axes = axesOf(panel);
    const place: HeaterPlace = {
      panel,
      axes,
      unit,
      hasNext: hasBeside(block, panel, axes, 1),
      hasBefore: hasBeside(block, panel, axes, -1),
    };
    if (addHeater(pieces, kind, place)) {
      if (onRacks) addStand(pieces, kind, place);
      // a mat lies right on the roofing
      else if (kind !== 'pool') pieces.add(supportOf(kind), ...railGeometry(panel, axes));
    } else {
      addPanel(pieces, kind, panel, axes);
      pieces.add('support', ...(onRacks ? rackGeometry(panel, axes, unit.over) : railGeometry(panel, axes)));
    }
    if (isChosen) pieces.add('mark', ...markGeometry(panel, axes, unit.thickness));
  }
}

/** How high over the middle of the largest block the sign stands, metres (core/solar-sign.ts). */
const SIGN_OVER = 0.25;

/** Where the sign of these blocks stands, in the 3D. */
function signSpot(blocks: LaidBlock[]): THREE.Vector3 {
  const areaOf = ({panels}: LaidBlock): number =>
    panels.reduce((sum, {width, length: long}) => sum + width * long, 0);
  const largest = blocks.reduce((best, block) => (areaOf(block) > areaOf(best) ? block : best));
  const {height, use} = SOLAR_UNITS[largest.kind];
  const [x, y, h] = largest.middle;
  if (use === 'power') return toWorld([x, y, h + height + SIGN_OVER]);
  // collectors are few and small, and a tank is at their top: the sign stands over their highest edge, off all of them
  const top = largest.panels.reduce((best, panel) => (panel.middle[2] > best.middle[2] ? panel : best));
  const half = top.length / 2;
  return toWorld([x + top.up[0] * half, y + top.up[1] * half, top.middle[2] + top.up[2] * half + height]);
}

/** What one use's group keeps in its userData: what it is for, and where its sign stands. */
export interface SolarGroupFacts {
  solarUse: SolarUse;
  signSpot: THREE.Vector3;
}

/**
 * The panels and collectors as one group, with one in it for each use there is (SolarGroupFacts); the block `chosen` (its index
 * in the plan) is marked. Null: there are none.
 */
export function solarObject(blocks: LaidBlock[], chosen?: number | null): THREE.Group | null {
  const all = new THREE.Group();
  all.name = 'solar';
  for (const use of ['power', 'water'] as const) {
    const own = blocks.filter(({kind}) => SOLAR_UNITS[kind].use === use);
    if (!own.length) continue;
    const pieces = solarPieces();
    for (const block of own) addBlock(pieces, block, block.index === chosen);
    const group = new THREE.Group();
    group.name = `solar ${use}`;
    const facts: SolarGroupFacts = {solarUse: use, signSpot: signSpot(own)};
    Object.assign(group.userData, facts);
    group.add(...pieces.meshes());
    all.add(group);
  }
  return all.children.length ? all : null;
}
