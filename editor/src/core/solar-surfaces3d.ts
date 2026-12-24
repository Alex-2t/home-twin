// What the solar panels and the collectors on a roof are made of in 3D: their glass with its picture, metal, paint and rubber.
// Each material is made once, when a home first needs it, and shared by every home shown, as the roof's are (roof3d.ts).

import * as THREE from 'three';

export type SolarSurface =
  | 'cells' // a usual panel's face: dark blue cells with thin wires
  | 'blackCells' // an all black panel's
  | 'absorber' // a flat collector's: a dark sheet under glass, its pipes showing as faint lines
  | 'tube' // a vacuum tube
  | 'tubeEnd' // its silvered tip
  | 'mat' // a pool mat: black, ribbed
  | 'metal'
  | 'blackMetal'
  | 'support'
  | 'tank'
  | 'pipe'
  | 'mark'; // round the block chosen in the editor

/** The pictures of the faces, pixels. */
const PANEL_PICTURE = {width: 600, height: 912};
const COLLECTOR_PICTURE = {width: 450, height: 820};
const MAT_PICTURE = {width: 512, height: 256};
/** A panel's cells: 6 across, 18 half cells up, in two halves with a wider gap between them. */
const CELLS = {across: 6, up: 18};
/** The thin wires down each cell. */
const WIRES = 9;
/** The pipes behind a flat collector's sheet, and a pool mat's ribs. */
const COLLECTOR_PIPES = 9;
const MAT_RIBS = 64;

function pictureOf({width, height}: {width: number; height: number}): {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return {canvas, context: canvas.getContext('2d')!}; // a canvas always has a 2D context
}

interface CellLook {
  /** Between the cells. */
  sheet: string;
  cell: [red: number, green: number, blue: number];
  /** How much one cell differs from another. */
  spread: number;
  wire: string;
}
const BLUE_CELLS: CellLook = {
  sheet: '#a9b4c0',
  cell: [17, 32, 62],
  spread: 1,
  wire: 'rgba(150,170,195,0.35)',
};
const BLACK_CELLS: CellLook = {
  sheet: '#0c0d10',
  cell: [31, 33, 39],
  spread: 1,
  wire: 'rgba(150,160,175,0.16)',
};

/** A panel's face: rows of half cells with thin wires, on a sheet. */
function cellsPicture({sheet, cell, spread, wire}: CellLook): HTMLCanvasElement {
  const {canvas, context} = pictureOf(PANEL_PICTURE);
  context.fillStyle = sheet;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const border = 12;
  const gap = 4;
  const middleGap = 14;
  const cellWidth = (canvas.width - 2 * border - (CELLS.across - 1) * gap) / CELLS.across;
  const cellHeight = (canvas.height - 2 * border - (CELLS.up - 2) * gap - middleGap) / CELLS.up;
  const [red, green, blue] = cell;
  for (let row = 0; row < CELLS.up; row++) {
    const pastMiddle = row >= CELLS.up / 2 ? middleGap - gap : 0;
    const y = border + row * (cellHeight + gap) + pastMiddle;
    for (let column = 0; column < CELLS.across; column++) {
      const x = border + column * (cellWidth + gap);
      // no two cells of a panel are quite the same
      const shade = Math.round((((row * 7 + column * 5) % 6) - 3) * spread);
      context.fillStyle = `rgb(${red + shade},${green + shade},${blue + shade * 2})`;
      context.fillRect(x, y, cellWidth, cellHeight);
      context.fillStyle = wire;
      for (let i = 1; i <= WIRES; i++) context.fillRect(x + (cellWidth * i) / (WIRES + 1), y, 1, cellHeight);
    }
  }
  return canvas;
}

/** A flat collector's face: one dark sheet, darker towards its edges, with a faint line over each pipe behind it. */
function absorberPicture(): HTMLCanvasElement {
  const {canvas, context} = pictureOf(COLLECTOR_PICTURE);
  const {width, height} = canvas;
  const sheet = context.createLinearGradient(0, 0, 0, height);
  sheet.addColorStop(0, '#1b2740');
  sheet.addColorStop(0.5, '#141d31');
  sheet.addColorStop(1, '#101727');
  context.fillStyle = sheet;
  context.fillRect(0, 0, width, height);
  const pitch = width / COLLECTOR_PIPES;
  for (let pipe = 0; pipe < COLLECTOR_PIPES; pipe++) {
    const x = pitch * (pipe + 0.5);
    const glow = context.createLinearGradient(x - pitch / 2, 0, x + pitch / 2, 0);
    glow.addColorStop(0, 'rgba(5,8,16,0.5)');
    glow.addColorStop(0.42, 'rgba(70,88,130,0.1)');
    glow.addColorStop(0.5, 'rgba(120,140,190,0.34)');
    glow.addColorStop(0.58, 'rgba(70,88,130,0.1)');
    glow.addColorStop(1, 'rgba(5,8,16,0.5)');
    context.fillStyle = glow;
    context.fillRect(x - pitch / 2, 0, pitch, height);
  }
  // the seal the glass lies on
  context.strokeStyle = '#05070b';
  context.lineWidth = 14;
  context.strokeRect(0, 0, width, height);
  return canvas;
}

/** A pool mat's face: thin black pipes side by side, all of its width. */
function matPicture(): HTMLCanvasElement {
  const {canvas, context} = pictureOf(MAT_PICTURE);
  const pitch = canvas.width / MAT_RIBS;
  for (let rib = 0; rib < MAT_RIBS; rib++) {
    const x = rib * pitch;
    const round = context.createLinearGradient(x, 0, x + pitch, 0);
    round.addColorStop(0, '#08090a');
    round.addColorStop(0.45, '#2b2d30');
    round.addColorStop(1, '#08090a');
    context.fillStyle = round;
    context.fillRect(x, 0, pitch, canvas.height);
  }
  return canvas;
}

function mapOf(picture: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(picture);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/**
 * A flat face under glass. Such glass is made to let the light in, not to throw it back: with the shine of a plain pane the
 * whole flat field went white at once at the angle the sun mirrors in it (the owner, 2026-12-24).
 */
const underGlass = (picture: HTMLCanvasElement): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({
    map: mapOf(picture),
    roughness: 0.42,
    specularIntensity: 0.25,
    clearcoat: 0.15,
    clearcoatRoughness: 0.3,
  });

const metal = (color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({color, roughness, metalness, side: THREE.DoubleSide});

const MAKERS: Record<SolarSurface, () => THREE.Material> = {
  cells: () => underGlass(cellsPicture(BLUE_CELLS)),
  blackCells: () => underGlass(cellsPicture(BLACK_CELLS)),
  absorber: () => underGlass(absorberPicture()),
  tube: () =>
    new THREE.MeshPhysicalMaterial({
      color: 0x161f35,
      // a sharper shine breaks into dashes along so thin a tube
      roughness: 0.45,
      specularIntensity: 0.6,
    }),
  tubeEnd: () => metal(0xc3c8cf, 0.25, 0.75),
  mat: () => new THREE.MeshStandardMaterial({map: mapOf(matPicture()), roughness: 0.75}),
  metal: () => metal(0x9aa1a8, 0.4, 0.6),
  blackMetal: () => metal(0x16181b, 0.5, 0.3),
  support: () => metal(0xb4b9bd, 0.5, 0.5),
  tank: () => metal(0xe6e9eb, 0.38, 0.12),
  pipe: () => metal(0x232528, 0.85, 0),
  mark: () => new THREE.MeshBasicMaterial({color: 0x3d8bff, toneMapped: false}),
};

const made = new Map<SolarSurface, THREE.Material>();

export function solarSurface(name: SolarSurface): THREE.Material {
  const known = made.get(name);
  if (known) return known;
  const material = MAKERS[name]();
  made.set(name, material);
  return material;
}
