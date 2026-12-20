import {BufferAttribute, BufferGeometry, Mesh} from 'three';
import type {Object3D} from 'three';

// The orthographic view has one scale for all storeys, including copies of a shared
// chair. Keep the original vertices and switch index ranges without GPU uploads.
type Range = {start: number; count: number};
const levels = new WeakMap<BufferGeometry, Range[]>();
const detailed = new Set([
  'pottedPlant',
  'shelf',
  'decor',
  'loungeSofa',
  'loungeChair',
  'car',
  'patioChair',
  'patioSofa',
  'ottoman',
  'chairDesk',
  'bed',
  'grandPiano',
  'piano',
  'chaise',
  'patioLoungeChair',
  'patioCoffee',
  'chairCushion',
  'sofaCorner',
  'sofaU',
  'netRack',
]);
const minimumTriangles = 1200;
const cellMetres = [0.009, 0.022];

function cluster(geometry: BufferGeometry, source: BufferAttribute, cell: number): number[] {
  const pos = geometry.getAttribute('position');
  const grid = new Map<number, number>();
  const representative = new Uint32Array(pos.count);
  // Snap to an existing vertex, preserving its normal, colour and UV.
  for (let i = 0; i < pos.count; i++) {
    const key =
      (Math.round(pos.getX(i) / cell) * 65536 + Math.round(pos.getY(i) / cell)) * 65536 +
      Math.round(pos.getZ(i) / cell);
    const first = grid.get(key);
    if (first === undefined) grid.set(key, i);
    representative[i] = first ?? i;
  }
  const out: number[] = [];
  for (let i = 0; i < source.count; i += 3) {
    const a = representative[source.getX(i)];
    const b = representative[source.getX(i + 1)];
    const c = representative[source.getX(i + 2)];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return out;
}

export function prepareDetail(model: string, object: Object3D): void {
  if (!detailed.has(model)) return;
  object.traverse(part => {
    if (!(part instanceof Mesh)) return;
    const geometry: BufferGeometry = part.geometry;
    const full = geometry.index;
    if (!full || full.count < minimumTriangles * 3 || geometry.groups.length || levels.has(geometry)) return;
    const ranges = [{start: 0, count: full.count}];
    const extra: number[][] = [];
    let length = full.count;
    for (const cell of cellMetres) {
      const reduced = cluster(geometry, full, cell);
      const previous = ranges[ranges.length - 1];
      if (reduced.length < 12 || reduced.length > previous.count * 0.88) {
        ranges.push(previous);
        continue;
      }
      ranges.push({start: length, count: reduced.length});
      length += reduced.length;
      extra.push(reduced);
    }
    if (!extra.length) return;
    const indices = full.array instanceof Uint16Array ? new Uint16Array(length) : new Uint32Array(length);
    indices.set(full.array);
    let offset = full.count;
    for (const list of extra) {
      indices.set(list, offset);
      offset += list.length;
    }
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.setDrawRange(0, full.count);
    levels.set(geometry, ranges);
  });
}

export function setDetail(object: Object3D, pixelsPerMetre: number): boolean {
  const level = pixelsPerMetre < 54 ? 2 : pixelsPerMetre < 116 ? 1 : 0;
  if (object.userData.detailLevel === level) return false;
  object.userData.detailLevel = level;
  let changed = false;
  object.traverse(part => {
    if (!(part instanceof Mesh)) return;
    const geometry: BufferGeometry = part.geometry;
    const range = levels.get(geometry)?.[level];
    if (!range || geometry.drawRange.start === range.start) return;
    geometry.setDrawRange(range.start, range.count);
    changed = true;
  });
  return changed;
}
