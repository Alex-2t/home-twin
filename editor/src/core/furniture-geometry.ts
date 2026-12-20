import {BufferAttribute, BufferGeometry, InterleavedBufferAttribute} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {Matrix4} from 'three';

function indices(count: number): Uint16Array | Uint32Array {
  // WebGL reserves the largest index for primitive restart.
  return count <= 65535 ? new Uint16Array(count) : new Uint32Array(count);
}

// Rounded boxes and other triangle lists repeat the same vertex many times. Share only
// bit-identical vertices, including normals, texture seams and any vertex colours.
// A single candidate per slot bounds the work even for many corners at the same point.
// A collision can only cost us a chance to share a vertex.
function indexTriangles(geometry: BufferGeometry): void {
  const count = geometry.attributes.position.count;
  const attributes = Object.values(geometry.attributes);
  const words: Uint32Array[] = [];
  for (const attribute of attributes) {
    if (attribute instanceof InterleavedBufferAttribute || !(attribute.array instanceof Float32Array)) return;
    const array = attribute.array;
    words.push(new Uint32Array(array.buffer, array.byteOffset, array.length));
  }
  const position = words[attributes.indexOf(geometry.attributes.position)];
  const candidates = new Uint32Array(count);
  const index = indices(count);
  let used = 0;
  for (let i = 0; i < count; i++) {
    const offset = i * 3;
    // Fold the sign and exponent into the low bits before mixing the three axes.
    const x = position[offset];
    const y = position[offset + 1];
    const z = position[offset + 2];
    const key =
      Math.imul(x ^ (x >>> 16), 73856093) ^
      Math.imul(y ^ (y >>> 16), 19349663) ^
      Math.imul(z ^ (z >>> 16), 83492791);
    const slot = (key >>> 0) % count;
    const match = candidates[slot] - 1;
    if (match >= 0 && sameVertex(words, attributes, i, match)) {
      index[i] = match;
      continue;
    }
    if (used !== i) {
      for (let a = 0; a < words.length; a++) {
        const size = attributes[a].itemSize;
        const data = words[a];
        for (let k = 0; k < size; k++) data[used * size + k] = data[i * size + k];
      }
    }
    index[i] = used++;
    candidates[slot] = used;
  }
  if (used === count) return;
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const size = attribute.itemSize;
    geometry.setAttribute(
      name,
      new BufferAttribute(attribute.array.slice(0, used * size), size, attribute.normalized),
    );
  }
  geometry.setIndex(new BufferAttribute(index, 1));
}

function sameVertex(
  words: Uint32Array[],
  attributes: (BufferAttribute | InterleavedBufferAttribute)[],
  i: number,
  j: number,
): boolean {
  for (let a = 0; a < words.length; a++) {
    const size = attributes[a].itemSize;
    const data = words[a];
    for (let k = 0; k < size; k++) if (data[i * size + k] !== data[j * size + k]) return false;
  }
  return true;
}

/** A private copy in item coordinates. Keep the generator's index wherever possible. */
export function furniturePart(
  source: BufferGeometry,
  matrix: Matrix4,
  vertexColors: boolean,
): BufferGeometry {
  // Without normals the original bake computed one normal per face, even on indexed input.
  const geometry =
    source.index && !source.attributes.normal ? source.toNonIndexed() : new BufferGeometry().copy(source);
  for (const name of Object.keys(geometry.attributes))
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && !(vertexColors && name === 'color'))
      geometry.deleteAttribute(name);
  if (!geometry.attributes.uv)
    geometry.setAttribute(
      'uv',
      new BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2),
    );
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  geometry.clearGroups();
  if (!geometry.index) indexTriangles(geometry);
  geometry.applyMatrix4(matrix);
  return geometry;
}

/** mergeGeometries requires all parts of a material to agree on using indices. */
export function mergeFurnitureParts(parts: BufferGeometry[]): BufferGeometry | null {
  if (parts.length === 1) return parts[0];
  if (parts.some(part => part.index)) {
    for (const part of parts) {
      if (part.index) continue;
      const index = indices(part.attributes.position.count);
      for (let i = 0; i < index.length; i++) index[i] = i;
      part.setIndex(new BufferAttribute(index, 1));
    }
  }
  return mergeGeometries(parts, false);
}
