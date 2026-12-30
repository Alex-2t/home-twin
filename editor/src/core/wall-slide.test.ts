// The walls going into the floor and out of it as the home is turned (wall-slide.ts), without a GPU: what is shown when, what a
// frame draws with and that everything is put back, and that three.js's shaders still have the places the cut is written into.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {drawInOrder} from './depth-order.ts';
import {WallSlides, markWallBand, slideStep, normalsAtCut} from './wall-slide.ts';

const WALL_HEIGHT = 2.7;
const FRAME_SECONDS = 1 / 60;

/** A wall of two bands, as geometry.ts cuts one at a window: under its sill and over its head. */
function wall(): {group: THREE.Group; low: THREE.Mesh; high: THREE.Mesh; paint: THREE.Material} {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial();
  const band = (bottom: number, top: number): THREE.Mesh => {
    const geometry = new THREE.BoxGeometry(3, top - bottom, 0.2);
    geometry.translate(0, (bottom + top) / 2, 0);
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>(geometry, [paint, paint]);
    mesh.castShadow = true;
    markWallBand(mesh);
    group.add(mesh);
    return mesh;
  };
  return {group, low: band(0, 0.9), high: band(2.1, WALL_HEIGHT), paint};
}

/** The slides with what they tell the view: how many times the shadows changed. */
function slidesWithShadows(): {slides: WallSlides; shadows: {changes: number}; edge: THREE.Material} {
  const shadows = {changes: 0};
  const edge = new THREE.MeshStandardMaterial({color: 0x111111});
  // no GPU: no programs, nothing to wait for
  const renderer = {info: {programs: []}, compile: () => {}} as unknown as THREE.WebGLRenderer;
  const slides = new WallSlides({
    renderer,
    scene: new THREE.Scene(),
    camera: new THREE.OrthographicCamera(),
    shadowsChanged: () => {
      shadows.changes += 1;
    },
    edge,
    floor: new THREE.MeshStandardMaterial({color: 0xeeeeee}),
  });
  slides.prepare('a home');
  return {slides, shadows, edge};
}

function sync(slides: WallSlides, group: THREE.Object3D, shown: boolean, instant = false): number {
  slides.startSync();
  return slides.show(group, shown, {instant});
}

test('a step goes a share of the way left, ends at the end and does not jump after a late frame', () => {
  const first = slideStep(1, 0, FRAME_SECONDS);
  const second = slideStep(first, 0, FRAME_SECONDS);
  assert.ok(first < 1 && second < first);
  assert.ok(1 - first > first - second, 'quick at first, softer after');
  assert.equal(slideStep(0.001, 0, FRAME_SECONDS), 0);
  assert.equal(slideStep(1, 0, 5), slideStep(1, 0, 0.05));
});

test('a wall is as it should be at once when the home is first drawn, and slides when the view turns', () => {
  const {slides, shadows} = slidesWithShadows();
  const {group} = wall();
  assert.equal(sync(slides, group, false), 0);
  assert.equal(group.visible, false);
  assert.equal(slides.busy, false);
  sync(slides, group, true);
  assert.equal(slides.busy, true);
  assert.equal(group.visible, true);
  assert.equal(shadows.changes, 2, 'hidden at first, then on its way');
  let frames = 0;
  while (slides.step(FRAME_SECONDS)) {
    sync(slides, group, true);
    frames += 1;
  }
  assert.ok(frames > 20 && frames < 90, `${frames} frames: under a second and a half`);
  assert.equal(sync(slides, group, true), 1);
  assert.equal(shadows.changes, 2, 'the shadow map is drawn once a slide');
});

test('a wall on its way out takes no tap and is hidden at the end', () => {
  const {slides} = slidesWithShadows();
  const {group} = wall();
  sync(slides, group, true);
  sync(slides, group, false);
  assert.equal(slides.isLeaving(group), true);
  slides.step(FRAME_SECONDS);
  assert.equal(group.visible, true);
  slides.finish();
  assert.equal(slides.isLeaving(group), false);
  assert.equal(group.visible, false);
  assert.equal(sync(slides, group, false), 0);
});

test('seen another way, or shown again after it was away, the home is as it is at once', () => {
  const {slides} = slidesWithShadows();
  const {group} = wall();
  sync(slides, group, true);
  assert.equal(sync(slides, group, false, true), 0);
  assert.equal(slides.busy, false);
  // another floor was shown for a while
  slides.startSync();
  slides.startSync();
  assert.equal(sync(slides, group, true), 1);
  assert.equal(slides.busy, false);
});

test('a frame draws the wall up to the cut and everything is put back after it', () => {
  const {slides, edge} = slidesWithShadows();
  const {group, low, high, paint} = wall();
  sync(slides, group, true);
  sync(slides, group, false);
  while (slides.step(FRAME_SECONDS)) if (sync(slides, group, false) < 0.6) break;
  const own = [low.material, high.material];
  const undress = slides.dress();
  // the cut is between the bands: what is over the window is gone, what is under it is not reached yet
  assert.equal((high.material as THREE.Material).visible, false);
  assert.equal(low.material, own[0]);
  assert.equal(low.castShadow, false, 'its shadow goes as it starts to');
  undress();
  assert.deepEqual([low.material, high.material], own);
  assert.equal(low.castShadow, true);
  while (slides.step(FRAME_SECONDS)) if (sync(slides, group, false) < 0.1) break;
  const undressLow = slides.dress();
  const [top, sides] = low.material as THREE.Material[];
  assert.notEqual(sides, paint);
  assert.notEqual(top, sides, "the cut has the wall's own edge, not its paint");
  assert.equal(slides.ownMaterialOf(low), paint, 'its own is known while it is changed');
  const edgeColour = (edge as THREE.MeshStandardMaterial).color.r;
  assert.ok(
    (top as THREE.MeshStandardMaterial).color.r > edgeColour,
    "near the floor it takes the slab's colour",
  );
  undressLow();
  assert.deepEqual(low.material, [paint, paint]);
});

test('two walls on their way at once are cut each at its own height, with one program', () => {
  const {slides} = slidesWithShadows();
  const first = wall();
  const second = wall();
  second.group.traverse(part => {
    if (part instanceof THREE.Mesh) part.material = [first.paint, first.paint];
  });
  const both = (shownSecond: boolean): void => {
    slides.startSync();
    slides.show(first.group, false);
    slides.show(second.group, shownSecond);
  };
  slides.startSync();
  slides.show(first.group, true);
  slides.show(second.group, true);
  both(true);
  for (let i = 0; i < 12; i++) {
    slides.step(FRAME_SECONDS);
    both(true);
  }
  both(false);
  for (let i = 0; i < 16; i++) {
    slides.step(FRAME_SECONDS);
    both(false);
  }
  const undress = slides.dress();
  const [, firstPaint] = first.low.material as THREE.Material[];
  const [, secondPaint] = second.low.material as THREE.Material[];
  assert.notEqual(firstPaint, secondPaint);
  assert.equal(firstPaint.customProgramCacheKey(), secondPaint.customProgramCacheKey());
  undress();
});

test('what hangs on a wall goes with it', () => {
  const {slides} = slidesWithShadows();
  const {group} = wall();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({opacity: 0.8, transparent: true}));
  halo.position.y = 2;
  const hanging = {hanging: () => [halo]};
  slides.startSync();
  slides.show(group, true, hanging);
  slides.startSync();
  slides.show(group, false, hanging);
  for (let i = 0; i < 40; i++) {
    slides.step(FRAME_SECONDS);
    slides.startSync();
    slides.show(group, false, hanging);
  }
  const own = halo.material;
  const undress = slides.dress();
  assert.equal(halo.material.visible, false);
  undress();
  assert.equal(halo.material, own);
});

test('the cut is written into a shader of three.js, over what a material changes in it itself', () => {
  const {slides} = slidesWithShadows();
  const {group, low} = wall();
  const wood = new THREE.MeshPhysicalMaterial();
  wood.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nhtTriPos=position;',
    );
  };
  const reading = new THREE.MeshBasicMaterial({map: new THREE.Texture()});
  low.material = [wood, reading];
  low.userData.wallBand = false;
  sync(slides, group, true);
  sync(slides, group, false);
  while (slides.step(FRAME_SECONDS)) if (sync(slides, group, false) < 0.2) break;
  const undress = slides.dress();
  const [cutWood, cutReading] = low.material as THREE.Material[];
  undress();
  type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
  const compiled = (material: THREE.Material, name: 'physical' | 'basic'): Shader => {
    const {vertexShader, fragmentShader} = THREE.ShaderLib[name];
    const shader = {uniforms: {}, vertexShader, fragmentShader} as Shader;
    material.onBeforeCompile(shader, null as never);
    return shader;
  };
  const woodShader = compiled(cutWood, 'physical');
  assert.ok(woodShader.vertexShader.includes('htSpot.y = htCut + '));
  assert.ok(woodShader.vertexShader.includes('htTriPos=transformed;'), 'its grain is cut, not squeezed');
  const readingShader = compiled(cutReading, 'basic');
  assert.ok(readingShader.vertexShader.includes('htHeight = htSpot.y;'));
  assert.ok(
    readingShader.fragmentShader.includes('if (htHeight > htCut) discard;'),
    'a picture is cut, not squeezed',
  );
  for (const shader of [woodShader, readingShader]) assert.ok('htCut' in shader.uniforms);
});

test('until its shaders are ready a wall goes at once, as nothing may hold a turn up', () => {
  const programs: Array<{isReady: () => boolean; getUniforms: () => void; getAttributes: () => void}> = [];
  let isCompiled = false;
  const compile = (): void => {
    programs.push({isReady: () => isCompiled, getUniforms: () => {}, getAttributes: () => {}});
  };
  const renderer = {info: {programs}, compile} as unknown as THREE.WebGLRenderer;
  const slides = new WallSlides({
    renderer,
    scene: new THREE.Scene(),
    camera: new THREE.OrthographicCamera(),
    shadowsChanged: () => {},
    edge: new THREE.MeshStandardMaterial(),
    floor: new THREE.MeshStandardMaterial(),
  });
  const {group, low, paint} = wall();
  sync(slides, group, true);
  slides.prepare('a home');
  assert.equal(programs.length, 1);
  assert.deepEqual(low.material, [paint, paint], 'put back after its copy is compiled');
  assert.equal(sync(slides, group, false), 0, 'still compiling');
  isCompiled = true;
  slides.prepare('a home');
  sync(slides, group, true);
  assert.equal(slides.busy, true, 'ready');
  slides.finish();
  // a lamp's new material was compiled since: the light the walls are drawn in may be another
  compile();
  assert.equal(sync(slides, group, false), 0);
  assert.equal(slides.busy, false);
});

test('making the shaders ready leaves a wall where it stands, with a place in the order by its own paint', () => {
  const programs: unknown[] = [];
  const renderer = {info: {programs}, compile: () => {}} as unknown as THREE.WebGLRenderer;
  const scene = new THREE.Scene();
  const slides = new WallSlides({
    renderer,
    scene,
    camera: new THREE.OrthographicCamera(),
    shadowsChanged: () => {},
    edge: new THREE.MeshStandardMaterial(),
    floor: new THREE.MeshStandardMaterial(),
  });
  const {group, low, paint} = wall();
  scene.add(group);
  const paintsAskedFor: THREE.Material[] = [];
  drawInOrder(scene, mesh => {
    paintsAskedFor.push(slides.ownMaterialOf(mesh));
    return 3;
  });
  scene.updateMatrixWorld(true);
  const stands = [...low.matrixWorld.elements];
  sync(slides, group, true);
  slides.prepare('a home');
  assert.deepEqual(paintsAskedFor, [paint, paint]);
  assert.deepEqual([...low.matrixWorld.elements], stands);
});

test('a one-metre section leaves the sill intact, hides the lintel and restores both on exit', () => {
  const {slides} = slidesWithShadows();
  const {group, low, high} = wall();
  const sill = low.material;
  const lintel = high.material;
  const restore = slides.dress({roots: [group], height: 1});
  assert.equal(low.material, sill);
  assert.notEqual(high.material, lintel);
  restore();
  assert.equal(low.material, sill);
  assert.equal(high.material, lintel);
  assert.equal(slides.busy, false);
});

test('the contact shadows stop at the one-metre wall cut and return with the full wall', () => {
  const {slides} = slidesWithShadows();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial());
  wall.position.y = 1;
  const original = new THREE.MeshNormalMaterial();
  const restore = slides.dress({roots: [wall], height: 1});
  const normal = normalsAtCut(wall.material, original);
  assert.notEqual(normal, original);
  assert.equal(normal.allowOverride, false);
  assert.equal(normalsAtCut(wall.material, original), normal);
  const {vertexShader, fragmentShader} = THREE.ShaderLib.normal;
  const shader = {uniforms: {}, vertexShader, fragmentShader} as THREE.WebGLProgramParametersWithUniforms;
  normal.onBeforeCompile(shader, null as never);
  assert.equal(shader.uniforms.htCut.value, 1);
  assert.ok(shader.vertexShader.includes('htSpot.y > htCut'));
  restore();
  assert.equal(normalsAtCut(wall.material, original), original);
  slides.dispose();
});
