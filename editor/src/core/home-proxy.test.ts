// The home as light sees it: what is in its way, what colour it gives back, and how coarse it may be.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {averageColor, homeProxy} from './home-proxy.ts';
import type {ProxyPart} from './home-proxy.ts';

const wallMaterial = new THREE.MeshStandardMaterial({color: 0xffffff});

function partsOf(objects: THREE.Object3D[], skip = (_: THREE.Object3D): boolean => false): ProxyPart[] {
  const root = new THREE.Group();
  // in the middle of a block of the home, not over the edge of four
  root.position.set(1.5, 0, 1.5);
  root.add(...objects);
  const work = homeProxy({roots: [root], skip, isWall: material => material === wallMaterial});
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
const trianglesOf = (parts: ProxyPart[]): number =>
  parts.reduce((sum, {geometry}) => sum + geometry.getAttribute('position').count / 3, 0);
const cube = (material: THREE.Material): THREE.Mesh =>
  new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);

test('a wall and a thing are in different blocks, each with its triangles', () => {
  const parts = partsOf([cube(wallMaterial), cube(new THREE.MeshStandardMaterial({color: 0x808080}))]);
  assert.deepEqual(parts.map(part => part.wall).sort(), [false, true]);
  assert.equal(trianglesOf(parts), 24);
});

test('glass, a sheer curtain, a fire and what only casts the shadow of the sun are not in the way', () => {
  const see = [
    new THREE.MeshStandardMaterial({transparent: true, opacity: 0.3}),
    new THREE.MeshStandardMaterial({transparent: true, opacity: 1, depthWrite: false}),
    new THREE.MeshStandardMaterial({colorWrite: false}),
  ];
  assert.equal(trianglesOf(partsOf(see.map(cube))), 0);
  assert.equal(
    trianglesOf(partsOf([cube(new THREE.MeshStandardMaterial({transparent: true, opacity: 0.9}))])),
    12,
  );
});

test('what is skipped is skipped with everything in it', () => {
  const group = new THREE.Group();
  group.add(cube(wallMaterial));
  assert.equal(trianglesOf(partsOf([group], object => object === group)), 0);
});

test('a finely shaped thing becomes far fewer triangles and keeps its size', () => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 64, 48), new THREE.MeshStandardMaterial());
  const parts = partsOf([ball]);
  const before = ball.geometry.index!.count / 3;
  assert.ok(trianglesOf(parts) < before / 3, `${trianglesOf(parts)} of ${before}`);
  parts[0].geometry.computeBoundingBox();
  const size = parts[0].geometry.boundingBox!.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - 0.2) < 0.03);
});

test('mirrored furniture still faces outwards', () => {
  const thing = cube(new THREE.MeshStandardMaterial());
  thing.scale.x = -1;
  const [{geometry}] = partsOf([thing]);
  geometry.translate(-1.5, 0, -1.5);
  const position = geometry.getAttribute('position');
  const faces = geometry.getAttribute('faces');
  for (let i = 0; i < position.count; i += 3) {
    const middle = new THREE.Vector3();
    for (let corner = 0; corner < 3; corner++)
      middle.add(new THREE.Vector3().fromBufferAttribute(position, i + corner));
    assert.ok(middle.dot(new THREE.Vector3().fromBufferAttribute(faces, i)) > 0);
  }
});

test('a surface with pictures of its own gives back their average, another its own colour', () => {
  const known = new THREE.MeshStandardMaterial({color: 0xffffff});
  known.userData.averageColor = new THREE.Color(0.2, 0.1, 0.05);
  assert.equal(averageColor(known).r, 0.2);
  assert.ok(
    averageColor(new THREE.MeshStandardMaterial({color: 0xff0000})).equals(new THREE.Color(0xff0000)),
  );
});
