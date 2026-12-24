import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MaterialOrder, drawInOrder, orderStep} from './depth-order.ts';

/** The home's camera as the view from above has it, turned to `degrees`. */
function cameraAt(degrees: number): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-9, 9, 6, -6, 0.1, 100);
  camera.position.setFromSphericalCoords(24, 1, THREE.MathUtils.degToRad(degrees));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

/** A frame's drawing, without a graphics card: `during` is what is drawn. */
function draw(scene: THREE.Scene, camera: THREE.Camera, during: () => void): void {
  const nothing = null as never;
  scene.updateMatrixWorld(true);
  scene.onBeforeRender(nothing, scene, camera, nothing, nothing, nothing);
  during();
  scene.onAfterRender(nothing, scene, camera, nothing, nothing, nothing);
}

const depthOf = (mesh: THREE.Mesh, camera: THREE.Camera): number =>
  -new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;

test('of two things in one plane the later in the order is in front, from every side', () => {
  const scene = new THREE.Scene();
  const [skirting, plinth] = [new THREE.Mesh(), new THREE.Mesh()];
  scene.add(skirting, plinth);
  for (const mesh of [skirting, plinth]) mesh.position.set(2, 0.05, -8.45);
  drawInOrder(scene, mesh => (mesh === plinth ? 1 : 0));
  for (let degrees = 0; degrees < 360; degrees += 15) {
    const camera = cameraAt(degrees);
    draw(scene, camera, () => {
      const ahead = depthOf(skirting, camera) - depthOf(plinth, camera);
      assert.ok(Math.abs(ahead - orderStep(camera)) < 1e-9, `${degrees}°: ${ahead}`);
    });
  }
});

test('nothing is seen to move: the way is along the view, and put back once the frame is drawn', () => {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  const mesh = new THREE.Mesh();
  group.position.set(1, 0, 3);
  mesh.position.set(0.1, 0.2, 0.3);
  scene.add(group);
  group.add(mesh);
  drawInOrder(scene, () => 20);
  const camera = cameraAt(40);
  scene.updateMatrixWorld(true);
  const before = [...mesh.matrixWorld.elements];
  const seenAt = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).project(camera);
  draw(scene, camera, () => {
    const drawnAt = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).project(camera);
    assert.ok(Math.hypot(drawnAt.x - seenAt.x, drawnAt.y - seenAt.y) < 1e-9);
    // a frame within the frame, as a mirror draws one
    const own = [...mesh.matrixWorld.elements];
    draw(scene, cameraAt(200), () => {});
    scene.updateMatrixWorld(true);
    assert.equal(own.length, 16);
  });
  assert.deepEqual([...mesh.matrixWorld.elements], before);
});

test('the whole order takes less than two millimetres, and a step is more than the depth buffer rounds away', () => {
  const camera = cameraAt(0);
  const leastDepth = (camera.far - camera.near) / 2 ** 24;
  assert.ok(orderStep(camera) > 3 * leastDepth);
  assert.ok(orderStep(camera) * 36 < 0.002);
});

test('a model: each material its own place in the order they are put on, and from the first again past the last', () => {
  const order = new MaterialOrder(2);
  const [body, front, handle] = [1, 2, 3].map(() => new THREE.MeshBasicMaterial());
  assert.deepEqual(
    [body, front, body, front, handle].map(each => order.placeOf(each)),
    [0, 1, 0, 1, 0],
  );
});
