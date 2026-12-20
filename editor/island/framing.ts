import {Box3, Vector3} from 'three';
import type {Plan} from '../src/core/types.ts';

// The visible model's bounds include eaves, labels and only the floors being
// shown. Anchor the terrain to the entire plan so a cutaway never resizes it.
export function islandFootprint(plan: Plan, visible: Box3, apart: boolean): Box3 {
  if (apart) return visible;
  const footprint = new Box3();
  const point = new Vector3();
  for (const floor of [plan, ...(plan.storeys ?? [])]) {
    for (const room of floor.rooms) {
      for (const [x, y] of room.polygon) footprint.expandByPoint(point.set(x, 0, -y));
    }
  }
  if (footprint.isEmpty()) return visible;
  return footprint.expandByScalar(0.35);
}
