import * as T from 'three';
import {waterfall} from './water.js';
import {range, root, halo, blob, stone, tau} from './kit.js';
export function motion([x, z], chimney, moving = root) {
  const [cx, cy, cz] = chimney ?? [];
  const bank = [];
  for (let i = 0; i < 64; i++) {
    const a = (tau * i) / 64;
    if (Math.abs(a - 1.57) < 0.65) continue;
    const s = range(0.15, 0.57);
    const dx = 2 * Math.cos(a);
    const dz = 2.45 * Math.sin(a);
    bank.push([dx, dz, s]);
    blob(0xc9b7a5, x + dx, 0.27, z - 1.64 + dz, s, s * 0.78, s, stone);
  }
  const flow = waterfall(moving, x, z, bank);
  const smoke = [];
  for (let j = 0; j < (chimney ? 21 : 0); j++) {
    const o = new T.Sprite(
      new T.SpriteMaterial({map: halo, transparent: true, depthWrite: false, color: 0xffeee4}),
    );
    moving.add(o);
    smoke.push(o);
  }
  return (t, limit, daylight, darkness) => {
    flow(t, limit, daylight, darkness);
    smoke.forEach((o, i) => {
      const f = (i / 21 + t * 0.135) % 1;
      o.position.set(cx + f * f * 4 + 0.27 * Math.sin(t + i), cy + 4 * f, cz + 0.28 * Math.sin(2 * i + t));
      o.scale.setScalar(0.72 + f * 3.7);
      o.material.opacity = (1 - f) * 0.33;
    });
  };
}
