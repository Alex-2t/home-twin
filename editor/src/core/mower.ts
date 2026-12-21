import {pointIn, segDist} from './geometry.ts';
import {floorKind} from './surfaces.ts';
import type {FurnitureItem, Plan, Point} from './types.ts';

const PASS_STEP_METRES = 0.1;
const PASS_STEPS = 30;
// A clearance shrinking by less than this is not "getting closer": driving along an edge.
const CLOSER_METRES = 1e-6;

// A short illustrative pass, only over lawn. At each sample reserve the full
// turning circle plus half a step, so even a corner between samples stays clear.
// Only what the mower drives towards stops it: a mower parked by the lawn's edge
// or by a bench, facing into the lawn, already sits within that circle at the start.
export function mowerPass(plan: Pick<Plan, 'rooms' | 'furniture'>, mower: FurnitureItem): number {
  const lawn = plan.rooms.find(room => !room.solid && pointIn([mower.x, mower.y], room.polygon));
  if (!lawn || floorKind(lawn) !== 'grass' || mower.z) return 0;
  const radius = Math.hypot(mower.w, mower.d) / 2 + PASS_STEP_METRES;
  const angle = ((mower.rot || 0) * Math.PI) / 180;
  const ring = lawn.polygon;
  const others = plan.furniture.filter(item => item !== mower);
  const clearances = (p: Point): number[] => [
    ...ring.map((corner, j) => segDist(p, corner, ring[(j + 1) % ring.length])[0]),
    ...others.map(item => Math.hypot(item.x - p[0], item.y - p[1]) - Math.hypot(item.w, item.d) / 2),
  ];
  const atStart = clearances([mower.x, mower.y]);
  let distance = 0;
  for (let i = 0; i <= PASS_STEPS; i++) {
    const p: Point = [
      mower.x + i * PASS_STEP_METRES * Math.sin(angle),
      mower.y - i * PASS_STEP_METRES * Math.cos(angle),
    ];
    const blocked = clearances(p).some(
      (clearance, k) => clearance < radius && clearance < atStart[k] - CLOSER_METRES,
    );
    if (blocked) break;
    distance = i * PASS_STEP_METRES;
  }
  return distance >= mower.d ? distance : 0;
}
