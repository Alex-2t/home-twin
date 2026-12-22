// What a door's leaf and casing are drawn in (D-150): paint, or a real wood (materials.ts). Shared by every door of a look.
import * as THREE from 'three';
import {flatColour} from './door-look.ts';
import type {ShownDoorLook} from './door-look.ts';
import {realMaterials, surfaceMaterial} from './materials.ts';

const PAINT_ROUGHNESS = 0.45;
const paints = new Map<string, THREE.MeshStandardMaterial>();

/** The material of a door in this look: never disposed of by who draws with it. */
export function doorMaterial(look: ShownDoorLook): THREE.Material {
  if (look.tex && realMaterials()) return surfaceMaterial(look.tex, look.color);
  const colour = flatColour(look);
  let paint = paints.get(colour);
  if (!paint) {
    paint = new THREE.MeshStandardMaterial({color: colour, roughness: PAINT_ROUGHNESS});
    paints.set(colour, paint);
  }
  return paint;
}

const QUARTER_TURN = Math.PI / 2;

/**
 * Turns the grain of a mesh along the wall. A wood's pictures lie by position with the grain upright (materials.ts), as a
 * leaf and a casing's posts are cut; a rail or a casing's head has it along itself. The geometry is turned about `normal`,
 * the way out of the wall, and the mesh turned back: it stays where it was, its pictures lie a quarter round.
 */
export function grainAcross(mesh: THREE.Mesh, normal: THREE.Vector3): void {
  const turn = new THREE.Quaternion().setFromAxisAngle(normal, QUARTER_TURN);
  mesh.geometry.applyQuaternion(turn.clone().invert());
  mesh.quaternion.premultiply(turn);
}
