// Air entering a wall fan or a range hood. Both run on the same motor clock, including
// through a speed change. A switch tells us only that the motor is running.
import * as THREE from 'three';

const START_SECONDS = 0.18;
const STOP_SECONDS = 0.24;
const STILL = 0.025;

export class IntakeMotor {
  private actual = 0;
  private target = 0;

  set(on: boolean, speed?: number, coast = true): void {
    // Keep even the lowest setting visible at the frame rate of the dashboard.
    this.target = on && speed !== 0 ? 0.22 + 0.78 * (speed ?? 0.68) : 0;
    if (!this.target && !coast) this.actual = 0;
  }

  coasting(): boolean {
    return this.target === 0 && this.actual > 0;
  }

  advance(elapsed: number): number {
    const seconds = THREE.MathUtils.clamp(elapsed, 0, 0.1);
    const response = this.actual < this.target ? START_SECONDS : STOP_SECONDS;
    const before = this.actual;
    this.actual += (this.target - before) * (1 - Math.exp(-seconds / response));
    if (this.actual < STILL && !this.target) this.actual = 0;
    return (seconds * (before + this.actual)) / 2;
  }
}

/** Five swept blades, pitched more steeply at the roots than at the tips. */
export function extractorBlades(radius: number, depth: number): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const blades = 5;
  const rows = 20;
  const columns = 8;
  for (let blade = 0; blade < blades; blade++) {
    const start = (blade * 2 * Math.PI) / blades;
    for (let row = 0; row <= rows; row++) {
      const along = row / rows;
      const sweep = start + 0.78 * along * along;
      const span = 0.5 - 0.18 * along;
      for (let column = 0; column <= columns; column++) {
        const across = (2 * column) / columns - 1;
        const angle = sweep + span * across;
        const edge = 0.96 - 0.09 * across ** 4;
        const distance = radius * (0.14 + (edge - 0.14) * along);
        const pitch = across * (0.086 - 0.038 * along) + 0.029 * (1 - across * across);
        const index = vertices.length / 3;
        vertices.push(distance * Math.cos(angle), distance * Math.sin(angle), depth * pitch);
        if (row && column) {
          const previous = index - columns - 1;
          indices.push(previous - 1, index - 1, index, previous - 1, index, previous);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A soft trail with a bright leading end. The lanes pull in at different times and
// accelerate as they converge. The width faces the camera even when seen from the side.
const vertexShader = `
  attribute vec3 tangent;
  attribute float lane;
  varying vec2 path;
  varying float offset;
  uniform float time;
  uniform float width;
  void main() {
    path = uv;
    offset = lane;
    vec4 p = modelViewMatrix * vec4(position, 1.);
    vec2 direction = (modelViewMatrix * vec4(tangent, 0.)).xy;
    vec2 normal = vec2(-direction.y, direction.x) / max(length(direction), 0.001);
    float wave = sin(uv.x * 6. - time * 2. + lane) * sin(uv.x * 3.14159);
    p.xy += normal * width * (uv.y * (1.1 - uv.x * .52) + wave * .24);
    gl_Position = projectionMatrix * p;
  }
`;
const fragmentShader = `
  uniform float time;
  varying vec2 path;
  varying float offset;
  void main() {
    float t = path.x;
    float u = t * (1.5 - .5 * t);
    float phase = fract(time * .86 + offset - u);
    float stroke = exp(-phase * 8.) + exp((phase - 1.) * 70.);
    float edge = 1. - smoothstep(0., 1., abs(path.y));
    float core = 1. - smoothstep(0., .36, abs(path.y));
    float fade = smoothstep(0., .23, t) * (1. - smoothstep(.86, 1., t));
    float alpha = fade * (.27 + .73 * stroke) * (.6 * edge + .4 * core);
    vec3 tint = mix(vec3(.01,.55,.49), vec3(.93,1.,.99), core * .48 + .42 * stroke);
    gl_FragColor = vec4(tint, alpha);
    #include <colorspace_fragment>
  }
`;

export interface Intake {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  step(seconds: number): void;
}

/** Height is the clearance to the worktop under a hood, or the wall fan's face height. */
export function intakeFlow(
  wall: boolean,
  width: number,
  depth: number,
  height: number,
  grilleReach?: number,
): Intake {
  const reach = wall ? (grilleReach ?? THREE.MathUtils.clamp(width * 2.1, 0.45, 0.78)) : Math.min(height, 1);
  const front = depth / 2;
  return airTrails(reach, lane => {
    const x = lane * width;
    return wall
      ? new THREE.CubicBezierCurve3(
          new THREE.Vector3(lane * reach * 0.43, height / 2 - reach * 0.52, front + reach),
          new THREE.Vector3(lane * reach * 0.26, height / 2 - reach * 0.28, front + reach * 0.55),
          new THREE.Vector3(x * 0.25, height / 2, front + reach * 0.38),
          new THREE.Vector3(x * 0.17, height * 0.5, front),
        )
      : new THREE.CubicBezierCurve3(
          new THREE.Vector3(x * 0.35, -reach * 0.94, depth * 0.26),
          new THREE.Vector3(x * 0.36, -reach * 0.52, depth * 0.58),
          new THREE.Vector3(x * 0.18, -reach * 0.32, depth * 0.25),
          new THREE.Vector3(x * 0.19, -0.005, depth * 0.12),
        );
  });
}

/** Three soft lanes along the appliance's air path, from inlet to outlet. */
export function airTrails(reach: number, curve: (lane: number) => THREE.CubicBezierCurve3): Intake {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  const tangents: number[] = [];
  const uv: number[] = [];
  const lanes: number[] = [];
  const indices: number[] = [];
  const segments = 36;
  for (const lane of [-1, 0, 1]) {
    const path = curve(lane);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const point = path.getPoint(t);
      const tangent = path.getTangent(t);
      const index = positions.length / 3;
      for (const side of [-1, 1]) {
        positions.push(point.x, point.y, point.z);
        tangents.push(tangent.x, tangent.y, tangent.z);
        uv.push(t, side);
        lanes.push(lane * 0.31 + 0.53);
      }
      if (i) indices.push(index - 2, index - 1, index, index - 1, index + 1, index);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('tangent', new THREE.Float32BufferAttribute(tangents, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('lane', new THREE.Float32BufferAttribute(lanes, 1));
  geometry.setIndex(indices);
  const time = {value: 0};
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {time, width: {value: reach * 0.078}},
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;
  mesh.raycast = () => {};
  return {
    mesh,
    step(seconds) {
      time.value += seconds;
    },
  };
}
