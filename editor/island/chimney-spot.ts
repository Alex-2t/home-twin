// Where the chimney of the island's house stands: on real roofing, clear of the solar panels.
import * as THREE from 'three';
import type {LaidBlock} from '../src/core/solar-panels.ts';

/** From the chimney's middle to the nearest solar panel, metres. */
const PANEL_CLEARANCE = 0.55;
/** Where a triangle is tried when no triangle's middle is clear of the panels: shares of its corners. */
const SHARES = [0.15, 0.3, 0.45, 0.6, 0.7];
const MOST_OF_TWO = 0.86;

type Panels = Pick<LaidBlock, 'panels'>;

/** Whether a point of the roof, in the 3D's axes, is clear of the solar panels. */
function isClear({x, z}: THREE.Vector3, blocks: Panels[]): boolean {
  return !blocks.some(({panels}) =>
    panels.some(({middle, along, up, width, length}) => {
      const dx = x - middle[0];
      const dy = -z - middle[1];
      const across = Math.abs(dx * along[0] + dy * along[1]);
      const higher = Math.abs(dx * up[0] + dy * up[1]) / (up[0] ** 2 + up[1] ** 2);
      return across < width / 2 + PANEL_CLEARANCE && higher < length / 2 + PANEL_CLEARANCE;
    }),
  );
}

/**
 * A point inside a real triangle of the roofing, high and with roof round it: the centre of a bounding box may be over the
 * courtyard or a notch of an L-shaped house. Null: the panels leave no room for a chimney.
 */
export function chimneySpot(roofing: THREE.BufferGeometry, blocks: Panels[]): THREE.Vector3 | null {
  const {index} = roofing;
  const position = roofing.attributes.position as THREE.BufferAttribute;
  const triangle = new THREE.Triangle();
  const spot = new THREE.Vector3();
  const found = new THREE.Vector3();
  let best = -Infinity;
  const corner = (order: number): number => (index ? index.getX(order) : order);
  const tryAt = (a: number, b: number, c: number): void => {
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      triangle.setFromAttributeAndIndices(position, corner(i), corner(i + 1), corner(i + 2));
      const area = triangle.getArea();
      if (area <= 1) continue;
      spot.set(0, 0, 0);
      spot.addScaledVector(triangle.a, a).addScaledVector(triangle.b, b).addScaledVector(triangle.c, c);
      const score = spot.y + Math.log(area) * 0.32;
      if (score <= best || !isClear(spot, blocks)) continue;
      found.copy(spot);
      best = score;
    }
  };
  tryAt(1 / 3, 1 / 3, 1 / 3);
  // every middle is under panels: any other place of the roof that is not
  if (best === -Infinity)
    for (const a of SHARES) for (const b of SHARES) if (a + b <= MOST_OF_TWO) tryAt(a, b, 1 - a - b);
  return best === -Infinity ? null : found;
}
