// Leaves for the potted plants (furniture3d.ts). A blade is drawn the way a leaf grows: its veins run from the midrib out to
// the edge, and the blade is a grid of them (rows) and of steps out from the midrib (columns). So the blade bends smoothly,
// its midrib and veins show as lighter lines in its vertices' colours, and a slit (a monstera's) is a gap between two rows
// that opens from part way out to the edge, narrow inside and wider at the edge, as on a real leaf.

import * as THREE from 'three';

/** A point of a leaf's right half: x across from the midrib, y along it from the stalk (0) to the tip. Metres. */
export type LeafPoint = [x: number, y: number];

/** How a blade is drawn. */
export interface BladeOptions {
  /** The blade's own colour. */
  colour: THREE.Color;
  /** The midrib's and the veins' colour; none: a little lighter than the blade. */
  vein?: THREE.Color;
  /** How wide the midrib's light line is, as a share of the way out to the edge. */
  midrib?: number;
  /** Veins drawn on each side as light lines that fade towards the edge, and how strongly they show (0–1). */
  veins?: number;
  veinStrength?: number;
  /** How far forward the veins run from the midrib: 0 straight out, 1 at 45°. */
  sweep?: number;
  /** Slits on each side, opening from this far out (0 the midrib, 1 the edge), this wide at the edge (a share of a lobe). */
  slits?: number;
  slitFrom?: number;
  slitWidth?: number;
  /** The tip droops by this share of the length; the edges fall by this share of the half width. */
  bend?: number;
  cup?: number;
  /** How the blade turns along its length, radians from the stalk to the tip. */
  twist?: number;
  /** The edge waves up and down by this share of the half width, this many times along each side. */
  wave?: number;
  waves?: number;
  /** A band along the edge in its own colour (a snake plant's gold rim), this wide (a share of the way out). */
  rim?: THREE.Color;
  rimWidth?: number;
  /** A pattern: how much of `accent` each point takes (0–1), from its place (x, y) and how far out it is (t, 0–1). */
  pattern?: (x: number, y: number, t: number) => number;
  accent?: THREE.Color;
  /** Rows on each side: more for a long banded leaf, fewer for a small leaflet. */
  rows?: number;
  /** The steps out from the midrib (0–1), when the leaf needs its own: fewer for a small leaflet, a stripe's sharp edge. */
  columns?: number[];
  /** The outline is smoothed through its points; off for a pointed or toothed one. */
  smooth?: boolean;
  /** Varies the slits and the waves a little, so no two leaves are alike. */
  rnd?: () => number;
}

/** A row of the grid: a vein from the midrib to the edge point at u (0 the stalk, 1 the tip, along the outline). */
interface Row {
  u: number;
  /** Drawn as a light vein. */
  vein: boolean;
  /** One edge of a slit: closed at the slit's centre up to `from`, then opening to `half` either side of it at the edge. */
  slit?: Slit & {side: -1 | 1};
}

/** A slit: its centre along the outline, from how far out it opens, how far either side it opens at the edge and at most. */
interface Slit {
  centre: number;
  from: number;
  half: number;
  widest: number;
}

const DEFAULT_ROWS = 28;
/** How far out a slit's end takes to round off to its full width. */
const SLIT_END = 0.07;
const DEFAULT_COLUMNS = [0, 0.3, 0.62, 1];
const DEFAULT_MIDRIB = 0.05;
/** Where along the outline slits may be: past a heart's lobes, short of the tip. */
const SLITS_FROM_U = 0.16;
const SLITS_TO_U = 0.88;
/** Where along the outline the veins run. */
const VEINS_FROM_U = 0.1;
const VEINS_TO_U = 0.92;
/** How much lighter the base of the blade is, towards the stalk, and how far up that goes. */
const BASE_LIGHTER = 0.14;
const BASE_REACH = 0.25;
/** How much darker the blade is at its edge. */
const EDGE_DARKER = 0.1;
const MIDRIB_STRENGTH = 0.85;

/** Where the outline is at u (0 the stalk, 1 the tip), by length along it. */
function outlineSampler(outline: LeafPoint[], smooth: boolean): (u: number) => THREE.Vector3 {
  const points = outline.map(([x, y]) => new THREE.Vector3(x, y, 0));
  if (smooth) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    return u => curve.getPointAt(Math.min(1, Math.max(0, u)));
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = lengths[lengths.length - 1];
  return u => {
    const wanted = Math.min(1, Math.max(0, u)) * total;
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < wanted) i++;
    const span = lengths[i] - lengths[i - 1] || 1;
    const share = (wanted - lengths[i - 1]) / span;
    return points[i - 1].clone().lerp(points[i], share);
  };
}

/** The rows of one side: even rows, three for each vein (the vein between two plain ones), two for each slit. */
function sideRows(options: BladeOptions, rnd: () => number): Row[] {
  const count = options.rows ?? DEFAULT_ROWS;
  const slits: Slit[] = [];
  const slitCount = options.slits ?? 0;
  const lobe = (SLITS_TO_U - SLITS_FROM_U) / (slitCount + 1);
  for (let k = 1; k <= slitCount; k++) {
    const centre = SLITS_FROM_U + k * lobe + (rnd() - 0.5) * lobe * 0.3;
    const from = Math.min(0.85, Math.max(0.12, (options.slitFrom ?? 0.35) + (rnd() - 0.5) * 0.14));
    const half = (lobe * (options.slitWidth ?? 0.12)) / 2;
    // the rows fan in towards the midrib, so a slit as wide inside as at the edge opens wider between them there
    const widest = Math.min(lobe * 0.42, half / from);
    slits.push({centre, from, half, widest});
  }
  const veinHalf = 0.3 / count;
  const veinCentres: number[] = [];
  if (slits.length > 0 && (options.veins ?? 0) > 0) {
    // a slit leaf's veins run down the middle of its lobes, one into the heart's lobe by the stalk
    const edges = [0, SLITS_FROM_U, ...slits.map(slit => slit.centre), SLITS_TO_U];
    for (let k = 0; k + 1 < edges.length; k++) veinCentres.push((edges[k] + edges[k + 1]) / 2);
  } else {
    const veinCount = options.veins ?? 0;
    for (let k = 0; k < veinCount; k++) {
      const u = VEINS_FROM_U + ((VEINS_TO_U - VEINS_FROM_U) * (k + 0.5)) / veinCount;
      veinCentres.push(u);
    }
  }
  const nearSlit = (u: number, margin: number): boolean =>
    slits.some(slit => Math.abs(u - slit.centre) <= slit.widest + margin);
  const nearVein = (u: number): boolean => veinCentres.some(centre => Math.abs(u - centre) <= veinHalf * 1.5);
  const rows: Row[] = [];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    if (nearSlit(u, 0.25 / count)) continue;
    if (nearVein(u)) continue;
    rows.push({u, vein: false});
  }
  for (const centre of veinCentres) {
    if (nearSlit(centre, veinHalf * 2)) continue;
    rows.push({u: centre - veinHalf, vein: false});
    rows.push({u: centre, vein: true});
    rows.push({u: centre + veinHalf, vein: false});
  }
  for (const slit of slits) {
    rows.push({u: slit.centre - slit.half, vein: false, slit: {...slit, side: -1}});
    rows.push({u: slit.centre + slit.half, vein: false, slit: {...slit, side: 1}});
  }
  rows.sort((a, b) => a.u - b.u);
  return rows;
}

/**
 * Where along the outline a row's point t of the way out sits. A slit's edge stays at its centre until the slit opens, rounds
 * off its end, then keeps the slit as wide all the way out as at the edge (wider between the rows inside, where they fan in).
 */
function rowU(row: Row, t: number): number {
  if (!row.slit) return row.u;
  const {centre, from, half, widest, side} = row.slit;
  if (t <= from) return centre;
  const end = Math.sqrt(Math.min(1, (t - from) / SLIT_END));
  return centre + side * Math.min(widest, half / t) * end;
}

/**
 * A leaf's blade from the right half of its outline (from the stalk at [0, 0] to the tip at [0, length]; a heart's lobes go
 * below 0), both halves, coloured by its vertices (a `color` attribute in linear light). Its upper face looks towards +z;
 * the tip droops towards −z.
 */
export function bladeGeometry(outline: LeafPoint[], options: BladeOptions): THREE.BufferGeometry {
  const rnd = options.rnd ?? Math.random;
  const sample = outlineSampler(outline, options.smooth ?? true);
  let length = 1e-6;
  let halfWidth = 1e-6;
  let lowest = 0;
  for (const [x, y] of outline) {
    length = Math.max(length, y);
    halfWidth = Math.max(halfWidth, Math.abs(x));
    lowest = Math.min(lowest, y);
  }
  const midrib = options.midrib ?? DEFAULT_MIDRIB;
  const columnSet = new Set([...(options.columns ?? DEFAULT_COLUMNS), midrib]);
  const rimWidth = options.rim ? (options.rimWidth ?? 0.08) : 0;
  if (options.rim) {
    columnSet.add(1 - rimWidth - 0.03);
    columnSet.add(1 - rimWidth);
  }
  // a slit's end rounds off: more steps out where the slits open
  if (options.slits) {
    const from = options.slitFrom ?? 0.35;
    for (const t of [from - 0.05, from + 0.02, from + 0.07, 0.55, 0.8]) columnSet.add(t);
  }
  const columns = [...columnSet].filter(t => t >= 0 && t <= 1).sort((a, b) => a - b);
  const sweep = options.sweep ?? 0.8;
  const vein = options.vein ?? options.colour.clone().lerp(new THREE.Color(1, 1, 0.75), 0.25);
  const bend = options.bend ?? 0;
  const cup = options.cup ?? 0;
  const twist = options.twist ?? 0;
  const wave = options.wave ?? 0;
  const waves = options.waves ?? 3;

  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const side of [1, -1] as const) {
    const rows = sideRows(options, rnd);
    const wavePhase = rnd() * Math.PI * 2;
    // each row's vein starts on the midrib behind its edge point (veins run forward), never further back than the row before
    let origin = 0;
    const origins = rows.map(row => {
      const edge = sample(row.slit ? row.slit.centre : row.u);
      const own = Math.min(length, Math.max(0, edge.y - Math.abs(edge.x) * sweep));
      origin = Math.max(origin, own);
      return origin;
    });
    const first = positions.length / 3;
    for (const [r, row] of rows.entries()) {
      for (const t of columns) {
        const edge = sample(rowU(row, t));
        const x = t * edge.x;
        const y = origins[r] + t * (edge.y - origins[r]);
        const v = y / length;
        const across = Math.abs(x) / halfWidth;
        let z = -bend * length * v * v - cup * halfWidth * Math.pow(across, 1.6);
        if (wave) z += wave * halfWidth * Math.sin(rowU(row, t) * waves * Math.PI * 2 + wavePhase) * t * t;
        let px = side * x;
        if (twist) {
          const angle = twist * Math.min(1, Math.max(0, v));
          const turnedX = px * Math.cos(angle) - z * Math.sin(angle);
          z = px * Math.sin(angle) + z * Math.cos(angle);
          px = turnedX;
        }
        positions.push(px, y, z);
        uvs.push(0.5 + px / (2 * halfWidth), (y - lowest) / (length - lowest));

        const colour = options.colour.clone();
        colour.lerp(vein, BASE_LIGHTER * Math.max(0, 1 - Math.max(0, v) / BASE_REACH));
        colour.multiplyScalar(1 - EDGE_DARKER * t * t);
        let veinShare = t === 0 ? MIDRIB_STRENGTH : 0;
        if (row.vein) veinShare = Math.max(veinShare, (options.veinStrength ?? 0.4) * Math.pow(1 - t, 0.8));
        colour.lerp(vein, veinShare);
        if (options.pattern && options.accent) {
          const share = Math.min(1, Math.max(0, options.pattern(side * x, y, t)));
          colour.lerp(options.accent, share);
        }
        if (options.rim && t >= 1 - rimWidth - 1e-6) colour.copy(options.rim);
        colours.push(colour.r, colour.g, colour.b);
      }
    }
    const across = columns.length;
    for (let r = 0; r + 1 < rows.length; r++) {
      // no blade between the two edges of a slit
      if (rows[r].slit?.side === -1 && rows[r + 1].slit?.side === 1) continue;
      for (let c = 0; c + 1 < across; c++) {
        const a = first + r * across + c;
        const b = first + (r + 1) * across + c;
        const cc = b + 1;
        const d = a + 1;
        // the upper face looks towards +z on both halves
        if (side === 1) indices.push(a, d, cc, a, cc, b);
        else indices.push(a, cc, d, a, b, cc);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Gives a geometry one colour in its vertices, so it draws with the leaves' material (a stalk, a stem, a flower's spadix). */
export function paintGeometry(geometry: THREE.BufferGeometry, colour: THREE.Color): THREE.BufferGeometry {
  const count = geometry.attributes.position.count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colours[i * 3] = colour.r;
    colours[i * 3 + 1] = colour.g;
    colours[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/** A stalk's colour along its length: from `from` at its foot to `to` at its tip. */
export function paintAlong(
  geometry: THREE.BufferGeometry,
  from: THREE.Color,
  to: THREE.Color,
  share: (index: number) => number,
): THREE.BufferGeometry {
  const count = geometry.attributes.position.count;
  const colours = new Float32Array(count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < count; i++) {
    colour.copy(from).lerp(to, Math.min(1, Math.max(0, share(i))));
    colours[i * 3] = colour.r;
    colours[i * 3 + 1] = colour.g;
    colours[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/**
 * A hydrangea's floret: four rounded petals round a small eye, flat, facing +z, `radius` from the eye to a petal's tip,
 * its petals in `colour`, paler towards the eye.
 */
export function floretGeometry(radius: number, colour: THREE.Color, turn: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const pale = colour.clone().lerp(new THREE.Color(1, 1, 0.92), 0.45);
  const steps = 4;
  for (let petal = 0; petal < 4; petal++) {
    const angle = turn + (petal * Math.PI) / 2;
    const first = positions.length / 3;
    positions.push(0, 0, radius * 0.08);
    colours.push(pale.r, pale.g, pale.b);
    for (let k = 0; k <= steps; k++) {
      // a rounded petal: wide in the middle, closing at the eye
      const share = k / steps;
      const spread = (share - 0.5) * 1.25;
      const reach = radius * (0.55 + 0.45 * Math.cos(spread * 1.3));
      const a = angle + spread;
      positions.push(Math.cos(a) * reach, Math.sin(a) * reach, -radius * 0.12);
      colours.push(colour.r, colour.g, colour.b);
    }
    for (let k = 0; k < steps; k++) indices.push(first, first + 1 + k, first + 2 + k);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
