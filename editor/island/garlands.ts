import * as T from 'three';
import {roofRims} from '../src/core/roof3d.ts';
import type {RoofRim} from '../src/core/roof-shape.ts';

type Point = [number, number, number];
type Eave = [Point, Point];
type Spruce = [number, number, number, number];

const TURN = Math.PI * 2;
const MAX_BULBS = 1800;
const COLOURS = [0xffc259, 0xff5245, 0xffda84, 0x4cfbcc, 0xffc259, 0x70baff];

// Fixed positions, one wire and one batch of soft lights. Only the shader clock changes per frame.
function strand(material: T.ShaderMaterial) {
  const positions: number[] = [];
  const colours: number[] = [];
  const lines: number[] = [];
  const tint = new T.Color();
  const group = new T.Group();

  function string(count: number, path: (t: number) => Point, wire = true): void {
    let last: Point | undefined;
    const steps = Math.min(count, MAX_BULBS - positions.length / 3 - 1);
    if (steps < 1) return;
    for (let i = 0; i <= steps; i++) {
      const point = path(i / steps);
      if (last && wire) lines.push(...last, ...point);
      last = point;
      const index = positions.length / 3;
      positions.push(...point);
      tint.setHex(COLOURS[index % COLOURS.length]).toArray(colours, index * 3);
    }
  }
  function finish(): T.Group {
    const bulbs = new T.BufferGeometry();
    bulbs.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    bulbs.setAttribute('color', new T.Float32BufferAttribute(colours, 3));
    const wire = new T.BufferGeometry();
    wire.setAttribute('position', new T.Float32BufferAttribute(lines, 3));
    const cable = new T.LineSegments(
      wire,
      new T.LineBasicMaterial({color: 0x343024, transparent: true, opacity: 0.55, depthWrite: false}),
    );
    const lights = new T.Points(bulbs, material);
    cable.raycast = lights.raycast = () => {};
    lights.renderOrder = 3;
    group.add(cable, lights);
    return group;
  }
  return {string, finish};
}

function garden(material: T.ShaderMaterial, trees: Spruce[]): T.Group {
  const batch = strand(material);
  for (const z of [-0.69, 0.69]) {
    batch.string(24, t => [
      12 + 8 * t,
      1.94 - 0.95 * t - 1.26 * 4 * t * (1 - t) - 0.11 * Math.abs(Math.sin(8 * Math.PI * t)),
      z,
    ]);
  }
  for (const [left, right] of [
    [-7.22, -4],
    [-1.6, 7.22],
  ]) {
    const spans = Math.round((right - left) / 3);
    batch.string(spans * 9, t => [
      left + (right - left) * t,
      1.48 - 0.32 * Math.abs(Math.sin(spans * Math.PI * t)),
      6.63,
    ]);
  }
  for (const [x, y, z, height] of trees) {
    if (height < 3 || (z < -3 && Math.abs(x) < 8)) continue;
    batch.string(
      Math.ceil(height * 6),
      t => {
        const angle = t * TURN * 3.5 + x;
        const radius = height * (0.223 - 0.177 * t);
        return [x + radius * Math.cos(angle), y + height * (0.16 + 0.74 * t), z + radius * Math.sin(angle)];
      },
      false,
    );
  }
  return batch.finish();
}

export function roofStrand({a, b, out}: RoofRim): Eave {
  // Just outside the gutter, part-way down the fascia.
  const anchor = ([x, y, h]: Point): Point => [x + out[0] * 0.16, h - 0.16, -y - out[1] * 0.16];
  return [anchor(a), anchor(b)];
}

export function garlands(flowing: T.Group, effects: T.Group, trees: Spruce[]) {
  let yard: T.Group | undefined;
  let house: T.Group | undefined;
  let walls: Eave[] = [];
  let lastRoof: T.Object3D | undefined;
  let material: T.ShaderMaterial | undefined;
  function fit(eaves: Eave[]): void {
    walls = eaves;
    removeHouse();
  }
  function removeHouse(): void {
    if (!house) return;
    house.removeFromParent();
    for (const part of house.children) {
      if (part instanceof T.LineSegments) part.material.dispose();
      if (part instanceof T.LineSegments || part instanceof T.Points) part.geometry.dispose();
    }
    house = undefined;
  }
  function draw(
    enabled: boolean,
    seconds: number,
    daylight: number,
    interior: boolean,
    pixelsPerMetre: number,
    roof?: T.Object3D,
  ): void {
    if (!enabled) {
      if (yard) yard.visible = false;
      if (house) house.visible = false;
      return;
    }
    material ??= new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      toneMapped: false,
      uniforms: {time: {value: 0}, daylight: {value: 0}, pixels: {value: 0}},
      vertexShader: `
        uniform float time, pixels;
        varying vec3 tint;
        varying float pulse;
        void main() {
          float i = float(gl_VertexID);
          pulse = .78 + .14 * sin(time*1.9 - i*.42) + .08 * sin(time*3.1 + i*2.4);
          tint = color;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          gl_PointSize = clamp(pixels * length(modelMatrix[1].xyz) * .96, 11., 90.);
        }`,
      fragmentShader: `
        uniform float daylight;
        varying vec3 tint;
        varying float pulse;
        void main() {
          float r = length(gl_PointCoord * 2. - 1.);
          float bulb = 1. - smoothstep(.11,.19,r);
          float glow = pow(max(0.,1.-r),3.) * (1. - .73*daylight) * pulse;
          vec3 light = mix(tint,vec3(1.),.62*(1.-smoothstep(.02,.14,r)));
          gl_FragColor = vec4(light*pulse, max(bulb,glow));
          #include <colorspace_fragment>
        }`,
    });
    if (!yard) {
      yard = garden(material, trees);
      yard.name = 'Holiday lights';
      flowing.add(yard);
    }
    if (roof !== lastRoof) {
      lastRoof = roof;
      removeHouse();
    }
    const outside = !interior && roof?.visible !== false;
    if (!house && outside) {
      const rims = roof && roofRims(roof);
      const edges = rims?.length ? rims.map(roofStrand) : walls;
      const batch = strand(material);
      for (const [a, b] of edges) {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const spans = Math.max(1, Math.round(length / 2.7));
        batch.string(Math.ceil(length / 0.32), t => [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t - Math.min(0.18, length * 0.07) * Math.abs(Math.sin(t * spans * Math.PI)),
          a[2] + (b[2] - a[2]) * t,
        ]);
      }
      house = batch.finish();
      house.name = 'Holiday eaves';
      effects.add(house);
    }
    yard.visible = true;
    if (house) house.visible = outside;
    material.uniforms.time.value = seconds;
    material.uniforms.daylight.value = daylight;
    material.uniforms.pixels.value = pixelsPerMetre;
  }
  return {fit, draw};
}
