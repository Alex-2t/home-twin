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
  sheet: '#8299b3',
  cell: [17, 37, 68],
  spread: 1,
  wire: 'rgba(145,185,235,0.19)',
};
const BLACK_CELLS: CellLook = {
  sheet: '#444951',
  cell: [24, 27, 33],
  spread: 1,
  wire: 'rgba(150,160,175,0.1)',
};

/** A panel's face: rows of half cells with thin wires, on a sheet. */
function cellsPicture({sheet, cell, spread, wire}: CellLook): HTMLCanvasElement {
  const {canvas, context} = pictureOf(PANEL_PICTURE);
  context.fillStyle = sheet;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const border = 9;
  const gap = 2;
  const middleGap = 6;
  const corner = 4;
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
      // The clipped corners of the wafer meet in small diamonds at the junctions.
      const right = x + cellWidth;
      const bottom = y + cellHeight;
      context.beginPath();
      context.moveTo(x + corner, y);
      context.lineTo(right - corner, y);
      context.lineTo(right, y + corner);
      context.lineTo(right, bottom - corner);
      context.lineTo(right - corner, bottom);
      context.lineTo(x + corner, bottom);
      context.lineTo(x, bottom - corner);
      context.lineTo(x, y + corner);
      context.fill();
      context.fillStyle = wire;
      for (let i = 1; i <= WIRES; i++) context.fillRect(x + (cellWidth * i) / (WIRES + 1), y, 1, cellHeight);
    }
  }
  context.strokeStyle = '#0b1420';
  context.lineWidth = 2 * (border - gap);
  context.strokeRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A flat collector's face: one dark sheet, darker towards its edges, with a faint line over each pipe behind it. */
function absorberPicture(): HTMLCanvasElement {
  const {canvas, context} = pictureOf(COLLECTOR_PICTURE);
  const {width, height} = canvas;
  const sheet = context.createLinearGradient(0, 0, 0, height);
  sheet.addColorStop(0, '#203949');
  sheet.addColorStop(0.5, '#122635');
  sheet.addColorStop(1, '#0c1827');
  context.fillStyle = sheet;
  context.fillRect(0, 0, width, height);
  const pitch = width / COLLECTOR_PIPES;
  for (let pipe = 0; pipe < COLLECTOR_PIPES; pipe++) {
    const x = pitch * (pipe + 0.5);
    const glow = context.createLinearGradient(x - pitch / 2, 0, x + pitch / 2, 0);
    glow.addColorStop(0, 'rgba(5,8,16,0.5)');
    glow.addColorStop(0.42, 'rgba(70,88,130,0.1)');
    glow.addColorStop(0.5, 'rgba(116,173,190,0.31)');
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
function underGlass(picture: HTMLCanvasElement): THREE.MeshPhysicalMaterial {
  const glass = new THREE.MeshPhysicalMaterial({
    map: mapOf(picture),
    roughness: 0.42,
    specularIntensity: 0.25,
    clearcoat: 0.15,
    clearcoatRoughness: 0.3,
  });
  // A soft sky reflection crosses the whole array as the eye moves. Project it in world metres so it
  // continues across frames, even on turned panels. Tint the sheet before lighting so it goes dark at night.
  glass.onBeforeCompile = shader => {
    const varying = 'varying float skyAcross;\n';
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(-mvPosition.xyz);
      vec3 skyRay = inverseTransformDirection(reflect(-eye, normalize(transformedNormal)), viewMatrix);
      vec3 skyPoint = (modelMatrix * vec4(transformed, 1.)).xyz + 3. * skyRay;
      skyAcross = dot(skyPoint, vec3(.84, -.3, .42));`,
      );
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float band = fract(skyAcross / 5.5);
      float soft = smoothstep(.08, .46, band) * (1. - smoothstep(.46, .64, band));
      float edge = 1. - smoothstep(.0, .06, abs(band - .67));
      diffuseColor.rgb += vec3(.025, .045, .072) * (soft + .36 * edge);`,
      );
  };
  return glass;
}

const metal = (color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({color, roughness, metalness, side: THREE.DoubleSide});

const MAKERS: Record<SolarSurface, () => THREE.Material> = {
  cells: () => underGlass(cellsPicture(BLUE_CELLS)),
  blackCells: () => underGlass(cellsPicture(BLACK_CELLS)),
  absorber: () => underGlass(absorberPicture()),
  tube: () =>
    new THREE.MeshPhysicalMaterial({
      color: 0x142e40,
      // a sharper shine breaks into dashes along so thin a tube
      roughness: 0.45,
      specularIntensity: 0.85,
    }),
  tubeEnd: () => metal(0xc3c8cf, 0.25, 0.75),
  mat: () => new THREE.MeshStandardMaterial({map: mapOf(matPicture()), roughness: 0.75}),
  metal: () => metal(0x728292, 0.32, 0.53),
  blackMetal: () => metal(0x2d333b, 0.38, 0.4),
  support: () => metal(0x8e969e, 0.42, 0.56),
  tank: () => metal(0xd3dce3, 0.33, 0.4),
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
