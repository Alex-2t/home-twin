import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {groundShade} from './ground-shade.ts';

test("the ground takes the sun's shadow and no lamp's", () => {
  const material = groundShade(0.2);
  const shader = {
    fragmentShader: THREE.ShaderLib.shadow.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  assert.match(shader.fragmentShader, /#if NUM_DIR_LIGHT_SHADOWS > 0/);
  // three.js's own text, so a new version of it that words this another way stops here
  assert.match(shader.fragmentShader, /#if 0\s+SpotLightShadow spotLight;/);
  assert.doesNotMatch(shader.fragmentShader, /NUM_SPOT_LIGHT_SHADOWS > 0/);
});
