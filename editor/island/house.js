import * as T from 'three';
import {box, beam, glow, blob, mesh, tiles, light, stone, range, geometry, plain, lamp} from './kit.js';
import {planWalls} from '../src/core/plan-scene.ts';
import {ceilingOf, STOREY_SLAB} from '../src/core/geometry.ts';

const oak = 0x995538,
  trim = 0x402827,
  iron = 0x28303a,
  plaster = 0xffedcd;
const glass = document.createElement('canvas');
glass.width = glass.height = 128;
const ctx = glass.getContext('2d');
const gradient = ctx.createLinearGradient(0, 0, 0, 128);
gradient.addColorStop(0, '#82736a');
gradient.addColorStop(0.38, '#fffdfa');
gradient.addColorStop(0.77, '#ccac9b');
gradient.addColorStop(1, '#7d6659');
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 128, 128);
for (let x = 0; x < 128; x++) {
  ctx.fillStyle = 'rgba(49,22,5,' + Math.pow(Math.abs(x - 64) / 64, 4) * (0.4 + 0.24 * Math.sin(x)) + ')';
  ctx.fillRect(x, 0, 1, 128);
}
const pane = new T.MeshBasicMaterial({map: new T.CanvasTexture(glass)});
export function windows(color) {
  pane.color.set(color);
}
export function house(floors) {
  const level = ceilingOf(floors[0]) + STOREY_SLAB,
    base = 0.55,
    eaves = base + 2 * level;
  const w = 5.4,
    d = 4.5;
  box(0xb4b6c8, 0, 0.12, 0, 11.18, 0.78, 9.38, 0, 0, 0, stone);
  for (const [i, floor] of floors.entries()) {
    const y = base + i * level;
    box(i ? oak : plaster, 0, y + level / 2, 0, 10.8, level, 9);
    box(trim, 0, y, 0, 11.25, 0.23, 9.4);
    if (i) {
      for (let j = 0; j < 21; j++)
        box(
          range(0.1, 1) > 0.5 ? 0xa66140 : 0xb06c47,
          0,
          y + ((j + 0.5) * level) / 21,
          0,
          10.84,
          level / 21 - 0.012,
          9.04,
        );
    }
    for (const x of [-w, w]) for (const z of [-d, d]) box(trim, x, y + level / 2, z, 0.24, level, 0.24);
    for (const op of planWalls(floor).ops) {
      const [[x1, z1], [x2, z2]] = [op.a, op.b];
      const side = x1 === x2;
      const x = (x1 + x2) / 2 - w,
        z = d - (z1 + z2) / 2;
      if (side ? Math.abs(x) < w - 0.01 : Math.abs(z) < d - 0.01) continue;
      const sign = Math.sign(side ? x : z),
        width = Math.hypot(x2 - x1, z2 - z1),
        height = op.top - op.bottom;
      const surface = (c, u, v, t, a, b, depth, m = plain) =>
        box(
          c,
          x + (side ? t * sign : u),
          y + op.bottom + v,
          z + (side ? u : t * sign),
          side ? depth : a,
          b,
          side ? a : depth,
          0,
          0,
          0,
          m,
        );
      const door = op.kind === 'door' && !op.glass;
      surface(trim, 0, height / 2, 0.08, width + 0.22, height + 0.19, 0.16);
      surface(door ? oak : 0xffffff, 0, height / 2, 0.17, width, height, 0.03, door ? plain : pane);
      const n = Math.ceil(width / 0.86);
      for (let k = 1; k < n; k++) surface(iron, width * (k / n - 0.5), height / 2, 0.21, 0.063, height, 0.08);
      surface(iron, 0, height * 0.76, 0.21, width, 0.065, 0.075);
      surface(oak, 0, 0, 0.15, width + 0.4, 0.105, 0.33);
      surface(trim, 0, height + 0.14, 0.17, width + 0.42, 0.1, 0.39);
      if (door) surface(iron, 0.31, 0.97, 0.23, 0.04, 0.4, 0.09);
      else {
        for (const s of [-1, 1])
          surface(0xffcc87, s * width * 0.43, height * 0.5, 0.19, width * 0.115, height, 0.02, light);
        glow(
          x + (side ? 0.35 * sign : 0),
          y + op.bottom + height / 2,
          z + (side ? 0 : 0.35 * sign),
          width * 1.94,
        );
      }
    }
  }
  // Intersecting ridges. The front gable ends just inside the main roof.
  function gable(x, z, rise, half, length, cross) {
    const a = Math.atan2(rise, half),
      slope = Math.hypot(half, rise),
      y = eaves - 0.13;
    function at(u, v, t) {
      return cross ? [x + u, y + v, z + t] : [x + t, y + v, z + u];
    }
    const p = [],
      indices = [];
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) p.push(...at(s * half, 0, (t * length) / 2));
    }
    p.push(...at(0, rise, -length / 2), ...at(0, rise, length / 2));
    indices.push(0, 2, 4, 1, 5, 3, 0, 4, 1, 1, 4, 5, 2, 3, 4, 3, 5, 4, 0, 1, 3, 0, 3, 2);
    mesh(geometry(p, null, null, indices), new T.MeshStandardMaterial({color: plaster, side: T.DoubleSide}));
    for (const s of [-1, 1]) {
      const pos = at((s * half) / 2, rise / 2 + 0.08, 0);
      box(
        0x77859a,
        ...pos,
        cross ? slope + 1.48 : length + 1.55,
        0.23,
        cross ? length + 1.55 : slope + 1.48,
        cross ? 0 : s * a,
        0,
        cross ? -s * a : 0,
        tiles,
      );
      for (const t of [-1, 1]) {
        const b = t * (length / 2 + 0.79);
        beam(
          trim,
          at(0, rise + 0.22, b),
          at(s * (half + 0.64), (-0.64 * rise) / half + 0.22, b),
          0.23,
          plain,
          true,
        );
        beam(
          oak,
          at(0, rise - 0.24, t * (length / 2 + 0.06)),
          at(s * half, -0.24, t * (length / 2 + 0.06)),
          0.16,
          plain,
          true,
        );
      }
      for (let t = -length / 2; t <= length / 2 + 0.1; t += 0.75)
        beam(
          trim,
          at(s * (half - 0.32), -0.02, t),
          at(s * (half + 0.5), (-0.82 * rise) / half, t),
          0.12,
          plain,
          true,
        );
    }
    for (const t of [-1, 1]) {
      const b = t * (length / 2 + 0.04);
      beam(trim, at(-half, 0, b), at(half, 0, b), 0.24, plain, true);
      for (let u = -Math.floor(half); u <= half; u++)
        beam(trim, at(u, 0, b), at(u, Math.max(0.01, rise * (1 - Math.abs(u) / half)), b), 0.13, plain, true);
    }
    beam(iron, at(0, rise + 0.2, -length / 2 - 0.79), at(0, rise + 0.2, length / 2 + 0.79), 0.16);
  }
  gable(0, 0, 3.55, d, 10.8, false);
  gable(-2.65, 2.77, 3.14, 2.7, 4.2, true);
  const top = eaves + 1.05;
  box(trim, -2.65, top, 4.96, 1.55, 1.74, 0.19);
  box(0xffffff, -2.65, top, 5.07, 1.32, 1.54, 0.04, 0, 0, 0, pane);
  for (let j = -1; j <= 1; j++) box(iron, -2.65 + j * 0.47, top, 5.11, 0.065, 1.55, 0.06);
  box(iron, -2.65, top + 0.22, 5.11, 1.44, 0.08, 0.06);
  glow(-2.65, top, 5.18, 3);
  // Stone chimney, copper flashing and twin pots.
  box(0xe6dacf, 3.85, eaves + 1.3, -1, 1.3, 5.65, 1.16, 0, 0, 0, stone);
  box(iron, 3.85, eaves + 4.16, -1, 1.5, 0.22, 1.34);
  for (const x of [3.54, 4.14]) beam(trim, [x, eaves + 4.16, -1], [x, eaves + 4.75, -1], 0.19);
  // Covered verandah.
  const b = base + level;
  for (let i = 0; i < 2; i++) {
    const yy = i ? b : base - 0.1;
    box(trim, 0, yy - 0.09, 5.35, 11.45, 0.2, 1.84);
    for (let j = 0; j < 14; j++)
      box(j % 2 ? oak : 0xac6841, 0, yy + 0.04, 4.55 + j * 0.136, 11.46, 0.085, 0.128);
  }
  for (const x of [-5.5, -1.12, 2.41, 5.5]) {
    box(trim, x, b / 2, 6.1, 0.21, b, 0.21);
    for (const s of [-1, 1])
      if (Math.abs(x + s * 0.67) < 5.7)
        beam(oak, [x, b - 0.85, 6.1], [x + s * 0.68, b - 0.18, 6.1], 0.15, plain, true);
    lamp(x, 1.68, 6.29, 0.24);
  }
  for (let x = -5.56; x <= 5.6; x += 0.215) box(trim, x, b + 0.53, 6.18, 0.069, 0.97, 0.07);
  box(oak, 0, b + 1.05, 6.18, 11.4, 0.112, 0.15);
  for (const x of [-5.55, 5.55]) {
    box(oak, x, b + 1.05, 5.39, 0.15, 0.11, 1.65);
    for (let j = 0; j < 8; j++) box(trim, x, b + 0.54, 4.65 + j * 0.2, 0.08, 0.97, 0.08);
  }
  for (let i = 0; i < 3; i++) box(oak, -2.9, 0.38 - i * 0.135, 6.42 + i * 0.34, 2.84, 0.14, 0.39);
  for (const x of [-4.32, 0, 3.79]) {
    box(oak, x, b + 0.85, 6.4, 1.73, 0.32, 0.34);
    for (let j = 0; j < 70; j++)
      blob(
        j % 3 ? 0x486131 : j % 2 ? 0xff6253 : 0xffcd71,
        x + range(-0.86, 0.86),
        b + range(0.94, 1.22),
        6.45 + range(-0.18, 0.18),
        0.11,
        0.113,
        0.116,
      );
  }
  return [3.85, eaves + 4.8, -1];
}
