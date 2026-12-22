import * as THREE from 'three';

export const RAIL_RADIUS = 0.016;
export const RAIL_INSET = 0.023;

// Leave a wider gap for sliding a folded towel between each group of bars.
export function ladderBars(height: number): number[] {
  const groups = Math.max(2, Math.round(height / 0.27));
  const span = (height - 0.1) / (groups * 3 - 1 + (groups - 1) * 0.8);
  return Array.from({length: groups * 3}, (_, i) => 0.05 + span * (i + Math.floor(i / 3) * 0.8));
}

interface Station {
  x: number;
  y: number;
  nx: number;
  ny: number;
  distance: number;
}

// Both the metal pipe and the inlay follow the same centreline, starting at the bottom.
// Only the bends need subdivisions. Distance along the pipe keeps the scale uniform there.
function railPath(w: number, h: number, snake: boolean, steps: number): Station[] {
  if (!snake) {
    const x = w / 2 - RAIL_INSET;
    return [
      {x, y: 0, nx: -1, ny: 0, distance: 0},
      {x, y: h, nx: -1, ny: 0, distance: h},
    ];
  }
  const rows = Math.max(3, Math.round(h / 0.15));
  const radius = (h - 2 * RAIL_INSET) / (2 * (rows - 1));
  const end = w / 2 - RAIL_INSET - radius;
  const path: Station[] = [{x: -end, y: RAIL_INSET, nx: 0, ny: 1, distance: 0}];
  let distance = 0;
  for (let i = 0; i < rows; i++) {
    const side = i % 2 ? -1 : 1;
    const y = RAIL_INSET + 2 * radius * i;
    distance += 2 * end;
    path.push({x: side * end, y, nx: 0, ny: side, distance});
    if (i === rows - 1) break;
    for (let step = 1; step <= steps; step++) {
      const angle = (Math.PI * step) / steps;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      path.push({
        x: side * (end + radius * sin),
        y: y + radius * (1 - cos),
        nx: -sin,
        ny: side * cos,
        distance: distance + angle * radius,
      });
    }
    distance += Math.PI * radius;
  }
  return path;
}

// Sweep a circular section for the body, or just its front arc for the flush light guide.
// A fixed forward axis prevents the stripe twisting round the back at a U-turn.
export function railSurface(
  w: number,
  h: number,
  d: number,
  snake: boolean,
  part: 'pipe' | 'guide' | 'overview',
): {
  geometry: THREE.PlaneGeometry;
  length: number;
  start: Station;
  end: Station;
} {
  const overview = part === 'overview';
  const guide = part === 'guide';
  const path = railPath(w, h, snake, overview ? 3 : 18);
  const end = path[path.length - 1];
  const sides = guide ? 4 : overview ? 3 : 16;
  // At room scale the triangular cross section needs a little extra width to stay legible.
  const radius = overview ? 0.021 : RAIL_RADIUS + (guide ? 0.00055 : 0);
  const geometry = new THREE.PlaneGeometry(1, 1, path.length - 1, sides);
  const {position, normal, uv} = geometry.attributes;
  const z = d / 2 - RAIL_INSET;
  for (let row = 0; row <= sides; row++) {
    const angle = (1 - (2 * row) / sides) * (guide ? 0.85 : Math.PI);
    const across = Math.sin(angle);
    const front = Math.cos(angle);
    for (let col = 0; col < path.length; col++) {
      const i = row * path.length + col;
      const point = path[col];
      const nx = point.nx * across;
      const ny = point.ny * across;
      position.setXYZ(i, point.x + radius * nx, point.y + radius * ny, z + radius * front);
      normal.setXYZ(i, nx, ny, front);
      uv.setX(i, point.distance / end.distance);
    }
  }
  return {geometry, length: end.distance, start: path[0], end};
}
