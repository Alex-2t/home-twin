// The parts the solar panels and collectors in 3D are put together from (solar-panels3d.ts, solar-heaters3d.ts): each is made
// in its own unit's axes, x along the row, y up its length, z out of its face, the origin in the middle of its underside, and
// kept by what it is made of, so that a roof full of them is a few meshes.

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {LaidPanel, RoofVector} from './solar-panels.ts';
import {solarSurface, type SolarSurface} from './solar-surfaces3d.ts';

export type Spot = [x: number, y: number, z: number];

export function toWorld([x, y, h]: RoofVector): THREE.Vector3 {
  return new THREE.Vector3(x, h, -y);
}

/** A panel's own axes in the 3D. */
export function axesOf(panel: LaidPanel): THREE.Matrix4 {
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

/** Gathers one block's parts by what they are made of. */
export interface SolarPieces {
  /** Parts already where they stand in the home. */
  add(surface: SolarSurface, ...parts: THREE.BufferGeometry[]): void;
  /** One mesh for each surface; the parts are spent. */
  meshes(): THREE.Mesh[];
}

export function solarPieces(): SolarPieces {
  const bySurface = new Map<SolarSurface, THREE.BufferGeometry[]>();
  return {
    add(surface, ...parts) {
      const there = bySurface.get(surface) ?? [];
      there.push(...parts);
      bySurface.set(surface, there);
    },
    meshes: () =>
      [...bySurface].map(([surface, parts]) => {
        const mesh = new THREE.Mesh(mergeGeometries(parts, false), solarSurface(surface));
        for (const part of parts) part.dispose();
        mesh.name = `solar ${surface}`;
        mesh.castShadow = surface !== 'mark';
        mesh.receiveShadow = true;
        return mesh;
      }),
  };
}

/** A box: its middle and its sizes, in a unit's axes. */
export function boxAt(axes: THREE.Matrix4, middle: Spot, size: Spot): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size).translate(...middle).applyMatrix4(axes);
}

/** A round bar along the row or up the length, in a unit's axes. */
export function barAt(
  axes: THREE.Matrix4,
  way: 'row' | 'length',
  middle: Spot,
  radius: number,
  long: number,
  sides = 10,
): THREE.BufferGeometry {
  const bar = new THREE.CylinderGeometry(radius, radius, long, sides);
  if (way === 'row') bar.rotateZ(Math.PI / 2);
  return bar.translate(...middle).applyMatrix4(axes);
}

/** A bent pipe through the spots, in a unit's axes. */
export function pipeThrough(axes: THREE.Matrix4, spots: Spot[], radius: number): THREE.BufferGeometry {
  const line = new THREE.CatmullRomCurve3(
    spots.map(spot => new THREE.Vector3(...spot)),
    false,
    'catmullrom',
    0.12,
  );
  return new THREE.TubeGeometry(line, spots.length * 6, radius, 8, false).applyMatrix4(axes);
}

/** A picture's face, its top at the unit's top; on a unit lying on its long side the picture is turned with it. */
export function faceAt(
  axes: THREE.Matrix4,
  middle: Spot,
  width: number,
  long: number,
  isLying = false,
): THREE.BufferGeometry {
  const face = new THREE.PlaneGeometry(width, long);
  if (isLying) {
    const uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), 1 - uv.getX(i));
  }
  return face.translate(...middle).applyMatrix4(axes);
}

/** A shallow open tray: four sides and a back, its underside in the plane of the unit's. */
export function trayAt(
  axes: THREE.Matrix4,
  [x, y]: [x: number, y: number],
  width: number,
  long: number,
  thickness: number,
  edge: number,
): THREE.BufferGeometry[] {
  const side = (width - edge) / 2;
  const end = (long - edge) / 2;
  const middle = thickness / 2;
  return [
    boxAt(axes, [x - side, y, middle], [edge, long, thickness]),
    boxAt(axes, [x + side, y, middle], [edge, long, thickness]),
    boxAt(axes, [x, y - end, middle], [width, edge, thickness]),
    boxAt(axes, [x, y + end, middle], [width, edge, thickness]),
    boxAt(axes, [x, y, 0.004], [width - edge, long - edge, 0.004]),
  ];
}
