// The shade on the ground under the home: the sun's only.
import * as THREE from 'three';

const SPOT_SHADOWS = '#if NUM_SPOT_LIGHT_SHADOWS > 0';

/**
 * A see-through material that darkens where the sun's shadow falls. three.js darkens it where any light's shadow falls, with no
 * regard to how bright that light is: a spare floodlight, dark, kept its last picture, and the garden's trees left their
 * shadows by a floor shown after the view from outside.
 */
export function groundShade(opacity: number): THREE.ShadowMaterial {
  const material = new THREE.ShadowMaterial({opacity});
  material.onBeforeCompile = shader => {
    const sunOnly = THREE.ShaderChunk.shadowmask_pars_fragment.replace(SPOT_SHADOWS, '#if 0');
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmask_pars_fragment>', sunOnly);
  };
  return material;
}
