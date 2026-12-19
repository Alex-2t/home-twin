// Upholstery that curves. A curved sofa's back, a barrel chair's tub, a wingback's wings are each one smooth piece of fabric
// over a curved frame, and a box cannot bend, so they are swept: at each step of a path a section (a rounded rectangle, a
// superellipse) stands across it, its size changing from step to step, and the ends round off as a cushion's do. A piece
// already made straight (a seat cushion of the soft kit) can also be bent round an arc, keeping its wrinkles.
import * as THREE from 'three';
import {TessellateModifier} from 'three/addons/modifiers/TessellateModifier.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

/** One step of a sweep: the section's middle, its two axes and its half sizes along them. */
export interface SweepStep {
  at: THREE.Vector3;
  /** The section's width runs along this: a unit vector across the path. */
  across: THREE.Vector3;
  /** Its height runs along this: a unit vector across the path and `across`. */
  up: THREE.Vector3;
  halfAcross: number;
  halfUp: number;
}

/** How a sweep's section and ends are shaped. */
export interface SweepOptions {
  /** The section's exponent: 2 an ellipse, 4 a soft rounded box, higher squarer. */
  square?: number;
  /** Points round the section. */
  around?: number;
  /** How far each end rounds off, metres: the end's edges round by this and the rest of it stays flat; 0 a flat end. */
  endRound?: number;
  /** Rings in each end's rounding. */
  endRings?: number;
}

const DEFAULT_AROUND = 48;
const DEFAULT_END_RINGS = 6;
const SMALLEST_HALF = 0.0005;

/** The point at angle t round a superellipse a across and b up: [across, up]. */
function sectionPoint(a: number, b: number, square: number, t: number): [number, number] {
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const power = 2 / square;
  return [a * Math.sign(cos) * Math.abs(cos) ** power, b * Math.sign(sin) * Math.abs(sin) ** power];
}

/** The way along the path at step i: from the step before to the step after. */
function tangentAt(steps: SweepStep[], i: number): THREE.Vector3 {
  const before = steps[Math.max(0, i - 1)].at;
  const after = steps[Math.min(steps.length - 1, i + 1)].at;
  return after.clone().sub(before).normalize();
}

/**
 * A smooth piece swept along the steps (two at least), closed at both ends: each end rounds off by `endRound` (its section
 * drawn in by as much while it goes on that far along the path), then a flat face closes it. It faces out.
 */
export function sweep(steps: SweepStep[], options: SweepOptions = {}): THREE.BufferGeometry {
  const square = options.square ?? 4;
  const around = options.around ?? DEFAULT_AROUND;
  const endRound = options.endRound ?? 0;
  const endRings = endRound > 0 ? (options.endRings ?? DEFAULT_END_RINGS) : 0;
  // the rings in order along the path: the first end's rounding (from its face in), the steps, the last end's rounding
  type Ring = {at: THREE.Vector3; across: THREE.Vector3; up: THREE.Vector3; a: number; b: number};
  const ringOf = (step: SweepStep, along: THREE.Vector3, shift: number, drawIn: number): Ring => ({
    at: step.at.clone().addScaledVector(along, shift),
    across: step.across,
    up: step.up,
    a: Math.max(SMALLEST_HALF, step.halfAcross - drawIn),
    b: Math.max(SMALLEST_HALF, step.halfUp - drawIn),
  });
  const rounding = (step: SweepStep, outwards: THREE.Vector3): Ring[] =>
    Array.from({length: endRings}, (_, k) => {
      const angle = ((k + 1) / endRings) * (Math.PI / 2);
      return ringOf(step, outwards, endRound * Math.sin(angle), endRound * (1 - Math.cos(angle)));
    });
  const first = steps[0];
  const last = steps[steps.length - 1];
  const backwards = tangentAt(steps, 0).negate();
  const forwards = tangentAt(steps, steps.length - 1);
  const rings: Ring[] = [
    ...rounding(first, backwards).reverse(),
    ...steps.map(step => ringOf(step, forwards, 0, 0)),
    ...rounding(last, forwards),
  ];
  // which way round the section faces out: (across × up) along the path, else the other way
  const handed = first.across.clone().cross(first.up).dot(tangentAt(steps, 0)) >= 0;
  const positions: number[] = [];
  for (const ring of rings)
    for (let i = 0; i < around; i++) {
      const [across, up] = sectionPoint(ring.a, ring.b, square, (i / around) * Math.PI * 2);
      const point = ring.at.clone().addScaledVector(ring.across, across).addScaledVector(ring.up, up);
      positions.push(point.x, point.y, point.z);
    }
  const indices: number[] = [];
  const triangle = (a: number, b: number, c: number): void => {
    if (handed) indices.push(a, b, c);
    else indices.push(a, c, b);
  };
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < around; i++) {
      const here = k * around + i;
      const next = k * around + ((i + 1) % around);
      triangle(here, next, here + around);
      triangle(next, next + around, here + around);
    }
  // the faces closing the ends: a fan from each end ring's middle
  const ends: Array<[ring: number, outwards: boolean]> = [
    [0, false],
    [rings.length - 1, true],
  ];
  for (const [ringIndex, atLastEnd] of ends) {
    const centre = positions.length / 3;
    const ring = rings[ringIndex];
    positions.push(ring.at.x, ring.at.y, ring.at.z);
    for (let i = 0; i < around; i++) {
      const here = ringIndex * around + i;
      const next = ringIndex * around + ((i + 1) % around);
      if (atLastEnd) triangle(centre, here, next);
      else triangle(centre, next, here);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** What a horizontal sweep's section is at a step: its bottom and top, and its thickness across the path. */
export interface Band {
  bottom: number;
  top: number;
  thickness: number;
}

/**
 * The steps of a sweep round a horizontal ellipse (radius `radiusX` across and `radiusZ` deep, its middle at (0, centreZ)),
 * from angle `from` to `to` (0 at the back, -z; positive towards +x), `count` steps; the section stands upright, its
 * thickness across the curve, as `band` gives it at each angle.
 */
export function ellipseSteps(
  radiusX: number,
  radiusZ: number,
  centreZ: number,
  from: number,
  to: number,
  count: number,
  band: (angle: number) => Band,
): SweepStep[] {
  const up = new THREE.Vector3(0, 1, 0);
  return Array.from({length: count + 1}, (_, i) => {
    const angle = from + ((to - from) * i) / count;
    const {bottom, top, thickness} = band(angle);
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    return {
      at: new THREE.Vector3(radiusX * sin, (bottom + top) / 2, centreZ - radiusZ * cos),
      across: new THREE.Vector3(sin / radiusX, 0, -cos / radiusZ).normalize(),
      up,
      halfAcross: thickness / 2,
      halfUp: (top - bottom) / 2,
    };
  });
}

/**
 * The steps of a sweep along a straight line on the floor from `start` to `end` (x, z): the section stands upright, its
 * thickness across the line, as `band` gives it at each share of the way (0 at the start, 1 at the end).
 */
export function lineSteps(
  start: [number, number],
  end: [number, number],
  count: number,
  band: (share: number) => Band,
): SweepStep[] {
  const up = new THREE.Vector3(0, 1, 0);
  const along = new THREE.Vector3(end[0] - start[0], 0, end[1] - start[1]).normalize();
  const across = new THREE.Vector3(-along.z, 0, along.x);
  return Array.from({length: count + 1}, (_, i) => {
    const share = i / count;
    const {bottom, top, thickness} = band(share);
    return {
      at: new THREE.Vector3(
        start[0] + (end[0] - start[0]) * share,
        (bottom + top) / 2,
        start[1] + (end[1] - start[1]) * share,
      ),
      across,
      up,
      halfAcross: thickness / 2,
      halfUp: (top - bottom) / 2,
    };
  });
}

/** The longest edge a bent piece keeps, metres: a sewn piece's flat middle is a few large triangles, which would bend as
 * straight facets, so they are split first. */
const BEND_EDGE = 0.035;
const BEND_SPLITS = 8;

/** How bendRound treats a mesh's triangles. */
export interface BendOptions {
  /**
   * Keep its own triangles and everything on them (its UVs, which a picture laid on by them needs): for a mesh made with
   * enough segments along x to bend smoothly. Otherwise it keeps only its shape, split finely first.
   */
  asMade?: boolean;
}

/** A shape's triangles split until none is longer than BEND_EDGE, everything but its positions dropped. */
function splitForBending(placed: THREE.BufferGeometry): THREE.BufferGeometry {
  // only its shape is kept: normals are worked out again once it is bent
  for (const name of Object.keys(placed.attributes)) if (name !== 'position') placed.deleteAttribute(name);
  const split = new TessellateModifier(BEND_EDGE, BEND_SPLITS).modify(placed);
  placed.dispose();
  const geometry = mergeVertices(split, 1e-6);
  split.dispose();
  return geometry;
}

/**
 * Bends a mesh laid along x round an upright axis at (0, centreZ), keeping its own shape: a point x along it goes round the
 * axis by x / `radius` (so lengths keep along that radius, stretch outside it and shrink inside), and its distance from the
 * axis is what it was in z. The mesh's own place, turn and size go into its geometry, which is its own copy afterwards.
 */
export function bendRound(
  mesh: THREE.Mesh,
  centreZ: number,
  radius: number,
  options: BendOptions = {},
): void {
  mesh.updateMatrix();
  const placed = mesh.geometry.clone().applyMatrix4(mesh.matrix);
  const geometry = options.asMade ? placed : splitForBending(placed);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const fromAxis = centreZ - position.getZ(i);
    const angle = x / radius;
    position.setXYZ(i, fromAxis * Math.sin(angle), position.getY(i), centreZ - fromAxis * Math.cos(angle));
  }
  geometry.computeVertexNormals();
  mesh.geometry.dispose();
  mesh.geometry = geometry;
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  mesh.scale.set(1, 1, 1);
}

/**
 * A path through the points, each corner between them rounded: the rounding starts `bend` metres before the corner and ends as
 * far after it (a number for every corner, or one for each inner point in order), at most half of either straight run. A
 * bent tube's, as a chair's frame of steel tube or of steam-bent wood.
 */
export function bentPath(points: THREE.Vector3[], bend: number | number[]): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let from = points[0].clone();
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i].clone();
    const towardsBefore = points[i - 1].clone().sub(corner);
    const towardsAfter = points[i + 1].clone().sub(corner);
    const wanted = Array.isArray(bend) ? bend[i - 1] : bend;
    const cut = Math.min(wanted, towardsBefore.length() / 2, towardsAfter.length() / 2);
    const enter = corner.clone().addScaledVector(towardsBefore.normalize(), cut);
    const leave = corner.clone().addScaledVector(towardsAfter.normalize(), cut);
    if (enter.distanceTo(from) > 1e-6) path.add(new THREE.LineCurve3(from, enter));
    path.add(new THREE.QuadraticBezierCurve3(enter, corner, leave));
    from = leave;
  }
  const last = points[points.length - 1].clone();
  if (last.distanceTo(from) > 1e-6) path.add(new THREE.LineCurve3(from, last));
  return path;
}
