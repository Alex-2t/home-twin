// Shapes of the plan (outlines in its metres) as three.js bodies: what the walls, the floors and the ceilings are made of
// (scene.ts, eye-level.ts).
import * as THREE from 'three';
import pc from 'polygon-clipping';
import type {MultiPolygon, Outline} from './types.ts';

/** Shapes on the plan as three.js takes them, their holes too. */
export const toShapes = (mp: MultiPolygon): THREE.Shape[] =>
  mp.map(([outer, ...holes]) => {
    const shape = new THREE.Shape(outer.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y)));
    holes.forEach(h =>
      shape.holes.push(new THREE.Path(h.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y)))),
    );
    return shape;
  });
/**
 * The lids of all the shapes together, then all their sides. three.js makes the two parts for each shape apart, and draws each
 * part on its own: a wall cut by its windows into six pieces would be drawn in twelve goes instead of two.
 */
function gatherParts(geometry: THREE.BufferGeometry): void {
  const parts = geometry.groups;
  if (parts.length <= 2) return;
  // a sort keeps the order of equal ones
  const inOrder = [...parts].sort((a, b) => (a.materialIndex ?? 0) - (b.materialIndex ?? 0));
  for (const attribute of Object.values(geometry.attributes)) {
    const {array, itemSize} = attribute;
    const before = array.slice();
    let at = 0;
    for (const {start, count} of inOrder) {
      array.set(before.subarray(start * itemSize, (start + count) * itemSize), at);
      at += count * itemSize;
    }
  }
  geometry.clearGroups();
  let start = 0;
  for (const materialIndex of [0, 1]) {
    const count = inOrder
      .filter(part => part.materialIndex === materialIndex)
      .reduce((sum, part) => sum + part.count, 0);
    geometry.addGroup(start, count, materialIndex);
    start += count;
  }
}

/** A shape on the plan raised from one height to another, metres; null: nothing of it. */
export function prism(mp: MultiPolygon, bottom: number, top: number): THREE.ExtrudeGeometry | null {
  if (!mp.length || top - bottom < 1e-4) return null;
  const g = new THREE.ExtrudeGeometry(toShapes(mp), {
    depth: top - bottom,
    bevelEnabled: false,
    curveSegments: 1,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bottom, 0);
  gatherParts(g);
  return g;
}

/** An outline as a closed ring (its first corner again at the end), as polygon-clipping takes rings. */
export const closed = (ring: Outline): [number, number][] => [
  ...ring.map(([x, y]): [number, number] => [x, y]),
  [ring[0][0], ring[0][1]],
];
/** A shape on the plan without the stairwells (D-145); the shape itself when there are none, or when the cut fails. */
export function cutWells(mp: MultiPolygon, wells: Outline[]): MultiPolygon {
  if (!wells.length || !mp.length) return mp;
  try {
    return pc.difference(mp as pc.MultiPolygon, ...wells.map(well => [closed(well)])) as MultiPolygon;
  } catch {
    return mp;
  }
}

/** An outline with these pieces taken out (a ceiling open over a terrace and its railings); itself when that fails. */
export function openedTo(mp: MultiPolygon, pieces: MultiPolygon): MultiPolygon {
  if (!pieces.length || !mp.length) return mp;
  try {
    return pc.difference(mp as pc.MultiPolygon, ...(pieces as pc.Polygon[])) as MultiPolygon;
  } catch {
    return mp;
  }
}
