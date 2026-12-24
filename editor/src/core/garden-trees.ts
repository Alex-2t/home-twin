import * as T from 'three';
import {gardenFinish} from './garden-finishes.ts';
import {gardenRandom, sprayMaterial} from './garden-sprays.ts';
import type {Species} from './garden-sprays.ts';

const turn = Math.PI * 2;

// Write indexed rings and curved sprays directly into two batches, regardless of the branch count.
class Surface {
  positions: number[] = [];
  colours: number[] = [];
  uv: number[] = [];
  indices: number[] = [];
  vertex(p: T.Vector3, colour: T.Color, light: number, u: number, v: number): void {
    this.positions.push(p.x, p.y, p.z);
    this.colours.push(colour.r * light, colour.g * light, colour.b * light);
    this.uv.push(u, v);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, b, d, c);
  }
  mesh(material: T.Material): T.Mesh {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

function offset(p: T.Vector3, a: number, distance: number, rise: number): T.Vector3 {
  return new T.Vector3(p.x + distance * Math.cos(a), p.y + rise, p.z + distance * Math.sin(a));
}

export function plantTree(frame: T.Group, species: string, body: number, variant = 0): void {
  const cherry = species === 'cherry' || species === 'magnolia';
  const narrow = species === 'thuja';
  const pine = species === 'pine';
  const palm = species === 'palm';
  const willow = species === 'willow';
  const birch = species === 'birch';
  const spruce = species === 'spruce' || pine || narrow || species === 'juniper';
  const random = gardenRandom((cherry ? 314 : 772) + variant * 1721);
  const grain = gardenRandom(257);
  const wood = new Surface();
  const foliage = new Surface();
  const white = new T.Color(0xffffff);
  const bark = cherry
    ? body
    : birch
      ? 0xf6e8cc
      : pine
        ? 0x995a34
        : species === 'oliveTree'
          ? 0x827463
          : 0x725441;
  // Continuous tapered limbs. Transport the section along the limb so the bark ridges
  // stay on the same side as the wood bends. The lower trunk flares into the roots.
  function limb(points: T.Vector3[], radii: number[], sides = 5): void {
    const axis = new T.Vector3(1, 0, 0);
    // Around a fork the new shoot starts upright and then spreads out under the weight of its foliage.
    if (sides >= 9) {
      const path = new T.CatmullRomCurve3(points);
      const steps = (points.length - 1) * 4;
      points = path.getPoints(steps);
      radii = points.map((_, i) => {
        const index = Math.min(Math.floor(i / 4), radii.length - 2);
        return T.MathUtils.lerp(radii[index], radii[index + 1], i / 4 - index);
      });
    }
    const grooves = Array.from({length: sides}, () => 0.65 + grain() * 0.55);
    for (let i = 0; i < points.length; i++) {
      const direction = points[Math.min(i + 1, points.length - 1)]
        .clone()
        .sub(points[Math.max(0, i - 1)])
        .normalize();
      axis.addScaledVector(direction, -axis.dot(direction)).normalize();
      const across = direction.clone().cross(axis);
      const first = wood.positions.length / 3;
      for (let j = 0; j <= sides; j++) {
        const a = (turn * j) / sides;
        const r = radii[i] * (0.86 + grooves[j % sides] * 0.15);
        const p = points[i]
          .clone()
          .addScaledVector(axis, r * Math.cos(a))
          .addScaledVector(across, r * Math.sin(a));
        const light = (0.65 + grain() * 0.35) * grooves[j % sides] * (p.y < 0.1 ? 0.62 : 1);
        wood.vertex(
          p,
          white,
          birch && sides >= 9 && Math.sin(i * 2.9 + j * 0.32) > 0.83 ? 0.1 : light,
          j / sides,
          i * 0.69,
        );
        const index = first + j;
        if (i && j) wood.quad(index - sides - 2, index - sides - 1, index - 1, index);
      }
    }
  }

  // A spray grows away from its branch, arching along the centre vein and folding about it.
  function spray(
    start: T.Vector3,
    a: number,
    length: number,
    rise: number,
    roll: number,
    light: number,
  ): void {
    const direction = new T.Vector3(Math.cos(a), rise, Math.sin(a)).normalize();
    const across = new T.Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(direction, roll);
    const normal = across.clone().cross(direction);
    const width = length * (palm ? 0.185 : willow ? 0.19 : spruce ? 0.31 : 0.46);
    const tint = cherry
      ? new T.Color(1, 0.7 + random() * 0.32, 0.79 + random() * 0.25)
      : spruce
        ? new T.Color(0.42 + random() * 0.24, 0.79, 0.58 + random() * 0.25)
        : new T.Color(0.73 + random() * 0.45, 1.43, 0.59 + random() * 0.35);
    if (species === 'acer') tint.setRGB(1.6, 0.13 + random() * 0.18, 0.28);
    if (species === 'magnolia') tint.setRGB(1.26, 1.02, 1.18);
    if (pine || species === 'juniper') tint.setRGB(0.37, 0.83, 0.73);
    if (narrow) tint.setRGB(0.61, 1.24, 0.53);
    if (species === 'oliveTree') tint.setRGB(0.87, 1.12, 0.84);
    const first = foliage.positions.length / 3;
    for (let i = 0; i <= 2; i++) {
      const t = i / 2;
      for (let j = 0; j <= 2; j++) {
        const point = start
          .clone()
          .addScaledVector(direction, t * length)
          .addScaledVector(across, (j - 1) * width);
        point.addScaledVector(normal, length * ((i === 1 ? 0.09 : 0) - (j === 1 ? 0 : 0.11)));
        foliage.vertex(point, tint, light * (0.49 + t * 0.78), j / 2, t);
        const k = first + i * 3 + j;
        if (i && j) foliage.quad(k - 4, k - 3, k - 1, k);
      }
    }
  }

  function trunk(height: number, radius: number, lean: number): T.Vector3[] {
    const points = [0, 0.06, 0.24, 0.46, 0.67, 0.85, 1].map(
      (t, i) =>
        new T.Vector3(lean * (Math.sin(7 * t) * 0.55 + t), height * t, lean * 0.42 * Math.sin(i * 1.7)),
    );
    limb(
      points,
      [1.55, 1.08, 0.88, 0.66, 0.45, 0.24, 0.035].map(f => f * radius),
      22,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i * turn) / 8 + random() * 0.3;
      const length = radius * (2 + random() * 1.7);
      limb(
        [points[1], offset(points[0], a, 1.23 * radius, 0.047), offset(points[0], a + 0.2, length, 0)],
        [radius * 0.59, radius * 0.49, 0.008],
        8,
      );
    }
    return points;
  }

  function broadleaf(): void {
    const leader = trunk(
      cherry ? 2.67 : 3.94,
      birch ? 0.065 : species === 'oakTree' ? 0.202 : cherry ? 0.115 : 0.135,
      species === 'oliveTree' ? 0.32 : cherry ? 0.125 : 0.095,
    );
    for (let i = 0; i < 18; i++) {
      const t = i / 18;
      const level = species === 'oakTree' ? 1.6 + t * 4.1 : cherry ? 2.09 + t * 3.64 : 2 + t * 3.9;
      const base = leader[Math.floor(level)].clone().lerp(leader[Math.ceil(level)], level % 1);
      const angle = i * 2.4 + random() * 0.38;
      const radius =
        (species === 'oakTree' || willow ? 1.86 : birch ? 0.93 : cherry ? 1.57 : 1.23) *
        (1 - t ** 1.75) *
        (0.77 + random() * 0.45);
      const rise = (cherry ? 0.98 : 1.14) * (1 - t * 0.67) * (0.75 + random() * 0.52);
      const elbow = offset(base, angle - 0.21, radius * 0.36, rise * 0.51);
      const fork = offset(base, angle + 0.06, radius * 0.68, rise * 0.74);
      const end = offset(base, angle, radius, rise);
      const thick = 0.061 * (1 - t * 0.83);
      const shoulder = offset(
        base,
        angle + 0.25 * Math.sin(i),
        radius * (0.11 + 0.041 * Math.sin(i * 2)),
        rise * 0.235,
      );
      limb(
        [base, shoulder, elbow, fork, end],
        [thick * 1.4, thick * 0.83, thick * 0.66, thick * 0.38, 0.006],
        9,
      );
      for (let j = 0; j < 8; j++) {
        const origin = j < 4 ? elbow.clone().lerp(fork, j / 4) : fork.clone().lerp(end, (j - 4) / 3);
        const a = angle + (j % 2 ? 1 : -1) * (random() * 1.42 + 0.29);
        const reach = 0.23 + random() * 0.38;
        const mid = offset(origin, a, reach * 0.55, 0.06 + random() * 0.22);
        const tip = offset(
          mid,
          a + random() * 0.8 - 0.4,
          reach * 0.45,
          (random() - 0.28) * (cherry ? 0.34 : 0.54),
        );
        limb([origin, mid, tip], [0.016, 0.009, 0.003]);
        if (willow) {
          const drop = Math.min(tip.y - 0.15, 1 + random() * 2.45);
          let previous = tip;
          for (let k = 1; k <= 6; k++) {
            const end = offset(tip, a, 0.44 * Math.sin(k * 0.37), (-drop * k) / 6);
            limb([previous, end], [0.006, 0.003], 4);
            spray(previous, a, 0.64, -3.8, random() * 2.5, 0.94 + t * 0.32);
            spray(previous, a + 1.2, 0.58, -3.4, random() * 2.5, 0.81 + t * 0.3);
            previous = end;
          }
          continue;
        }
        for (let k = 0; k < (birch ? 2 : 4); k++) {
          const start = mid.clone().lerp(tip, k / 3);
          const heading = a + k * 2.4;
          const shoot = offset(start, heading, 0.11 + random() * 0.17, random() * 0.23 - 0.056);
          limb([start, shoot], [0.005, 0.002], 4);
          const sun = 0.38 + 0.44 * t + 0.39 * random() + 0.12 * k;
          for (let n = 0; n < 3; n++) {
            spray(
              shoot,
              heading + n * 2.09 + random() * 0.41,
              (cherry ? 0.2 : 0.22) + random() * 0.19,
              random() * 1.77 - 0.86,
              random() * 2.7 - 1.35,
              sun,
            );
          }
        }
      }
    }
  }

  function conifer(): void {
    const leader = trunk(4.78, 0.102, 0.032);
    for (let i = 0; i < 23; i++) {
      const t = i / 23;
      const y = pine ? 1.8 + t * 2.9 : narrow ? 0.28 + t * 4.36 : 0.69 + t * 4.01;
      const upper = leader.findIndex(point => point.y >= y);
      const lower = leader[upper - 1];
      const base = lower.clone().lerp(leader[upper], (y - lower.y) / (leader[upper].y - lower.y));
      const count = Math.floor(10 - t * 5);
      for (let j = 0; j < count; j++) {
        const a = (turn * j) / count + i * 2.4 + random() * 0.37;
        const reach =
          (pine
            ? Math.sqrt(1 - t) * (i % 3 === 0 ? 1.38 : 0.64)
            : narrow
              ? 0.68 * (1 - t ** 2.4)
              : 1 - t * 0.94) *
          (0.68 + random() * 0.36);
        const drop = narrow
          ? -reach * 1.2
          : pine
            ? -reach * 0.22
            : reach * (0.12 + random() * 0.31 - t * 0.67);
        const bend = offset(base, a, reach * 0.57, -drop * 0.82);
        const tip = offset(base, a + 0.052, reach, -drop + 0.093);
        limb([base, bend, tip], [0.022 * reach, 0.013 * reach, 0.002]);
        const sprays = Math.ceil(5 + 11 * reach);
        for (let k = 0; k < sprays; k++) {
          const f = k / sprays;
          const side = k % 2 ? 1 : -1;
          const start =
            f < 0.57 ? base.clone().lerp(bend, f / 0.57) : bend.clone().lerp(tip, (f - 0.57) / 0.43);
          const length = (0.143 + reach * 0.31) * (1 - 0.43 * f) * (0.85 + random() * 0.3);
          const light = 0.61 + f * 0.69 + t * 0.4 + random() * 0.41;
          spray(
            start,
            a + side * (1.15 - f * 0.68),
            length,
            narrow ? 1.5 + random() * 3 : pine ? random() * 1.2 : 0.21 - random() * 1.64 + 0.95 * t,
            side * (random() - 0.36),
            light,
          );
        }
        spray(tip, a, 0.12 + 0.046 * reach, 0.59 + t, random() - 0.5, 1.46);
      }
    }
    for (let j = 0; j < 19; j++) {
      const point = leader[6].clone().lerp(leader[5], j / 32);
      spray(point, j * 2.4, 0.13 + j * 0.004, 2.8 - j * 0.1, 0, 1.35);
    }
  }

  function hedge(): void {
    for (let i = 0; i < 8; i++) {
      const base = new T.Vector3((i - 3.5) * 0.25, 0, 0);
      limb([base, offset(base, 0, 0.034, 1.24)], [0.026, 0.01]);
      for (let j = 0; j < 19; j++) {
        const root = offset(base, 0, 0.03, 0.12 + j * 0.061);
        for (const side of [-1, 1]) {
          const a = (side * Math.PI) / 2 + random() - 0.5;
          const tip = offset(root, a, 0.18, 0.04);
          limb([root, tip], [0.008, 0.003], 4);
          for (let k = 0; k < 5; k++)
            spray(
              tip,
              a + 2.4 * k,
              0.164 + random() * 0.069,
              random() * 2 - 0.6,
              random() * 2 - 1,
              0.55 + j / 26 + random() * 0.48,
            );
        }
      }
    }
  }
  function fronds(): void {
    const tip = trunk(3.9, 0.15, 0.21)[6];
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4;
      const t = i / 34;
      const length = 1.95 - t * 0.7 + random() * 0.25;
      const middle = offset(tip, a, length * 0.53, 0.28 + t * 0.61);
      const end = offset(tip, a, length, -0.79 + 2.25 * t);
      limb([tip, middle, end], [0.06, 0.026, 0.003], 7);
      for (const [from, to] of [
        [tip, middle],
        [middle, end],
      ]) {
        const rise = (to.y - from.y) / Math.hypot(to.x - from.x, to.z - from.z);
        spray(from, a, from.distanceTo(to) * 1.16, rise, random() * 0.58 - 0.3, 0.86 + t * 0.53);
      }
    }
  }
  function bush(): void {
    for (let i = 0; i < 126; i++) {
      const t = i / 126;
      const a = i * 2.4;
      const r = Math.sqrt(1 - (t * 1.8 - 0.8) ** 2) * 0.4;
      const base = new T.Vector3(0, 0.05, 0);
      const end = offset(base, a, r, 0.13 + t * 0.73);
      limb([base, end], [0.012, 0.003], 4);
      for (let k = 0; k < 5; k++)
        spray(end, a + k * 1.25, 0.19 + random() * 0.07, t * 2 - 0.5, random() * 2, 0.62 + t * 0.68);
    }
  }
  if (palm) fronds();
  else if (species === 'boxwood') bush();
  else if (spruce) conifer();
  else if (species === 'hedge') hedge();
  else broadleaf();
  const texture: Species = cherry
    ? 'cherry'
    : spruce
      ? 'spruce'
      : palm
        ? 'palm'
        : willow
          ? 'willow'
          : species === 'oliveTree' || species === 'birch' || species === 'hedge' || species === 'appleTree'
            ? species
            : 'gardenMaple';
  frame.add(
    wood.mesh(gardenFinish('bark', bark)),
    foliage.mesh(sprayMaterial(texture, cherry ? 0xffffff : body)),
  );
}
