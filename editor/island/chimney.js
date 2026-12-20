import * as T from 'three';
import {halo} from './kit.js';

// Pick a point inside a real roof triangle. The centre of a bounding box may be
// over the courtyard or a notch of an L-shaped house.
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
  const anchor = new T.Vector3();
  let found = false;
  return (roof, sky, seconds) => {
    stack.visible = false;
    if (!roof?.visible || sky.season !== 0) return;
    if (current !== roof) {
      current = roof;
      const panel = roof.children.find(c => c.name === 'roofing');
      if (!panel) return void (found = false);
      const {
        index,
        attributes: {position},
      } = panel.geometry;
      const triangle = new T.Triangle();
      let best = -Infinity;
      found = false;
      for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        const vertex = k => (index ? index.getX(i + k) : i + k);
        triangle.a.fromBufferAttribute(position, vertex(0));
        triangle.b.fromBufferAttribute(position, vertex(1));
        triangle.c.fromBufferAttribute(position, vertex(2));
        const centre = triangle.getMidpoint(new T.Vector3());
        const area = triangle.getArea();
        const score = centre.y + Math.log(area) * 0.32;
        if (area > 1 && score > best) {
          anchor.copy(centre);
          best = score;
          found = true;
        }
      }
      panel.localToWorld(anchor);
    }
    if (!found) return;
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
