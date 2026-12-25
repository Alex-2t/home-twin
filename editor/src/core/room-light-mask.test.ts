// The room light mask's shader (card/room-light-mask.ts, D-115): a dark light costs a few instructions, not a full BRDF, and a
// fragment outside a room's box skips that room's edges — without changing what the mask gives.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {copySurfaceHooks, installRoomLightMask} from './card/room-light-mask.ts';
import type {OutsideLights} from './card/room-light-mask.ts';
import type {Outline} from './types.ts';

const ROOM: Outline = [
  [0, 0],
  [4, 0],
  [4, 3],
  [0, 3],
];

/** The fragment shader a lit material gets with the mask installed for one room and one lamp of each kind. */
function maskedFragmentShader(polygon: Outline): string {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const lights = [new THREE.PointLight(), new THREE.SpotLight(), new THREE.RectAreaLight()];
  scene.add(...lights);
  installRoomLightMask(scene, [{room: {polygon}, lights}], scene);
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: 'void main() {\n#include <lights_fragment_begin>\n}',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

const count = (text: string, part: string): number => text.split(part).length - 1;

test('room light mask: point and spot shading is skipped where the light adds nothing; sun and area lights as before', () => {
  const fragment = maskedFragmentShader(ROOM);
  const guarded = 'if ( directLight.visible ) { RE_Direct(';
  assert.equal(count(fragment, guarded), 2, 'one guard in the point loop, one in the spot loop');
  const pointLoop = fragment.slice(fragment.indexOf('pointLight = pointLights[ i ];'));
  assert.ok(
    pointLoop.indexOf(guarded) < pointLoop.indexOf('spotLight = spotLights[ i ];'),
    'the first is in the point loop',
  );
  const directionalLoop = fragment.slice(fragment.indexOf('directionalLight = directionalLights[ i ];'));
  assert.ok(directionalLoop.includes('\t\tRE_Direct('), 'the sun is shaded as before');
  assert.ok(
    fragment.includes('if(any(greaterThan(rectAreaLight.color,vec3(0.0))))'),
    'area lights keep their own skip',
  );
});

test('room light mask: a room returns 0 outside its box widened by the feather', () => {
  const fragment = maskedFragmentShader(ROOM);
  // the plan's y is the world's -z: the room spans x 0…4, z -3…0, widened by 2.5 cm
  const boxTest =
    'if (any(lessThan(p,vec2(-0.025000,-3.025000))) || any(greaterThan(p,vec2(4.025000,0.025000)))) return 0.0;';
  assert.ok(fragment.includes(boxTest), 'the box test comes before the edges');
  assert.ok(fragment.includes('smoothstep(0.0,0.025000,distanceToEdge)'), 'the same feather as the box');
  const degenerate = maskedFragmentShader([
    [0, 0],
    [1, 0],
  ]);
  assert.ok(
    !degenerate.includes('lessThan(p,'),
    'an outline without an area gets no box (no Infinity in the shader)',
  );
});

/** What a material's shader becomes when it is compiled now. */
function compiledFragment(material: THREE.Material): string {
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: 'void main() {\n#include <lights_fragment_begin>\n}',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

/** The scene's hook before a frame, as the renderer calls it. */
function drawFrame(scene: THREE.Scene): void {
  const camera = new THREE.PerspectiveCamera();
  // the scene's own hook has no geometry, material or group (three.js passes nulls for it)
  const none = null as never;
  scene.onBeforeRender({} as THREE.WebGLRenderer, scene, camera, none, none, none);
}

test('room light mask: an item built after the mask is covered when it is first drawn (a lowered blind lit through the wall)', () => {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  const lamp = new THREE.PointLight();
  scene.add(lamp);
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene);
  // the blind is rebuilt with a new material once its position changes
  const blindMaterial = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), blindMaterial));
  assert.ok(!compiledFragment(blindMaterial).includes('confinedMasks'), 'not covered before it is drawn');
  drawFrame(scene);
  assert.ok(compiledFragment(blindMaterial).includes('confinedMasks'), 'covered on its first frame');
  assert.ok(blindMaterial.customProgramCacheKey().includes(':room-mask:'), 'its program is the masked one');
});

test('room light mask: back to rooms shown before, a program kept from then reads the lamps of now (a floor, another, the first again)', () => {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const lamp = new THREE.PointLight();
  scene.add(lamp);
  const otherRoom: Outline = [
    [10, 0],
    [14, 0],
    [14, 3],
    [10, 3],
  ];
  // the scene's hook is set back before each mask, as scene.ts applyMask does
  const ownHook = scene.onBeforeRender;
  // the first floor: three.js builds the program and keeps the uniforms it was given
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene);
  const kept: Record<string, {value: number[]}> = {};
  const shader = {
    uniforms: kept,
    vertexShader: '',
    fragmentShader: 'void main() {\n#include <lights_fragment_begin>\n}',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  // another floor, then the first again: the same program key, so three.js gives the kept program and uniforms back
  scene.onBeforeRender = ownHook;
  installRoomLightMask(scene, [{room: {polygon: otherRoom}, lights: [lamp]}], scene);
  scene.onBeforeRender = ownHook;
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene);
  drawFrame(scene);
  assert.deepEqual(
    kept.confinedPointRooms.value,
    [1],
    'the kept uniforms say the lamp is confined to its room',
  );
});

test('room light mask: a new mask wraps the material once; with no lamps the material is back to its own hooks', () => {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  let ownCalls = 0;
  material.onBeforeCompile = () => {
    ownCalls += 1;
  };
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const lamp = new THREE.PointLight();
  scene.add(lamp);
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene);
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene);
  const fragment = compiledFragment(material);
  assert.equal(ownCalls, 1, 'its own hook runs once');
  assert.equal(count(fragment, 'float confinedMasks['), 1, 'the mask is in the shader once');
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: []}], scene);
  assert.ok(!compiledFragment(material).includes('confinedMasks'), 'no lamps: no mask');
  assert.equal(ownCalls, 2, 'its own hook still runs');
  assert.ok(!material.customProgramCacheKey().includes(':room-mask:'), 'its own program key');
});

/** The shader of a program whose lamps have no picture, and no shadow but the given spots' (the house's), as three.js compiles it. */
function shadowlessFragment(spotShadows = 0): string {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const lights = [new THREE.PointLight(), new THREE.SpotLight(), new THREE.RectAreaLight()];
  scene.add(...lights);
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights}], scene);
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader:
      '#include <lights_physical_pars_fragment>\nvoid main() {\n#include <lights_fragment_begin>\n}',
    numPointLightShadows: 0,
    numSpotLightShadows: spotShadows,
    numSpotLightMaps: 0,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

/** The text of the light loop that reads the given light. */
function loopOf(fragment: string, marker: string): string {
  const markerAt = fragment.indexOf(marker);
  const loopAt = fragment.lastIndexOf('for ( int i = 0;', markerAt);
  // up to the next light kind's section (#if ( NUM_… ) or the end
  const nextSectionAt = fragment.indexOf('#if ( NUM_', markerAt);
  return fragment.slice(loopAt, nextSectionAt < 0 ? undefined : nextSectionAt);
}

test('room light mask: lamps and windows are shaded in loops, not in a copy per light; the sun as before', () => {
  const fragment = shadowlessFragment();
  for (const marker of [
    'pointLight = pointLights[ i ];',
    'spotLight = spotLights[ i ];',
    'rectAreaLight = rectAreaLights[ i ];',
  ]) {
    const loop = loopOf(fragment, marker);
    assert.ok(!loop.includes('#pragma unroll_loop'), `${marker} is a loop three.js does not unroll`);
    assert.ok(
      !/UNROLLED_LOOP_INDEX|SPOT_LIGHT_MAP_INDEX/.test(loop),
      `${marker}: nothing only a copy could compile`,
    );
    assert.ok(loop.includes('confinedMasks[confined'), `${marker}: still kept to its room`);
  }
  assert.equal(
    count(fragment, 'if ( directLight.visible ) { RE_Direct('),
    2,
    'the dark point and spot lights are still skipped',
  );
  assert.ok(
    fragment.includes('if(any(greaterThan(rectAreaLight.color,vec3(0.0))))'),
    'so are the dark area lights',
  );
  const directionalLoop = loopOf(fragment, 'directionalLight = directionalLights[ i ];');
  assert.ok(
    fragment.lastIndexOf(
      '#pragma unroll_loop_start',
      fragment.indexOf('directionalLight = directionalLights[ i ];'),
    ) > 0,
  );
  assert.ok(
    directionalLoop.includes('UNROLLED_LOOP_INDEX'),
    'the sun keeps its unrolled loop and its shadow',
  );
  assert.ok(
    fragment.includes('textureLod( ltc_1, uv, 0.0 )'),
    'the area light reads its table at level 0 in the loop',
  );
  assert.ok(!fragment.includes('texture2D( ltc_1, uv )'), 'no plain read left');
});

test('room light mask: floodlights with a shadow keep the lamps in loops, their shadows are read before', () => {
  const fragment = shadowlessFragment(2);
  const spotLoop = loopOf(fragment, 'spotLight = spotLights[ i ];');
  assert.ok(!spotLoop.includes('#pragma unroll_loop'));
  assert.ok(!spotLoop.includes('spotShadowMap['), 'a loop cannot read a shadow map by its index');
  const shaded = 'directLight.color *= confinedSpotShades[ i ];';
  assert.ok(spotLoop.includes(shaded), 'the shadow still takes the light away');
  assert.ok(
    spotLoop.indexOf(shaded) < spotLoop.indexOf('RE_Direct('),
    'before the light is added to the surface',
  );
  const shades = fragment.indexOf('confinedSpotShades[ i ] =');
  assert.ok(shades > 0 && shades < fragment.indexOf('pointLight = pointLights[ i ];'));
});

test('room light mask: another lamp on a wall outside changes numbers, not shaders', () => {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const lamp = new THREE.PointLight();
  const first = new THREE.SpotLight();
  const second = new THREE.SpotLight();
  scene.add(lamp, first, second);
  const ownHook = scene.onBeforeRender;
  const install = (outside: OutsideLights[] | null): string => {
    scene.onBeforeRender = ownHook;
    installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene, false, null, outside);
    return material.customProgramCacheKey();
  };
  const indoors = install(null);
  const one = install([{side: [0, 1, 3], lights: [first]}]);
  assert.notEqual(one, indoors, 'a home with no such lamps keeps its shorter shaders');
  const uniforms: Record<string, {value: number[]}> = {};
  const shader = {uniforms, vertexShader: '', fragmentShader: '#include <lights_fragment_begin>'};
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  );
  assert.match(shader.fragmentShader, /confinedOutside\(confinedSpotSides\[i\],confinedPosition\)/);
  assert.equal(install([]), one, 'where lamps are added the part is there before the first one');
  const two = install([
    {side: [0, 1, 3], lights: [first]},
    {side: [1, 0, 8], lights: [second]},
  ]);
  assert.equal(two, one, 'the same program');
  drawFrame(scene);
  assert.deepEqual(uniforms.confinedSpotSides.value, [0, 1, 3, 1, 0, 8]);
  assert.deepEqual(uniforms.confinedPointSides.value, [0, 0, -1], 'a lamp in a room has no wall to keep to');
});

test('room light mask: a program with a lamp picture keeps three.js unrolled loops', () => {
  const fragment = maskedFragmentShader(ROOM);
  const pointLoopStart = fragment.lastIndexOf(
    '#pragma unroll_loop_start',
    fragment.indexOf('pointLight = pointLights[ i ];'),
  );
  assert.ok(pointLoopStart > 0, 'unrolled as before when the counts are not known to be zero');
});

test('storey changes reuse a shader and update the room edges of the cached program', () => {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const install = (polygons: Outline[]) =>
    installRoomLightMask(
      scene,
      polygons.map(polygon => ({room: {polygon}, lights: [new THREE.PointLight()]})),
      scene,
      true,
    );
  install([ROOM]);
  const key = material.customProgramCacheKey();
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: '#include <lights_fragment_begin>',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  const u = shader.uniforms;
  assert.match(shader.fragmentShader, /confinedFloorMask/);
  assert.equal(u.confinedCount.value, 1);
  assert.deepEqual([...u.confinedRanges.value.slice(0, 2)], [0, 4]);
  install([
    [
      [2, 1],
      [6, 1],
      [2, 3],
    ],
    ROOM,
  ]);
  assert.equal(material.customProgramCacheKey(), key);
  assert.equal(u.confinedCount.value, 2);
  assert.deepEqual([...u.confinedRanges.value.slice(0, 4)], [0, 3, 3, 7]);
  assert.deepEqual([...u.confinedEdges.value.slice(0, 4)], [2, -1, 6, -1]);
  assert.deepEqual([...u.confinedEdges.value.slice(8, 12)], [2, -3, 2, -1]);
  assert.deepEqual(u.confinedBounds.value.slice(0, 4), new Float32Array([1.975, -3.025, 6.025, -0.975]));
  install(Array(13).fill(ROOM));
  assert.notEqual(material.customProgramCacheKey(), key);
  assert.match(compiledFragment(material), /confinedRoomMask12/);
});

test('a finish copied from a masked mesh keeps only its surface hooks', () => {
  const scene = new THREE.Scene();
  const source = new THREE.MeshStandardMaterial();
  const target = source.clone();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), source));
  const lamp = new THREE.PointLight();
  scene.add(lamp);
  installRoomLightMask(scene, [{room: {polygon: ROOM}, lights: [lamp]}], scene);
  copySurfaceHooks(source, target);
  assert.doesNotMatch(compiledFragment(target), /confined/);
  assert.match(compiledFragment(source), /confined/);
});
