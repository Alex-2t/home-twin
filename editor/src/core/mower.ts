import {pointIn, segDist} from './geometry.ts';
import {floorKind} from './surfaces.ts';
import type {FurnitureItem, Plan, Point} from './types.ts';

// A short illustrative pass, only over lawn. At each sample reserve the full
// turning circle plus half a step, so even a corner between samples stays clear.
export function mowerPass(plan: Pick<Plan, 'rooms' | 'furniture'>, mower: FurnitureItem): number {
  const lawn = plan.rooms.find(room => !room.solid && pointIn([mower.x, mower.y], room.polygon));
  if (!lawn || floorKind(lawn) !== 'grass' || mower.z) return 0;
  const step = 0.1;
  const radius = Math.hypot(mower.w, mower.d) / 2 + step;
  const angle = ((mower.rot || 0) * Math.PI) / 180;
  const ring = lawn.polygon;
  let distance = 0;
  for (let i = 0; i <= 30; i++) {
    const p: Point = [mower.x + i * step * Math.sin(angle), mower.y - i * step * Math.cos(angle)];
    if (ring.some((a, j) => segDist(p, a, ring[(j + 1) % ring.length])[0] < radius)) break;
    if (
      plan.furniture.some(
        f => f !== mower && Math.hypot(f.x - p[0], f.y - p[1]) < radius + Math.hypot(f.w, f.d) / 2,
      )
    )
      break;
    distance = i * step;
  }
  return distance >= mower.d ? distance : 0;
}
