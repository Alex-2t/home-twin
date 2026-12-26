// One's own view for a press on the dashboard (D-162): which angle the 3D shows a room or a device from when it is pressed, which
// way the home turns to it and how fast. With none saved a press does what it always did: the camera picks a room's angle itself
// (scene.ts focus), and a device leaves it where it is.
//   A view is kept on a room (types.ts Room.press, Room.devicePress) and counted from the room's middle: it goes along when the
// room is moved, when the plan is turned or scaled, and it goes with the room when the room is deleted.
//   The first three are free, more of them come with a package of the AI build, bought once (D-162). Only setting one up is asked
// about (mayCustomize): what is saved works for everyone in the home, with no account and with our service down. No DOM.
import {shownStorey, storeyRooms, storeysOf} from './storeys.ts';
import type {HomeView, Plan, Point, PressView, Room} from './types.ts';

/** Rooms and devices share this many views across all floors. The home view is separate. */
export const FREE_PRESS_VIEWS = 3;

/** What is pressed: a room (`device` null), or a device whose view that room keeps. */
export interface PressPlace {
  room: string;
  device: string | null;
}

/** A view the home has saved, and the floor its room is on. */
export interface SavedPress extends PressPlace {
  floor: string;
  press: PressView;
}

const FULL_TURN = 2 * Math.PI;
// A press that finds the home already turned as asked does not send it all the way round for the sake of "left" or "right".
const ALREADY_THERE_RADIANS = 0.15;
// Twice the area, m², of an outline that is only a line: it has no middle.
const NO_AREA = 1e-9;
/** How long a flight takes beside the usual one (scene.ts startFlight). */
export const PACE_TIMES: Record<'slow' | 'fast' | 'cut', number> = {slow: 2.4, fast: 0.5, cut: 0};

const isObject = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isNumbers = (x: unknown, count: number): boolean =>
  Array.isArray(x) && x.length === count && x.every(isNumber);
const rounded = (value: number): number => +value.toFixed(4);

/** A view of the 3D as a plan file may hold it. */
export const isHomeView = (x: unknown): boolean =>
  isObject(x) && isNumbers(x.t, 3) && isNumbers(x.fit, 2) && isNumber(x.theta) && isNumber(x.phi);

/** A view for a press as a plan file may hold it. */
export const isPressView = (x: unknown): boolean =>
  isObject(x) &&
  isHomeView(x.view) &&
  (x.turn == null || x.turn === 'left' || x.turn === 'right') &&
  (x.pace == null || x.pace === 'slow' || x.pace === 'fast' || x.pace === 'cut');

/** A room's devices' views as a plan file may hold them. */
export const isDevicePress = (x: unknown): boolean => isObject(x) && Object.values(x).every(isPressView);

/**
 * The middle of a room's floor (its centre of mass): the point its views are counted from. It turns and grows with the outline,
 * whatever the room's shape, and a corner added on a straight wall leaves it where it was.
 */
function middleOf({polygon}: Pick<Room, 'polygon'>): Point {
  // counted from the first corner, so that a home drawn far from zero loses no precision
  const [startX, startY] = polygon[0];
  let twiceArea = 0;
  let sumX = 0;
  let sumY = 0;
  polygon.forEach(([x, y], i) => {
    const [nextX, nextY] = polygon[(i + 1) % polygon.length];
    const fromX = x - startX;
    const fromY = y - startY;
    const toX = nextX - startX;
    const toY = nextY - startY;
    const cross = fromX * toY - toX * fromY;
    twiceArea += cross;
    sumX += (fromX + toX) * cross;
    sumY += (fromY + toY) * cross;
  });
  if (Math.abs(twiceArea) < NO_AREA) return [startX, startY];
  return [startX + sumX / (3 * twiceArea), startY + sumY / (3 * twiceArea)];
}

/** A view of the 3D, whose z is the plan's y turned round, moved by metres of the plan. */
function movedView(view: HomeView, [byX, byY]: Point): HomeView {
  const [x, height, z] = view.t;
  return {...view, t: [rounded(x + byX), height, rounded(z - byY)]};
}

/** A view of the 3D as the room keeps it, counted from its middle. */
export function viewFromRoom(view: HomeView, room: Pick<Room, 'polygon'>): HomeView {
  const [x, y] = middleOf(room);
  return movedView(view, [-x, -y]);
}

/** A view the room keeps, as the 3D takes it. */
export const viewOnPlan = (view: HomeView, room: Pick<Room, 'polygon'>): HomeView =>
  movedView(view, middleOf(room));

/** Every view a room keeps, changed in place. */
function changeViews(room: Room, change: (view: HomeView) => HomeView): void {
  const changed = (press: PressView): PressView => ({...press, view: change(press.view)});
  if (room.press) room.press = changed(room.press);
  if (!room.devicePress) return;
  const devices = Object.entries(room.devicePress).map(([id, press]) => [id, changed(press)] as const);
  room.devicePress = Object.fromEntries(devices);
}

/** The plan is turned by an angle, counterclockwise: the room's views turn with it. */
export function turnPressViews(room: Room, angle: number): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  changeViews(room, view => {
    const [x, height, z] = view.t;
    const y = -z;
    return {
      ...view,
      t: [rounded(x * cos - y * sin), height, rounded(-(x * sin + y * cos))],
      theta: rounded(view.theta + angle),
    };
  });
}

/** The plan is made larger or smaller: the room's views take in as much of it as before. */
export function scalePressViews(room: Room, scale: number): void {
  changeViews(room, view => {
    const [x, height, z] = view.t;
    const [width, tall] = view.fit;
    return {
      ...view,
      t: [rounded(x * scale), height, rounded(z * scale)],
      fit: [rounded(width * scale), rounded(tall * scale)],
    };
  });
}

/**
 * How far the camera goes round the home, in radians, for a turn of `angle` to be made the way asked. The home's near side goes
 * left when the camera goes counterclockwise (seen from above), right when it goes clockwise.
 */
export function flightTurn(angle: number, turn?: PressView['turn']): number {
  const shortest = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (!turn || Math.abs(shortest) < ALREADY_THERE_RADIANS) return shortest;
  if (turn === 'left') return shortest < 0 ? shortest + FULL_TURN : shortest;
  return shortest > 0 ? shortest - FULL_TURN : shortest;
}

/** Every view the home has saved, on all its floors. */
export function savedPresses(plan: Plan): SavedPress[] {
  return storeysOf(plan).flatMap(({id: floor}) =>
    storeyRooms(plan, floor).flatMap(({id: room, press, devicePress}) => {
      const ofRoom: SavedPress[] = press ? [{floor, room, device: null, press}] : [];
      const ofDevices = Object.entries(devicePress ?? {}).map(([device, own]): SavedPress => ({
        floor,
        room,
        device,
        press: own,
      }));
      return [...ofRoom, ...ofDevices];
    }),
  );
}

/** The view saved for a device, whichever room keeps it. */
export const devicePress = (plan: Plan, device: string): SavedPress | undefined =>
  savedPresses(plan).find(saved => saved.device === device);

/** Keeps a view on its room; null: back to what a press does by itself. */
export function setPress(room: Room, device: string | null, press: PressView | null): void {
  if (device === null) {
    if (press) room.press = press;
    else delete room.press;
    return;
  }
  const devices = {...room.devicePress};
  if (press) devices[device] = press;
  else delete devices[device];
  if (Object.keys(devices).length) room.devicePress = devices;
  else delete room.devicePress;
}

/** A device is known across the home. Two floors may each have a room of the same id. */
export function samePress(saved: SavedPress, place: PressPlace, floor: string): boolean {
  if (place.device !== null) return saved.device === place.device;
  return saved.device === null && saved.room === place.room && saved.floor === floor;
}

/**
 * Only a new view at the free limit needs a package check. More saved views mean the home already had a package,
 * so it can go on even on the dashboard, which never talks to our server.
 */
export function mayCustomize(plan: Plan, place: PressPlace, floor = shownStorey(plan).id): boolean {
  const saved = savedPresses(plan);
  return saved.length !== FREE_PRESS_VIEWS || saved.some(view => samePress(view, place, floor));
}
