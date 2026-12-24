// What moves by itself is drawn over a kept picture of the home (moving-layer.ts): the home itself is drawn once, not at
// every step of a fan.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MovingLayer, mayCover} from './moving-layer.ts';

const box = (name: string, at: [number, number, number], see?: 'through'): THREE.Mesh => {
  const material = new THREE.MeshBasicMaterial({transparent: see === 'through'});
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), material);
  mesh.name = name;
  mesh.position.set(...at);
  return mesh;
};

/** A camera in front of the scene (at +z), looking along -z. */
function cameraInFront(): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  camera.position.set(0, 0, 20);
  camera.updateMatrixWorld();
  return camera;
}

/** Notes what each render draws instead of drawing it. */
class NotingRenderer {
  autoClear = true;
  width = 100;
  /** The names drawn by each render, in the order of the scene. */
  readonly renders: string[][] = [];

  getDrawingBufferSize(size: THREE.Vector2): THREE.Vector2 {
    return size.set(this.width, 50);
  }
  setRenderTarget(): void {}
  copyFramebufferToTexture(): void {}
  render(scene: THREE.Object3D, camera: THREE.Camera): void {
    const names: string[] = [];
    scene.traverseVisible(object => {
      if (object.name && object.layers.test(camera.layers)) names.push(object.name);
    });
    this.renders.push(names);
  }
  /** The renders since the last call, without the kept picture's own (it has no name). */
  taken(): string[][] {
    return this.renders.splice(0).filter(names => names.length);
  }
}

function home(): {
  scene: THREE.Scene;
  fan: THREE.Mesh;
  renderer: NotingRenderer;
  layer: MovingLayer;
  frame: () => void;
} {
  const scene = new THREE.Scene();
  const fan = box('fan', [0, 0, 0]);
  const light = new THREE.DirectionalLight();
  light.name = 'light';
  scene.add(light, box('wall', [0, 0, -2]), fan, box('glass in front', [0, 0, 2], 'through'));
  scene.add(box('glass aside', [4, 0, 2], 'through'), box('glass behind', [0, 0, -4], 'through'));
  scene.updateMatrixWorld();
  const camera = cameraInFront();
  const renderer = new NotingRenderer();
  const layer = new MovingLayer(renderer as unknown as THREE.WebGLRenderer, scene);
  const frame = (): void =>
    layer.draw([fan], camera, {draw: () => renderer.render(scene, camera), occlusion: () => null});
  return {scene, fan, renderer, layer, frame};
}

const still = ['light', 'wall', 'glass aside', 'glass behind'];
const moving = ['light', 'fan', 'glass in front'];

test('the home is drawn once, then only what moves and the glass in front of it', () => {
  const {renderer, layer, frame} = home();
  frame();
  // its depths, its picture, and the moving things over it
  assert.deepEqual(renderer.taken(), [still, still, moving]);
  frame();
  frame();
  assert.deepEqual(renderer.taken(), [moving, moving]);
  // the home changed: its picture is taken again
  layer.forget();
  frame();
  assert.deepEqual(renderer.taken(), [still, still, moving]);
  // so it is in a canvas of another size
  renderer.width = 200;
  frame();
  assert.equal(renderer.taken().length, 3);
});

test('any other frame draws everything as before', () => {
  const {scene, renderer, frame} = home();
  const masks = (): number[] => {
    const all: number[] = [];
    scene.traverse(({layers}) => all.push(layers.mask));
    return all;
  };
  const before = masks();
  frame();
  frame();
  assert.deepEqual(masks(), before);
  assert.equal(renderer.autoClear, true);
  assert.equal(scene.matrixWorldAutoUpdate, true);
});

test('what stands in front of a moving thing covers it; what is behind, aside or underfoot does not', () => {
  const camera = cameraInFront();
  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const fan = box('fan', [0, 0, 0]);
  assert.equal(mayCover(box('glass', [0, 0, 2], 'through'), fan, view), true);
  assert.equal(mayCover(box('glass', [0, 0, -4], 'through'), fan, view), false);
  assert.equal(mayCover(box('glass', [4, 0, 2], 'through'), fan, view), false);
  // a shadow on the floor: the camera never looks from below
  assert.equal(mayCover(box('shadow', [0, -0.4, 2], 'through'), fan, view), false);
  // a mower goes to the other end of the lawn
  fan.userData.setPass = (): void => {};
  assert.equal(mayCover(box('glass', [4, 0, 2], 'through'), fan, view), true);
});
