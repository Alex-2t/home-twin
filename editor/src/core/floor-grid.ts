// The floor of a home as a grid of 5 cm cells: what a robot vacuum drives on (vacuum-route.ts) and what a person walks on
// (walk-map.ts). Which cells are free is each one's own business; here is what both do with them: marking shapes on the grid, how
// far a cell is from a marked one, the nearest free cell to a point, and the shortest way over free cells.
import {pointIn} from './geometry.ts';
import {axes, footRects, isRound} from './layout.ts';
import {isRun, runGeo} from './runs.ts';
import type {RunGeo} from './runs.ts';
import type {FurnitureItem, MultiPolygon, Outline, Point, Room} from './types.ts';

export const CELL_M = 0.05;

/** The grid: where its first corner is on the plan, metres, and how many cells it has across and up. */
export interface Grid {
  x0: number;
  y0: number;
  cols: number;
  rows: number;
}
/** The cell a point is in, an index into the grid's arrays; -1: off the grid. */
export const cellOf = (grid: Grid, [x, y]: Point): number => {
  const col = Math.floor((x - grid.x0) / CELL_M);
  const row = Math.floor((y - grid.y0) / CELL_M);
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return -1;
  return row * grid.cols + col;
};
export const centreOf = (grid: Grid, cell: number): Point => [
  grid.x0 + ((cell % grid.cols) + 0.5) * CELL_M,
  grid.y0 + (Math.floor(cell / grid.cols) + 0.5) * CELL_M,
];

/** Calls visit for every cell whose centre is within the box [x0, y0]–[x1, y1]. */
export function eachCellIn(
  grid: Grid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  visit: (cell: number, centre: Point) => void,
): void {
  const col0 = Math.max(0, Math.floor((x0 - grid.x0) / CELL_M - 0.5));
  const col1 = Math.min(grid.cols - 1, Math.ceil((x1 - grid.x0) / CELL_M - 0.5));
  const row0 = Math.max(0, Math.floor((y0 - grid.y0) / CELL_M - 0.5));
  const row1 = Math.min(grid.rows - 1, Math.ceil((y1 - grid.y0) / CELL_M - 0.5));
  for (let row = row0; row <= row1; row++)
    for (let col = col0; col <= col1; col++) {
      const cell = row * grid.cols + col;
      visit(cell, centreOf(grid, cell));
    }
}

/** The box round points: [x0, y0, x1, y1]. */
export const boxOf = (points: Outline): [number, number, number, number] => {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** Marks the cells whose centres are inside a multipolygon (each polygon an outline and its holes) with mark(cell). */
export function eachCellInShape(grid: Grid, shape: MultiPolygon, mark: (cell: number) => void): void {
  for (const [outline, ...holes] of shape) {
    if (!outline?.length) continue;
    const [x0, y0, x1, y1] = boxOf(outline);
    eachCellIn(grid, x0, y0, x1, y1, (cell, centre) => {
      if (pointIn(centre, outline) && !holes.some(hole => pointIn(centre, hole))) mark(cell);
    });
  }
}

// A binary min-heap of cells by priority.
class MinHeap {
  private cells: number[] = [];
  private priorities: number[] = [];
  get size(): number {
    return this.cells.length;
  }
  push(cell: number, priority: number): void {
    this.cells.push(cell);
    this.priorities.push(priority);
    let i = this.cells.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.priorities[parent] <= this.priorities[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.cells[0], this.priorities[0]];
    const lastCell = this.cells.pop()!; // pop is only called while size > 0
    const lastPriority = this.priorities.pop()!;
    if (this.cells.length) {
      this.cells[0] = lastCell;
      this.priorities[0] = lastPriority;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < this.cells.length && this.priorities[left] < this.priorities[smallest]) smallest = left;
        if (right < this.cells.length && this.priorities[right] < this.priorities[smallest]) smallest = right;
        if (smallest === i) break;
        this.swap(i, smallest);
        i = smallest;
      }
    }
    return top;
  }
  private swap(i: number, j: number): void {
    [this.cells[i], this.cells[j]] = [this.cells[j], this.cells[i]];
    [this.priorities[i], this.priorities[j]] = [this.priorities[j], this.priorities[i]];
  }
}

/** The squared distance, in cells, from each cell to the nearest blocked one (Felzenszwalb and Huttenlocher's exact transform). */
export function distanceToBlocked(blocked: Uint8Array, cols: number, rows: number): Float64Array {
  const FAR = 1e12;
  const field = new Float64Array(cols * rows);
  for (let i = 0; i < field.length; i++) field[i] = blocked[i] ? 0 : FAR;
  const longest = Math.max(cols, rows);
  const values = new Float64Array(longest);
  const out = new Float64Array(longest);
  const hull = new Int32Array(longest);
  const bounds = new Float64Array(longest + 1);
  const pass = (count: number): void => {
    let k = 0;
    hull[0] = 0;
    bounds[0] = -Infinity;
    bounds[1] = Infinity;
    for (let q = 1; q < count; q++) {
      let s = (values[q] + q * q - (values[hull[k]] + hull[k] * hull[k])) / (2 * q - 2 * hull[k]);
      while (s <= bounds[k]) {
        k--;
        s = (values[q] + q * q - (values[hull[k]] + hull[k] * hull[k])) / (2 * q - 2 * hull[k]);
      }
      k++;
      hull[k] = q;
      bounds[k] = s;
      bounds[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < count; q++) {
      while (bounds[k + 1] < q) k++;
      out[q] = (q - hull[k]) ** 2 + values[hull[k]];
    }
  };
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) values[row] = field[row * cols + col];
    pass(rows);
    for (let row = 0; row < rows; row++) field[row * cols + col] = out[row];
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) values[col] = field[row * cols + col];
    pass(cols);
    for (let col = 0; col < cols; col++) field[row * cols + col] = out[col];
  }
  return field;
}

const NEIGHBOURS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** Every cell reachable from start over open cells, with how far it is (in cells along the way); -1: not reachable. */
export function distancesFrom(grid: Grid, open: Uint8Array, start: number): Float64Array {
  const distance = new Float64Array(grid.cols * grid.rows).fill(-1);
  if (start < 0 || !open[start]) return distance;
  const heap = new MinHeap();
  distance[start] = 0;
  heap.push(start, 0);
  while (heap.size) {
    const [cell, at] = heap.pop();
    if (at > distance[cell]) continue;
    const col = cell % grid.cols;
    const row = Math.floor(cell / grid.cols);
    for (const [dc, dr, cost] of NEIGHBOURS) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue;
      const next = r * grid.cols + c;
      if (!open[next]) continue;
      // a diagonal step does not cut a blocked corner
      if (dc && dr && (!open[row * grid.cols + c] || !open[r * grid.cols + col])) continue;
      const via = at + cost;
      if (distance[next] >= 0 && distance[next] <= via) continue;
      distance[next] = via;
      heap.push(next, via);
    }
  }
  return distance;
}

/** The open cell nearest to a point (within reach metres), or -1. */
export function nearestOpen(grid: Grid, open: Uint8Array, point: Point, reach: number): number {
  let best = -1;
  let bestDistance = Infinity;
  eachCellIn(grid, point[0] - reach, point[1] - reach, point[0] + reach, point[1] + reach, (cell, centre) => {
    if (!open[cell]) return;
    const distance = Math.hypot(centre[0] - point[0], centre[1] - point[1]);
    if (distance <= reach && distance < bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  });
  return best;
}

/** Whether one can go straight from a to b: every point on the way is in a free cell. */
export function clearLine(grid: Grid, free: Uint8Array, a: Point, b: Point): boolean {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(1, Math.ceil(length / (CELL_M / 2)));
  for (let i = 0; i <= steps; i++) {
    const at: Point = [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps];
    const cell = cellOf(grid, at);
    if (cell < 0 || !free[cell]) return false;
  }
  return true;
}

/**
 * The shortest way over free cells from one cell to another (A*), as cells; null: no way. weight: how many times harder than
 * plain floor each cell is to go over, 1 or more; none: all the same.
 */
export function cellPath(
  grid: Grid,
  free: Uint8Array,
  from: number,
  to: number,
  weight?: Float32Array,
): number[] | null {
  if (from < 0 || to < 0 || !free[from] || !free[to]) return null;
  if (from === to) return [from];
  const count = grid.cols * grid.rows;
  const cost = new Float64Array(count).fill(Infinity);
  const cameFrom = new Int32Array(count).fill(-1);
  const toCol = to % grid.cols;
  const toRow = Math.floor(to / grid.cols);
  const guess = (cell: number): number => {
    const dc = Math.abs((cell % grid.cols) - toCol);
    const dr = Math.abs(Math.floor(cell / grid.cols) - toRow);
    return Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr);
  };
  const heap = new MinHeap();
  cost[from] = 0;
  heap.push(from, guess(from));
  while (heap.size) {
    const [cell] = heap.pop();
    if (cell === to) break;
    const col = cell % grid.cols;
    const row = Math.floor(cell / grid.cols);
    for (const [dc, dr, step] of NEIGHBOURS) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue;
      const next = r * grid.cols + c;
      if (!free[next]) continue;
      if (dc && dr && (!free[row * grid.cols + c] || !free[r * grid.cols + col])) continue;
      const via = cost[cell] + step * (weight ? weight[next] : 1);
      if (via >= cost[next]) continue;
      cost[next] = via;
      cameFrom[next] = cell;
      heap.push(next, via + guess(next));
    }
  }
  if (cameFrom[to] < 0) return null;
  const path = [to];
  while (path[path.length - 1] !== from) path.push(cameFrom[path[path.length - 1]]);
  return path.reverse();
}

/** A way's corners pulled tight: as few straight runs as the free cells allow (a grid path turns at every other cell). */
export function pulledTight(grid: Grid, free: Uint8Array, points: Point[]): Point[] {
  const pulled: Point[] = [points[0]];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let furthest = anchor + 1;
    for (let next = points.length - 1; next > anchor + 1; next--)
      if (clearLine(grid, free, points[anchor], points[next])) {
        furthest = next;
        break;
      }
    pulled.push(points[furthest]);
    anchor = furthest;
  }
  return pulled;
}

// ---------- what stands on the floor ----------

/** A shape in the way: its box, and whether a point is inside it. */
export interface Obstacle {
  box: [number, number, number, number];
  inside(point: Point): boolean;
}

export const outlineObstacle = (outline: Outline): Obstacle => ({
  box: boxOf(outline),
  inside: point => pointIn(point, outline),
});

export const circleObstacle = (centre: Point, radius: number): Obstacle => ({
  box: [centre[0] - radius, centre[1] - radius, centre[0] + radius, centre[1] + radius],
  inside: point => Math.hypot(point[0] - centre[0], point[1] - centre[1]) <= radius,
});

/** Where a piece of furniture is on the floor: a run along the walls by its sides, a round thing as round, else its rectangles. */
export function itemObstacles(
  plan: {rooms: Room[]},
  item: FurnitureItem & {geo?: RunGeo | null},
): Obstacle[] {
  if (isRun(item)) {
    const geo = item.geo ?? runGeo(plan, item);
    return (geo?.sides || []).map(side => outlineObstacle(side.quad));
  }
  if (!isRound(item)) return footRects(item).map(outlineObstacle);
  const [across, front] = axes(item);
  const halfW = item.w / 2;
  const halfD = item.d / 2;
  const reach = Math.max(halfW, halfD);
  return [
    {
      box: [item.x - reach, item.y - reach, item.x + reach, item.y + reach],
      inside: ([x, y]) => {
        const dx = x - item.x;
        const dy = y - item.y;
        const u = (dx * across[0] + dy * across[1]) / halfW;
        const v = (dx * front[0] + dy * front[1]) / halfD;
        return u * u + v * v <= 1;
      },
    },
  ];
}

/** Marks the cells whose centres are inside an obstacle. */
export function eachCellOf(grid: Grid, obstacle: Obstacle, mark: (cell: number) => void): void {
  const [x0, y0, x1, y1] = obstacle.box;
  eachCellIn(grid, x0, y0, x1, y1, (cell, centre) => {
    if (obstacle.inside(centre)) mark(cell);
  });
}
