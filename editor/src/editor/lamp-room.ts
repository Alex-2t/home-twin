// The "Lights" step's room picked by a click when it has no light to show: no Home Assistant area is linked to it yet, or its
// area has no lights. A click on such a room did nothing, the step stayed on the room before (the owner, 2026-12-12); now the
// room is selected and its panel offers the lights with no room on the plan, the ones in no area first.
import {area, pointIn} from '../core/geometry.ts';
import {zoneParts} from '../core/plan.ts';
import {lampCell} from '../core/fixtures.ts';
import type {LampCell} from '../core/fixtures.ts';
import type {Plan, PlanLight, Point, Room} from '../core/types.ts';

/** A room picked in the step: its id, and z when it is the part of a divided room that has the zone's area. */
export interface PickedRoom {
  room: string;
  z: boolean;
}

/** The room under a click: the smallest one there (a cupboard drawn over a room is the cupboard), shafts left out. */
export function roomUnder(rooms: Room[], p: Point): PickedRoom | null {
  const here = rooms.filter(room => !room.solid && pointIn(p, room.polygon));
  if (!here.length) return null;
  const smallest = here.reduce((best, room) =>
    Math.abs(area(room.polygon)) < Math.abs(area(best.polygon)) ? room : best,
  );
  const parts = zoneParts(smallest);
  const inZone = !!parts && pointIn(p, parts.zone);
  return {room: smallest.id, z: inZone};
}

/** The picked room's cell: the room, or its part when it is divided; null when the room is gone or is a shaft. */
export function pickedCell(rooms: Room[], picked: PickedRoom | null): LampCell | null {
  if (!picked) return null;
  const room = rooms.find(candidate => candidate.id === picked.room);
  if (!room || room.solid) return null;
  const parts = zoneParts(room);
  if (!parts) return {room, poly: room.polygon, ch: null};
  return {room, poly: picked.z ? parts.zone : parts.main, ch: parts.ch};
}

/** The lights a picked room is offered: not on the plan, and of no room here (in no area, or in an area no room is linked to);
 *  the ones in no area first, each group in the order given. */
export function lightsWithNoRoom(plan: Pick<Plan, 'rooms'>, lights: PlanLight[]): PlanLight[] {
  const free = lights.filter(lamp => !lamp.placed && !lamp.with && !lampCell(plan, lamp));
  const noArea = free.filter(lamp => !lamp.area);
  const otherArea = free.filter(lamp => !!lamp.area);
  return [...noArea, ...otherArea];
}
