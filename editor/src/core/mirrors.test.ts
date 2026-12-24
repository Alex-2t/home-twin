// A mirror shows what a camera as far behind the glass sees: where a thing before it is on its picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Mirrors} from './mirrors.ts';

const WIDTH = 800;
const HEIGHT = 600;

/** A renderer that draws nothing and keeps the cameras it was given. */
function idleRenderer(): {renderer: THREE.WebGLRenderer; drawn: THREE.PerspectiveCamera[]} {
  const drawn: THREE.PerspectiveCamera[] = [];
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    getViewport: (into: THREE.Vector4) => into,
    setViewport: () => {},
    setScissor: () => {},
    setScissorTest: () => {},
    getPixelRatio: () => 1,
    getDrawingBufferSize: (into: THREE.Vector2) => into.set(WIDTH, HEIGHT),
    copyFramebufferToTexture: () => {},
    render: (_: THREE.Scene, camera: THREE.PerspectiveCamera) => drawn.push(camera.clone()),
  };
  return {renderer: renderer as unknown as THREE.WebGLRenderer, drawn};
}

/** A mirror a metre square on the wall z = 0, 1 to 2 m up, looking into the room (z > 0). */
function mirrorOnWall(x = 0): THREE.Object3D {
  const item = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshPhysicalMaterial());
  glass.material.userData.mirror = true;
  item.add(glass);
  item.position.set(x, 1.5, 0);
  return item;
}

function eyeAt(x: number, z: number, towards: THREE.Vector3): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(60, WIDTH / HEIGHT, 0.04, 100);
  camera.position.set(x, 1.5, z);
  camera.lookAt(towards);
  camera.updateMatrixWorld();
  return camera;
}

function taken(
  things: THREE.Object3D[],
  view: THREE.PerspectiveCamera,
  share = 1,
): {mirrors: Mirrors; drawn: number} {
  const {renderer, drawn} = idleRenderer();
  const mirrors = new Mirrors(renderer);
  const all = new THREE.Group();
  all.add(...things);
  mirrors.take(new THREE.Scene(), all, '1', view, share);
  return {mirrors, drawn: drawn.length};
}

test('a thing before the glass is seen in it where the light from it is thrown back to the eye', () => {
  const view = eyeAt(0.6, 2, new THREE.Vector3(0, 1.5, 0));
  const {mirrors} = taken([mirrorOnWall()], view);
  const {htMirrorFrom, htMirrorShown, htMirrorPlane} = mirrors.uniforms;
  assert.equal(htMirrorShown.value, 1);
  const {x, y, z, w} = htMirrorPlane.value[0];
  assert.deepEqual([x, y, z, w].map(Math.abs).map(Math.round), [0, 0, 1, 0]);
  // a thing 1 m before the wall at x = −0.3: its image is 1 m behind it, and the line from the eye to that meets the glass here
  const thing = new THREE.Vector3(-0.3, 1.4, 1);
  const image = new THREE.Vector3(thing.x, thing.y, -thing.z);
  const onGlass = view.position.clone().lerp(image, view.position.z / (view.position.z - image.z));
  assert.ok(Math.abs(onGlass.z) < 1e-9);
  const placeOf = (spot: THREE.Vector3): THREE.Vector2 => {
    const {
      x: across,
      y: up,
      w: far,
    } = new THREE.Vector4(spot.x, spot.y, spot.z, 1).applyMatrix4(htMirrorFrom.value[0]);
    return new THREE.Vector2(across / far, up / far);
  };
  // the picture has the thing at the very place the glass is read at there
  assert.ok(placeOf(thing).distanceTo(placeOf(onGlass)) < 1e-6);
});

test('a mirror seen from behind, or with the view leaving, is painted glass', () => {
  const behind = taken([mirrorOnWall()], eyeAt(0, -2, new THREE.Vector3(0, 1.5, 0)));
  assert.equal(behind.drawn, 0);
  assert.equal(behind.mirrors.uniforms.htMirrorShown.value, 0);
  const leaving = taken([mirrorOnWall()], eyeAt(0, 2, new THREE.Vector3(0, 1.5, 0)), 0);
  assert.equal(leaving.drawn, 0);
});

test("a wardrobe's doors are one mirror; of three mirrors the two largest on the picture are drawn", () => {
  const view = eyeAt(0, 3, new THREE.Vector3(0, 1.5, 0));
  assert.equal(taken([mirrorOnWall(-0.5), mirrorOnWall(0.5)], view).drawn, 1);
  const nearer = mirrorOnWall(1);
  nearer.position.z = 0.5;
  const nearest = mirrorOnWall(-1);
  nearest.position.z = 1;
  const {drawn, mirrors} = taken([mirrorOnWall(), nearer, nearest], view);
  assert.equal(drawn, 2);
  const offs = mirrors.uniforms.htMirrorPlane.value.map(plane => Math.round(plane.w * 10) / 10);
  assert.deepEqual(offs, [1, 0.5]);
});
