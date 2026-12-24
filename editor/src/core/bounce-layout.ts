// Where the light that comes back from the walls, the floor and the furniture is worked out (bounce-light.ts), for the home seen
// at eye level: points on an even grid in every room, three high, and which room's points each spot of the plan takes its light
// from. A room's light must not come through a wall into the next one, so each room has a grid of its own; rooms open to each
// other, with no wall between them, are one space with one grid. Numbers only: nothing here draws.
import {boxOf, CELL_M, eachCellInShape} from './floor-grid.ts';
import {pointIn} from './geometry.ts';
import type {Grid} from './floor-grid.ts';
import type {Outline, Vec3} from './types.ts';

/** A room as the grid of points takes it. */
export interface LitRoom {
  polygon: Outline;
  /** The floor where a wall between it and a room open to it was (open-plan.ts floorStrips). */
  strips: Outline[];
  /** Open to the sky: a terrace, a balcony. */
  open: boolean;
}

/** A room, or rooms open to each other: one grid of points. */
export interface BounceSpace {
  /** Indexes into the rooms given. */
  rooms: number[];
  /** The grid's first point on the plan, and how many it has along x and y. */
  x0: number;
  y0: number;
  across: number;
  along: number;
  /** Where its columns begin among all the spaces' columns, side by side. */
  offset: number;
  open: boolean;
}

/** One point of a space's grid that is in one of its rooms. */
export interface BouncePoint {
  space: number;
  column: number;
  row: number;
  layer: number;
  /** Where it is, as three.js has it. */
  at: Vec3;
}

export interface BounceLayout {
  spaces: BounceSpace[];
  points: BouncePoint[];
  /** All the spaces' columns side by side, and the rows of the longest. */
  columns: number;
  rows: number;
  /** The heights of the layers, metres. */
  heights: number[];
  /** Which space each spot of the plan is in, walls to the nearest room's; −1: outside the home. */
  map: Grid & {space: Int16Array};
}

/** How far apart the points of a grid are, metres. */
export const POINT_STEP_METRES = 0.8;
const LAYERS = 3;
// The outer points stand at least this far from the walls of their space, the floor and the ceiling, metres.
const FROM_WALLS_METRES = 0.25;
const FROM_FLOOR_METRES = 0.25;
// Rooms whose outlines touch along at least this much are open to each other, metres. (Walls keep them at least a wall apart.)
const OPEN_BETWEEN_METRES = 0.7;
// A wall's faces belong to the nearest room this far into the wall, metres.
const INTO_WALLS_METRES = 0.5;
const MAP_MARGIN_METRES = 0.6;

const shapesOf = ({polygon, strips}: LitRoom): Outline[] => [polygon, ...strips];

/** The points of a floor; null: no room to light. */
export function bounceLayout(rooms: LitRoom[], height: number): BounceLayout | null {
  const drawn = rooms.map((room, index) => ({room, index})).filter(({room}) => room.polygon.length >= 3);
  if (!drawn.length) return null;
  const [minX, minY, maxX, maxY] = boxOf(drawn.flatMap(({room}) => room.polygon));
  const grid: Grid = {
    x0: minX - MAP_MARGIN_METRES,
    y0: minY - MAP_MARGIN_METRES,
    cols: Math.ceil((maxX - minX + 2 * MAP_MARGIN_METRES) / CELL_M),
    rows: Math.ceil((maxY - minY + 2 * MAP_MARGIN_METRES) / CELL_M),
  };
  const roomOfCell = new Int16Array(grid.cols * grid.rows).fill(-1);
  for (const {room, index} of drawn)
    eachCellInShape(
      grid,
      shapesOf(room).map(shape => [shape]),
      cell => {
        roomOfCell[cell] = index;
      },
    );
  const groups = openTogether(rooms, grid, roomOfCell);
  const spaces: BounceSpace[] = [];
  let columns = 0;
  for (const group of groups) {
    const [x0, y0, x1, y1] = boxOf(group.flatMap(index => rooms[index].polygon));
    const across = pointsAcross(x1 - x0);
    const along = pointsAcross(y1 - y0);
    spaces.push({
      rooms: group,
      x0: (x0 + x1 - (across - 1) * POINT_STEP_METRES) / 2,
      y0: (y0 + y1 - (along - 1) * POINT_STEP_METRES) / 2,
      across,
      along,
      offset: columns,
      open: group.every(index => rooms[index].open),
    });
    columns += across;
  }
  const spread = Math.max(0.2, height - 2 * FROM_FLOOR_METRES);
  const heights = Array.from({length: LAYERS}, (_, i) => FROM_FLOOR_METRES + (spread * i) / (LAYERS - 1));
  return {
    spaces,
    points: spaces.flatMap((space, index) => pointsOf(space, index, rooms, heights)),
    columns,
    rows: Math.max(...spaces.map(space => space.along)),
    heights,
    map: {...grid, space: spaceMap(spaces, grid, roomOfCell)},
  };
}

const pointsAcross = (size: number): number =>
  Math.max(1, Math.floor((size - 2 * FROM_WALLS_METRES) / POINT_STEP_METRES) + 1);

/** The points of a space that are in one of its rooms: the box of an L-shaped one has more. */
function pointsOf(space: BounceSpace, index: number, rooms: LitRoom[], heights: number[]): BouncePoint[] {
  const points: BouncePoint[] = [];
  const shapes = space.rooms.flatMap(room => shapesOf(rooms[room]));
  for (let row = 0; row < space.along; row++)
    for (let column = 0; column < space.across; column++) {
      const x = space.x0 + column * POINT_STEP_METRES;
      const y = space.y0 + row * POINT_STEP_METRES;
      if (!shapes.some(shape => pointIn([x, y], shape))) continue;
      heights.forEach((height, layer) => {
        points.push({space: index, column, row, layer, at: [x, height, -y]});
      });
    }
  if (points.length) return points;
  // a sliver of a room no point of the grid falls into: one in the middle of its first corners
  const [a, b, c] = rooms[space.rooms[0]].polygon;
  const x = (a[0] + b[0] + c[0]) / 3;
  const y = (a[1] + b[1] + c[1]) / 3;
  return heights.map((height, layer) => ({space: index, column: 0, row: 0, layer, at: [x, height, -y]}));
}

/** The rooms in groups: those whose outlines touch, with no wall between them, together. */
function openTogether(rooms: LitRoom[], grid: Grid, roomOfCell: Int16Array): number[][] {
  const touching = new Map<string, number>();
  const count = (cell: number, next: number): void => {
    const here = roomOfCell[cell];
    const there = roomOfCell[next];
    if (here < 0 || there < 0 || here === there) return;
    const key = `${Math.min(here, there)}|${Math.max(here, there)}`;
    touching.set(key, (touching.get(key) ?? 0) + 1);
  };
  for (let row = 0; row < grid.rows; row++)
    for (let col = 0; col < grid.cols; col++) {
      const cell = row * grid.cols + col;
      if (col + 1 < grid.cols) count(cell, cell + 1);
      if (row + 1 < grid.rows) count(cell, cell + grid.cols);
    }
  const leader = rooms.map((_, index) => index);
  const leaderOf = (index: number): number => {
    while (leader[index] !== index) index = leader[index];
    return index;
  };
  for (const [key, cells] of touching) {
    const [one, other] = key.split('|').map(Number);
    // under the open sky there is no light of a room to share
    if (cells * CELL_M < OPEN_BETWEEN_METRES || rooms[one].open !== rooms[other].open) continue;
    leader[leaderOf(other)] = leaderOf(one);
  }
  const groups = new Map<number, number[]>();
  rooms.forEach((room, index) => {
    if (room.polygon.length < 3) return;
    const first = leaderOf(index);
    groups.set(first, [...(groups.get(first) ?? []), index]);
  });
  return [...groups.values()];
}

/** Which space each cell is in: the rooms', and the walls round them to the nearest one. */
function spaceMap(spaces: BounceSpace[], grid: Grid, roomOfCell: Int16Array): Int16Array {
  const spaceOfRoom = new Map(spaces.flatMap((space, index) => space.rooms.map(room => [room, index])));
  const map = roomOfCell.map(room => spaceOfRoom.get(room) ?? -1);
  let edge: number[] = [];
  map.forEach((space, cell) => {
    if (space >= 0) edge.push(cell);
  });
  // outward ring by ring, from every room at once
  for (let reach = 0; reach < INTO_WALLS_METRES; reach += CELL_M) {
    const next: number[] = [];
    for (const cell of edge) {
      const col = cell % grid.cols;
      const row = Math.floor(cell / grid.cols);
      const neighbours = [
        col > 0 ? cell - 1 : -1,
        col + 1 < grid.cols ? cell + 1 : -1,
        row > 0 ? cell - grid.cols : -1,
        row + 1 < grid.rows ? cell + grid.cols : -1,
      ];
      for (const neighbour of neighbours) {
        if (neighbour < 0 || map[neighbour] >= 0) continue;
        map[neighbour] = map[cell];
        next.push(neighbour);
      }
    }
    edge = next;
  }
  return map;
}

/**
 * Which point's light each place of the grids takes, by column, row and layer (row by row, then layer by layer): its own when
 * it is good, else the nearest good one of its space, the same height first. A place outside its rooms, in a wardrobe or in
 * a wall sees nothing of the room. −1: no good point in the whole space.
 */
export function pointSources(layout: BounceLayout, good: (point: number) => boolean): Int32Array {
  const {columns, rows, heights, spaces, points} = layout;
  const sources = new Int32Array(columns * rows * heights.length).fill(-1);
  const goodOf = spaces.map(() => [] as number[]);
  points.forEach((point, index) => {
    if (good(index)) goodOf[point.space].push(index);
  });
  // a layer up or down counts as further off than as much sideways: what is over a table is lit unlike what is under it
  const LAYER_APART = 1.5;
  spaces.forEach((space, index) => {
    for (let layer = 0; layer < heights.length; layer++)
      for (let row = 0; row < rows; row++)
        for (let column = 0; column < space.across; column++) {
          let least = Infinity;
          for (const candidate of goodOf[index]) {
            const point = points[candidate];
            const apart = Math.hypot(
              point.column - column,
              point.row - row,
              (point.layer - layer) * LAYER_APART,
            );
            if (apart >= least) continue;
            least = apart;
            sources[(layer * rows + row) * columns + space.offset + column] = candidate;
          }
        }
  });
  return sources;
}
