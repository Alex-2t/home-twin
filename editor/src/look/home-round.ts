// A round of the home before the night, or before one goes out (look.ts): at eye level through the rooms where a light is still
// on, or a window or a door is open, each switched off on the spot. Which rooms, and in what order. One starts it by its button,
// and may stop it, or walk off by oneself, at any time.
import {centroid} from '../core/geometry.ts';
import type {Point, RoomKind} from '../core/types.ts';

/** A room as the round sees it (look.ts model): its lamps, and the windows and doors with a sensor. */
export interface RoundRoom {
  id: string;
  /** Its floor; null: the home has one. */
  floor: string | null;
  kind: RoomKind;
  poly: Point[];
  lamps: Array<{id: string; on: boolean; status: string}>;
  dev: {contacts: Array<{entity: string; name: string; open: boolean}>};
}

/** What of a room is not as it is left for the night. */
export interface LeftInRoom {
  /** The lamps that are on. */
  lamps: string[];
  /** The windows and doors that are open: their sensors. */
  open: string[];
}

export function leftIn(room: Pick<RoundRoom, 'lamps' | 'dev'>): LeftInRoom {
  const lit = room.lamps.filter(({on, status}) => on && status !== 'unavailable');
  const open = room.dev.contacts.filter(contact => contact.open);
  return {lamps: lit.map(({id}) => id), open: open.map(({entity}) => entity)};
}

/** Whether there is something to see to in a room. */
export function worthALook(room: Pick<RoundRoom, 'lamps' | 'dev'>): boolean {
  const {lamps, open} = leftIn(room);
  return lamps.length > 0 || open.length > 0;
}

// the round ends where the night is spent
const LAST_KINDS: readonly RoomKind[] = ['kids', 'bed'];

/**
 * The rooms to walk to, in order: floor by floor, the one shown first and then the others as given; on a floor the nearest
 * room next, beginning in the living room, and the bedrooms last.
 */
export function roundOrder(rooms: RoundRoom[], shownFloor: string | null, floors: string[] = []): string[] {
  const toSee = rooms.filter(worthALook);
  const others = floors.filter(floor => floor !== shownFloor);
  const order: string[] = [];
  for (const floor of [shownFloor, ...others]) {
    const onFloor = toSee.filter(room => room.floor === floor);
    const turnOf = (room: RoundRoom): number => LAST_KINDS.indexOf(room.kind);
    onFloor.sort((one, other) => turnOf(one) - turnOf(other));
    let from: Point | null = null;
    while (onFloor.length) {
      const turn = turnOf(onFloor[0]);
      const now = onFloor.filter(room => turnOf(room) === turn);
      const next = from ? nearestTo(from, now) : (now.find(room => room.kind === 'living') ?? now[0]);
      onFloor.splice(onFloor.indexOf(next), 1);
      order.push(next.id);
      from = centroid(next.poly);
    }
  }
  return order;
}

function nearestTo(from: Point, rooms: RoundRoom[]): RoundRoom {
  const far = (room: RoundRoom): number => {
    const [x, y] = centroid(room.poly);
    return Math.hypot(x - from[0], y - from[1]);
  };
  return rooms.reduce((nearest, room) => (far(room) < far(nearest) ? room : nearest));
}
