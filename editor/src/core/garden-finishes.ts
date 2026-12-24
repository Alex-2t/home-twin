// Small shared surface maps keep the grain, saw cuts and weave visible even in the
// plain-materials view. The user's selected surfaces still take priority in furniture3d.
import * as T from 'three';
import {gardenRandom} from './garden-sprays.ts';

type Finish = 'petal' | 'plank' | 'bark' | 'log' | 'stone' | 'weave' | 'clay' | 'steel' | 'brass' | 'iron';
const textures = new Map<Finish, T.DataTexture>();
const materials = new Map<string, T.MeshStandardMaterial>();
const size = 256;

function pattern(kind: Finish): T.DataTexture {
  const cached = textures.get(kind);
  if (cached) return cached;
  const random = gardenRandom(614);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const grain = random() - 0.5;
      let value = 230 + grain * 27;
      if (kind === 'plank') {
        const knot = Math.exp(-((u - 0.35) ** 2 * 135 + (v - 0.52) ** 2 * 17));
        const fibre = y + 3 * Math.sin(6 * u + v * 12) + 9 * knot * Math.sin(11 * v);
        value = 220 + 14 * Math.sin(fibre * 0.41) + 10 * Math.cos(fibre * 1.34) + grain * 27 - 37 * knot;
        if (Math.sin(fibre * 0.84) > 0.94) value -= 32;
      } else if (kind === 'log') {
        const angle = Math.atan2(v - 0.48, u - 0.53);
        const radius = Math.hypot(u - 0.53, v - 0.48);
        const ring = radius * 131 + Math.sin(angle * 5) * 0.5 + Math.sin(angle * 3);
        value = 221 + grain * 39 + Math.sin(ring) * 15;
        if (Math.cos(ring) > 0.9) value -= 30;
        if (radius > 0.16 && Math.abs(Math.sin(angle * 2 + 0.025 * Math.sin(ring))) < 0.019) value *= 0.37;
      } else if (kind === 'bark') {
        const strip = x + Math.sin(v * 14 + u * 31) + 2 * Math.sin(v * 6 + u * 24);
        value = 196 + grain * 56 + 23 * Math.sin(strip * 0.64) + 16 * Math.cos(strip * 2);
        if (Math.cos(strip * 0.92) > 0.87) value *= 0.63;
      } else if (kind === 'weave') {
        value = 236 + grain * 19 + 13 * Math.sin(x * 1.57) * Math.sin(y * 1.57);
      } else if (kind === 'stone') {
        value = 219 + grain * 57 + 9 * Math.cos(26 * u + Math.sin(14 * v));
        if (random() < 0.045) value *= 0.63;
      }
      const index = 4 * (y * size + x);
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  textures.set(kind, map);
  return map;
}

export function gardenFinish(kind: Finish, color: number): T.MeshStandardMaterial {
  const key = kind + color;
  const cached = materials.get(key);
  if (cached) return cached;
  const metal = kind === 'iron' || kind === 'steel' || kind === 'brass';
  const material = new T.MeshStandardMaterial({
    color,
    roughness: metal ? (kind === 'iron' ? 0.41 : 0.27) : kind === 'plank' ? 0.53 : 0.81,
    metalness: metal ? (kind === 'iron' ? 0.26 : 0.47) : 0,
    map: metal || kind === 'petal' ? null : pattern(kind),
    side: kind === 'petal' ? T.DoubleSide : T.FrontSide,
    vertexColors: kind === 'bark',
  });
  materials.set(key, material);
  return material;
}

// A plank's grain runs lengthwise. Give the sawmill cuts different parts of the same board.
export function plankUV(mesh: T.Mesh, w: number, h: number, d: number): void {
  const positions = mesh.geometry.attributes.position;
  const uv = mesh.geometry.attributes.uv;
  const seed = mesh.position.x * 2.5 + mesh.position.y * 1.8 + mesh.position.z * 3;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const grain = h > w && h > d ? y : d > w ? z : x;
    const across = h > w && h > d ? x + z : d > w ? x + y : y + z;
    uv.setXY(i, grain * 0.54 + seed, across * 1.13 + 0.73 * seed);
  }
}
