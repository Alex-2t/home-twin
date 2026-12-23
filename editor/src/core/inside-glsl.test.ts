// The light inside goes into three.js's own shaders by replacing pieces of them: each piece must still be there in the three.js
// used (a new version may word it otherwise, and the light would quietly be gone), and from above nothing may change.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {installRoomLightMask} from './card/room-light-mask.ts';
import {insideMaps, insideReflections} from './inside-glsl.ts';
import type {InsideLight} from './card/room-light-mask.ts';
import type {Outline} from './types.ts';

const ROOM: Outline = [
  [0, 0],
  [4, 0],
  [4, 3],
  [0, 3],
];
const inside: InsideLight = {uniforms: {htInside: {value: 0}}, layerOf: () => 0};

/** three.js's shader of a standard material as it is with the light inside in it. */
function shaderOf(look: Record<string, boolean> = {}, light: InsideLight | null = inside): string {
  const scene = new THREE.Scene();
  const material = new THREE.MeshPhysicalMaterial();
  Object.assign(material.userData, look);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const lights = [new THREE.PointLight(), new THREE.SpotLight(), new THREE.RectAreaLight()];
  scene.add(...lights);
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights}], scene, false, light);
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    numPointLightShadows: 0,
    numSpotLightShadows: 0,
    numSpotLightMaps: 0,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

test('every piece of the light inside finds its place in the shader', () => {
  const shader = shaderOf();
  for (const piece of [
    'htShare=htInside;',
    'irradiance*=1.0-htShare;',
    'iblIrradiance += htRoomLight * htShare;',
    'reflectVec = htFromRoomMiddle( reflectVec );',
    'totalEmissiveRadiance*=mix(1.0,htGlow,htInside);',
    'htFilmed(gl_FragColor.rgb*toneMappingExposure)',
    'htLampShare(confinedMasks[confinedPointRooms[i]],confinedPointReach[i])',
    'spotLight.distance = htLampRange(spotLight.distance,confinedSpotReach[i]);',
  ])
    assert.ok(shader.includes(piece), piece);
});

test('a lampshade, a sheer curtain and a mirror have shaders of their own, another surface none of it', () => {
  const own = {
    shade: 'vec3 cloth=pow(',
    sheer: 'float through=1.0/max(',
    mirror: 'htInMirror(0)',
  };
  for (const [kind, piece] of Object.entries(own)) {
    assert.ok(shaderOf({[kind]: true}).includes(piece), kind);
    assert.ok(!shaderOf().includes(piece), `${kind} in a plain surface`);
  }
  assert.ok(shaderOf({sheer: true}).includes('htBounced(behind,-htSide,mean)'));
});

test('without the light inside a surface is lit as it always was', () => {
  assert.ok(!shaderOf({}, null).includes('ht'.concat('Inside')));
});

test('a chunk worded otherwise is not passed over in silence', () => {
  assert.throws(() => insideMaps('radiance += somethingElse;'), /Unsupported/);
  assert.throws(() => insideReflections(''), /Unsupported/);
});
