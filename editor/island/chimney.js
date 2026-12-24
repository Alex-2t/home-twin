import * as T from 'three';
import {chimneySpot} from './chimney-spot.ts';
import {halo} from './kit.js';

export function chimney(effects) {
  const stack = new T.Group();
  const shroud = new T.Mesh(
    new T.BoxGeometry(0.48, 1.7, 0.51),
    new T.MeshStandardMaterial({color: 0x914c39}),
  );
  const cap = new T.Mesh(new T.BoxGeometry(0.59, 0.14, 0.62), new T.MeshStandardMaterial({color: 0x423438}));
  cap.position.y = 0.88;
  stack.add(shroud, cap);
  const puffs = Array.from({length: 9}, () => {
    const cloud = new T.Sprite(
      new T.SpriteMaterial({map: halo, transparent: true, depthWrite: false, color: 0xd7d8e0}),
    );
    stack.add(cloud);
    return cloud;
  });
  effects.add(stack);
  let current;
  let currentSolar;
  let anchor = null;
  return (roof, sky, seconds) => {
    stack.visible = false;
    if (!roof?.visible || sky.season !== 0) return;
    const solar = roof.children.find(c => c.name === 'solar');
    if (current !== roof || currentSolar !== solar) {
      current = roof;
      currentSolar = solar;
      const panel = roof.children.find(c => c.name === 'roofing');
      const blocks = solar?.children.flatMap(group => group.userData.blocks ?? []) ?? [];
      anchor = panel ? chimneySpot(panel.geometry, blocks) : null;
      if (anchor) panel.localToWorld(anchor);
    }
    if (!anchor) return;
    stack.visible = true;
    stack.position.copy(anchor);
    stack.position.y += 0.29;
    puffs.forEach((puff, i) => {
      const age = (seconds * 0.24 + i / puffs.length) % 1;
      puff.position.set(age * age * 1.55 + 0.12 * Math.sin(7 * age), 0.94 + age * 2.6, 0);
      puff.scale.setScalar(0.46 + age * 1.6);
      puff.material.opacity = 0.47 * (1 - age);
    });
  };
}
