// The little man among the view's buttons: a tap on him steps inside the home, and dragged onto the 3D he is put down where one
// wants to stand (look.ts). The drag is the page's own pointer events, not the browser's drag and drop: that one has no
// touch, and its picture cannot stand with its feet on the floor.

import {area} from '../core/geometry.ts';
import {roomKind} from '../core/overview.ts';
import {shownStorey, storeyRooms, storeysOf} from '../core/storeys.ts';
import type {Plan, Room} from '../core/types.ts';

/** A pointer event as the drag reads it. */
export interface ManPointer {
  pointerId: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  /** 0: the main button, a finger, a pen. */
  button: number;
}

/** What the panel does as he is dragged. */
export interface ManHome {
  /** His feet are over this spot of the page: shows where he would stand. */
  over(x: number, y: number): void;
  /** Put down here. */
  drop(x: number, y: number): void;
  /** He is on his way nowhere (put down, given up, or back at his button): what `over` showed goes. */
  end(): void;
}

export interface LittleMan {
  /** A pointer went down on his button. */
  down(pointer: ManPointer): void;
  /** → true: he is being dragged. */
  move(pointer: ManPointer): boolean;
  up(pointer: ManPointer): void;
  /** Given up: Esc, or the browser took the pointer. */
  cancel(): void;
  /** Whether a click now is only the end of a drag, not a tap on his button. */
  justDragged(): boolean;
}

// A press moved less than this is a tap on the button.
const DRAG_FROM_PX = 6;
// Brought back this near to where he was taken from, he is given up.
const BACK_PX = 26;
// A finger covers what is under it: his feet are this much over it.
const OVER_FINGER_PX = 46;
// The click of a drag let go over the button comes right after it.
const CLICK_AFTER_MS = 400;

export function littleMan(home: ManHome, now = (): number => performance.now()): LittleMan {
  let press: {pointerId: number; x: number; y: number; dragged: boolean} | null = null;
  let draggedAt = -Infinity;
  const feet = ({pointerType, clientX, clientY}: ManPointer): [number, number] => [
    clientX,
    pointerType === 'touch' ? clientY - OVER_FINGER_PX : clientY,
  ];
  const isBack = ({clientX, clientY}: ManPointer): boolean =>
    !!press && Math.hypot(clientX - press.x, clientY - press.y) < BACK_PX;
  function finish(): void {
    if (press?.dragged) {
      draggedAt = now();
      home.end();
    }
    press = null;
  }
  return {
    down({pointerId, button, clientX, clientY}) {
      if (press || button !== 0) return;
      press = {pointerId, x: clientX, y: clientY, dragged: false};
    },
    move(pointer) {
      if (press?.pointerId !== pointer.pointerId) return false;
      if (Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y) >= DRAG_FROM_PX)
        press.dragged = true;
      if (press.dragged && isBack(pointer)) home.end();
      else if (press.dragged) home.over(...feet(pointer));
      return press.dragged;
    },
    up(pointer) {
      if (press?.pointerId !== pointer.pointerId) return;
      const putDown = press.dragged && !isBack(pointer);
      finish();
      if (putDown) home.drop(...feet(pointer));
    },
    cancel: finish,
    justDragged: () => now() - draggedAt < CLICK_AFTER_MS,
  };
}

// ---------- where a tap on him leads ----------

/** A floor's rooms as he tries them when no room is open: the living room, the largest first, then the others by size. */
export function roomsToStepInto(rooms: Room[]): Room[] {
  const worth = (room: Room): number =>
    Math.abs(area(room.polygon)) + (roomKind(room.name) === 'living' ? LIVING_ROOM_FIRST : 0);
  return rooms
    .filter(room => !room.solid && room.polygon.length >= 3)
    .sort((one, other) => worth(other) - worth(one));
}
// more than any room's square metres
const LIVING_ROOM_FIRST = 10_000;

/** The floor he steps onto from the whole home, or from outside: the ground floor, else the lowest one with rooms. */
export function floorToStepOnto(plan: Plan): string {
  const withRooms = storeysOf(plan)
    .filter(floor => roomsToStepInto(storeyRooms(plan, floor.id)).length > 0)
    .sort((one, other) => one.level - other.level);
  const floor = withRooms.find(({level}) => level >= 0) ?? withRooms[0];
  return floor?.id ?? shownStorey(plan).id;
}
