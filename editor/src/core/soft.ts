// The soft kit (assets/soft, tools/soft-kit.py): pieces sewn once by Blender's cloth simulation — a bed pillow, a square
// cushion, a sofa's piped seat and back cushions, and a made bed's duvet, turned-down top and throw — that the furniture scales into its
// own sizes, so its soft parts have the wrinkles, pinched corners and drape of fabric instead of a rounded box. A lone piece
// fills the unit box centred at 0; the bed's linen lie in the mattress's frame (x and z as fractions of the mattress, y in
// metres up from its top), so they keep lying on each other at any bed size.

import * as THREE from 'three';

/**
 * One piece as the build embeds it: its box in metres as sewn, where its box lies in the frame it is drawn in (the low
 * corner, then the span), its counts, its 16-bit positions and indices in base64.
 */
export interface SoftPieceData {
  size: number[];
  box?: number[];
  vertices: number;
  indices: number;
  data: string;
}

/** The pieces of the kit. */
export type SoftPiece = 'pillow' | 'square' | 'cushion' | 'back' | 'duvet' | 'fold' | 'throw';

let pieces: Partial<Record<string, SoftPieceData>> = {};
const geometries = new Map<string, THREE.BufferGeometry>();

/** The kit the page carries (src/gen/soft.gen.js); none registered (the tests): the furniture draws its own soft shapes. */
export function registerSoftPieces(data: Record<string, SoftPieceData>): void {
  pieces = data;
  geometries.clear();
}

function bytesOf(base64: string): Uint8Array {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** A fresh copy of a piece's geometry in its frame, its normals worked out; null when the kit does not have it. */
export function softGeometry(name: SoftPiece): THREE.BufferGeometry | null {
  let geometry = geometries.get(name);
  if (!geometry) {
    const piece = pieces[name];
    if (!piece) return null;
    const bytes = bytesOf(piece.data);
    const units = new Uint16Array(bytes.buffer, 0, piece.vertices * 3);
    const index = new Uint16Array(bytes.buffer, piece.vertices * 6, piece.indices);
    const box = piece.box ?? [-0.5, -0.5, -0.5, 1, 1, 1];
    const position = new Float32Array(piece.vertices * 3);
    for (let i = 0; i < position.length; i++)
      position[i] = box[i % 3] + (units[i] / 65535) * box[3 + (i % 3)];
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
    geometry.computeVertexNormals();
    geometries.set(name, geometry);
  }
  return geometry.clone();
}
