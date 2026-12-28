import {Group, Mesh} from 'three';
import {plantVariant} from './garden-sprays.ts';
import {plantIds} from './accessories.ts';
import {byId} from './catalog.ts';
import {makeObject} from './furniture3d.ts';
import type {Item3d} from './furniture3d.ts';
import {realMaterials} from './materials.ts';
import {prepareDetail} from './model-detail.ts';
import {partsKey} from './parts.ts';

/** What changes the model itself. Moving, turning and operating it only change the instance. */
export function furnitureKey(it: Item3d): string {
  return JSON.stringify([
    it.model,
    plantIds.has(it.model) ? plantVariant(it.id) : 0,
    it.facade && [it.facade.kind, it.facade.yaw, it.facade.tilt, it.facade.yaw2, it.facade.tilt2],
    it.w,
    it.d,
    it.h,
    it.color,
    it.color2,
    it.top,
    it.v,
    it.fronts,
    it.style,
    it.printRGB,
    it.pat,
    it.patSpec,
    it.tex,
    it.topTex,
    realMaterials(),
    it.mx,
    it.z,
    it.geo?.key,
    partsKey(it.parts),
    // a switch powering it adds its on-look (power-looks.ts); on and off only change it in place
    it.vehicle && it.power?.icon === 'car'
      ? 'charging'
      : it.power?.icon === 'flame'
        ? 'heated'
        : it.power
          ? 'powered'
          : '',
  ]);
}

function disposeGeometry(model: Group): void {
  model.traverse(part => {
    if (part instanceof Mesh) {
      if (part.material.userData?.wallPrint) {
        part.material.map.dispose();
        part.material.dispose();
      }
      part.geometry.dispose();
    }
  });
}

function geometryBytes(model: Group): number {
  let bytes = 0;
  model.traverse(part => {
    if (!(part instanceof Mesh)) return;
    const geometry = part.geometry;
    bytes += geometry.index?.array.byteLength ?? 0;
    for (const name in geometry.attributes) bytes += geometry.attributes[name].array.byteLength;
  });
  return bytes;
}

// One per view. Each item keeps its own transform, visibility and picking id.
// Only a plain, baked group can serve as a template. Moving parts have callbacks
// bound to their own meshes, and a built-in run hides each of its sides separately.
export class FurnitureModels {
  private shared = new Map<string, {model: Group; users: number}>();
  // A floor can be revisited or drawn underneath the next one. Keep only the
  // most recently released immutable templates, never the scene instances.
  private idle = new Map<string, number>();
  private idleBytes = 0;

  private readonly budget: number;

  constructor(budget = 0) {
    this.budget = budget;
  }

  private evictOldest(): void {
    const [key, bytes] = this.idle.entries().next().value!;
    this.idle.delete(key);
    this.idleBytes -= bytes;
    disposeGeometry(this.shared.get(key)!.model);
    this.shared.delete(key);
  }

  clearIdle(): void {
    while (this.idle.size) this.evictOldest();
  }

  acquire(item: Item3d, key = furnitureKey(item)): Group {
    let cached = this.shared.get(key);
    if (!cached) {
      const model = makeObject(item);
      const entry = byId(item.model);
      if (
        entry?.kind !== 'gen' ||
        entry.run ||
        item.model === 'parts' ||
        item.power ||
        item.geo ||
        Object.keys(model.userData).length
      ) {
        model.userData.key = key;
        // Imported meshes borrow buffers from the catalogue for as long as it is loaded.
        if (entry?.kind === 'kenney' && !model.userData.plainBox) model.userData.borrowed = true;
        return model;
      }
      prepareDetail(item.model, model);
      cached = {model, users: 0};
      this.shared.set(key, cached);
    } else if (!cached.users) {
      this.idleBytes -= this.idle.get(key)!;
      this.idle.delete(key);
    }
    // Keep the template out of the scene. Three clones the nodes, sharing their buffers.
    const instance = cached.model.clone();
    instance.userData.key = key;
    instance.userData.shared = true;
    cached.users++;
    return instance;
  }

  release(object: Group): void {
    if (object.userData.borrowed) return;
    if (object.userData.shared) {
      const key = object.userData.key;
      const cached = this.shared.get(key);
      if (!cached || --cached.users > 0) return;
      if (this.budget) {
        const bytes = geometryBytes(cached.model);
        if (bytes <= this.budget) {
          this.idle.set(key, bytes);
          this.idleBytes += bytes;
          while (this.idleBytes > this.budget || this.idle.size > 96) this.evictOldest();
          return;
        }
      }
      this.shared.delete(key);
    }
    disposeGeometry(object);
  }
}
