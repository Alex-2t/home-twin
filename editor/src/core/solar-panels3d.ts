// The solar panels in 3D (D-153): core/solar-panels.ts says where each lies, this file makes them: a dark glass face with its
// cells and thin wires, an aluminium frame round it, the rails under them on a slope, the racks on a flat roof. They are one
// group that stands with the roof and goes with it (scene.ts setSolar). Plan (x, y) and height h go to three.js as (x, h, -y).

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {OVER_ROOFING, SOLAR_PANEL, type LaidBlock, type LaidPanel, type RoofVector} from './solar-panels.ts';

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

const FRAME_COLOUR = 0x9aa1a8;
const RAIL_COLOUR = 0xb4b9bd;
const MARK_COLOUR = 0x3d8bff;

/** The picture of a panel's face, pixels: 24 a cell across. */
const PICTURE = {width: 600, height: 912};
/** Its cells: 6 across, 18 half cells up, in two halves with a wider gap between them. */
const CELLS = {across: 6, up: 18};
/** The thin wires down each cell. */
const WIRES = 9;

/** A panel's face: rows of dark blue half cells with thin wires, on a darker sheet. */
function facePicture(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE.width;
  canvas.height = PICTURE.height;
  const context = canvas.getContext('2d')!; // a canvas always has a 2D context
  context.fillStyle = '#a9b4c0';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const border = 12;
  const gap = 4;
  const middleGap = 14;
  const cellWidth = (canvas.width - 2 * border - (CELLS.across - 1) * gap) / CELLS.across;
  const cellHeight = (canvas.height - 2 * border - (CELLS.up - 2) * gap - middleGap) / CELLS.up;
  for (let row = 0; row < CELLS.up; row++) {
    const pastMiddle = row >= CELLS.up / 2 ? middleGap - gap : 0;
    const y = border + row * (cellHeight + gap) + pastMiddle;
    for (let column = 0; column < CELLS.across; column++) {
      const x = border + column * (cellWidth + gap);
      // no two cells of a panel are quite the same blue
      const shade = ((row * 7 + column * 5) % 6) - 3;
      context.fillStyle = `rgb(${17 + shade},${32 + shade},${62 + shade * 2})`;
      context.fillRect(x, y, cellWidth, cellHeight);
      context.fillStyle = 'rgba(150,170,195,0.35)';
      for (let wire = 1; wire <= WIRES; wire++)
        context.fillRect(x + (cellWidth * wire) / (WIRES + 1), y, 1, cellHeight);
    }
  }
  return canvas;
}

let glassMaterial: THREE.MeshPhysicalMaterial | null = null;
let frameMaterial: THREE.MeshStandardMaterial | null = null;
let railMaterial: THREE.MeshStandardMaterial | null = null;
let markMaterial: THREE.MeshBasicMaterial | null = null;

// made once and shared by every home shown, as the roof's materials are (roof3d.ts)
function glass(): THREE.MeshPhysicalMaterial {
  if (glassMaterial) return glassMaterial;
  const picture = new THREE.CanvasTexture(facePicture());
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 8;
  glassMaterial = new THREE.MeshPhysicalMaterial({
    map: picture,
    roughness: 0.42,
    // a panel's glass is made to let the light in, not to throw it back: with the shine of a plain pane the whole flat field
    // went white at once at the angle the sun mirrors in it (the owner, 2026-12-24)
    specularIntensity: 0.25,
    clearcoat: 0.15,
    clearcoatRoughness: 0.3,
  });
  return glassMaterial;
}

function frames(): THREE.MeshStandardMaterial {
  frameMaterial ??= new THREE.MeshStandardMaterial({color: FRAME_COLOUR, roughness: 0.4, metalness: 0.6});
  return frameMaterial;
}

function rails(): THREE.MeshStandardMaterial {
  railMaterial ??= new THREE.MeshStandardMaterial({
    color: RAIL_COLOUR,
    roughness: 0.5,
    metalness: 0.5,
    side: THREE.DoubleSide,
  });
  return railMaterial;
}

function mark(): THREE.MeshBasicMaterial {
  markMaterial ??= new THREE.MeshBasicMaterial({color: MARK_COLOUR, toneMapped: false});
  return markMaterial;
}

function toWorld([x, y, h]: RoofVector): THREE.Vector3 {
  return new THREE.Vector3(x, h, -y);
}

/** A panel's own axes in the 3D: x along its row, y up its length, z out of its face; the origin in its underside's middle. */
function axesOf(panel: LaidPanel): THREE.Matrix4 {
  const across = toWorld(panel.along);
  const up = toWorld(panel.up);
  const out = new THREE.Vector3().crossVectors(across, up);
  // the face looks to the sky whichever way the row runs
  if (out.y < 0) {
    across.negate();
    out.negate();
  }
  return new THREE.Matrix4().makeBasis(across, up, out).setPosition(toWorld(panel.middle));
}

/** A box in a panel's axes: its middle and its sizes. */
function boxAt(
  axes: THREE.Matrix4,
  middle: [number, number, number],
  size: [number, number, number],
): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size).translate(...middle).applyMatrix4(axes);
}

/** The glass face, its picture's top at the panel's top; a panel on its long side has the picture turned with it. */
function faceGeometry(panel: LaidPanel, axes: THREE.Matrix4): THREE.BufferGeometry {
  const width = panel.width - 2 * FRAME_EDGE;
  const long = panel.length - 2 * FRAME_EDGE;
  const face = new THREE.PlaneGeometry(width, long);
  if (panel.width > panel.length) {
    const uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), 1 - uv.getX(i));
  }
  return face.translate(0, 0, SOLAR_PANEL.thickness - GLASS_UNDER_FRAME).applyMatrix4(axes);
}

/** The frame: four bars round the glass, and the panel's back. */
function frameGeometry(panel: LaidPanel, axes: THREE.Matrix4): THREE.BufferGeometry[] {
  const {width, length: long} = panel;
  const {thickness} = SOLAR_PANEL;
  const side = (width - FRAME_EDGE) / 2;
  const end = (long - FRAME_EDGE) / 2;
  const middle = thickness / 2;
  return [
    boxAt(axes, [-side, 0, middle], [FRAME_EDGE, long, thickness]),
    boxAt(axes, [side, 0, middle], [FRAME_EDGE, long, thickness]),
    boxAt(axes, [0, -end, middle], [width, FRAME_EDGE, thickness]),
    boxAt(axes, [0, end, middle], [width, FRAME_EDGE, thickness]),
    boxAt(axes, [0, 0, 0.004], [width - FRAME_EDGE, long - FRAME_EDGE, 0.004]),
  ];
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

/** On a flat roof: the sheet closing the rack's high back, and a foot along each side. */
function rackGeometry(panel: LaidPanel, axes: THREE.Matrix4): THREE.BufferGeometry[] {
  const top = new THREE.Vector3(0, panel.length / 2, 0).applyMatrix4(axes);
  const low = new THREE.Vector3(0, -panel.length / 2, 0).applyMatrix4(axes);
  const across = new THREE.Vector3().setFromMatrixColumn(axes, 0);
  const deck = low.y - OVER_ROOFING;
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
function markGeometry(panel: LaidPanel, axes: THREE.Matrix4): THREE.BufferGeometry[] {
  const height = SOLAR_PANEL.thickness + MARK_OVER / 2;
  const side = panel.width / 2;
  const end = panel.length / 2;
  return [
    boxAt(axes, [-side, 0, height], [MARK_WIDTH, panel.length + MARK_WIDTH, MARK_OVER]),
    boxAt(axes, [side, 0, height], [MARK_WIDTH, panel.length + MARK_WIDTH, MARK_OVER]),
    boxAt(axes, [0, -end, height], [panel.width, MARK_WIDTH, MARK_OVER]),
    boxAt(axes, [0, end, height], [panel.width, MARK_WIDTH, MARK_OVER]),
  ];
}

function meshOf(pieces: THREE.BufferGeometry[], material: THREE.Material, name: string): THREE.Mesh | null {
  if (!pieces.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(pieces, false), material);
  for (const piece of pieces) piece.dispose();
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** How high over the middle of the largest block the sign of what the panels make stands, metres (core/solar-sign.ts). */
const SIGN_OVER = 0.25;

/** Where that sign stands, in the 3D. */
function signSpot(blocks: LaidBlock[]): THREE.Vector3 {
  const largest = blocks.reduce((best, block) => (block.panels.length > best.panels.length ? block : best));
  const [x, y, h] = largest.middle;
  return toWorld([x, y, h + SIGN_OVER]);
}

/**
 * The panels as one group; the block `chosen` (its index in the plan) is marked. Where the sign of what they make stands is in
 * its userData.signSpot. Null: there are none.
 */
export function solarObject(blocks: LaidBlock[], chosen?: number | null): THREE.Group | null {
  const faces: THREE.BufferGeometry[] = [];
  const edges: THREE.BufferGeometry[] = [];
  const supports: THREE.BufferGeometry[] = [];
  const marks: THREE.BufferGeometry[] = [];
  for (const {index, panels, onRacks} of blocks) {
    for (const panel of panels) {
      const axes = axesOf(panel);
      faces.push(faceGeometry(panel, axes));
      edges.push(...frameGeometry(panel, axes));
      supports.push(...(onRacks ? rackGeometry(panel, axes) : railGeometry(panel, axes)));
      if (index === chosen) marks.push(...markGeometry(panel, axes));
    }
  }
  if (!faces.length) return null;
  const group = new THREE.Group();
  group.name = 'solar panels';
  group.userData.signSpot = signSpot(blocks);
  const chosenMark = meshOf(marks, mark(), 'solar mark');
  if (chosenMark) chosenMark.castShadow = false;
  for (const mesh of [
    meshOf(faces, glass(), 'solar glass'),
    meshOf(edges, frames(), 'solar frames'),
    meshOf(supports, rails(), 'solar supports'),
    chosenMark,
  ])
    if (mesh) group.add(mesh);
  return group;
}
