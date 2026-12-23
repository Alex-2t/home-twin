import * as THREE from 'three';
import {roomKind} from '../src/core/overview.ts';
import type {Landscape} from '../src/core/scene.ts';
import type {Room, RoomKind, WallPiece} from '../src/core/types.ts';

const plaster: Partial<Record<RoomKind, string>> = {
  bed: '#9faf93',
  office: '#93ab9c',
  kids: '#dfab86',
  kitchen: '#edd0a3',
  living: '#e7c396',
};

/** A render-only copy for the existing wall shader. Keep the floor, openings and furnishings. */
export function islandWalls(room: Room, height: number): Room {
  if (room.solid) return room;
  const kind = roomKind(room.name, room.area, room.id);
  const wet = kind === 'bath' || kind === 'utility';
  const wood = kind === 'balcony' || kind === 'dressing';
  const rail = Math.min(height * 0.45, wet ? 1.36 : 0.94);
  const panels: WallPiece[] = [
    wet
      ? {k: 'zellige', tint: '#49867b', z: [0, rail], tile: [0.14, 0.14], joint: 0.004}
      : {k: 'panelsWood', tint: kind === 'hall' ? '#55796b' : '#b67b49', z: [0, rail], joint: 0.008},
    {k: 'paintWarm', tint: '#834925', z: [rail, rail + 0.08]},
    {k: 'paintWarm', tint: '#764529', z: [height - 0.13, 5]},
  ];
  return {
    ...room,
    wall: wood ? 'panelsWood' : 'plasterLime',
    wallTint: wood ? '#c6915e' : (plaster[kind] ?? '#eddbb9'),
    wallPattern: undefined,
    wf: undefined,
    wp: room.polygon.map(() => panels),
  };
}

export function chaletFinishes(): NonNullable<Landscape['finishes']> & {
  readonly roof: THREE.Object3D | undefined;
  weather(value: {snow: number; precipitation: number}): void;
} {
  const coverings = new Map<THREE.Mesh, THREE.MeshStandardMaterial>();
  let currentRoof: THREE.Object3D | undefined;
  let last = '';
  const snowColour = new THREE.Color(0xe4edf7);
  const cedar = new THREE.MeshStandardMaterial({color: 0x7c4526, side: THREE.DoubleSide});
  const gable = new THREE.MeshStandardMaterial({color: 0xd69d62, side: THREE.DoubleSide});
  return {
    get roof() {
      return currentRoof;
    },
    weather({snow, precipitation}) {
      const key = snow + '/' + precipitation;
      if (last === key) return;
      last = key;
      for (const [mesh, source] of coverings) {
        if (!precipitation && !snow) {
          if (mesh.material instanceof THREE.MeshStandardMaterial && mesh.material !== source)
            mesh.material.dispose();
          mesh.material = source;
          continue;
        }
        const material =
          mesh.material instanceof THREE.MeshStandardMaterial && mesh.material !== source
            ? mesh.material
            : source.clone();
        material.color
          .copy(source.color)
          .multiplyScalar(1 - 0.32 * precipitation)
          .lerp(snowColour, snow);
        material.roughness = THREE.MathUtils.lerp(source.roughness, 0.24, precipitation * (1 - snow));
        mesh.material = material;
      }
    },
    walls: islandWalls,
    colors: {
      wall: 0xa97449,
      trim: 0x804423,
      cap: 0x985f35,
      slab: 0x67402c,
      facade: 0xc99360,
      belowWall: 0xd5af7d,
    },
    dressRoof(roof) {
      currentRoof = roof;
      // Swap only this roof's trim. Its covering and all cached editor materials stay intact.
      const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      for (const part of roof.children) {
        if (!(part instanceof THREE.Mesh)) continue;
        if (
          ['roofing', 'deck', 'ridge caps'].includes(part.name) &&
          part.material instanceof THREE.MeshStandardMaterial
        ) {
          coverings.set(part, part.material);
          last = '';
        }
        const material =
          part.name === 'gable walls'
            ? gable
            : ['boards', 'underside', 'copings', 'posts'].includes(part.name)
              ? cedar
              : null;
        if (!material) continue;
        originals.set(part, part.material);
        part.material = material;
      }
      return () => {
        for (const [mesh, source] of coverings) {
          if (mesh.material instanceof THREE.MeshStandardMaterial && mesh.material !== source)
            mesh.material.dispose();
          mesh.material = source;
        }
        currentRoof = undefined;
        coverings.clear();
        for (const [part, material] of originals) part.material = material;
      };
    },
  };
}
