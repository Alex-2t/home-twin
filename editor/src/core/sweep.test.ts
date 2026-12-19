// Swept upholstery (sweep.ts): a piece swept along a path is closed, stays within the size its steps give it and faces out;
// a straight piece bent round an arc keeps its length along the arc's radius; a bent path runs through its ends and rounds
// its corners.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {bendRound, bentPath, ellipseSteps, lineSteps, sweep} from './sweep.ts';

/** Whether every vertex's normal points away from the middle given: true of a convex piece that faces out. */
function facesOut(geometry: THREE.BufferGeometry, middle: (point: THREE.Vector3) => THREE.Vector3): boolean {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  for (let i = 0; i < position.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(position, i);
    const out = point.clone().sub(middle(point));
    if (out.lengthSq() < 1e-8) continue;
    if (new THREE.Vector3().fromBufferAttribute(normal, i).dot(out) <= 0) return false;
  }
  return true;
}

test('a straight sweep is a closed bar within its size, its ends rounded off, facing out', () => {
  const steps = lineSteps([-0.5, 0], [0.5, 0], 10, () => ({bottom: 0, top: 0.4, thickness: 0.2}));
  const geometry = sweep(steps, {square: 4, endRound: 0.05});
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  assert.ok(
    Math.abs(box.min.x + 0.55) < 1e-6 && Math.abs(box.max.x - 0.55) < 1e-6,
    'the ends round off 5 cm on',
  );
  assert.ok(box.min.y >= -1e-6 && box.max.y <= 0.4 + 1e-6, 'from its bottom to its top');
  assert.ok(box.min.z >= -0.1 - 1e-6 && box.max.z <= 0.1 + 1e-6, 'as thick as given');
  assert.ok(
    facesOut(geometry, point => new THREE.Vector3(THREE.MathUtils.clamp(point.x, -0.45, 0.45), 0.2, 0)),
  );
});

test('a sweep round an ellipse follows it and faces out, whichever way it goes', () => {
  for (const [from, to] of [
    [-1, 1],
    [1, -1],
  ]) {
    const steps = ellipseSteps(0.5, 0.4, 0, from, to, 48, () => ({bottom: 0.1, top: 0.6, thickness: 0.1}));
    const geometry = sweep(steps, {square: 3, endRound: 0.04});
    // the middle of the section nearest each point: on the ellipse at the point's own angle, half way up
    const middle = (point: THREE.Vector3): THREE.Vector3 => {
      const angle = THREE.MathUtils.clamp(Math.atan2(point.x / 0.5, -point.z / 0.4), -1, 1);
      return new THREE.Vector3(0.5 * Math.sin(angle), 0.35, -0.4 * Math.cos(angle));
    };
    assert.ok(facesOut(geometry, middle), `from ${from} to ${to}`);
  }
});

test('a straight piece bent round an arc keeps its length along the radius and lies on it', () => {
  const radius = 2;
  const centreZ = 1.5;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.2, 10, 1, 1), new THREE.MeshBasicMaterial());
  mesh.position.set(0, 0.3, centreZ - radius);
  bendRound(mesh, centreZ, radius);
  const position = mesh.geometry.attributes.position;
  let widest = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const fromAxis = Math.hypot(x, centreZ - z);
    assert.ok(
      fromAxis > radius - 0.1 - 1e-6 && fromAxis < radius + 0.1 + 1e-6,
      'within its depth of the arc',
    );
    widest = Math.max(widest, Math.abs(Math.atan2(x, centreZ - z)));
  }
  assert.ok(Math.abs(widest * radius - 0.5) < 1e-6, 'half its length each way, along the radius');
  assert.deepEqual(mesh.position.toArray(), [0, 0, 0]);
});

test('a piece bent as made keeps its UVs', () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5, 12, 1), new THREE.MeshBasicMaterial());
  const uvBefore = Array.from(mesh.geometry.attributes.uv.array);
  bendRound(mesh, 1, 1, {asMade: true});
  assert.deepEqual(Array.from(mesh.geometry.attributes.uv.array), uvBefore);
});

test('a bent path runs from its first point to its last, its corners cut no closer than they are rounded', () => {
  const points = [
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(1, 0.3, 0),
  ];
  const path = bentPath(points, [0.1, 0.5]);
  assert.ok(path.getPointAt(0).distanceTo(points[0]) < 1e-9);
  assert.ok(path.getPointAt(1).distanceTo(points[3]) < 1e-9);
  // the first corner is rounded by 0.1, the second by half of its shorter run (0.15)
  let nearestFirst = Infinity;
  let nearestSecond = Infinity;
  for (let i = 0; i <= 400; i++) {
    const point = path.getPointAt(i / 400);
    nearestFirst = Math.min(nearestFirst, point.distanceTo(points[1]));
    nearestSecond = Math.min(nearestSecond, point.distanceTo(points[2]));
  }
  // a quarter round cut c from its corner passes c (1 - 1 / sqrt 2) from it; the curve a little further
  assert.ok(nearestFirst > 0.1 * 0.25 && nearestFirst < 0.1 * 0.4, `first ${nearestFirst}`);
  assert.ok(nearestSecond > 0.15 * 0.25 && nearestSecond < 0.15 * 0.4, `second ${nearestSecond}`);
});
