// Where a staircase goes on the plan (D-145): a new one put by the "Staircase" tool, and one dragged by hand.
//
// A staircase runs along a wall, its side against it, most often into a corner; any other furniture stands with its back to a
// wall (layout.ts snapToWall), which turned a dragged staircase across the hall at every wall it came near, and the tool put a
// new one in the middle of the largest room, over a door (the walks of 12.12). Here a dragged staircase keeps its turn and only
// slides flush against the walls it comes near (two of them in a corner), and a new one is tried along every wall of the hall,
// then of the other rooms, until a place is found where it blocks no door and stands in nothing.

import {WALL, area} from './geometry.ts';
import {byId} from './catalog.ts';
import {FLAT_THING, axes, footRects, furnitureConflicts, isRound, overlap} from './layout.ts';
import {roomWalls} from './plan.ts';
import {openingRooms} from './devices.ts';
import {roomKind} from './overview.ts';
import type {FurnitureItem, Plan, Room, RoomEdge, Segment} from './types.ts';

/**
 * A dragged staircase's place, or any item turned by hand (furniture.ts): where it stands, its turn as it was, and the walls
 * it stands flush against (the guides).
 */
export interface TurnKeptSnap {
  x: number;
  y: number;
  walls: Segment[];
}

// How square to a wall a staircase's side must be to lie flush against it (the cosine of about 2.5°).
const SQUARE = 0.999;
// A hair off the wall's face, as furniture stands (layout.ts snapToWall).
const GAP = 0.003;

/** How far the staircase reaches from its middle towards a wall with this inward normal. */
function reachTowards(item: FurnitureItem, normal: [number, number]): number {
  if (isRound(item)) return Math.max(item.w, item.d) / 2;
  const [across, front] = axes(item);
  const acrossShare = Math.abs(across[0] * normal[0] + across[1] * normal[1]);
  const frontShare = Math.abs(front[0] * normal[0] + front[1] * normal[1]);
  return (acrossShare * item.w) / 2 + (frontShare * item.d) / 2;
}

/** Whether one of the staircase's sides is square to the wall (it can lie flush against it); a round one touches any wall. */
function squareTo(item: FurnitureItem, wall: RoomEdge): boolean {
  if (isRound(item)) return true;
  const [across, front] = axes(item);
  const acrossShare = Math.abs(across[0] * wall.n[0] + across[1] * wall.n[1]);
  const frontShare = Math.abs(front[0] * wall.n[0] + front[1] * wall.n[1]);
  return acrossShare > SQUARE || frontShare > SQUARE;
}

/**
 * A staircase (or an item turned by hand) dragged to `point`: its turn stays; within `snap` metres of a wall square to it, or
 * into that wall (its middle still in the room), it slides flush against that wall, and then against a second wall across the
 * first one (a corner).
 */
export function snapKeepingTurn(
  plan: Pick<Plan, 'rooms'>,
  item: FurnitureItem,
  point: [number, number],
  snap: number,
): TurnKeptSnap {
  let x = point[0];
  let y = point[1];
  const walls: Segment[] = [];
  let firstNormal: [number, number] | null = null;
  for (let round = 0; round < 2; round++) {
    let best = null as {wall: RoomEdge; shift: number} | null;
    for (const wall of roomWalls(plan)) {
      if (!squareTo(item, wall)) continue;
      // the second wall is across the first one, not along it
      if (firstNormal && Math.abs(firstNormal[0] * wall.n[0] + firstNormal[1] * wall.n[1]) > 0.5) continue;
      const along = (x - wall.a[0]) * wall.u[0] + (y - wall.a[1]) * wall.u[1];
      if (along < 0 || along > wall.l) continue;
      const off = (x - wall.a[0]) * wall.n[0] + (y - wall.a[1]) * wall.n[1];
      const flush = WALL.inner + reachTowards(item, wall.n) + GAP;
      const shift = flush - off;
      // only from inside the room: pulled up to `snap` short of the wall, pushed back out of it however deep it went in
      if (off < 0 || shift < -snap) continue;
      if (!best || Math.abs(shift) < Math.abs(best.shift)) best = {wall, shift};
    }
    if (!best) break;
    x += best.wall.n[0] * best.shift;
    y += best.wall.n[1] * best.shift;
    walls.push([best.wall.a, best.wall.b]);
    firstNormal = best.wall.n as [number, number];
  }
  return {x: +x.toFixed(4), y: +y.toFixed(4), walls};
}

/** Whether a new staircase would stand over a thing already there, though it fits under the steps: its place is chosen by us. */
function standsOverThings(plan: Plan, stairs: FurnitureItem): boolean {
  const outlines = footRects(stairs, 0.01);
  return plan.furniture.some(
    thing =>
      !byId(thing.model)?.soft &&
      thing.h > FLAT_THING &&
      footRects(thing, 0.01).some(rect => outlines.some(shape => overlap(rect, shape))),
  );
}

// How far apart the places along a wall a new staircase is tried at, metres.
const STEP = 0.1;

/**
 * A place for a new staircase: along a wall of one of `rooms` (in their order: the hall first), its side against the wall,
 * nearest a corner, where it blocks no door and stands in nothing else (layout.ts furnitureConflicts). The longest walls are
 * tried first in each room. Null: no such place, the caller puts it somewhere to be dragged.
 */
export function placeNewStairs(
  plan: Plan,
  item: FurnitureItem,
  rooms: readonly Room[],
): {x: number; y: number; rot: number} | null {
  const walls = [...roomWalls(plan)];
  for (const room of rooms) {
    const roomWallsLongestFirst = walls.filter(wall => wall.room === room).sort((a, b) => b.l - a.l);
    // declared wide: TypeScript would narrow a null start to null for good across the loops
    let best = null as {x: number; y: number; rot: number; fromCorner: number} | null;
    for (const wall of roomWallsLongestFirst) {
      const lowest = WALL.inner + item.d / 2 + GAP;
      const highest = wall.l - WALL.inner - item.d / 2 - GAP;
      if (highest < lowest) continue;
      // its side against the wall: its width across the wall, running either way along it
      const wallTurn = (Math.atan2(wall.n[1], wall.n[0]) * 180) / Math.PI;
      for (const turn of [wallTurn, wallTurn + 180]) {
        const rot = Math.round(((turn % 360) + 360) % 360);
        const out = WALL.inner + item.w / 2 + GAP;
        for (let along = lowest; along <= highest + 1e-9; along += STEP) {
          const fromCorner = Math.min(along - lowest, highest - along);
          if (best && fromCorner >= best.fromCorner) continue;
          const x = +(wall.a[0] + wall.u[0] * along + wall.n[0] * out).toFixed(4);
          const y = +(wall.a[1] + wall.u[1] * along + wall.n[1] * out).toFixed(4);
          const tried: FurnitureItem = {...item, x, y, rot};
          const conflicts = furnitureConflicts({...plan, furniture: [...plan.furniture, tried]});
          if (conflicts.has(tried.id) || standsOverThings(plan, tried)) continue;
          best = {x, y, rot, fromCorner};
        }
      }
      // the longest wall with a place wins in its room; a shorter one only when the longer had none
      if (best) break;
    }
    if (best) return {x: best.x, y: best.y, rot: best.rot};
  }
  return null;
}

/**
 * The rooms a new staircase is looked for a place in, in order: the halls and landings, the largest first; then the others,
 * the one with the most doors first, the largest among equals. On the windows step the rooms have no names yet, and the
 * largest room was the kitchen or the living room (the walks of 12.12, evening: the staircase across the kitchen's window);
 * the room most doors open from is most often the hall.
 */
export function roomsForStairs(plan: Plan): Room[] {
  const rooms = plan.rooms.filter(room => !room.solid);
  const doors = new Map<Room, number>();
  for (const opening of plan.openings) {
    if (opening.kind !== 'door') continue;
    for (const room of openingRooms(plan, opening)) doors.set(room, (doors.get(room) ?? 0) + 1);
  }
  const size = (room: Room): number => Math.abs(area(room.polygon));
  const halls = rooms.filter(room => roomKind(room.name) === 'hall').sort((a, b) => size(b) - size(a));
  const others = rooms
    .filter(room => roomKind(room.name) !== 'hall')
    .sort((a, b) => (doors.get(b) ?? 0) - (doors.get(a) ?? 0) || size(b) - size(a));
  return [...halls, ...others];
}
