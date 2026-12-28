// Car bodies use longitudinal sections. Each material gets one indexed mesh,
// including the four wheels. The charging lead moves separately.
import * as THREE from 'three';
import type {SwitchPower} from './switches.ts';
import type {Vec3} from './types.ts';
import {CAR_COLORS, hexOf} from './catalog.ts';

export interface CarItem {
  w: number;
  d: number;
  h: number;
  color?: string;
  v?: string;
}

type Pair = [number, number];

type Material = THREE.Material;
const sides = [-1, 1];
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number): number => a + t * (b - a);
const steps = (a: number, b: number, count: number): number[] =>
  Array.from({length: count + 1}, (_, i) => mix(a, b, i / count));
const sorted = (values: number[]): number[] =>
  values.sort((a, b) => a - b).filter((value, i) => !i || value - values[i - 1] > 1e-6);

// y(x) through points [[x,y],…] with x ascending: a monotone cubic, so a profile never overshoots between its points
function curve(P: Pair[]): (x: number) => number {
  const n = P.length;
  const h: number[] = [];
  const s: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = P[i + 1][0] - P[i][0];
    s[i] = (P[i + 1][1] - P[i][1]) / h[i];
  }
  m[0] = s[0];
  m[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++)
    m[i] =
      s[i - 1] * s[i] <= 0
        ? 0
        : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i]);
  return (x: number): number => {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (x > P[i + 1][0]) i++;
    const t = (x - P[i][0]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * P[i][1] +
      (t3 - 2 * t2 + t) * h[i] * m[i] +
      (3 * t2 - 2 * t3) * P[i + 1][1] +
      (t3 - t2) * h[i] * m[i + 1]
    );
  };
}

// Longitudinal coordinates run from -1 at the tailgate to 1 at the nose.
// Heights are fractions of the chosen height. The belt line continues
// under the windows to give all sizes the same shoulder and wheel openings.
interface Body {
  belt: Pair[];
  roof: Pair[];
  windscreen: number;
  backlight: number;
  pillar: number;
  front: number;
  back: number;
  tyre: number;
  sill: number;
  taper: number;
}
const sedan: Body = {
  belt: [
    [-1, 0.595],
    [-0.97, 0.638],
    [-0.91, 0.67],
    [-0.79, 0.662],
    [-0.5, 0.645],
    [0, 0.617],
    [0.4, 0.598],
    [0.65, 0.569],
    [0.84, 0.515],
    [0.95, 0.456],
    [1, 0.405],
  ],
  roof: [
    [-0.865, 0.651],
    [-0.76, 0.716],
    [-0.56, 0.84],
    [-0.37, 0.951],
    [-0.21, 0.995],
    [-0.128, 1],
    [0.007, 0.977],
    [0.14, 0.914],
    [0.285, 0.794],
    [0.49, 0.584],
  ],
  windscreen: 0.135,
  backlight: -0.47,
  pillar: -0.12,
  front: 0.625,
  back: -0.61,
  tyre: 0.246,
  sill: 0.106,
  taper: 0.23,
};
const suv: Body = {
  belt: [
    [-1, 0.582],
    [-0.974, 0.629],
    [-0.91, 0.657],
    [-0.46, 0.651],
    [0.34, 0.638],
    [0.62, 0.626],
    [0.87, 0.61],
    [0.965, 0.585],
    [1, 0.555],
  ],
  roof: [
    [-0.97, 0.62],
    [-0.949, 0.738],
    [-0.889, 0.918],
    [-0.852, 0.966],
    [-0.795, 0.989],
    [-0.39, 1],
    [0, 0.995],
    [0.111, 0.966],
    [0.184, 0.909],
    [0.382, 0.625],
  ],
  windscreen: 0.115,
  backlight: -0.817,
  pillar: -0.147,
  front: 0.626,
  back: -0.595,
  tyre: 0.229,
  sill: 0.129,
  taper: 0.128,
};
const pickup: Body = {
  belt: [
    [-1, 0.57],
    [-0.975, 0.633],
    [-0.92, 0.641],
    [-0.312, 0.641],
    [-0.24, 0.653],
    [0.37, 0.657],
    [0.73, 0.638],
    [0.934, 0.605],
    [1, 0.546],
  ],
  roof: [
    [-0.319, 0.62],
    [-0.307, 0.896],
    [-0.28, 0.974],
    [-0.236, 0.995],
    [0.018, 1],
    [0.131, 0.977],
    [0.21, 0.93],
    [0.455, 0.641],
  ],
  windscreen: 0.146,
  backlight: -0.265,
  pillar: -0.018,
  front: 0.655,
  back: -0.635,
  tyre: 0.229,
  sill: 0.147,
  taper: 0.133,
};

function finish(color: number, roughness: number, metalness = 0, emission = 0): Material {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    side: THREE.DoubleSide,
    emissive: emission ? color : 0,
    emissiveIntensity: emission,
  });
  material.userData.ownColours = true;
  return material;
}
const glass = finish(0x122331, 0.145, 0.38);
const trim = finish(0x151b21, 0.38, 0.25);
const tyre = finish(0x202125, 0.89);
const gunmetal = finish(0x48515c, 0.32, 0.63);
const alloy = finish(0xc4cbd0, 0.25, 0.7);
const headlamp = finish(0xd2f2ff, 0.2, 0.18, 0.9);
const tailLamp = finish(0xe40a16, 0.22, 0.22, 0.65);
const paintwork = new Map<number, Material>();
function lacquer(color: number): Material {
  const cached = paintwork.get(color);
  if (cached) return cached;
  const material = new THREE.MeshPhysicalMaterial({
    color,
    side: THREE.DoubleSide,
    metalness: 0.38,
    roughness: 0.215,
    clearcoat: 1,
    clearcoatRoughness: 0.115,
    envMapIntensity: 1.45,
  });
  paintwork.set(color, material);
  return material;
}

// Adjacent sections share normals. Separate strips make crisp folds on
// the bonnet, bumpers, wheel faces and the edges of the window openings.
class Panels {
  private readonly buffers = new Map<Material, {points: number[]; indices: number[]}>();
  strip(material: Material, rows: Vec3[][], reverse = false): void {
    let buffer = this.buffers.get(material);
    if (!buffer) {
      buffer = {points: [], indices: []};
      this.buffers.set(material, buffer);
    }
    // Reverse the winding on mirrored panels so the two halves receive
    // the same shadow bias. Reuse the clipped vertex at a wheel opening.
    const previous: number[] = [];
    for (const row of rows) {
      let aboveLeft = -1;
      for (let j = 0; j < row.length; j++) {
        const above = previous[j];
        const left = previous[j - 1];
        let at = left;
        if (!j || row[j] !== row[j - 1]) {
          at = buffer.points.length / 3;
          buffer.points.push(...row[j]);
        }
        if (j && above !== undefined) {
          const a = reverse ? at : aboveLeft;
          const b = reverse ? aboveLeft : at;
          if (aboveLeft !== above) buffer.indices.push(a, above, b);
          if (left !== at) buffer.indices.push(b, left, a);
        }
        previous[j] = at;
        aboveLeft = above;
      }
    }
  }
  box(
    material: Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ): void {
    const edge = (s: number, t: number): Vec3[] =>
      sides.map(side => [x + (s * width) / 2, y + (side * height) / 2, z + (t * depth) / 2]);
    const a = edge(-1, -1);
    const b = edge(1, -1);
    const c = edge(1, 1);
    const d = edge(-1, 1);
    for (const [first, last] of [
      [a, b],
      [b, c],
      [c, d],
      [d, a],
    ])
      this.strip(material, [first, last]);
    for (const i of [0, 1])
      this.strip(material, [
        [a[i], b[i]],
        [d[i], c[i]],
      ]);
  }
  addTo(group: THREE.Group): void {
    for (const [material, {points, indices}] of this.buffers) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      // At the symmetry plane the two half panels have the same tangent.
      // This keeps reflections continuous along the bonnet and the glass.
      const normals = geometry.attributes.normal;
      for (let i = 0; i < normals.count; i++) if (points[i * 3] === 0) normals.setX(i, 0);
      geometry.normalizeNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow =
        material !== headlamp && material !== tailLamp && material !== alloy && material !== gunmetal;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}

export function car(group: THREE.Group, {w, d, h, color, v}: CarItem): void {
  const spec = v === 'suv' ? suv : v === 'pickup' ? pickup : sedan;
  const truck = spec === pickup;
  const low = spec === sedan;
  const paint = lacquer(CAR_COLORS[color ?? '']?.[1] ?? hexOf(color, CAR_COLORS.navy[1]));
  const panels = new Panels();
  const half = w / 2;
  const length = d / 2;
  const belt = curve(spec.belt);
  const roof = curve(spec.roof);
  const start = spec.roof[0][0];
  const end = spec.roof.at(-1)![0];
  const radius = Math.min(spec.tyre * h, d * 0.138);
  const opening = radius * (low ? 1.085 : 1.123);
  const tread = w * (truck ? 0.145 : 0.13);
  const axles = [spec.back, spec.front];
  const width = (u: number): number => {
    const distance = Math.min(...axles.map(axle => Math.abs(axle - u)));
    return (
      half *
      (0.974 +
        0.026 * Math.exp(-((distance / 0.205) ** 2)) -
        (low ? 0.059 : 0.032) * clamp((Math.abs(u) - 0.785) / 0.215) ** 2)
    );
  };
  // Wrap the outer part of the lamp, bumper and bonnet sections around
  // each corner. No coincident caps at the ends of the car.
  const depth = (u: number, x: number): number =>
    length *
    (u -
      Math.sign(u) *
        clamp((Math.abs(u) - 0.791) / 0.209) ** 1.48 *
        ((low ? 0.047 : 0.018) * x ** 2 + 0.024 * x ** 8 + 0.029 * x ** 24));
  const crown = (u: number, x: number): number => {
    const bonnet = clamp((u - end + 0.09) / 0.25) * Math.sin((clamp((1 - u) / 0.23) * Math.PI) / 2);
    const shoulder = Math.exp(-(((Math.abs(x) - 0.8) / 0.167) ** 2));
    return h * (belt(u) - 0.027 * x ** 2 + bonnet * ((low ? 0.054 : 0.026) * shoulder - 0.017 * (1 - x * x)));
  };
  const edge = 0.925;
  const sill = spec.sill * h;
  // Keep the side contour independent of the wheel cuts so the highlight
  // runs straight through the doors and across the tops of both arches.
  const sideX = curve([
    [0, 0.918],
    [0.055, 0.953],
    [0.14, 0.969],
    [0.21, 0.971],
    [0.33, 0.957],
    [0.56, 0.974],
    [0.75, 0.996],
    [0.81, 1],
    [0.855, 0.995],
    [0.89, 0.987],
    [0.948, 0.976],
    [0.98, 0.955],
    [1, edge],
  ]);
  const sidePoint = (u: number, t: number, side: number, out = 0): Vec3 => [
    side * (width(u) * sideX(t) + out),
    mix(sill, crown(u, edge), t),
    depth(u, 1),
  ];
  const shoulder = (u: number, side: number, x: number): Vec3 => [
    side * x * width(u),
    crown(u, x),
    depth(u, x / edge),
  ];
  const heights = [0, 0.055, 0.14, 0.21, 0.33, 0.56, 0.75, 0.81, 0.855, 0.89, 0.948, 0.98, 1];
  const stations = [
    ...steps(-1, 1, 36),
    ...spec.belt.map(([u]) => u),
    start,
    end,
    -0.945,
    -0.343,
    -0.31,
    0.947,
    0.988,
    -0.988,
  ];
  const archProfile = (angle: number, delta: number): Pair => [
    Math.cos(angle) * (opening + delta),
    radius + Math.sin(angle) * (opening + delta),
  ];
  const angles = steps(0, Math.PI, truck ? 8 : 20);
  for (const axle of axles)
    for (const angle of angles) stations.push(axle + archProfile(angle, 0)[0] / length);
  const bodySections = sorted(stations);
  const archBottom = (u: number): number => {
    let floor = sill;
    for (const axle of axles) {
      const dz = (u - axle) * length;
      if (Math.abs(dz) <= opening + 1e-6) floor = radius + Math.sqrt(Math.max(0, opening ** 2 - dz ** 2));
    }
    return floor;
  };
  for (const side of sides) {
    const flank: Vec3[][] = [];
    for (const u of bodySections) {
      const section = heights.map(t => sidePoint(u, t, side));
      const floor = archBottom(u);
      const intersection = sidePoint(u, clamp((floor - sill) / (crown(u, edge) - sill)), side);
      const cut = section.map(p => (p[1] < floor ? intersection : p));
      // Duplicate the end section at the vertical cut into the wheel well.
      const vertical = axles.find(axle => Math.abs(Math.abs(u - axle) * length - opening) < 1e-5);
      if (vertical !== undefined && u < vertical) flank.push(section);
      flank.push(cut);
      if (vertical !== undefined && u > vertical) flank.push(section);
    }
    panels.strip(paint, flank, side < 0);
    const deck = [0, 0.26, 0.5, 0.6, 0.655, 0.715, 0.775, 0.827, 0.875, edge];
    // Only the shoulder is visible beside the cabin. The centre of
    // the car needs a deck ahead of the windscreen and behind the glass.
    const deckStrip = (from: number, to: number, xs: number[]): void => {
      panels.strip(
        paint,
        [from, ...bodySections.filter(u => u > from && u < to), to].map(u =>
          xs.map(x => shoulder(u, side, x)),
        ),
        side > 0,
      );
    };
    deckStrip(truck ? -0.343 : -1, start, deck);
    deckStrip(start, end, deck.slice(-3));
    deckStrip(end, 1, deck);
    if (truck) {
      // The bed replaces the centre of the rear deck between the side rails.
      const inner = 0.715;
      deckStrip(
        -1,
        -0.343,
        deck.filter(x => x >= inner),
      );
      deckStrip(
        -1,
        -0.945,
        deck.filter(x => x <= inner),
      );
      panels.strip(
        tyre,
        bodySections
          .filter(u => u >= -0.945 && u <= -0.343)
          .map(u => [shoulder(u, side, inner), [side * half * 0.685, h * 0.403, depth(u, inner / edge)]]),
      );
    }
    for (const axle of axles) {
      const lip = (offset: number, out: number): Vec3[] => {
        const arc = angles.map(angle => archProfile(angle, offset));
        arc.unshift([opening + offset, sill]);
        arc.push([-opening - offset, sill]);
        return arc.map(([dz, y]) => {
          const u = axle + dz / length;
          const t = clamp((y - sill) / (crown(u, edge) - sill));
          return [side * (width(u) * Math.max(0.983, sideX(t)) + out), y, depth(u, 1)];
        });
      };
      const rim = lip(-radius * 0.014, 0.009);
      const liner = rim.map(([x, y, z]): Vec3 => [x - side * tread * 1.25, y, z]);
      panels.strip(tyre, [liner, rim]);
      panels.strip(tyre, [liner, liner.map(([, , z]): Vec3 => [side * (half - tread * 1.35), sill, z])]);
      const outside = lip(radius * (low ? 0.045 : truck ? 0.164 : 0.103), 0.003);
      panels.strip(low ? paint : trim, [rim, lip(radius * 0.019, 0.017), outside]);
      panels.strip(low ? paint : trim, [outside, outside.map(([x, y, z]): Vec3 => [x - side * 0.065, y, z])]);
      wheel(panels, spec, side, half, axle * length, radius, tread);
    }
    const doorRear = truck ? -0.301 : spec.back + (opening / length) * 0.69;
    const doorFront = Math.min(spec.front - opening / length - 0.022, end - 0.036);
    const middle = spec.pillar + 0.006;
    const stepStart = spec.back + opening / length;
    panels.strip(
      trim,
      steps(stepStart, spec.front - opening / length, 16).map(u => [
        sidePoint(u, 0, side, 0.005),
        sidePoint(u, 0.064, side, 0.004),
        sidePoint(u, low ? 0.097 : 0.153, side, 0.004),
      ]),
    );
    if (!low) panels.box(gunmetal, side * half * 0.975, sill + 0.003, 0, 0.065, 0.04, length * 0.806);
    for (const at of [doorRear, middle, doorFront]) {
      const levels = [0.093, 0.14, 0.21, 0.33, 0.56, 0.75, 0.81, 0.855, 0.89, 0.948, 0.98, 1];
      panels.strip(
        trim,
        levels.map(t => {
          const u =
            at === doorRear && !truck ? mix(stepStart + 0.028, doorRear, clamp((t - 0.1) / 0.64)) : at;
          return [sidePoint(u, t, side, 0.003), sidePoint(u + 0.0026, t, side, 0.004)];
        }),
      );
    }
    for (const u of [doorRear + 0.071, middle + 0.065]) {
      const t = 0.763;
      const x = sidePoint(u, t, side, 0.006);
      panels.box(trim, ...x, 0.016, h * 0.023, 0.154);
      panels.box(low ? gunmetal : alloy, x[0] + side * 0.009, x[1] + 0.002, x[2], 0.008, h * 0.012, 0.131);
    }
    if (truck)
      panels.strip(
        trim,
        [0.1, 0.18, 0.27, 0.35, 0.5, 0.76, 0.85, 0.96, 1].map(t => [
          sidePoint(-0.335, t, side, 0.004),
          sidePoint(-0.331, t, side, 0.004),
        ]),
      );
    // Hood crease, stopping just behind the headlight.
    panels.strip(
      gunmetal,
      steps(end, 0.91, 17).map(u =>
        [0.654, 0.66].map(x => {
          const p = shoulder(u, side, x);
          p[1] += 0.003;
          return p;
        }),
      ),
    );
  }
  panels.box(tyre, 0, sill + 0.01, 0, w * 0.875, 0.032, d * 0.906);
  if (truck) {
    const bottom = h * 0.402;
    panels.box(tyre, 0, bottom, -0.64 * length, w * 0.706, 0.04, 0.608 * length);
    for (const u of [-0.942, -0.343]) panels.box(trim, 0, h * 0.514, u * length, w * 0.717, 0.231 * h, 0.047);
    for (const side of sides) {
      panels.box(trim, side * half * 0.794, h * 0.628, -0.64 * length, 0.126 * w, 0.03, 0.602 * length);
      panels.box(tyre, side * half * 0.641, h * 0.45, spec.back * length, w * 0.115, 0.14 * h, radius * 2.15);
    }
    for (let i = -6; i <= 6; i++)
      panels.box(trim, half * i * 0.09, bottom + 0.021, -0.64 * length, 0.044, 0.021, 0.566 * length);
  }
  // The windscreen, roof and rear glass belong to a single curved surface.
  // Intersections with the pillars are actual edges, not decals on the glass.
  const roofSections = sorted([
    ...steps(start, end, low ? 30 : 22),
    ...spec.roof.map(([u]) => u),
    spec.backlight,
    spec.windscreen,
    spec.pillar - 0.024,
    spec.pillar + 0.019,
    ...(truck ? [] : [-0.624, -0.597]),
  ]);
  const window = (u: number, t: number, side: number): Vec3 => {
    const base = crown(u, 0.87) - 0.012;
    const rise = Math.max(0.003, h * roof(u) - base);
    const x = width(u) * (0.898 - spec.taper * (rise / (h * 0.39)) * (0.78 * t + 0.22 * t * t));
    return [side * x, base + rise * t, u * length];
  };
  const rail = (u: number, side: number): Vec3 => window(u, 0.896, side);
  const roofPoint = (u: number, x: number, side: number): Vec3 => {
    const [outer, y] = rail(u, side);
    const top = Math.max(y, h * roof(u));
    return [outer * x, mix(top, y, x ** 2.6), u * length];
  };
  for (const side of sides) {
    const frame = low || truck ? paint : trim;
    panels.strip(
      trim,
      roofSections.map(u => [window(u, 0, side), window(u, 0.043, side)]),
    );
    panels.strip(
      glass,
      roofSections.map(u => [0.043, 0.28, 0.58, 0.84, 0.896].map(t => window(u, t, side))),
      side < 0,
    );
    panels.strip(
      frame,
      roofSections.map(u => [
        rail(u, side),
        roofPoint(u, 0.985, side),
        roofPoint(u, 0.945, side),
        roofPoint(u, 0.909, side),
      ]),
    );
    const roofBand = (a: number, b: number, material: Material): void => {
      panels.strip(
        material,
        roofSections
          .filter(u => u >= a && u <= b)
          .map(u => [0, 0.23, 0.45, 0.63, 0.76, 0.837, 0.909].map(x => roofPoint(u, x, side))),
        side > 0,
      );
    };
    roofBand(start, spec.backlight, glass);
    roofBand(spec.backlight, spec.windscreen, truck ? paint : glass);
    roofBand(spec.windscreen, end, glass);
    const arch = (
      from: number,
      to: number,
      t0: number,
      t1: number,
      material: Material,
      offset: number,
    ): void => {
      const samples = sorted([from, ...roofSections.filter(u => u > from && u < to), to]);
      panels.strip(
        material,
        samples.map(u =>
          steps(t0, t1, t1 - t0 > 0.5 ? 4 : 1).map(t => {
            const p = window(u, t, side);
            p[0] += side * offset;
            return p;
          }),
        ),
      );
    };
    // Painted A and C pillars taper into a thin bright edge.
    const rearPillar = low ? -0.65 : truck ? -0.245 : -0.857;
    const frontPillar = end - (low ? 0.08 : 0.053);
    arch(start, rearPillar, 0, 0.913, frame, 0.009);
    arch(frontPillar, end, 0, 0.91, frame, 0.009);
    arch(rearPillar, frontPillar, 0.811, 0.894, trim, 0.012);
    arch(rearPillar, frontPillar, 0.03, 0.074, trim, 0.01);
    if (!low) arch(rearPillar, frontPillar, 0.052, 0.073, alloy, 0.013);
    if (low) {
      // Sweep the rear quarter light up into the roofline.
      panels.strip(
        paint,
        steps(rearPillar - 0.01, -0.275, 15).map(u =>
          [0, 0.23, 0.46, 0.7, 1].map(t => {
            const p = window(u, t * 0.803 * clamp((-u - 0.275) / 0.375) ** 2, side);
            p[0] += side * 0.013;
            return p;
          }),
        ),
      );
    }
    const pillars = spec === suv ? [spec.pillar, -0.595] : [spec.pillar];
    for (const u of pillars) arch(u - 0.023, u + 0.018, 0.042, 0.874, trim, 0.012);
    for (const z of [spec.backlight, spec.windscreen]) {
      panels.strip(
        spec === suv ? paint : trim,
        steps(z - 0.016, z + 0.016, 3).map(u =>
          [0, 0.3, 0.59, 0.76, 0.91].map(x => {
            const p = roofPoint(u, x, side);
            p[1] += 0.004;
            return p;
          }),
        ),
      );
    }
    if (spec === suv) {
      panels.strip(
        alloy,
        steps(-0.79, 0.085, 20).map(u =>
          [0.84, 0.84, 0.871, 0.871].map((x, i) => {
            const p = roofPoint(u, x, side);
            p[1] += i === 0 || i === 3 ? 0 : 0.036;
            return p;
          }),
        ),
      );
    }
    const mirrorZ = (end - (low ? 0.194 : 0.113)) * length;
    const mirrorY = h * belt(mirrorZ / length) + 0.041;
    panels.box(trim, side * (half - 0.03), mirrorY - 0.008, mirrorZ, 0.186, 0.036, 0.055);
    const mirrorX = half + 0.051;
    const scale = Math.min(1, w / 1.85);
    const shell = (level: number, size: number): Vec3[] =>
      steps(0, Math.PI * 2, 12).map(angle => [
        side * (mirrorX + 0.098 * size * scale * Math.cos(angle)),
        mirrorY + level,
        mirrorZ + 0.01 * Math.cos(angle) + 0.074 * size * Math.max(-0.45, Math.sin(angle)),
      ]);
    panels.strip(trim, [shell(-0.028, 0.1), shell(-0.014, 0.94), shell(0.014, 1)]);
    panels.strip(low ? paint : trim, [shell(0.014, 1), shell(0.047, 0.84), shell(0.059, 0.001)]);
    panels.box(gunmetal, side * mirrorX, mirrorY + 0.013, mirrorZ - 0.036, 0.143, 0.044, 0.008);
  }
  if (spec === suv) {
    panels.strip(
      trim,
      steps(-1, 1, 22).map(x => {
        const y = h * (0.987 - 0.037 * x * x);
        const z = length * (-0.955 + 0.039 * x * x);
        return [
          [x * half * 0.816, y - 0.045, -length * 0.834],
          [x * half * 0.833, y - 0.042, z],
          [x * half * 0.833, y - 0.012, z - 0.008],
          [x * half * 0.817, y, -length * 0.862],
          [x * half * 0.814, y - 0.01, -length * 0.794],
        ];
      }),
    );
    panels.box(tailLamp, 0, h * 0.969, -length * 0.956, 0.502, 0.018, 0.013);
  }
  // Nose and tail share the same section edges as the doors and bonnet.
  // The narrow lamp strips follow the actual turn of each bumper.
  for (const direction of sides) {
    const front = direction > 0;
    const fractions = [0, 0.18, 0.37, 0.55, 0.67, 0.77, 0.838, 0.881, 0.92, 0.952, 0.982, 1];
    const face = (x: number, t: number, lift = 0): Vec3 => [
      width(direction) * sideX(t) * x + lift * x ** 9,
      mix(sill, crown(direction, x * edge), t),
      depth(direction, x) + direction * lift * (1 - x ** 12),
    ];
    for (const side of sides) {
      panels.strip(
        paint,
        heights.map(t => fractions.map(x => face(side * x, t))),
        side !== direction,
      );
      const band = (x0: number, x1: number, a: Pair, b: Pair, material: Material, offset: number): void => {
        const samples = sorted([x0, ...fractions.filter(x => x > x0 && x < x1), x1]);
        panels.strip(
          material,
          samples.map(x => {
            const k = (x - x0) / (x1 - x0);
            const first = mix(a[0], b[0], k);
            const last = mix(a[1], b[1], k);
            return steps(first, last, Math.max(a[1] - a[0], b[1] - b[0]) > 0.18 ? 6 : 1).map(t =>
              face(side * x, t, offset),
            );
          }),
          side === direction,
        );
      };
      band(0, 1, [0, 0.112], [0.008, 0.147], trim, 0.005);
      if (front) {
        band(0, low ? 0.745 : 0.905, [0.079, low ? 0.324 : 0.329], [0.116, 0.254], trim, 0.006);
        band(0, 0.59, [0.104, 0.132], [0.13, 0.157], gunmetal, 0.012);
        if (low) {
          band(0.355, 1, [0.698, 0.752], [0.664, 0.953], trim, 0.009);
          band(0.389, 1, [0.714, 0.737], [0.86, 0.915], headlamp, 0.015);
          band(0.639, 0.942, [0.736, 0.756], [0.73, 0.813], gunmetal, 0.014);
          for (const x of [0.778, 0.838, 0.892])
            band(x, x + 0.028, [0.738, 0.789], [0.738, 0.789], headlamp, 0.017);
          band(0.747, 0.923, [0.214, 0.236], [0.14, 0.51], trim, 0.009);
          band(0.806, 0.901, [0.231, 0.25], [0.191, 0.232], gunmetal, 0.013);
        } else if (truck) {
          band(0, 1, [0.54, 0.848], [0.527, 0.842], trim, 0.007);
          band(0, 1, [0.753, 0.808], [0.753, 0.808], headlamp, 0.013);
          band(0.664, 0.822, [0.382, 0.89], [0.382, 0.89], trim, 0.014);
          band(0.69, 0.796, [0.427, 0.857], [0.427, 0.857], headlamp, 0.017);
          band(0.709, 0.777, [0.47, 0.813], [0.47, 0.813], glass, 0.021);
          for (const t of [0.541, 0.641, 0.741])
            band(0.718, 0.766, [t, t + 0.034], [t, t + 0.034], alloy, 0.023);
          band(0, 0.648, [0.078, 0.15], [0.078, 0.19], alloy, 0.014);
        } else {
          band(0, 0.553, [0.39, 0.839], [0.431, 0.839], trim, 0.008);
          for (let i = 0; i < 5; i++) {
            const t = 0.454 + i * 0.069;
            band(0, 0.531, [t, t + 0.013], [t + 0.023, t + 0.036], gunmetal, 0.012);
          }
          band(0.55, 1, [0.593, 0.838], [0.607, 0.874], trim, 0.007);
          for (const t of [0.637, 0.778])
            band(0.567, 1, [t, t + 0.039], [t + 0.024, t + 0.062], headlamp, 0.014);
          band(0.677, 0.923, [0.19, 0.461], [0.172, 0.443], trim, 0.012);
          for (const x of [0.74, 0.8, 0.86])
            band(x, x + 0.02, [0.245, 0.411], [0.245, 0.411], gunmetal, 0.017);
          band(0, 0.623, [0.08, 0.13], [0.1, 0.184], alloy, 0.015);
        }
      } else {
        band(0, 1, [0.634, 0.843], [0.628, 0.899], trim, 0.008);
        band(0, 1, [0.763, 0.796], [0.78, 0.846], tailLamp, 0.014);
        band(0.64, 1, [0.695, 0.716], [0.657, 0.716], tailLamp, 0.013);
        if (truck) band(0.863, 0.976, [0.394, 0.723], [0.398, 0.739], tailLamp, 0.016);
        band(0, 0.877, [0.07, 0.264], [0.08, 0.274], trim, 0.009);
        band(0.625, 0.854, [0.169, 0.198], [0.191, 0.223], tailLamp, 0.014);
      }
      // Return the light around the corner of the fender.
      const stop = front ? (low ? 0.823 : 0.891) : truck ? 0.93 : 0.877;
      const wrap = (t0: number, t1: number, taper: number, material: Material, out: number): void => {
        panels.strip(
          material,
          steps(stop, 1, 14).map(u => {
            const k = clamp((u - stop) / (1 - stop));
            return steps(mix(taper, t0, k), mix(taper, t1, k), 3).map(t =>
              sidePoint(direction * u, t, side, out),
            );
          }),
        );
      };
      if (!front) {
        wrap(0.628, 0.899, 0.82, trim, 0.008);
        wrap(0.78, 0.846, 0.825, tailLamp, 0.014);
        wrap(0.657, 0.716, 0.773, tailLamp, 0.013);
      } else if (low) {
        wrap(0.664, 0.953, 0.885, trim, 0.009);
        wrap(0.86, 0.915, 0.878, headlamp, 0.015);
      } else if (truck) {
        wrap(0.527, 0.842, 0.803, trim, 0.007);
        wrap(0.753, 0.808, 0.781, headlamp, 0.013);
      } else {
        wrap(0.607, 0.874, 0.79, trim, 0.007);
        for (const t of [0.637, 0.778]) wrap(t + 0.024, t + 0.062, 0.785, headlamp, 0.014);
      }
    }
    if (!front) {
      const y = mix(sill, crown(-1, 0), 0.443);
      panels.box(trim, 0, y, -length - 0.004, 0.46, 0.133, 0.016);
      panels.box(alloy, 0, y, -length - 0.014, 0.411, 0.101, 0.01);
    }
  }
  panels.addTo(group);
}

function wheel(
  panels: Panels,
  spec: Body,
  side: number,
  half: number,
  z: number,
  radius: number,
  tread: number,
): void {
  const rim = spec === pickup ? 0.624 : spec === suv ? 0.686 : 0.73;
  const face = half - 0.016;
  const point = (angle: number, r: number, inset: number): Vec3 => [
    side * (face - inset),
    radius * (1 + r * Math.sin(angle)),
    z + radius * r * Math.cos(angle),
  ];
  const ring = (material: Material, profile: Pair[]): void => {
    panels.strip(
      material,
      steps(0, 2 * Math.PI, 32).map(angle => profile.map(([r, inset]) => point(angle, r, inset))),
    );
  };
  ring(tyre, [
    [rim, 0.014],
    [0.865, 0],
    [0.958, 0.012],
    [1, 0.046],
    [1, tread - 0.045],
    [0.945, tread],
    [0.12, tread],
  ]);
  ring(trim, [
    [0.015, 0.056],
    [rim, 0.054],
    [rim, 0.005],
  ]);
  ring(alloy, [
    [rim - 0.039, 0.007],
    [rim - 0.02, 0.001],
    [rim + 0.015, 0.004],
    [rim + 0.017, 0.016],
  ]);
  ring(gunmetal, [
    [0.12, 0.05],
    [rim * 0.726, 0.05],
    [rim * 0.748, 0.063],
  ]);
  panels.box(
    spec === sedan ? tailLamp : alloy,
    side * (face - 0.036),
    radius * 1.14,
    z + radius * 0.4,
    0.021,
    radius * 0.377,
    radius * 0.165,
  );
  const blades = spec === pickup ? 6 : spec === suv ? 10 : 5;
  for (let i = 0; i < blades; i++) {
    const angle = (i * Math.PI * 2) / blades;
    for (const branch of spec === sedan ? [-1, 1] : [1]) {
      const spoke = (r: number, turn: number, spread: number, depth: number): Vec3[] => {
        const mid = angle + turn;
        return [
          point(mid - spread, r, 0.048),
          point(mid - spread, r, depth + 0.006),
          point(mid - spread * 0.8, r, depth),
          point(mid + spread, r, depth),
          point(mid + spread, r, 0.05),
        ];
      };
      const outer = spec === pickup ? 0.237 : spec === suv ? 0.077 : 0.064;
      panels.strip(spec === pickup ? gunmetal : alloy, [
        spoke(0.136, branch * 0.115, outer * 1.7, 0.019),
        spoke(rim * 0.632, branch * 0.119 + 0.02, outer * 1.32, 0.011),
        spoke(rim * 0.967, branch * 0.193 + 0.072, outer, 0.004),
      ]);
      if (spec === pickup)
        panels.strip(alloy, [spoke(0.48, 0.212, 0.152, 0.006), spoke(0.596, 0.236, 0.137, 0.005)]);
    }
  }
  ring(alloy, [
    [0.132, 0.007],
    [0.162, 0.006],
    [0.171, 0.02],
  ]);
  ring(trim, [
    [0.004, 0],
    [0.13, 0],
    [0.165, 0.01],
    [0.169, 0.038],
  ]);
}

// The lead illustrates charging even when the plan has no wallbox. A ground
// socket, a loop of slack and a plug on the rear quarter move with the car.
const rubber = new THREE.MeshStandardMaterial({color: 0x19222c, roughness: 0.75});
const connector = new THREE.MeshStandardMaterial({color: 0xcad5df, metalness: 0.28});
const current = new THREE.MeshBasicMaterial({color: 0x48ffc9, toneMapped: false});
const FLOW_PER_SECOND = 0.5;

export function chargingLead(group: THREE.Group, {w, d, h}: CarItem): void {
  const lead = new THREE.Group();
  lead.userData.moves = true;
  lead.visible = false;
  group.add(lead);
  const side = w / 2;
  const rear = -0.31 * d;
  const port = 0.55 * h;
  const floorSocket = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side + 0.25, 0.07, rear - 0.5),
    new THREE.Vector3(side + 0.24, 0.18, rear - 0.41),
    new THREE.Vector3(side + 0.2, 0.08, rear - 0.15),
    new THREE.Vector3(side + 0.23, 0.12, rear),
    new THREE.Vector3(side + 0.26, port * 0.7, rear + 0.05),
    new THREE.Vector3(side + 0.17, port, rear),
  ]);
  let path = floorSocket;
  const cable = new THREE.Mesh(new THREE.TubeGeometry(path, 32, 0.025, 8, false), rubber);
  lead.add(cable);
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 12), rubber);
  socket.position.set(side + 0.25, 0.04, rear - 0.5);
  lead.add(socket);
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.066, 0.29, 12), connector);
  plug.rotation.z = -Math.PI / 2;
  plug.position.set(side + 0.044, port, rear);
  lead.add(plug);
  const lights = Array.from({length: 2}, () => new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), current));
  lead.add(...lights);
  let phase = 0;
  const step = (seconds: number): void => {
    phase = (phase + seconds * FLOW_PER_SECOND) % 1;
    lights.forEach((light, i) => path.getPointAt((phase + i / lights.length) % 1, light.position));
  };
  step(0);
  let outlet: Vec3 | undefined;
  group.userData.setPower = (on: boolean, power?: SwitchPower): void => {
    lead.visible = on;
    if (!on) return;
    const next = power?.charger;
    if (outlet?.[0] === next?.[0] && outlet?.[1] === next?.[1] && outlet?.[2] === next?.[2]) return;
    outlet = next;
    socket.visible = !next;
    lead.scale.x = next && next[0] < 0 ? -1 : 1;
    path = floorSocket;
    if (next) {
      const [x, y, z] = next;
      const start = Math.abs(x);
      path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(start, y, z),
        new THREE.Vector3(start, y * 0.45, z),
        new THREE.Vector3((start + side + 0.21) / 2, 0.16, (rear + z) / 2),
        new THREE.Vector3(side + 0.23, port * 0.58, rear),
        new THREE.Vector3(side + 0.17, port, rear),
      ]);
    }
    cable.geometry.dispose();
    cable.geometry = new THREE.TubeGeometry(path, 32, 0.025, 8, false);
    step(0);
  };
  group.userData.tickPower = step;
}
