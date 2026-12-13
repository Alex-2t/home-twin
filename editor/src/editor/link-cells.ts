// The "Link rooms" step's cells: what it asks about. A cell is a whole room, or one of its two parts when the room is divided
// (room.zone). The step walks the cells in reading order (top to bottom, left to right) and asks about the first one not
// linked and not left for later; shafts and pieces smaller than 1 m² are left out of that walk. A room clicked is asked about
// even when the walk leaves it out: a cupboard of 0.8 m² clicked was not asked about, the step jumped to the first room the
// walk had left (the owner, 2026-12-12).
import {area} from '../core/geometry.ts';
import {zoneParts} from '../core/plan.ts';
import type {Outline, Room} from '../core/types.ts';

/** Rooms smaller than this, square metres, are left out of the walk: a shaft, a column, a cupboard. */
export const SMALL_ROOM_M2 = 1;

/** A cell of the step: a room, or its zone's part (z), with its outline. */
export interface RoomCell {
  r: Room;
  z: boolean;
  poly: Outline;
}

/** The cell the step is on: a room clicked (and z: its zone's part), or none yet. */
export interface AskedCellRef {
  id: string;
  z?: boolean;
}

/** A room's cells: the whole room, or its two parts when it is divided. */
export function roomCells(room: Room): RoomCell[] {
  const parts = zoneParts(room);
  if (!parts) return [{r: room, z: false, poly: room.polygon}];
  return [
    {r: room, z: false, poly: parts.main},
    {r: room, z: true, poly: parts.zone},
  ];
}

/** The cells the step walks: of every room that is no shaft and not smaller than 1 m². */
export function walkedCells(rooms: Room[]): RoomCell[] {
  const walked = rooms.filter(room => !room.solid && Math.abs(area(room.polygon)) >= SMALL_ROOM_M2);
  return walked.flatMap(roomCells);
}

/** A cell's area (a zone's part has its own). */
export const cellArea = (cell: RoomCell): string | null | undefined =>
  cell.z ? cell.r.zone!.area : cell.r.area;

/** A cell left for later ("This room later"). */
export const cellSkip = (cell: RoomCell): boolean | undefined =>
  cell.z ? cell.r.zone!.noArea : cell.r.noArea;

/** The cells in reading order: top to bottom (by their top edge, to half a metre), then left to right. */
export function inReadingOrder(cells: RoomCell[]): RoomCell[] {
  const key = (cell: RoomCell): [number, number] => {
    const top = Math.max(...cell.poly.map(point => point[1]));
    const left = Math.min(...cell.poly.map(point => point[0]));
    return [-Math.round(top * 2), left];
  };
  return [...cells].sort((a, b) => {
    const keyA = key(a);
    const keyB = key(b);
    return keyA[0] - keyB[0] || keyA[1] - keyB[1];
  });
}

/** The cell the step asks about: the room clicked (any that is no shaft), else the first in the walk not linked nor skipped. */
export function askedCell(rooms: Room[], current: AskedCellRef | null | undefined): RoomCell | null {
  const clicked = current ? rooms.find(room => room.id === current.id && !room.solid) : undefined;
  const clickedCell = clicked ? roomCells(clicked).find(cell => cell.z === !!current!.z) : undefined;
  if (clickedCell) return clickedCell;
  const waiting = inReadingOrder(walkedCells(rooms)).find(cell => !cellArea(cell) && !cellSkip(cell));
  return waiting || null;
}
