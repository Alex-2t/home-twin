// Seen from outside, the studio floor meets the plot at its rim. The opening is the whole plot:
// the lawn already covers the basement wherever a driveway has not cut through it.
import * as THREE from 'three';
import {bounds} from './yard-size.ts';
import type {Point} from './types.ts';

export const LAWN_Y = -0.026;
export const GROUND_Y = -0.235;
export const STAGE_Y = -0.238;
// Leave the same clearance behind the grid as between it and the shadow receiver.
const COVER_Y = STAGE_Y - (GROUND_Y - STAGE_Y);

const rimMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  roughness: 1,
});

/** Just the vertical faces. A slab across the plot would close the ramp again. */
function rim(boundary: Point[]): THREE.BufferGeometry {
  const top = new THREE.Color(0x575658);
  const bottom = new THREE.Color(0x302f32);
  const vertices: number[] = [];
  const colours: number[] = [];
  for (const [i, start] of boundary.entries()) {
    const end = boundary[(i + 1) % boundary.length];
    for (const [point, upper] of [
      [start, true],
      [end, true],
      [end, false],
      [end, false],
      [start, false],
      [start, true],
    ] as const) {
      vertices.push(point[0], upper ? LAWN_Y : COVER_Y, -point[1]);
      const colour = upper ? top : bottom;
      colours.push(colour.r, colour.g, colour.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Paint the studio behind the grid after ambient occlusion, so the hidden walls leave no dark outlines. */
export function yardBackdrop(studio: THREE.ShaderMaterial): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: studio.uniforms,
    fragmentShader: studio.fragmentShader,
    vertexShader: `varying vec2 vU;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vU=gl_Position.xy/gl_Position.w*.5+.5;
      }`,
    transparent: true,
    blending: THREE.NoBlending,
    depthWrite: true,
  });
}

export interface YardGround {
  group: THREE.Group;
  dispose(): void;
}

/** The three layers use the same opening, even on a concave plot. Keep them out of the box the camera fits. */
export function yardGround(
  boundary: Point[],
  reach: number,
  background: THREE.ShaderMaterial,
  grid: THREE.ShaderMaterial,
  shade: THREE.ShadowMaterial,
): YardGround {
  const {left, right, bottom, top} = bounds(boundary);
  const frame = new THREE.Shape([
    new THREE.Vector2(left - reach, bottom - reach),
    new THREE.Vector2(right + reach, bottom - reach),
    new THREE.Vector2(right + reach, top + reach),
    new THREE.Vector2(left - reach, top + reach),
  ]);
  frame.holes.push(new THREE.Path(boundary.map(([x, y]) => new THREE.Vector2(x, y))));
  const outside = new THREE.ShapeGeometry(frame).rotateX(-Math.PI / 2);
  const group = new THREE.Group();
  const edge = new THREE.Mesh(rim(boundary), rimMaterial);
  const cover = new THREE.Mesh(outside, background);
  const lines = new THREE.Mesh(outside, grid);
  const shadows = new THREE.Mesh(outside, shade);
  cover.position.y = COVER_Y;
  lines.position.y = STAGE_Y;
  shadows.position.y = GROUND_Y;
  shadows.receiveShadow = true;
  cover.renderOrder = -2;
  lines.renderOrder = -1;
  cover.raycast = lines.raycast = () => {};
  group.add(edge, cover, lines, shadows);
  return {
    group,
    dispose() {
      group.removeFromParent();
      outside.dispose();
      edge.geometry.dispose();
    },
  };
}
