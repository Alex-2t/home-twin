import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3} from 'three';
import type {Group} from 'three';
import {backyardModels, treeIds} from './accessories.ts';
import {fitNewItem, heightLimit, setCeiling} from './ceiling.ts';
import {makeObject} from './furniture3d.ts';
import {emptyPlan} from './plan.ts';
import {switchScene} from './switches.ts';
import type {CatalogEntry, FurnitureItem} from './types.ts';

function piece(entry: CatalogEntry): FurnitureItem {
  return {id: entry.id, model: entry.id, w: entry.w, d: entry.d, h: entry.h, x: 0, y: 0, rot: 0};
}

test('garden models fill their plan bounds after resizing, at the mounting height', () => {
  for (const entry of backyardModels) {
    const item = piece(entry);
    item.w *= 1.2;
    item.d *= 0.82;
    const object = makeObject(item);
    assert.ok(!object.userData.plainBox, entry.id);
    const bounds = new Box3().setFromObject(object, true);
    const bottom = entry.lift ?? 0;
    const toleranceMetres = 0.00001;
    assert.ok(
      bounds.min.distanceTo(new Vector3(-item.w / 2, bottom, -item.d / 2)) < toleranceMetres,
      entry.id,
    );
    assert.ok(
      bounds.max.distanceTo(new Vector3(item.w / 2, bottom + item.h, item.d / 2)) < toleranceMetres,
      entry.id,
    );
  }
});

test('a garden tree keeps its height when placed and when the ceiling moves', () => {
  const plan = emptyPlan();
  setCeiling(plan, 2.4);
  const trees = backyardModels.filter(entry => treeIds.has(entry.id));
  for (const entry of trees) {
    assert.equal(heightLimit(entry, plan), entry.max[2]);
    plan.furniture.push(fitNewItem(piece(entry), plan));
  }
  setCeiling(plan, 3);
  assert.deepEqual(
    plan.furniture.map(item => item.h),
    trees.map(entry => entry.h),
  );
});

function glowing(group: Group): boolean {
  let lit = false;
  group.traverse(part => {
    if (part instanceof Mesh && part.material instanceof MeshBasicMaterial) lit = true;
  });
  return lit;
}

test('garden lamps follow a linked light independently, going dark on loss', () => {
  for (const id of ['lampPost', 'treeSpot', 'wallLantern', 'festoon']) {
    const item = piece(backyardModels.find(entry => entry.id === id)!);
    item.displayEntity = 'light.patio';
    const plan = {furniture: [item]};
    const power = switchScene(plan, [], () => ({state: 'on', attributes: {}})).power.get(id);
    const missing = switchScene(plan, [], () => null).power.get(id);
    assert.ok(power?.on && missing && !missing.on, id);
    const lamp = makeObject({...item, power});
    const other = makeObject({...item, power});
    assert.ok(glowing(lamp), id);
    lamp.userData.setPower(missing.on);
    assert.ok(!glowing(lamp) && glowing(other), id);
    lamp.userData.setPower(true);
    assert.ok(glowing(lamp), id);
  }
});

test('garden trees and hedges keep their crown on reload and share the cutout across colours', () => {
  for (const entry of backyardModels.filter(entry => treeIds.has(entry.id) || entry.id === 'hedge')) {
    const item = piece(entry);
    const batches = (group: Group): Mesh[] => {
      const meshes: Mesh[] = [];
      group.traverse(part => {
        if (part instanceof Mesh) meshes.push(part);
      });
      return meshes;
    };
    const original = batches(makeObject(item));
    const changed = batches(makeObject({...item, color: '#549858'}));
    assert.equal(original.length, 2, entry.id);
    const crown = original.findIndex(
      mesh => mesh.material instanceof MeshStandardMaterial && mesh.material.alphaTest > 0,
    );
    assert.ok(crown >= 0, entry.id);
    const foliage = original[crown].material;
    const tinted = changed[crown].material;
    assert.ok(foliage instanceof MeshStandardMaterial && tinted instanceof MeshStandardMaterial);
    const texture = foliage.map;
    assert.ok(texture?.generateMipmaps, entry.id);
    assert.equal(tinted.map, texture, entry.id);
    for (const [i, mesh] of original.entries()) {
      const geometry = mesh.geometry;
      assert.deepEqual(
        geometry.attributes.position.array,
        changed[i].geometry.attributes.position.array,
        entry.id,
      );
      assert.ok(geometry.attributes.normal.array.every(Number.isFinite), entry.id);
      assert.equal(geometry.attributes.color.count, geometry.attributes.position.count, entry.id);
      assert.ok(
        geometry.index?.array.every(index => index < geometry.attributes.position.count),
        entry.id,
      );
    }
  }
});
