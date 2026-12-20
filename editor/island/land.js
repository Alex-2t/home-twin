import {hearth} from './campfire.ts';
import * as T from 'three';
import {
  C,
  tau,
  rand,
  range,
  rock,
  stone,
  turf,
  mossy,
  leaves,
  box,
  beam,
  blob,
  lamp,
  mesh,
  geometry,
  glow,
  light,
} from './kit.js';

const {cos, sin, abs, pow, max, min} = Math;
const edge = a => 1 + 0.045 * sin(5 * a + 1) + 0.057 * sin(3 * a) + 0.029 * cos(11 * a) + 0.019 * sin(23 * a);
const ground = (x, z) =>
  0.09 +
  0.09 * sin(x * 1.15) * cos(z * 0.78) +
  0.065 * cos(z * 2 + x) +
  0.04 * sin(x * 3 - z * 3) +
  max(0, Math.hypot(x, z) - 7) * 0.12 * (1 + sin(1.4 * x + 0.4 * z)) * (z < 5 ? 1 : 0.22);
const center = 1.27;
const rim = a => [13.1 * cos(a) * edge(a), 11.25 * sin(a) * edge(a)];
const [fx, fz] = rim(center);
function land(cx, cy, cz, s) {
  const n = 180,
    layers = 45,
    depth = 11.8;
  for (const top of [true, false]) {
    const p = [],
      uv = [],
      colors = [],
      indices = [];
    for (let j = 0; j <= layers; j++)
      for (let i = 0; i <= n; i++) {
        const a = (i * tau) / n,
          t = j / layers;
        const [u, v] = rim(a);
        const ridges =
          sin(9 * a + 4 * t) +
          0.6 * cos(17 * a + t * 2) +
          0.35 * sin(32 * a + t * 3) +
          0.19 * cos(47 * a - 5 * t);
        const r = top
          ? max(0.0001, t)
          : pow(1 - t, 0.64) *
            (1 + min(t * 10, 1) * (0.073 * ridges + 0.022 * sin(43 * t + sin(9 * a)) + 0.018 * rand()));
        const x = u * r + (top ? 0 : 2 * t),
          z = v * r;
        const y = top
          ? ground(x, z)
          : ground(u, v) * (1 - t) -
            depth * t +
            (sin(7 * a + 2 * t) * 0.9 + 0.44 * ridges + range(-0.18, 0.18)) * sin(t * Math.PI);
        p.push(cx + x * s, cy + y * s, cz + z * s);
        uv.push(...(top ? [x / 4, z / 4] : [(i * 7) / n, y / 9]));
        const col = top
          ? C(0xffe69d).multiplyScalar(1.5 + 0.38 * sin(x * 1.3 + z))
          : C(0xb8b4c7)
              .lerp(C(0x666994), t)
              .multiplyScalar(0.88 + 0.23 * ridges);
        colors.push(...col.toArray());
        if (j && i) {
          const k = j * (n + 1) + i;
          indices.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1);
        }
      }
    mesh(geometry(p, colors, uv, indices), top ? turf : rock);
  }
  // Fractured overhangs, outcrops and trailing growth.
  for (let i = 0; i < 230; i++) {
    const a = tau * rand(),
      [u, v] = rim(a);
    if (s === 1 && abs(a - center) < 0.115) continue;
    const x = cx + u * s,
      z = cz + v * s,
      y = cy + s * ground(u, v);
    const size = range(0.24, 1.38) * s;
    blob(0xb6b8cf, x, y - size * 0.84, z, size, size * range(0.78, 1.46), size * 0.86, stone);
    blob(0xb3bb73, x, y - 0.12 * s, z, size * 0.9, size * range(0.18, 0.54), 0.78 * size, mossy);
    if (i % 4 === 0) {
      const h = range(1, 5) * s;
      for (let j = 0; j <= 15; j++) {
        const r = s * range(0.12, 0.32) * (1 - j / 18);
        blob(
          j % 2 ? 0x53682d : 0x6a802e,
          x + 0.84 * size * cos(a) + sin(j * 0.5) * s * 0.15,
          y - (j * h) / 15,
          z + 0.84 * size * sin(a),
          r,
          r * 1.6,
          r,
          mossy,
        );
        for (let q = 0; q < 8; q++) {
          const px = x + (0.84 * size + r) * cos(a) + sin(j * 0.5) * s * 0.15,
            py = y - (j * h) / 15,
            pz = z + (0.84 * size + r) * sin(a);
          const v = range(-r, r),
            b = range(-r, r);
          tri(
            [px, py, pz],
            [px + v, py + r * 0.16, pz + b],
            [px + v * 1.6, py - r * 1.36, pz + b * 1.6],
            j % 2 ? 0x95aa44 : 0x668033,
          );
        }
      }
    }
  }
  for (let i = 0; i < 83; i++) {
    const a = rand() * tau,
      [x, z] = rim(a),
      d = range(0.2, 0.9),
      r = s * range(0.6, 1.71),
      k = pow(1 - d, 0.63) * s;
    blob(
      0x9b96ac,
      cx + x * k + 2 * d * s,
      cy - depth * d * s,
      cz + z * k,
      r,
      r * range(1.3, 2.15),
      r * 0.78,
      stone,
    );
  }
}
const foliage = [],
  tints = [];
function tri(a, b, c, col) {
  foliage.push(...a, ...b, ...c);
  const tint = C(col);
  tints.push(
    ...tint.clone().multiplyScalar(0.55).toArray(),
    ...tint.toArray(),
    ...tint.multiplyScalar(1.28).toArray(),
  );
}
function spruce(x, y, z, h) {
  beam(0x472829, [x, y - 0.15, z], [x, y + h * 0.88, z], 0.012 * h);
  const shade = C(0x245045).lerp(C(0x60763a), rand() * 0.76);
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16;
    tri(
      [x, y + h * 0.79, z],
      [x + cos(a) * 0.033 * h, y + h * 0.88, z + sin(a) * 0.033 * h],
      [x + cos(a) * 0.004 * h, y + h * 1.022, z + sin(a) * 0.004 * h],
      shade,
    );
  }
  for (let i = 0; i < 19; i++) {
    const k = i / 19,
      len = h * (0.222 - 0.19 * k) * range(0.86, 1.11);
    for (let j = 0; j < 12; j++) {
      const a = ((j + rand()) * tau) / 12,
        r = len * range(0.57, 1.23),
        dx = cos(a) * r,
        dz = sin(a) * r;
      const b = y + h * (0.18 + k * 0.82 + range(-0.035, 0.017));
      const tip = b - r * range(0.12, 0.64) + 0.016 * h;
      const color = shade.clone().multiplyScalar(range(0.68, 1.6) * (0.65 + k * 0.68));
      for (const sign of [-1, 1])
        for (let q = 0; q < 5; q++) {
          const f = q * 0.165,
            width = sign * (1 - f) * 0.32;
          tri(
            [x + dx * f, b + 0.028 * h - 0.39 * r * f, z + dz * f],
            [
              x + dx * (f + 0.25) - width * dz,
              b - r * (0.47 * f + 0.16) - 0.018 * h + range(-0.06, 0.06),
              z + dz * (f + 0.25) + width * dx,
            ],
            [x + dx, tip + range(-0.013, 0.013) * h, z + dz],
            color,
          );
        }
    }
  }
}
function grove(wide, trees) {
  for (const [x, z, h] of [
    [-9, -2, 9.1],
    [-10, 1.4, 7.9],
    [-7.3, -4.6, 9.85],
    [-8.3, 3.7, 6.6],
    [-10.2, 5, 3.9],
    [-6.6, 6, 3.2],
    [-2, -7, 7.6],
    [0.4, -8, 6],
    [7, -5, 9.9],
    [9.2, -3.8, 6.8],
    [10.8, -2.8, 4.6],
    [7.7, 4, 4.1],
    [9, 5.5, 2.7],
    [8.4, -1.7, 4],
    [-5, -7, 6.6],
    [4.7, -6.7, 6.4],
  ]) {
    // Leave the central rectangle clear even for a wide apartment.
    const u = wide && abs(x) > 6 ? Math.sign(x) * max(abs(x), 9) : x;
    const tree = [u, ground(u, z), z, wide ? h * 0.84 : h];
    trees.push(tree);
    spruce(...tree);
  }
  for (let i = 0; i < 29000; i++) {
    const x = range(-13, 13),
      z = range(-11.4, 11.4);
    if (
      (abs(x) < (wide ? 7.45 : 5.75) && z > -4.8 && z < 6.3) ||
      Math.hypot(x / 13.1, z / 11.25) > edge(Math.atan2(z / 11.25, x / 13.1)) ||
      Math.hypot((x - fx) / 2.17, (z - fz + 1.64) / 2.73) < 1 ||
      (abs(z) < 0.8 && x > 5.3)
    )
      continue;
    const y = ground(x, z) - 0.04,
      h = range(0.1, 0.43),
      wave = sin(x * 2 + z) * cos(z * 2);
    const color = C(0x768427)
      .lerp(C(0xd2bd55), 0.37 + 0.36 * wave)
      .multiplyScalar(range(0.48, 1.23));
    for (let j = 0; j < 3; j++) {
      const a = rand() * tau,
        b = 0.033 * sin(a),
        d = 0.033 * cos(a);
      tri(
        [x - b, y, z - d],
        [x + b, y, z + d],
        [x + cos(a) * 0.14, y + h * rand() + 0.07, z - sin(a) * 0.14],
        color,
      );
    }
    if (wave > 0.38 && rand() > 0.49)
      blob(
        rand() > 0.5 ? 0xffb32e : rand() > 0.5 ? 0xfff6c9 : 0xf05e58,
        x,
        y + h * 0.72,
        z,
        0.07,
        0.06,
        0.074,
      );
  }
  for (let i = 0; i < 620; i++) {
    const a = rand() * tau,
      r = range(0.72, 0.98),
      [u, v] = rim(a),
      x = u * r,
      z = v * r;
    if (
      abs(z) < 1 ||
      Math.hypot(x - fx, z - fz) < 2.4 ||
      (abs(x) < (wide ? 7.6 : 5.95) && z < 6.5 && z > -5.2)
    )
      continue;
    const size = range(0.15, 0.64);
    blob(
      i % 3 ? 0x506534 : 0xadb69e,
      x,
      ground(x, z),
      z,
      size,
      0.82 * size,
      0.92 * size,
      i % 3 ? mossy : stone,
    );
  }
}
function lookout(trees) {
  land(22.5, -0.65, 0, 0.28);
  for (const tree of [
    [23.4, -0.56, -1.37, 5.8],
    [24.5, -0.42, 0.48, 3.7],
  ]) {
    trees.push(tree);
    spruce(...tree);
  }
  // A deck follows a catenary between the two rims.
  const path = t => [12 + 8 * t, 0.97 - 0.95 * t - 1.26 * 4 * t * (1 - t)];
  for (let j = 0; j <= 32; j++) {
    const [x, y] = path(j / 32),
      [u, v] = path((j + 1) / 32);
    box(j % 3 ? 0x986042 : 0x724332, x, y, 0, 0.221, 0.12, 1.56, 0, 0, Math.atan2(v - y, u - x));
    for (const z of [-0.67, 0.67]) {
      if (j < 32) for (const offset of [0, 1]) beam(0x563931, [x, y + offset, z], [u, v + offset, z], 0.033);
      if (j % 4 === 0) beam(0x603826, [x, y - 0.19, z], [x, y + 1.11, z], 0.067);
      if (j % 8 === 0 && z > 0) lamp(x, y + 0.97, z, 0.22);
    }
  }
  const x = 20.74,
    z = -0.76;
  beam(0x382b29, [x, -0.7, z], [x, 2.3, z], 0.19);
  beam(0xffefb4, [x, 2.25, z], [x, 3.35, z], 0.52, light);
  for (let j = 0; j < 6; j++) {
    const a = (tau * j) / 6;
    beam(
      0x412c2e,
      [x + 0.55 * cos(a), 2.1, z + 0.55 * sin(a)],
      [x + 0.55 * cos(a), 3.4, z + 0.55 * sin(a)],
      0.044,
    );
  }
  beam(0x47282b, [x, 2.17, z], [x, 2.28, z], 0.76);
  const roof = mesh(new T.ConeGeometry(0.94, 0.83, 8), new T.MeshStandardMaterial({color: 0x943b26}));
  roof.position.set(x, 3.75, z);
  glow(x, 2.8, z + 0.58, 5);
  for (let i = 0; i < 350; i++) {
    const a = rand() * tau,
      r = range(0.45, 0.91),
      px = 22.5 + 3.6 * cos(a) * r,
      pz = 3.1 * sin(a) * r;
    if (px < 22 && abs(pz) < 0.88) continue;
    const py = -0.65 + 0.28 * ground((px - 22.5) / 0.28, pz / 0.28);
    const h = range(0.07, 0.32);
    blob(i % 9 ? 0x819445 : 0xffb047, px, py, pz, 0.15, h, 0.15);
  }
}
export function landscape(wide = false, trees = []) {
  land(0, 0, 0, 1);
  grove(wide, trees);
  lookout(trees);
  for (const [x, z] of [
    [-4.85, 7.35],
    [-0.78, 7.48],
    [6.32, 7],
    [10.63, 1.13],
    [wide ? -8 : -6, 1.2],
    [-3, -6],
    [6.6, -5.4],
  ])
    lamp(x, ground(x, z), z, 0.73);
  for (let i = 0; i < 14; i++) {
    const x = wide ? 7.4 + 0.36 * i : 5.85 + 0.47 * i;
    box(0xc0aa91, x, ground(x, 0) + 0.05, 0, 0.44, 0.13, 1.35, 0, 0.05 * sin(i), 0, stone);
  }
  for (let j = 0; j < 30; j++) {
    const a = tau * rand(),
      [u, v] = rim(a),
      s = range(0.15, 0.65);
    blob(0xa09bb2, u * 1.14, range(-8, -3), v * 1.14, s, s * 1.33, s, stone);
  }
  if (wide) deck();
  fireRing();
  const canopy = geometry(foliage, tints);
  // Take every fourth triangle first, then the other even ones. A shorter
  // draw range still covers the whole grove, including the distant trees.
  if (wide) {
    const count = canopy.attributes.position.count;
    const indices = new Uint32Array(count);
    let cursor = 0;
    for (const start of [0, 2, 1, 3])
      for (let i = start * 3; i < count; i += 12) {
        indices[cursor++] = i;
        indices[cursor++] = i + 1;
        indices[cursor++] = i + 2;
      }
    canopy.setIndex(new T.BufferAttribute(indices, 1));
  }
  mesh(canopy, leaves, undefined, false);
  foliage.length = tints.length = 0;
  return [fx, fz];
}

// A terrace along the front rim, separate from the editable walls. The opening
// in the rails leads down to the grass, to the left of the water.
function deck() {
  const wood = 0x643b2b;
  box(wood, 0, 0.24, 5.45, 14.6, 0.48, 1.9);
  for (let i = 0; i < 13; i++) box(i % 2 ? 0xad6941 : 0xb8764b, 0, 0.5, 4.56 + i * 0.15, 14.6, 0.08, 0.143);
  for (let j = 0; j < 3; j++) box(0x945132, -2.8, 0.41 - j * 0.135, 6.54 + j * 0.31, 2.42, 0.145, 0.35);
  for (const [l, r] of [
    [-7.22, -4],
    [-1.6, 7.22],
  ]) {
    for (const x of [l, r]) lamp(x, 0.46, 6.31, 1.31);
    box(wood, (r + l) / 2, 1.43, 6.31, r - l, 0.096, 0.12);
    for (let x = l; x <= r; x += 0.26) box(wood, x, 0.99, 6.31, 0.055, 0.88, 0.062);
  }
  for (const x of [-5.59, 0.18, 5.22]) {
    box(wood, x, 1.12, 6.5, 2, 0.29, 0.34);
    for (let j = 0; j < 86; j++)
      blob(
        j % 3 ? 0x557a35 : j % 2 ? 0xfb553b : 0xffb437,
        x + range(-0.96, 0.96),
        range(1.19, 1.53),
        6.53 + range(-0.18, 0.19),
        0.14,
        0.13,
        0.12,
      );
  }
}

// Keep the bridge landing clear. The shallow ash bed meets the uneven grass.
function fireRing() {
  const {x, y, z} = hearth;
  beam(0x302423, [x, y - 0.22, z], [x, y + 0.14, z], 0.77);
  for (let i = 0; i < 13; i++) {
    const angle = (i * tau) / 13;
    blob(
      i % 2 ? 0xb7987e : 0x887264,
      x + 0.78 * cos(angle),
      y + 0.08,
      z + 0.78 * sin(angle),
      0.245,
      range(0.21, 0.32),
      0.25,
      stone,
    );
  }
  for (let i = 0; i < 5; i++) {
    const angle = (i * tau) / 5;
    beam(
      0x58301e,
      [x + 0.6 * cos(angle), y + 0.18, z + 0.6 * sin(angle)],
      [x - 0.23 * cos(angle), y + 0.47, z - 0.23 * sin(angle)],
      0.112,
    );
  }
}
