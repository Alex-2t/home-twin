import * as THREE from 'three';
import {railSurface} from './towel-rail.ts';
import type {Item3d} from './furniture3d.ts';
import type {PowerLook} from './power-looks.ts';
import type {SwitchPower} from './switches.ts';

// Keep a faint glow for a valve even when it is only slightly open.
export function heatLevel(power: SwitchPower): number {
  return power.ok && power.on ? 0.18 + 0.82 * ((power.valve?.position ?? 100) / 100) : 0;
}

export const HEATER_RED = 0xff192c;
export const HEATER_RADIUS = 0.018;
export const HEATER_HEADER = 0.044;

// Keep the outline of the legs and air outlet aligned across zoom levels.
export function convectorDimensions(
  w: number,
  h: number,
  variant?: string,
): {feet: number; width: number; outlet: number} {
  const feet = variant === 'floor' ? Math.min(h * 0.2, 0.09) : 0;
  return {feet, width: w - 0.072, outlet: Math.min(0.052, (h - feet) * 0.14)};
}

// At room scale only tint the top edge of the single overview mesh.
export function heaterOverview(geometry: THREE.BufferGeometry, height: number): (power: SwitchPower) => void {
  const {position, color} = geometry.attributes;
  const top: number[] = [];
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > height - 0.001) top.push(i);
  }
  const base = new THREE.Color().fromBufferAttribute(color, top[0]);
  const tint = base.clone();
  let last: number | undefined;
  return power => {
    const level = power.ok ? heatLevel(power) : -1;
    if (level === last) return;
    last = level;
    if (!power.ok) tint.setHex(0xb197ec);
    else tint.setHex(HEATER_RED).lerp(base, 1 - Math.sqrt(level));
    for (const i of top) color.setXYZ(i, tint.r, tint.g, tint.b);
    color.needsUpdate = true;
  };
}

// One light guide along the rolled edge. Its rise faces both a standing viewer and a plan camera.
// The groove, lit length and soft reflection share one strip with no canvas or animation clock.
function rolledEdge(item: Item3d): {geometry: THREE.PlaneGeometry; length: number} {
  const radius = HEATER_RADIUS;
  const width = item.w - 2 * radius;
  const geometry = new THREE.PlaneGeometry(width, 1, 1, 12);
  const {position, uv} = geometry.attributes;
  const outer = radius + 0.0006;
  for (let i = 0; i < position.count; i++) {
    const angle = (uv.getY(i) * Math.PI) / 2;
    position.setXYZ(
      i,
      position.getX(i),
      item.h - radius + outer * Math.sin(angle),
      item.d / 2 - radius + outer * Math.cos(angle),
    );
  }
  return {geometry, length: width};
}

function lightGuide(item: Item3d): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const rail = item.model === 'towelRail';
  const {geometry, length} = rail
    ? railSurface(item.w, item.h, item.d, item.v === 'snake', 'guide')
    : rolledEdge(item);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    toneMapped: false,
    depthWrite: false,
    uniforms: {width: {value: length}, rail: {value: rail}, fill: {value: 0}, missing: {value: false}},
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float width;
      uniform bool rail;
      uniform float fill;
      uniform bool missing;
      float capsule(vec2 p, float span) {
        return length(vec2(p.x - clamp(p.x, 0., span), p.y));
      }
      void main() {
        // Dimensions in millimetres. A recessed seam remains when the valve is closed.
        float span = width * 1000. - 32.;
        float across = rail ? (vUv.y - 0.5) * 39. : (vUv.y - 0.45) * 28.;
        vec2 p = vec2(vUv.x * width * 1000. - 16., across);
        float aa = clamp(fwidth(p.y) * 0.55, 0.25, 4.);
        float track = 1. - smoothstep(3. - aa, 3. + aa, capsule(p, span));
        vec3 tint = vec3(0.40, 0.20, 0.95);
        float led = 0.;
        float bloom = 0.;
        if (missing) {
          float mark = capsule(p - vec2(span * 0.5 - 10., 0.), 20.);
          led = 1. - smoothstep(4. - aa, 4. + aa, mark);
          bloom = 0.35 * exp(-mark * mark * 0.009);
        } else if (fill > 0.) {
          float tip = span * fill;
          float dist = capsule(p, tip);
          led = 1. - smoothstep(4.2 - aa, 4.2 + aa, dist);
          bloom = 0.55 * exp(-dist * dist * 0.017);
          float highlight = exp(-abs(p.x - tip) * 0.085);
          tint = mix(vec3(0.93, 0.003, 0.013), vec3(1., 0.11, 0.065), highlight);
          tint += vec3(0., 0.36, 0.21) * highlight * exp(-dist * dist * 0.22);
        }
        float light = max(led, bloom);
        float alpha = max(track * 0.51, light);
        vec3 color = mix(vec3(0.057, 0.055, 0.060), tint, light / max(alpha, 0.001));
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const strip = new THREE.Mesh(geometry, material);
  // A pipe follows the mirrored body. Only the straight horizontal gauge reads left to right.
  if (item.mx && !rail) strip.scale.x = -1;
  strip.raycast = () => {};
  return strip;
}

export function heaterLook(look: PowerLook, item: Item3d): void {
  const strip = lightGuide(item);
  look.parts.add(strip);
  strip.geometry.addEventListener('dispose', () => strip.material.dispose());
  const {fill, missing} = strip.material.uniforms;
  look.onPower((on, power) => {
    missing.value = power?.ok === false;
    fill.value = on && !missing.value ? (power?.valve?.position ?? 100) / 100 : 0;
  });
}
