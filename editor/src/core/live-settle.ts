// The live places of a newly drawn item put exactly on its surface (live-places.ts). The model that draws a thing gives where
// a display is by numbers, a few millimetres off or a few degrees askew: one sunk in the body would not be seen, one before
// it would float. Used by the service that draws the user's own models (the ai-build repository) before the drawing is
// compared with their photos; the editor draws the places as they are given. Works without WebGL.
import * as THREE from 'three';
import {livePlaces} from './live-places.ts';
import {buildItem} from './parts.ts';
import type {LiveBar, LiveDigits, LiveLight, PartsItem, Vec3} from './types.ts';

type LiveFlat = LiveDigits | LiveBar | LiveLight;

/** How far from the surface a place may be given and still be put on it. */
const REACH_METRES = 0.12;
/** How far a place's surface may lean from the place; more, and it is another side of the thing. */
const MOST_LEAN_DEGREES = 40;
/** Below this the lean is a rounding, not a slope. */
const LEAST_LEAN_DEGREES = 0.5;
/** How far behind a place its surface may lie at an edge: a rounded front does, a place past the edge has none. */
const MOST_GAP_METRES = 0.03;
/** Where the surface is looked for under a place, as shares of its half width and half height. */
const PROBES = [-0.9, 0, 0.9];

const AHEAD = new THREE.Vector3(0, 0, 1);
/** Never −0: a file would have it as 0. */
const round = (value: number, digits: number): number => Number(value.toFixed(digits)) + 0;
const vectorText = ({x, y, z}: THREE.Vector3): string => `[${[x, y, z].map(v => v.toFixed(2)).join(', ')}]`;

const turnOf = ([x, y, z]: Vec3 = [0, 0, 0]): THREE.Quaternion =>
  new THREE.Quaternion().setFromEuler(
    new THREE.Euler(THREE.MathUtils.degToRad(x), THREE.MathUtils.degToRad(y), THREE.MathUtils.degToRad(z)),
  );

function degreesOf(turn: THREE.Quaternion): Vec3 {
  const {x, y, z} = new THREE.Euler().setFromQuaternion(turn);
  const degrees = (radians: number): number => round(THREE.MathUtils.radToDeg(radians), 1);
  return [degrees(x), degrees(y), degrees(z)];
}

/** What a line from outside the thing meets first. */
interface SurfaceHit {
  point: THREE.Vector3;
  /** Which way the surface looks there. */
  normal: THREE.Vector3;
}

/** The first of the thing's surfaces met on the way to a point against a direction; null: none near it. */
function surfaceAt(thing: THREE.Object3D, point: THREE.Vector3, outward: THREE.Vector3): SurfaceHit | null {
  const from = point.clone().addScaledVector(outward, REACH_METRES);
  const ray = new THREE.Raycaster(from, outward.clone().negate(), 0, REACH_METRES * 2);
  const [hit] = ray.intersectObject(thing, true);
  if (!hit?.face) return null;
  return {point: hit.point, normal: hit.face.normal.clone().transformDirection(hit.object.matrixWorld)};
}

/** One place on the surface under it, or what is wrong with where it was given. */
function settled(thing: THREE.Object3D, place: LiveFlat): LiveFlat | string {
  const middle = new THREE.Vector3(...place.at);
  let turn = turnOf(place.tilt);
  const under = surfaceAt(thing, middle, AHEAD.clone().applyQuaternion(turn));
  if (!under) return `nothing of the thing is under it: "at" must be on the surface, "tilt" look out of it`;
  const lean = THREE.MathUtils.radToDeg(under.normal.angleTo(AHEAD.clone().applyQuaternion(turn)));
  if (lean > MOST_LEAN_DEGREES)
    return `the surface there looks towards ${vectorText(under.normal)}: tilt the place to it`;
  // the least turn that lays it on the surface: what it was turned in its own plane stays
  if (lean > LEAST_LEAN_DEGREES) {
    const straighten = new THREE.Quaternion().setFromUnitVectors(
      AHEAD.clone().applyQuaternion(turn),
      under.normal,
    );
    turn = straighten.multiply(turn);
  }
  const outward = AHEAD.clone().applyQuaternion(turn);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
  const [width, height] = place.size;
  // on a rounded front the whole of it stands before the foremost point, so that none of it is sunk
  let foremost = 0;
  let hindmost = 0;
  for (const across of PROBES)
    for (const along of PROBES) {
      const probe = under.point
        .clone()
        .addScaledVector(right, (across * width) / 2)
        .addScaledVector(up, (along * height) / 2);
      const hit = surfaceAt(thing, probe, outward);
      if (!hit) return 'it goes past the edge of the part it is on: make it smaller, or move it';
      const ahead = hit.point.sub(under.point).dot(outward);
      foremost = Math.max(foremost, ahead);
      hindmost = Math.min(hindmost, ahead);
    }
  if (foremost - hindmost > MOST_GAP_METRES)
    return 'it goes past the edge of the part it is on, or something stands before it: make it smaller, or move it';
  const {x, y, z} = under.point.addScaledVector(outward, foremost);
  const tilt = degreesOf(turn);
  const {tilt: _given, ...rest} = place;
  return {
    ...rest,
    at: [round(x, 4), round(y, 4), round(z, 4)],
    ...(tilt.some(degrees => degrees !== 0) ? {tilt} : {}),
  };
}

/** The item with its live places on its surface, and what is wrong with those that cannot be put on it, for a next try. */
export function settleLivePlaces(item: PartsItem): {item: PartsItem; problems: string[]} {
  const places = livePlaces(item);
  if (!places.length) return {item, problems: []};
  const thing = buildItem(item);
  thing.updateMatrixWorld(true);
  const problems: string[] = [];
  const live = places.map((place, index) => {
    if (place.kind === 'turn') return place;
    const found = settled(thing, place);
    if (typeof found !== 'string') return found;
    problems.push(`live[${index}]: ${found}`);
    return place;
  });
  thing.traverse(object => {
    if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
  });
  return {item: {...item, live}, problems};
}
