// Plot sizes are derived from the outline. Keep the same plan format for rectangular and free-form plots.
import {area, dist2} from './geometry.ts';
import type {Point, Yard} from './types.ts';
import {alongSide, sideLength} from './yard.ts';

export interface PlotBox {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function bounds(points: Point[]): PlotBox {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  return {left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys)};
}

export function rectangular(ring: Point[]): boolean {
  return (
    ring.length === 4 &&
    ring.every(([x, y], index) => {
      const next = ring[(index + 1) % 4];
      return x === next[0] || y === next[1];
    })
  );
}

/** Typed sizes grow around the same centre. A dragged corner leaves the opposite corner in place. */
export function sizedBox(box: PlotBox, width: number, length: number): PlotBox {
  const x = (box.left + box.right) / 2;
  const y = (box.bottom + box.top) / 2;
  return {left: x - width / 2, right: x + width / 2, bottom: y - length / 2, top: y + length / 2};
}
export function draggedBox(box: PlotBox, corner: Point, point: Point): PlotBox {
  const next = {...box};
  if (corner[0] === box.left) next.left = point[0];
  else next.right = point[0];
  if (corner[1] === box.bottom) next.bottom = point[1];
  else next.top = point[1];
  return next;
}

// Stretch the spaces between a rectangular plot's fences and the house. This keeps paths
// touching the doorstep and gates aligned with drives. Never stretch a tree or a gate leaf.
function axis(
  from: number,
  to: number,
  start: number,
  end: number,
  low?: number,
  high?: number,
): (v: number) => number {
  return v => {
    if (from === start && to === end) return v;
    if (v === from) return start;
    if (v === to) return end;
    if (low !== undefined && high !== undefined && from < low && high < to) {
      if (v < low) return low - ((low - v) * (low - start)) / (low - from);
      if (v > high) return high + ((v - high) * (end - high)) / (to - high);
      return v;
    }
    return start + ((v - from) * (end - start)) / (to - from);
  };
}

export function resizeYard(yard: Yard, next: PlotBox, house?: PlotBox): Yard | null {
  const old = bounds(yard.boundary);
  if (next.left >= next.right || next.bottom >= next.top) return null;
  const fixed = rectangular(yard.boundary) ? house : undefined;
  if (
    fixed &&
    (next.left > fixed.left || next.right < fixed.right || next.bottom > fixed.bottom || next.top < fixed.top)
  )
    return null;
  const x = axis(old.left, old.right, next.left, next.right, fixed?.left, fixed?.right);
  const y = axis(old.bottom, old.top, next.bottom, next.top, fixed?.bottom, fixed?.top);
  const move = (p: Point): Point => [x(p[0]), y(p[1])];
  const boundary = yard.boundary.map(move);
  const result = {...yard, boundary};
  result.beds = yard.beds.map(bed => ({...bed, polygon: bed.polygon.map(move)}));
  result.plants = yard.plants.map(plant => ({...plant, point: move(plant.point)}));
  result.gates = yard.gates.map(gate => {
    const {edge, at} = gate;
    if (!fixed) return {...gate, at: (at * sideLength(result, edge)) / sideLength(yard, edge)};
    const [gx, gy] = move(alongSide(yard, edge, at));
    const [ax, ay] = boundary[edge];
    return {...gate, at: Math.hypot(gx - ax, gy - ay)};
  });
  return result;
}

// For a four-sided plot drawn by hand, keep the start corner and direction as close as
// possible to the original so that the gates and fence finishes stay on the right sides.
export function straightenYard(yard: Yard): Yard {
  if (yard.boundary.length !== 4) return yard;
  const {left, right, top, bottom} = bounds(yard.boundary);
  const rectangle: Point[] = [
    [left, bottom],
    [right, bottom],
    [right, top],
    [left, top],
  ];
  if (area(yard.boundary) < 0) rectangle.reverse();
  const cost = (ring: Point[]): number => ring.reduce((sum, p, i) => sum + dist2(p, yard.boundary[i]), 0);
  const boundary = rectangle
    .map((_, i) => [...rectangle.slice(i), ...rectangle.slice(0, i)])
    .sort((a, b) => cost(a) - cost(b))[0];
  const result = {...yard, boundary};
  result.gates = yard.gates.map(gate => ({
    ...gate,
    at: (gate.at * sideLength(result, gate.edge)) / sideLength(yard, gate.edge),
  }));
  return result;
}
