import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Vector3} from 'three';
import type {Group} from 'three';
import {furniturePart, mergeFurnitureParts} from './furniture-geometry.ts';
import {FurnitureModels, furnitureKey} from './furniture-models.ts';
import type {Item3d} from './furniture3d.ts';

function triangles(geometry: BufferGeometry): BufferGeometry {
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

test('a bake preserves every triangle, including seams, flat normals, vertex colours and nearly coincident points', () => {
  const box = new BoxGeometry();
  const faces = box.toNonIndexed();
  const position = faces.attributes.position;
  const colours = new Float32Array(position.count * 3);
  colours[3] = 1;
  faces.setAttribute('color', new Float32BufferAttribute(colours, 3));
  position.setX(2, position.getX(2) + 1e-7);
  const matrix = new Matrix4().makeRotationY(0.6).scale(new Vector3(1, 2, 3));
  const baked = furniturePart(faces, matrix, true);
  const expected = faces.clone().applyMatrix4(matrix);
  assert.ok(baked.index);
  assert.ok(baked.attributes.position.count < position.count);
  const actual = triangles(baked);
  for (const name of ['position', 'normal', 'uv', 'color'])
    assert.deepEqual(actual.attributes[name].array, expected.attributes[name].array, name);

  box.deleteAttribute('normal');
  const flat = box.toNonIndexed();
  flat.computeVertexNormals();
  flat.applyMatrix4(matrix);
  assert.deepEqual(
    triangles(furniturePart(box, matrix, false)).attributes.normal.array,
    flat.attributes.normal.array,
  );
});

test('a mixed batch keeps offsets and triangle order across the 16-bit index limit', () => {
  const matrix = new Matrix4();
  const big = new BoxGeometry(1, 1, 1, 105, 105, 105);
  const first = furniturePart(big, matrix, false);
  assert.equal(first.attributes.position.count, big.attributes.position.count);
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const last = furniturePart(triangle, matrix.makeTranslation(2, 0, 0), false);
  assert.equal(last.index, null);
  const merged = mergeFurnitureParts([first, last]);
  assert.ok(merged?.index?.array instanceof Uint32Array);
  const start = big.attributes.position.count;
  assert.deepEqual(Array.from(merged.index.array.slice(-3)), [start, start + 1, start + 2]);
  assert.equal(merged.attributes.position.getX(start), 2);
  assert.equal(merged.attributes.uv.getX(start), 0);
});

function firstMesh(object: Group): Mesh {
  const mesh = object.getObjectByProperty('isMesh', true);
  assert.ok(mesh instanceof Mesh);
  return mesh;
}
const chair: Item3d = {id: 'a', model: 'patioChair', x: 1, y: 2, rot: 0, w: 0.6, d: 0.6, h: 0.8};

test('copies share only the model, until the last chair is removed or rebuilt', () => {
  const models = new FurnitureModels();
  const a = models.acquire(chair);
  a.visible = false;
  a.position.x = 1;
  a.userData.id = 'a';
  firstMesh(a).castShadow = false;
  const b = models.acquire({...chair, id: 'b', x: 2, rot: 90});
  assert.ok(b.visible);
  assert.equal(b.position.x, 0);
  assert.equal(b.userData.id, undefined);
  assert.notEqual(firstMesh(a), firstMesh(b));
  const geometry = firstMesh(a).geometry;
  assert.equal(firstMesh(b).geometry, geometry);
  let disposed = 0;
  geometry.addEventListener('dispose', () => disposed++);
  models.release(a);
  assert.equal(disposed, 0);
  for (const edit of [{w: 0.75}, {color: 'black'}, {mx: true}, {tex: 'oak'}]) {
    const edited = models.acquire({...chair, ...edit});
    assert.notEqual(firstMesh(edited).geometry, geometry);
    models.release(edited);
  }
  models.release(b);
  assert.equal(disposed, 1);
  const fresh = models.acquire(chair);
  assert.notEqual(firstMesh(fresh).geometry, geometry);
  models.release(fresh);
});

test('returning to a floor reuses buffers within budget and frees them when hidden', () => {
  const models = new FurnitureModels(1024 * 1024);
  const a = models.acquire(chair);
  const geometry = firstMesh(a).geometry;
  let disposed = 0;
  geometry.addEventListener('dispose', () => disposed++);
  models.release(a);
  const b = models.acquire(chair);
  assert.notEqual(a, b);
  assert.equal(firstMesh(b).geometry, geometry);
  models.clearIdle();
  assert.equal(disposed, 0);
  models.release(b);
  assert.equal(disposed, 0);
  models.clearIdle();
  assert.equal(disposed, 1);
  const tiny = new FurnitureModels(1);
  const large = tiny.acquire(chair);
  firstMesh(large).geometry.addEventListener('dispose', () => disposed++);
  tiny.release(large);
  assert.equal(disposed, 2);
});

test('the floor cache evicts the least recently used template and leaves live meshes alone', () => {
  const models = new FurnitureModels(64 * 1024 * 1024);
  const keep = models.acquire(chair);
  const recent = models.acquire({...chair, w: 0.65});
  const oldest = models.acquire({...chair, w: 0.7});
  const disposed: string[] = [];
  for (const [key, item] of Object.entries({keep, recent, oldest}))
    firstMesh(item).geometry.addEventListener('dispose', () => disposed.push(key));
  models.release(recent);
  models.release(oldest);
  models.release(models.acquire({...chair, w: 0.65}));
  for (let i = 0; i < 95; i++) models.release(models.acquire({...chair, w: 1 + i / 100}));
  assert.deepEqual(disposed, ['oldest']);
  models.clearIdle();
  assert.deepEqual(disposed, ['oldest', 'recent']);
  models.release(keep);
  models.clearIdle();
  assert.deepEqual(disposed, ['oldest', 'recent', 'keep']);
});

test('moving furniture and appliances keep their own controls and meshes', () => {
  const models = new FurnitureModels();
  const powered = {...chair, model: 'fan', power: {on: true, ok: true, icon: 'power'}};
  assert.equal(furnitureKey(powered), furnitureKey({...powered, power: {...powered.power, on: false}}));
  for (const item of [powered, {...chair, model: 'curtains'}, {...chair, model: 'robotVacuum'}]) {
    const first = models.acquire(item);
    const second = models.acquire(item);
    assert.ok(!first.userData.plainBox);
    assert.notEqual(firstMesh(first).geometry, firstMesh(second).geometry);
    const control = item.model === 'fan' ? 'setPower' : item.model === 'curtains' ? 'setOpen' : 'rover';
    assert.ok(first.userData[control]);
    assert.notEqual(first.userData[control], second.userData[control]);
    models.release(first);
    models.release(second);
  }
});
