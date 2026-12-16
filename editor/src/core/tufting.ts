// Diamond tufting, as on a Chesterfield's back and arms: a padded panel whose leather puffs up into diamonds between
// buttons pulled deep into it, with sharp folds running from button to button, and an edge that rolls back over the frame.
// Made at any size: the diamonds keep about their own size, and the panel's grid runs along the diamonds' edges, so each
// fold is a straight line of the grid's own edges and never zigzags across its cells.

import * as THREE from 'three';

/** How a panel is tufted. Metres. */
export interface TuftOptions {
  /** Across one diamond, button to button in a row. */
  across?: number;
  /** Between two rows of buttons: a diamond is twice this tall. */
  rise?: number;
  /** How high a diamond puffs above its folds. */
  puff?: number;
  /** How much deeper a button sits than the folds round it. */
  pull?: number;
  /** The radius of the edge rolling back over the frame. */
  roll?: number;
  /** The plain border round the buttons, where the leather rises from the folds to the roll. */
  border?: number;
  /** Grid cells along half a diamond's width (an even number). */
  cells?: number;
  /** Varies the diamonds' puff a little, so no two panels are alike. */
  seed?: number;
}

/** A tufted panel: its face (in x and y, puffing out towards +z) and where its buttons sit on it. */
export interface TuftedPanel {
  geometry: THREE.BufferGeometry;
  buttons: THREE.Vector3[];
}

const DEFAULTS = {
  across: 0.17,
  rise: 0.115,
  puff: 0.032,
  pull: 0.018,
  roll: 0.03,
  border: 0.055,
  cells: 6,
  seed: 1,
};

/** 0 below `low`, 1 above `high`, smooth between. */
function smoothstep(low: number, high: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

/** How far a lattice coordinate is from the nearest even whole number: 0 on a fold, 1 halfway between two folds. */
function offFold(coordinate: number): number {
  return Math.abs(coordinate - 2 * Math.round(coordinate / 2));
}

/** A small repeatable number in [-1, 1] for a diamond, from its place on the lattice. */
function jitter(a: number, b: number, seed: number): number {
  const value = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
}

/**
 * A tufted panel `width` wide and `height` tall, centred at 0, its face towards +z: the folds lie at z 0, the diamonds puff
 * up to `puff`, the buttons sink to `-pull`, and the edge rolls back to `-roll`.
 */
export function tuftedPanel(width: number, height: number, options: TuftOptions = {}): TuftedPanel {
  const o = {...DEFAULTS, ...options};
  const cells = Math.max(2, Math.round(o.cells / 2) * 2);
  // whole half-diamonds across and whole rows up, so the lattice fits the panel exactly
  const halvesAcross = Math.max(2, Math.round(width / (o.across / 2)));
  const rows = Math.max(2, Math.round(height / o.rise));
  const halfAcross = width / halvesAcross;
  const rise = height / rows;
  const columnsOfGrid = halvesAcross * cells;
  const rowsOfGrid = rows * cells;
  const stepX = halfAcross / cells;
  const stepY = rise / cells;
  // lattice coordinates a and b: the folds are where either is even, the buttons where both are
  const offsetA = (halvesAcross + rows) / 2;
  const offsetB = (halvesAcross - rows) / 2;
  const latticeA = (i: number, j: number): number => (i + j) / cells - offsetA;
  const latticeB = (i: number, j: number): number => (i - j) / cells - offsetB;
  const pointOf = (a: number, b: number): [number, number] => {
    const i = (cells * (a + offsetA + (b + offsetB))) / 2;
    const j = (cells * (a + offsetA - (b + offsetB))) / 2;
    return [i * stepX - width / 2, j * stepY - height / 2];
  };
  const inside = (x: number, y: number): number =>
    Math.min(width / 2 - Math.abs(x), height / 2 - Math.abs(y));
  const buttonSpread = Math.min(halfAcross, rise) * 0.32;

  const positions: number[] = [];
  for (let j = 0; j <= rowsOfGrid; j++) {
    for (let i = 0; i <= columnsOfGrid; i++) {
      const x = i * stepX - width / 2;
      const y = j * stepY - height / 2;
      const a = latticeA(i, j);
      const b = latticeB(i, j);
      const fromFold = Math.min(offFold(a), offFold(b), 1);
      const diamondA = Math.floor(a / 2);
      const diamondB = Math.floor(b / 2);
      const puff = o.puff * (1 + 0.12 * jitter(diamondA, diamondB, o.seed));
      const edge = inside(x, y);
      const tufted = smoothstep(o.border * 0.45, o.border, edge);
      let z = puff * Math.pow(Math.sin((fromFold * Math.PI) / 2), 0.75);
      // the plain border stands as high as the puffs, the folds fading into it
      z = z * tufted + o.puff * 0.85 * (1 - tufted);
      const [buttonX, buttonY] = pointOf(2 * Math.round(a / 2), 2 * Math.round(b / 2));
      const buttonInside = inside(buttonX, buttonY) > o.border * 0.9;
      if (buttonInside) {
        const distance = Math.hypot(x - buttonX, y - buttonY);
        z -= o.pull * Math.exp(-((distance / buttonSpread) ** 2)) * tufted;
      }
      if (edge < o.roll) {
        const fromRim = o.roll - edge;
        z -= o.roll - Math.sqrt(Math.max(0, o.roll * o.roll - fromRim * fromRim));
      }
      positions.push(x, y, z);
    }
  }

  const indices: number[] = [];
  const vertex = (i: number, j: number): number => j * (columnsOfGrid + 1) + i;
  for (let j = 0; j < rowsOfGrid; j++) {
    for (let i = 0; i < columnsOfGrid; i++) {
      const lowLeft = vertex(i, j);
      const lowRight = vertex(i + 1, j);
      const highRight = vertex(i + 1, j + 1);
      const highLeft = vertex(i, j + 1);
      // the cell is cut along whichever of its diagonals lies on a fold (at most one does)
      const risingOnFold = offFold(latticeB(i, j)) < 1e-6;
      const fallingOnFold = offFold(latticeA(i + 1, j)) < 1e-6;
      if (fallingOnFold && !risingOnFold) {
        indices.push(lowLeft, lowRight, highLeft);
        indices.push(lowRight, highRight, highLeft);
      } else {
        indices.push(lowLeft, lowRight, highRight);
        indices.push(lowLeft, highRight, highLeft);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const buttons: THREE.Vector3[] = [];
  const reachA = halvesAcross + rows;
  for (let a = -reachA - 2; a <= reachA + 2; a += 1) {
    for (let b = -reachA - 2; b <= reachA + 2; b += 1) {
      if (a % 2 !== 0 || b % 2 !== 0) continue;
      const [x, y] = pointOf(a, b);
      if (inside(x, y) <= o.border * 0.9) continue;
      buttons.push(new THREE.Vector3(x, y, -o.pull + 0.004));
    }
  }
  return {geometry, buttons};
}

/** How a panel is channel-stitched. Metres. */
export interface ChannelOptions {
  /** Across one channel, seam to seam. */
  across?: number;
  /** How high a channel puffs above its seams. */
  puff?: number;
  /** The radius of the panel's ends rolling back over the frame, top and bottom. */
  roll?: number;
  /** Channels run up the panel ('up') or along it ('along'). */
  run?: 'up' | 'along';
}

const CHANNEL_DEFAULTS = {
  across: 0.15,
  puff: 0.03,
  roll: 0.035,
  run: 'up' as 'up' | 'along',
};

/**
 * A channel-stitched panel `width` wide and `height` tall, centred at 0, its face towards +z: padded tubes side by side,
 * the seams between them at z 0, each tube rounding up to `puff`, the ends rolling back by `roll` where the tubes end. The
 * outermost seams lie on the panel's edges.
 */
export function channelPanel(
  width: number,
  height: number,
  options: ChannelOptions = {},
): THREE.BufferGeometry {
  const o = {...CHANNEL_DEFAULTS, ...options};
  const upright = o.run === 'up';
  // across the channels and along them
  const span = upright ? width : height;
  const length = upright ? height : width;
  const channels = Math.max(1, Math.round(span / o.across));
  const stepsPerChannel = 12;
  const stepsAcross = channels * stepsPerChannel;
  const stepsAlong = Math.max(8, Math.round(length / 0.02));
  const positions: number[] = [];
  for (let j = 0; j <= stepsAlong; j++) {
    for (let i = 0; i <= stepsAcross; i++) {
      const across = (i / stepsAcross - 0.5) * span;
      const along = (j / stepsAlong - 0.5) * length;
      const inChannel = (i % stepsPerChannel) / stepsPerChannel;
      // a rounded tube, sharp at its seams
      let z = o.puff * Math.pow(Math.sin(inChannel * Math.PI), 0.55);
      // its ends roll back over the frame
      const fromEnd = length / 2 - Math.abs(along);
      if (fromEnd < o.roll) {
        const into = o.roll - fromEnd;
        const drop = o.roll - Math.sqrt(Math.max(0, o.roll * o.roll - into * into));
        z = z * (fromEnd / o.roll) - drop;
      }
      if (upright) positions.push(across, along, z);
      else positions.push(along, across, z);
    }
  }
  const indices: number[] = [];
  const vertex = (i: number, j: number): number => j * (stepsAcross + 1) + i;
  for (let j = 0; j < stepsAlong; j++) {
    for (let i = 0; i < stepsAcross; i++) {
      const a = vertex(i, j);
      const b = vertex(i + 1, j);
      const c = vertex(i + 1, j + 1);
      const d = vertex(i, j + 1);
      // the faces turn towards +z whichever way the channels run
      if (upright) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
