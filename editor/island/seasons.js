import * as T from 'three';
import {leaves, turf, stone, mossy} from './kit.js';

// Keep weather per view. The editor and a second card may be previewing different skies.
export function seasons(root) {
  const uniforms = {snowCover: {value: 0}, wet: {value: 0}, autumn: {value: 0}, spring: {value: 0}};
  const clones = new Map();
  for (const child of root.children) {
    const source = child.material;
    if (![leaves, turf, stone, mossy].includes(source)) continue;
    if (!clones.has(source)) {
      const material = source.clone();
      const green = source === leaves || source === turf;
      material.customProgramCacheKey = () => (source === leaves ? 'canopy' : green ? 'grove' : 'rocks');
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader =
          'varying float upward;\n' +
          shader.vertexShader.replace(
            '#include <defaultnormal_vertex>',
            `#include <defaultnormal_vertex>
        upward=dot(normalize(transformedNormal),viewMatrix[1].xyz);`,
          );
        shader.fragmentShader =
          'uniform float snowCover,wet,autumn,spring; varying float upward;\n' +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
        ${
          green
            ? `diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb.g*vec3(1.5,.62,.17),autumn*.76);
        diffuseColor.rgb*=vec3(1.+spring*.22,1.+spring*.32,1.);`
            : ''
        }
        diffuseColor.rgb*=1.-wet*.27;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.89,1.),snowCover*${source === leaves ? '(.26+.69*smoothstep(-.04,.72,abs(upward)))' : 'smoothstep(.05,.78,upward)'});`,
            )
            .replace(
              '#include <roughnessmap_fragment>',
              '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.28,wet);',
            );
      };
      clones.set(source, material);
    }
    child.material = clones.get(source);
  }
  return sky => {
    uniforms.snowCover.value = sky.ground.snow;
    uniforms.wet.value = sky.ground.precipitation * (1 - sky.ground.snow);
    uniforms.autumn.value = sky.season === 3 ? 1 : 0;
    uniforms.spring.value = sky.season === 1 ? 1 : 0;
  };
}
