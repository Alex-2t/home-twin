// Devices in the model (D-048): air conditioners, curtains and blinds, window and door sensors, garage doors. Data only: what the device
// is, what it is attached to, how to place it automatically, what to show in 3D and in the panel.
// plan.devices: [{id, entity, furn?, opening?, made?}]: furn is a furniture item (air conditioner, curtains, roller blind), opening is
// an opening (a contact sensor, a garage door's opener); made means the item was placed together with the device: remove the device
// and it goes too.
// Devices and their states come from the HA layer (editor/ha.ts): devices() → [{entity, name, area, domain, cls}], entity(e) → {state, attributes}.
import {thermostatState} from './thermostat.ts';
import {climateModels, suggestedModel} from './climate-models.ts';
import {t} from '../i18n/i18n.ts';
import {WALL, area, pointIn, openingCoords} from './geometry.ts';
import {byId, zOf} from './catalog.ts';
import {fitNewItem} from './ceiling.ts';
import {roomOfArea} from './sensors.ts';
import {openSpans} from './open-plan.ts';
import {wallInfo, OPENING} from './plan.ts';
import {roomKind} from './overview.ts';
import {GARAGE_DOOR, isGarageDoor, turnGarageDoor} from './garage-door.ts';
import type {DoorLeafState} from './door-leaf.ts';
import type {
  AcView,
  ContactView,
  CoverView,
  FurnitureItem,
  HaDevice,
  HaLayer,
  HassEntityState,
  Opening,
  PlacedOpening,
  Plan,
  PlanDevice,
  Point,
  Room,
  Vector,
} from './types.ts';

/** What a device is (deviceKind): an air conditioner, a thermostat or boiler, a cover, a contact sensor. */
export type DeviceKind = 'ac' | 'heat' | 'fan' | 'humidifier' | 'cover' | 'contact';
/** An entity's state as the device views read it: its state, and its attributes when it has them. */
type EntityState = Pick<HassEntityState, 'state'> & Partial<Pick<HassEntityState, 'attributes'>>;
/** What telling a device's kind reads: its domain, and its name and class when it has them. */
type DeviceInfo = Pick<HaDevice, 'domain'> & Partial<Pick<HaDevice, 'name' | 'cls'>>;
/** What placing devices reads and changes of a plan; a plan from an older editor may have no devices yet. */
type DevicePlan = Pick<Plan, 'rooms' | 'openings' | 'furniture' | 'wall'> &
  Partial<Pick<Plan, 'devices' | 'switches'>>;
/** Edge i of a room (edge): its ends, length, direction and inward normal. */
interface RoomSide {
  i: number;
  a: Point;
  b: Point;
  L: number;
  u: Vector;
  n: Vector;
}
/** An opening on its room's face (openingSide): its room, edge, ends now, and from s0 to s1 along the edge. */
interface OpeningSide {
  o: Opening;
  r: Room;
  e: RoomSide;
  c: PlacedOpening;
  s0: number;
  s1: number;
}
/** Where a device is put by hand: an edge of a room (at t metres along it), an opening, or (a switch, D-147) an item. */
export type DeviceTarget =
  | {room: string; edge: number; t: number; opening?: undefined; furn?: undefined}
  | {opening: string; room?: undefined; edge?: undefined; t?: undefined; furn?: undefined}
  | {furn: string; room?: undefined; edge?: undefined; t?: undefined; opening?: undefined};
/** A garage door in 3D (D-148): its opening, how far HA says it is open (0–1), and 1 or -1 while its opener runs. */
export interface GarageDoorState {
  opening: string;
  open: number;
  heading?: -1 | 0 | 1;
}
/** What the 3D view shows of the devices (liveScene). */
export interface LiveScene {
  /** How open each cover's item is, 0–1, by the item's id. */
  open: Map<string, number>;
  /** The covers on the move, by the item's id: 1 opening, -1 closing (the model carries on between HA's position reports). */
  heading: Map<string, 1 | -1>;
  /** Each air conditioner's airflow: its entity, its item, on, the mode's tone and the fan. */
  climate: Array<{id: string; f: FurnitureItem; on: boolean; tone?: string; fan?: string}>;
  /** Each contact sensor: its entity, its opening and the kind of it, open, the opening's ends and heights, the edge's inward normal. */
  contacts: Array<{
    id: string;
    opening: string;
    kind: Opening['kind'];
    open: boolean;
    a: Point;
    b: Point;
    bottom?: number;
    top?: number;
    n: Vector;
  }>;
  /** Each robot vacuum with a dock on the plan: its entity, its dock item, what HA says it is doing and since when. */
  vacuums: VacuumSpot[];
  /** Each garage door of the plan a device is on (D-148): how far it is open. */
  garages: GarageDoorState[];
  /** Each other door a sensor is on (D-149): open or shut. */
  doors: DoorLeafState[];
  /** Each window a sensor is on (D-152): open or shut. */
  windows: DoorLeafState[];
}
/**
 * A robot vacuum on the model: its entity, its dock (a robotVacuum item), HA's state (cleaning, returning, docked, paused, idle,
 * error; null: unavailable) and when it last changed, ms (null: HA does not say).
 */
export interface VacuumSpot {
  id: string;
  f: FurnitureItem;
  activity: string | null;
  since: number | null;
}
/** A stretch [from, to], metres along a wall. */
type Interval = [number, number];

const CONTACT = new Set<string | null | undefined>(['door', 'window', 'garage_door', 'opening']);
// What the device is: ac is an air conditioner, heat is a thermostat or boiler (heating only),
// cover is curtains or blinds, contact is a window or door contact sensor; null means not ours. x is the HA state (entity), if any:
// for climate, the modes tell whether it cools; without a state, go by the name.
// heat_cool (holds a range) also occurs on boilers, so it does not mean an air conditioner by itself (live HA: “Boiler thermostat” has off, heat_cool, heat)
const COOLS = ['cool', 'dry', 'fan_only'];
const AC_NAME = /кондиц|сплит|air ?con|a\/c|\bac\b|klima|climatis|aire acond|condizion|airco|klimatyz|空调/i;
const HEAT_NAME =
  /термостат|кот[её]л|батаре|радиатор|отоплен|т[её]пл\S* пол|thermostat|boiler|radiator|heating|heater|floor heat|heizung|heizkörper|fußboden|chaudière|radiateur|chauffage|caldera|calefacc|radiador|caldaia|termosifone|riscaldamento|ketel|verwarming|kocioł|grzejnik|ogrzewanie|caldeira|aquecimento|varme(?!pumpe)|kedel|gasfyr|oliefyr|pillefyr|暖气|锅炉|地暖|温控/i;
export function deviceKind(d: DeviceInfo, x?: EntityState | null): DeviceKind | null {
  if (d.domain === 'fan' || d.domain === 'humidifier') return d.domain;
  if (d.domain === 'climate') {
    const m = x?.attributes?.hvac_modes;
    if (Array.isArray(m) && m.length) return m.some(k => COOLS.includes(k)) ? 'ac' : 'heat';
    return HEAT_NAME.test(d.name || '') && !AC_NAME.test(d.name || '') ? 'heat' : 'ac';
  }
  // a garage door's opener goes on its door, as the door's contact sensor does: open or shut, and the door lifts in 3D (D-148)
  if (isGarageCover(d)) return 'contact';
  if (d.domain === 'cover') return coverModel(d) ? 'cover' : null;
  return d.domain === 'binary_sensor' && CONTACT.has(d.cls) ? 'contact' : null;
}
// which of these are placed in the model
export const PLACEABLE = new Set<DeviceKind | null>(['ac', 'heat', 'fan', 'humidifier', 'cover', 'contact']);
// The thermostat of a central system (ecobee, Nest: heat, cool, heat_cool) cools, yet it has no unit on a wall: auto-place does not hang
// a split air conditioner for it (it can still be placed by hand)
const THERMO = /термостат|thermostat|thermostaat|termostat|ecobee|\bnest\b|温控/i;
export const isCentral = (d: DeviceInfo): boolean =>
  d.domain === 'climate' && THERMO.test(d.name || '') && !AC_NAME.test(d.name || '');
// The cover model: roller blinds, venetian blinds, shutters are “Roller blind”; curtains are “Curtains”. Gates, a wicket gate, a garage door, a damper,
// a window motor and an awning are not window covers: null. No class: go by the name.
// (The French “store” is a blind; the Danish “store” before a window or a room is “big”: “Gardin store vindue” is a curtain.)
const BLINDS =
  /рулон|жалюз|ставн|blind|venetian|roller|shade|shutter|jalousie|rollo|store(?! (?:vindue|stue|soveværelse|værelse))|volet|persiana|estor|tapparella|veneziana|rolgordijn|jaloezie|rolet|żaluzj|rullegardin|rulleskodde|skodde|persienne(?!s)|lamelgardin|plisségardin|卷帘|百叶/i;
const NOT_WINDOW =
  /ворот|гараж|калитк|шлагбаум|заслонк|маркиз|garage|gate|damper|awning|\btor\b|einfahrt|markise|portail|store banne|portón|toldo|cancello|tenda da sole|poort|brama|markiz|(?:^|[^a-zà-öø-ÿ])porten(?![a-zà-öø-ÿ])|låge|indkørsel|spjæld|车库|大门|遮阳篷/i;
// A motorized valve often arrives in HA as a cover without a class (the owner's live HA: cover.sonoff_… “Water shutoff valve”, open / closed).
// It must not count as a curtain: the “Curtains” button and the “Night” scene would shut off the water. It belongs in “Security” (isWaterValve).
// the letter before it (or none) keeps the Russian word for “tap” from matching inside the word for “screen” (a projector screen is also a cover); the Russian “valve” is spelled so that “ventilation” does not match
const VALVE =
  /(?:^|[^а-яё])кран|вентиль|клапан|задвижк|valve|faucet|\btap\b|wasserhahn|absperr|robinet|vanne|válvula|llave de paso|rubinetto|valvola|waterkraan|afsluiter|zawór|kurek|vandventil|hovedventil|stophane|vandhane|hovedhane|阀/i;
const GAS = /газ|\bgas\b|\bgaz\b|gashane|燃气/i;
const GARAGE = /гараж|garag|garaż|车库/i;
// A garage door's opener (D-148): a cover of class garage, or one of no class or class door named for a garage in any of the UI
// languages ("Garage door"), not a blind in the garage. A gate is not one: it has no door on the plan.
export const isGarageCover = (d: DeviceInfo): boolean =>
  d.domain === 'cover' &&
  (d.cls === 'garage' ||
    ((!d.cls || d.cls === 'door') && GARAGE.test(d.name || '') && !BLINDS.test(d.name || '')));
// A device that only goes on a door: a door's or a garage door's sensor, a garage door's opener.
const onDoorOnly = (d: DeviceInfo): boolean =>
  ['door', 'garage_door'].includes(d.cls ?? '') || isGarageCover(d);
// (A device without a class looks up '': in no list, as with undefined. The same in placeOn and moveTo.)
export const coverModel = (d: Partial<Pick<HaDevice, 'name' | 'cls'>>): 'blind' | 'curtains' | null =>
  ['garage', 'gate', 'door', 'damper', 'window', 'awning'].includes(d.cls ?? '')
    ? null
    : ['blind', 'shade', 'shutter'].includes(d.cls ?? '')
      ? 'blind'
      : d.cls === 'curtain'
        ? 'curtains'
        : NOT_WINDOW.test(d.name || '') || VALVE.test(d.name || '')
          ? null
          : BLINDS.test(d.name || '')
            ? 'blind'
            : 'curtains';
// A water valve: valve.* of class water or without a class; cover.* without a class with a tap or valve word (VALVE) in its name. A gas valve is not water.
export const isWaterValve = (d: DeviceInfo): boolean =>
  !GAS.test(d.name || '') &&
  (d.domain === 'valve'
    ? !d.cls || d.cls === 'water'
    : d.domain === 'cover' && !d.cls && VALVE.test(d.name || ''));
export const MODEL = {ac: 'aircon'};

const nat = (a: string | undefined, b: string | undefined): number =>
  String(a).localeCompare(String(b), undefined, {numeric: true});
const newId = (plan: Pick<DevicePlan, 'furniture' | 'devices'>, p: string): string => {
  const ids = new Set([...plan.furniture, ...(plan.devices || [])].map(x => x.id));
  let k = 1;
  while (ids.has(p + k)) k++;
  return p + k;
};
const sgn = (r: Room): number => (area(r.polygon) > 0 ? 1 : -1);
// edge i of a room: start, direction, length, inward normal
const edge = (r: Room, i: number): RoomSide => {
  const P = r.polygon;
  const a = P[i];
  const b = P[(i + 1) % P.length];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const u: Vector = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const s = sgn(r);
  return {i, a, b, L, u, n: [-u[1] * s, u[0] * s]};
};
const rotTo = (n: Vector): number => +((Math.atan2(n[0], -n[1]) * 180) / Math.PI).toFixed(1); // the item's front (axes: fz) along normal n
// an item at edge e of a room: at t along it, back against the wall
// (model is an air conditioner, curtains or a blind: in the catalog, hence byId!)
function itemAt(
  plan: Pick<DevicePlan, 'furniture' | 'devices' | 'wall'>,
  model: string,
  e: RoomSide,
  t: number,
  extra: Partial<FurnitureItem> = {},
): FurnitureItem {
  const c = byId(model)!;
  const d = extra.d ?? c.d;
  const o = WALL.inner + d / 2;
  // under the plan's own ceiling curtains reach it and an air conditioner stays under it
  return fitNewItem(
    {
      id: newId(plan, 'f'),
      model,
      w: c.w,
      d,
      h: c.h,
      color: c.color,
      rot: rotTo(e.n),
      x: +(e.a[0] + e.u[0] * t + e.n[0] * o).toFixed(3),
      y: +(e.a[1] + e.u[1] * t + e.n[1] * o).toFixed(3),
      ...extra,
    },
    plan,
  );
}

// A binding is alive while its item or opening exists; otherwise the device is “not in the model”. No entity: none.
export const recOf = (
  plan: Pick<DevicePlan, 'furniture' | 'openings' | 'devices' | 'rooms'>,
  entity: string | null | undefined,
): PlanDevice | null =>
  (plan.devices || []).find(
    x =>
      x.entity === entity &&
      (x.floorRoom
        ? plan.rooms.some(r => r.id === x.floorRoom && !r.solid)
        : x.furn
          ? plan.furniture.some(f => f.id === x.furn)
          : plan.openings.some(o => o.id === x.opening)),
  ) || null;
// The rooms of an opening: its own and the one on the other side of the wall.
export function openingRooms(plan: DevicePlan, o: Opening): Room[] {
  const r = plan.rooms.find(x => x.id === o.at.room);
  if (!r) return [];
  try {
    return [r, ...wallInfo(plan, r, o.at.edge).B.map(([x]) => x)].filter((x, i, a) => a.indexOf(x) === i);
  } catch {
    return [r];
  }
}
const isGarageRoom = (room: Room): boolean => roomKind(room.name, room.area, room.id) === 'garage';
/**
 * A door becomes a garage door (D-148): it has a door in it, not glass; it lifts into the garage when the garage is on its
 * wall's other side, else into its own room. The door's "⋯" switch and a garage door's opener put on a wide door make one.
 */
export function makeGarageDoor(plan: DevicePlan, door: Opening): void {
  door.garage = true;
  delete door.leaf;
  delete door.glass;
  const [own, ...beyond] = openingRooms(plan, door);
  const garageBeyond = !!own && !isGarageRoom(own) && beyond.some(isGarageRoom);
  door.swing = 0;
  if (garageBeyond) turnGarageDoor(door);
}
/**
 * A garage door's opener or sensor put on a door as wide as a garage door makes it one (D-148), with no step more: the
 * door lifts in 3D with the opener. A narrow door (the one from the house into the garage) stays a door.
 */
function garageDoorFor(plan: DevicePlan, d: DeviceInfo, door: Opening): void {
  const opensGarage = isGarageCover(d) || d.cls === 'garage_door';
  if (!opensGarage || door.kind !== 'door' || isGarageDoor(door)) return;
  const width = Math.abs(door.at.s1 - door.at.s0);
  if (width < GARAGE_DOOR.leastWidth) return;
  makeGarageDoor(plan, door);
}
// An opening: the segment a–b on the room face, its edge e (of room at.room) and its position s0–s1 along it.
function openingSide(plan: DevicePlan, o: Opening): OpeningSide | null {
  const r = plan.rooms.find(x => x.id === o.at.room);
  const c = r && openingCoords(plan.rooms, o);
  if (!c) return null;
  const e = edge(r, o.at.edge % r.polygon.length);
  return {o, r, e, c, s0: Math.min(o.at.s0, o.at.s1), s1: Math.max(o.at.s0, o.at.s1)};
}
const inRoom = (f: Pick<FurnitureItem, 'x' | 'y'>, r: Room): boolean => pointIn([f.x, f.y], r.polygon);

// A free upper wall for an air conditioner: the longest stretch with no windows or doors reaching the ceiling, no tall furniture and no other
// air conditioners. → {e, t}: the edge and the middle of the stretch, or null.
// (Number(c.top) and the like below: an opening's height as the operators read it, undefined in an older file staying NaN.)
function acSpot(plan: DevicePlan, r: Room): {e: RoomSide; t: number; len: number} | null {
  let best: {e: RoomSide; t: number; len: number} | null = null;
  for (let i = 0; i < r.polygon.length; i++) {
    if ((r.rail?.[i] ?? 0) > 0) continue;
    const e = edge(r, i);
    if (e.L < 1) continue;
    const along = (q: Point): number => (q[0] - e.a[0]) * e.u[0] + (q[1] - e.a[1]) * e.u[1];
    const off = (q: Point): number => (q[0] - e.a[0]) * e.n[0] + (q[1] - e.a[1]) * e.n[1];
    const blocks: Interval[] = openSpans(plan, r, i); // no wall there to hang on
    for (const o of plan.openings) {
      const c = openingCoords(plan.rooms, o);
      if (!c || Number(c.top) < 2.1) continue;
      if (Math.abs(off(c.a)) > 0.45 || Math.abs(off(c.b)) > 0.45) continue;
      const s = [along(c.a), along(c.b)].sort((x, y) => x - y);
      blocks.push([s[0] - 0.15, s[1] + 0.15]);
    }
    for (const f of plan.furniture) {
      if (zOf(f) + f.h < 2.05 && f.model !== 'aircon') continue;
      if (!inRoom(f, r)) continue;
      const t = (f.rot * Math.PI) / 180;
      const ax: Vector = [Math.cos(t), Math.sin(t)];
      const fz: Vector = [Math.sin(t), -Math.cos(t)];
      const cs = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, z]): Point => [
        f.x + (ax[0] * x * f.w) / 2 + (fz[0] * z * f.d) / 2,
        f.y + (ax[1] * x * f.w) / 2 + (fz[1] * z * f.d) / 2,
      ]);
      if (!cs.some(q => off(q) < 0.5)) continue;
      const s = cs.map(along);
      blocks.push([Math.min(...s) - 0.1, Math.max(...s) + 0.1]);
    }
    let free: Interval[] = [[0.25, e.L - 0.25]];
    for (const [b0, b1] of blocks)
      free = free.flatMap(([f0, f1]): Interval[] =>
        b1 <= f0 || b0 >= f1
          ? [[f0, f1]]
          : (
              [
                [f0, b0],
                [b1, f1],
              ] satisfies Interval[]
            ).filter(([x, y]) => y - x > 0.05),
      );
    for (const [f0, f1] of free)
      if (f1 - f0 >= 0.9 && (!best || f1 - f0 > best.len)) best = {e, t: (f0 + f1) / 2, len: f1 - f0};
  }
  return best;
}

// Curtains for a window (or for section k of n, counting from the left as seen from the room): “Curtains” are wider than the window and reach the ceiling, a “Roller blind” matches the window, from the sill.
function coverItem(plan: DevicePlan, model: string | null, W: OpeningSide, k = 0, n = 1): FurnitureItem {
  const {e, c} = W;
  const len = W.s1 - W.s0;
  const sw = len / n;
  const lr = e.u[0] * -e.n[1] + e.u[1] * e.n[0] > 0; // does the edge run left to right?
  const s = lr ? W.s0 + sw * k + sw / 2 : W.s1 - sw * k - sw / 2;
  if (model === 'blind') {
    // a window from an older file may have no bottom or top: it is taken as a usual window (plan.ts OPENING)
    const sill = c.bottom ?? OPENING.window.bottom;
    const head = c.top ?? OPENING.window.top;
    const z = Math.max(0, +(sill - 0.04).toFixed(2));
    return itemAt(plan, 'blind', e, s, {
      w: +(sw - 0.02).toFixed(3),
      z,
      h: +(head + 0.1 - z).toFixed(2),
    });
  }
  return itemAt(plan, 'curtains', e, s, {
    w: +(sw + (n > 1 ? 0 : 0.3)).toFixed(3),
    h: +Math.min(2.55, WALL.height - 0.05).toFixed(2),
  });
}
// the room's windows from left to right, as seen from the room
// A room's windows, hung from its side: a window drawn from a balcony's or a terrace's side is the room's within (coverSide;
// the walks of 13.12: a bedroom whose window opens onto the roof terrace had "no window" for its blind).
export const windowsOf = (plan: DevicePlan, r: Room): OpeningSide[] =>
  plan.openings
    .filter(o => o.kind === 'window')
    .map(o => coverSide(plan, o))
    .filter((W): W is OpeningSide => !!W && W.r === r);
// A curtain or a blind hangs at a window or at a glazed door (D-071: a balcony or terrace door).
export const coverFits = (o: Opening): boolean => o.kind === 'window' || (o.kind === 'door' && !!o.glass);
// Where a cover hangs at an opening: on its room's side; a glazed door or a window drawn from the balcony's side is hung on
// the home's side of its wall (a blind on a balcony door hangs indoors). A balcony's own outer glazing stays the balcony's.
function coverSide(plan: DevicePlan, o: Opening): OpeningSide | null {
  const W = openingSide(plan, o);
  if (!W || roomKind(W.r.name) !== 'balcony') return W;
  let indoors: [Room, number] | undefined;
  try {
    indoors = wallInfo(plan, W.r, o.at.edge).B.find(([x]) => roomKind(x.name) !== 'balcony');
  } catch {
    // an opening whose wall cannot be read stays on its own room's side
  }
  if (!indoors) return W;
  const [r, i] = indoors;
  const e = edge(r, i);
  const along = (q: Point): number => (q[0] - e.a[0]) * e.u[0] + (q[1] - e.a[1]) * e.u[1];
  const ends = [along(W.c.a), along(W.c.b)];
  return {o, r, e, c: W.c, s0: Math.min(...ends), s1: Math.max(...ends)};
}
// the room's glazed doors, hung from the room's side
const glassDoorsOf = (plan: DevicePlan, r: Room): OpeningSide[] =>
  plan.openings
    .filter(o => o.kind === 'door' && o.glass)
    .map(o => coverSide(plan, o))
    .filter((W): W is OpeningSide => !!W && W.r === r);
// whether a cover of the room has somewhere to hang: a window or a glazed door
export const coverSpotsIn = (plan: DevicePlan, r: Room): boolean =>
  windowsOf(plan, r).length > 0 || glassDoorsOf(plan, r).length > 0;
// A device named for a door or a balcony (“Balcony door blind”): the cover on a glazed door is its.
const DOOR_WORD = /двер|door|tür|porte|puerta|porta|deur|drzwi|dør|门/i;
const namedForDoor = (d: HaDevice): boolean => roomKind(d.name) === 'balcony' || DOOR_WORD.test(d.name || '');
const rightOf = (W: OpeningSide): number => {
  const m = [(W.c.a[0] + W.c.b[0]) / 2, (W.c.a[1] + W.c.b[1]) / 2];
  return m[0] * -W.e.n[1] + m[1] * W.e.n[0];
};
// whether such a cover is already at the window (placed in “Furniture”)
const coverNear = (
  plan: Pick<DevicePlan, 'furniture'>,
  W: OpeningSide,
  model: string | null,
  used: Set<string | undefined>,
): FurnitureItem | undefined =>
  plan.furniture.find(
    f =>
      f.model === model &&
      !used.has(f.id) &&
      inRoom(f, W.r) &&
      (() => {
        const t = (f.x - W.e.a[0]) * W.e.u[0] + (f.y - W.e.a[1]) * W.e.u[1];
        const o = (f.x - W.e.a[0]) * W.e.n[0] + (f.y - W.e.a[1]) * W.e.n[1];
        return o < 0.5 && t > W.s0 - 0.3 && t < W.s1 + 0.3;
      })(),
  );

// The device covers hanging at an opening (a window, a glazed door): the items bound to devices, near it on its room's side,
// left to right as seen from the room.
function coversAt(plan: DevicePlan, W: OpeningSide): FurnitureItem[] {
  const bound = new Set((plan.devices || []).map(x => x.furn).filter(Boolean));
  const along = (f: FurnitureItem): number => (f.x - W.e.a[0]) * W.e.u[0] + (f.y - W.e.a[1]) * W.e.u[1];
  const lr = W.e.u[0] * -W.e.n[1] + W.e.u[1] * W.e.n[0] > 0; // the edge runs left to right, as coverItem reads it
  return plan.furniture
    .filter(f => bound.has(f.id) && (f.model === 'blind' || f.model === 'curtains') && inRoom(f, W.r))
    .filter(f => {
      const t = along(f);
      const o = (f.x - W.e.a[0]) * W.e.n[0] + (f.y - W.e.a[1]) * W.e.n[1];
      return o < 0.5 && t > W.s0 - 0.05 && t < W.s1 + 0.05;
    })
    .sort((a, b) => (lr ? along(a) - along(b) : along(b) - along(a)));
}
// The opening a cover hangs at, if any.
function openingOfCover(plan: DevicePlan, f: FurnitureItem): OpeningSide | null {
  for (const o of plan.openings) {
    if (!coverFits(o)) continue;
    const W = coverSide(plan, o);
    if (W && coversAt(plan, W).includes(f)) return W;
  }
  return null;
}
// The covers of one kind at an opening share it: equal sections, left to right (three roller blinds of one window). Curtains
// and a blind are not sections of each other: curtains hang in front of a blind.
function shareOpening(plan: DevicePlan, W: OpeningSide, model: string, order: FurnitureItem[]): void {
  const same = order.filter(f => f.model === model);
  same.forEach((f, k) => {
    const it = coverItem(plan, model, W, k, same.length);
    Object.assign(f, {x: it.x, y: it.y, rot: it.rot, w: it.w, h: it.h});
    if ('z' in it) f.z = it.z;
  });
}

/**
 * Covers of one kind that hang on top of each other at one opening (placed by hand before they shared it: three roller blinds
 * each the whole window wide, the lowest one hiding the others) share it as sections, left to right in the order they were
 * placed. Run when a plan opens. → how many openings were shared.
 */
export function shareStackedCovers(plan: DevicePlan): number {
  let shared = 0;
  for (const o of plan.openings) {
    if (!coverFits(o)) continue;
    const W = coverSide(plan, o);
    if (!W) continue;
    const hanging = coversAt(plan, W);
    for (const model of ['blind', 'curtains']) {
      const same = hanging.filter(f => f.model === model);
      const stacked = same.some((f, i) =>
        same.some((g, j) => j > i && Math.hypot(f.x - g.x, f.y - g.y) < 0.05 && Math.abs(f.w - g.w) < 0.05),
      );
      if (!stacked) continue;
      // the order they were bound in: the first placed on the left
      const order = (plan.devices || []).map(x => x.furn);
      shareOpening(
        plan,
        W,
        model,
        [...same].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
      );
      shared += 1;
    }
  }
  return shared;
}

const ENTRY =
  /входн|парадн|front|entrance|entry|main door|haustür|eingang|entrée|porte d'entrée|entrada|puerta principal|ingresso|porta d'ingresso|voordeur|wejści|hoveddør|fordør|indgang|entré|入户|大门|前门|正门/i;
// A contact sensor: an opening of the right kind in the room of its area. If there are several, go by the name: “front/entrance” means the exterior door,
// “balcony” means the balcony door; otherwise only when there is just one.
function contactOpening(
  plan: DevicePlan,
  d: HaDevice,
  r: Room,
  taken: Set<string | undefined>,
): Opening | null {
  const kind = d.cls === 'window' ? 'window' : d.cls === 'opening' ? null : 'door';
  const cand = plan.openings.filter(
    o => (!kind || o.kind === kind) && !taken.has(o.id) && openingRooms(plan, o).includes(r),
  );
  if (cand.length <= 1) return cand[0] || null;
  const name = d.name || '';
  const outer = cand.filter(o => {
    const R = plan.rooms.find(x => x.id === o.at.room);
    try {
      // R! : an opening whose room is gone makes wallInfo throw, and that counts as not out
      return !wallInfo(plan, R!, o.at.edge).interior;
    } catch {
      return false;
    }
  });
  if (ENTRY.test(name) && outer.length === 1) return outer[0];
  // a garage door: the door drawn as a garage door (D-148), else the widest door out (the garage's other doors lead into the
  // house or the garden)
  if (d.cls === 'garage_door' || isGarageCover(d) || GARAGE.test(name)) {
    const widest = (list: Opening[]): Opening =>
      list.reduce((a, b) => (Math.abs(b.at.s1 - b.at.s0) > Math.abs(a.at.s1 - a.at.s0) ? b : a));
    const garageDoors = cand.filter(isGarageDoor);
    if (garageDoors.length) return widest(garageDoors);
    if (outer.length) return widest(outer);
  }
  // a balcony, terrace, patio or garden door: the door into that room; such a room is not drawn — the room's only door out
  if (roomKind(name) === 'balcony') {
    const b = cand.filter(o =>
      openingRooms(plan, o).some(x => x !== r && roomKind(x.name, x.area, x.id) === 'balcony'),
    );
    if (b.length === 1) return b[0];
    if (!b.length && outer.length === 1) return outer[0];
  }
  return null;
}

// Automatically place everything not yet in the model: an air conditioner goes to its item in the room or onto a free upper wall;
// covers go onto the room's windows (more covers than windows and a single window: as sections from left to right, in name order),
// a room with no window onto its glazed doors; a cover already at a glazed door takes the device named for a door or a balcony;
// a contact sensor goes onto an opening. The room comes from the HA area. ent(e) is the HA state (a thermostat is told apart from an air conditioner
// by its modes). seenOnly (a home from the AI build taken in HA, D-138): only onto the units and covers already in the model — the
// ones the video showed — and the openings; nothing new is hung, the Devices step places the rest. → how many were placed.
export function autoPlace(
  plan: DevicePlan,
  devs: HaDevice[],
  ent: (entity: string) => EntityState | null | undefined = () => null,
  {seenOnly = false}: {seenOnly?: boolean} = {},
): number {
  plan.devices ??= [];
  let n = 0;
  const kind = (d: HaDevice): DeviceKind | null => deviceKind(d, ent(d.entity));
  const usedF = new Set(plan.devices.map(x => x.furn).filter(Boolean));
  const usedO = new Set(plan.devices.map(x => x.opening).filter(Boolean));
  const add = (d: HaDevice, rec: Pick<PlanDevice, 'furn' | 'opening' | 'made'>): void => {
    plan.devices = plan.devices!.filter(x => x.entity !== d.entity); // set at the top
    plan.devices.push({id: newId(plan, 'd'), entity: d.entity, ...rec});
    n++;
  };
  const todo = devs.filter(d => PLACEABLE.has(kind(d)) && !recOf(plan, d.entity));
  // A unique match in both directions: two thermostats in one area must not race for a radiator.
  const candidates = new Map<HaDevice, FurnitureItem[]>();
  for (const device of todo) {
    if (!isAppliance(device, kind(device))) continue;
    const room = roomOfArea(plan, device.area);
    const suggestion = suggestedModel(device);
    if (!room) continue;
    if (suggestion === 'floorHeat') {
      if (
        !seenOnly &&
        !todo.some(
          other =>
            other !== device &&
            other.domain === 'climate' &&
            suggestedModel(other) === 'floorHeat' &&
            roomOfArea(plan, other.area) === room,
        )
      ) {
        if (bindAppliance(plan, device, {floorRoom: room.id})) n++;
      }
      continue;
    }
    const compatible = climateModels(device);
    const matches = plan.furniture.filter(
      item =>
        inRoom(item, room) &&
        compatible.includes(item.model) &&
        !usedF.has(item.id) &&
        !plan.switches?.some(note => note.furn === item.id),
    );
    const exact = matches.filter(item => item.model === suggestion);
    candidates.set(
      device,
      exact.length
        ? exact
        : matches.filter(
            item => suggestion === 'thermostat' && ['radiator', 'convector'].includes(item.model),
          ),
    );
  }
  for (const [device, items] of candidates) {
    if (
      items.length !== 1 ||
      [...candidates.values()].some(other => other !== items && other.includes(items[0]))
    )
      continue;
    usedF.add(items[0].id);
    add(device, {furn: items[0].id});
  }
  for (const d of todo.filter(d => kind(d) === 'ac' && !isCentral(d))) {
    const r = roomOfArea(plan, d.area);
    if (!r) continue;
    const f = plan.furniture.find(f => f.model === 'aircon' && !usedF.has(f.id) && inRoom(f, r));
    if (f) {
      usedF.add(f.id);
      add(d, {furn: f.id});
      continue;
    }
    if (seenOnly) continue;
    const sp = acSpot(plan, r);
    if (!sp) continue;
    const it = itemAt(plan, 'aircon', sp.e, sp.t);
    plan.furniture.push(it);
    usedF.add(it.id);
    add(d, {furn: it.id, made: true});
  }
  const covers = new Map<Room, HaDevice[]>();
  for (const d of todo.filter(d => kind(d) === 'cover')) {
    const r = roomOfArea(plan, d.area);
    if (!r) continue;
    if (!covers.has(r)) covers.set(r, []);
    covers.get(r)!.push(d); // set just above
  }
  for (const [r, cs] of covers) {
    cs.sort((a, b) => nat(a.name, b.name));
    const busy = new Set(
      plan.devices
        .map(x => plan.furniture.find(f => f.id === x.furn))
        .filter((f): f is FurnitureItem => !!f && (f.model === 'curtains' || f.model === 'blind'))
        .map(f => f.id),
    );
    // A cover already hanging at a glazed door (placed in “Furniture”, or by the AI build) takes the device of its kind named
    // for a door or a balcony, or the room's only device of that kind when no window has a free one.
    for (const D of glassDoorsOf(plan, r)) {
      for (const model of ['blind', 'curtains']) {
        const f = coverNear(plan, D, model, usedF);
        if (!f || busy.has(f.id)) continue;
        const same = cs.filter(d => coverModel(d) === model);
        const atWindow = windowsOf(plan, r).some(W => coverNear(plan, W, model, usedF));
        const d = same.find(namedForDoor) ?? (same.length === 1 && !atWindow ? same[0] : undefined);
        if (!d) continue;
        cs.splice(cs.indexOf(d), 1);
        usedF.add(f.id);
        busy.add(f.id);
        add(d, {furn: f.id});
      }
    }
    // A room of several windows: a cover already at one of them (the AI build saw it, or it was placed in “Furniture”) takes the
    // room's first device of its kind, window by window from the left — not a new one at the first window while the one seen
    // stays unbound. (One window keeps the rule below: one device takes its cover, several share the window as sections.)
    const windows = windowsOf(plan, r).sort((a, b) => rightOf(a) - rightOf(b));
    if (windows.length > 1)
      for (const W of windows)
        for (const model of ['blind', 'curtains']) {
          const f = coverNear(plan, W, model, usedF);
          const d = f && !busy.has(f.id) ? cs.find(d => coverModel(d) === model) : undefined;
          if (!f || !d) continue;
          cs.splice(cs.indexOf(d), 1);
          usedF.add(f.id);
          busy.add(f.id);
          add(d, {furn: f.id});
        }
    // the covers go onto the windows; a room with no window, onto its glazed doors
    const spots = windowsOf(plan, r).length ? windowsOf(plan, r) : glassDoorsOf(plan, r);
    const W = spots
      .filter(W => !plan.furniture.some(f => busy.has(f.id) && coverNear(plan, W, f.model, new Set()) === f))
      .sort((a, b) => rightOf(a) - rightOf(b));
    if (!W.length || !cs.length) continue;
    // one window, more covers: sections; otherwise one per window (extra covers do not go onto the widest windows, they are placed by hand)
    const plan1 =
      W.length === 1 && cs.length > 1
        ? cs.map((d, k): [HaDevice, OpeningSide, number, number] => [d, W[0], k, cs.length])
        : cs.slice(0, W.length).map((d, k): [HaDevice, OpeningSide, number, number] => [d, W[k], 0, 1]);
    for (const [d, w, k, cnt] of plan1) {
      const model = coverModel(d);
      // only what is in the model: the cover seen at a window shared by several takes the first of them; the rest wait
      const near = (cnt === 1 || seenOnly) && coverNear(plan, w, model, usedF);
      if (near) {
        usedF.add(near.id);
        add(d, {furn: near.id});
        continue;
      }
      if (seenOnly) continue;
      const it = coverItem(plan, model, w, k, cnt);
      plan.furniture.push(it);
      usedF.add(it.id);
      add(d, {furn: it.id, made: true});
    }
    // Only what is in the model: a device no cover of its kind in the room was left for takes a cover of the other kind the
    // video showed there — HA says "blind" where curtains hang, and the video shows what is on the window.
    if (seenOnly)
      for (const d of cs.filter(d => !recOf(plan, d.entity)))
        for (const S of spots) {
          const f = ['curtains', 'blind']
            .map(model => coverNear(plan, S, model, usedF))
            .find(f => f && !busy.has(f.id));
          if (!f) continue;
          usedF.add(f.id);
          busy.add(f.id);
          add(d, {furn: f.id});
          break;
        }
  }
  for (const d of todo.filter(d => kind(d) === 'contact')) {
    const r = roomOfArea(plan, d.area);
    if (!r) continue;
    const o = contactOpening(plan, d, r, usedO);
    if (!o) continue;
    usedO.add(o.id);
    add(d, {opening: o.id});
    garageDoorFor(plan, d, o);
  }
  return n;
}

export function isAppliance(device: HaDevice, kind: DeviceKind | null): boolean {
  return kind === 'heat' || kind === 'fan' || kind === 'humidifier' || isCentral(device);
}

export function wallAppliance(
  plan: DevicePlan,
  item: FurnitureItem,
  wall: {room: string; edge: number; t: number},
): FurnitureItem | null {
  const room = plan.rooms.find(candidate => candidate.id === wall.room);
  if (!room) return null;
  const side = edge(room, wall.edge);
  const margin = item.w / 2 + WALL.inner;
  if (side.L < 2 * margin) return null;
  const offset = Math.max(margin, Math.min(side.L - margin, wall.t));
  const pose = itemAt(plan, item.model, side, offset, {d: item.d});
  return {...item, x: pose.x, y: pose.y, rot: pose.rot};
}

// Validate before removing the old binding. A failed drop leaves both the device and its original model intact.
export function bindAppliance(
  plan: DevicePlan,
  device: HaDevice,
  target: {floorRoom: string} | {item: FurnitureItem; made?: boolean},
): boolean {
  const previous = recOf(plan, device.entity);
  let binding: Partial<PlanDevice>;
  if ('floorRoom' in target) {
    if (
      device.domain !== 'climate' ||
      !plan.rooms.some(room => room.id === target.floorRoom && !room.solid) ||
      plan.devices?.some(record => record.floorRoom === target.floorRoom && record.entity !== device.entity)
    )
      return false;
    binding = {floorRoom: target.floorRoom};
  } else {
    const item = target.item;
    if (
      !climateModels(device).includes(item.model) ||
      plan.switches?.some(note => note.furn === item.id) ||
      plan.devices?.some(record => record.furn === item.id && record.entity !== device.entity)
    )
      return false;
    if (target.made ? plan.furniture.some(f => f.id === item.id) : !plan.furniture.includes(item))
      return false;
    if (previous?.furn === item.id) return true;
    binding = {furn: item.id, ...(target.made ? {made: true} : {})};
  }
  if (previous) unplace(plan, previous);
  if ('item' in target && target.made) plan.furniture.push(target.item);
  plan.devices = (plan.devices ?? []).filter(record => record.entity !== device.entity);
  plan.devices.push({id: newId(plan, 'd'), entity: device.entity, ...binding});
  return true;
}

// Place by hand: an air conditioner onto a room edge (at t along it), a cover onto a window or a glazed door, a sensor onto an opening.
// target: {room, edge, t} | {opening}. → the binding record, or null (does not fit).
export function placeOn(plan: DevicePlan, d: HaDevice, target: DeviceTarget): PlanDevice | null {
  plan.devices ??= [];
  const k = deviceKind(d);
  const prev = (plan.devices || []).find(x => x.entity === d.entity);
  if (prev) unplace(plan, prev);
  let rec: Pick<PlanDevice, 'furn' | 'opening' | 'made'> | null = null;
  // a thermostat by its name can be the control of an air conditioner: the one who places it says so by choosing the unit
  if (d.domain === 'climate' && target.room) {
    const r = plan.rooms.find(x => x.id === target.room);
    if (!r) return null;
    const e = edge(r, target.edge);
    const c = byId('aircon')!; // in the catalog
    const t = Math.max(c.w / 2 + 0.05, Math.min(e.L - c.w / 2 - 0.05, target.t));
    const it = itemAt(plan, 'aircon', e, t);
    plan.furniture.push(it);
    rec = {furn: it.id, made: true};
  } else if (target.opening) {
    const o = plan.openings.find(x => x.id === target.opening);
    if (!o) return null;
    if (k === 'contact') {
      if ((d.cls === 'window' && o.kind !== 'window') || (onDoorOnly(d) && o.kind !== 'door')) return null;
      rec = {opening: o.id};
      garageDoorFor(plan, d, o);
    } else if (k === 'cover') {
      if (!coverFits(o)) return null;
      const W = coverSide(plan, o);
      if (!W) return null;
      const model = coverModel(d);
      const hanging = coversAt(plan, W);
      const it = coverItem(plan, model, W);
      plan.furniture.push(it);
      rec = {furn: it.id, made: true};
      // another cover of its kind is at the opening already: they share it, the new one on the right
      if (model && hanging.some(f => f.model === model)) {
        plan.devices.push({id: newId(plan, 'd'), entity: d.entity, ...rec});
        shareOpening(plan, W, model, [...hanging, it]);
        return plan.devices[plan.devices.length - 1];
      }
    }
  }
  if (!rec) return null;
  const R: PlanDevice = {id: newId(plan, 'd'), entity: d.entity, ...rec};
  plan.devices.push(R);
  return R;
}
// Move (dragged on the plan): an air conditioner along the wall, the same item (color and size stay); a cover onto another window or glazed door,
// at its width; a sensor onto another opening of its kind. Not in the model: place it (placeOn). → true if moved.
export function moveTo(plan: DevicePlan, d: HaDevice, target: DeviceTarget): boolean {
  const rec = recOf(plan, d.entity);
  if (!rec) return !!placeOn(plan, d, target);
  const k = deviceKind(d);
  const f = rec.furn && plan.furniture.find(x => x.id === rec.furn);
  if (d.domain === 'climate' && target.room && f) {
    const r = plan.rooms.find(x => x.id === target.room);
    if (!r) return false;
    const e = edge(r, target.edge % r.polygon.length);
    const t = Math.max(f.w / 2 + 0.05, Math.min(e.L - f.w / 2 - 0.05, target.t));
    const it = itemAt(plan, f.model, e, t, {d: f.d});
    Object.assign(f, {x: it.x, y: it.y, rot: it.rot});
    return true;
  }
  if (!target.opening) return false;
  const o = plan.openings.find(x => x.id === target.opening);
  if (!o) return false;
  if (k === 'contact') {
    if ((d.cls === 'window' && o.kind !== 'window') || (onDoorOnly(d) && o.kind !== 'door')) return false;
    rec.opening = o.id;
    garageDoorFor(plan, d, o);
    return true;
  }
  if (k === 'cover' && f && coverFits(o)) {
    const W = coverSide(plan, o);
    if (!W) return false;
    const from = openingOfCover(plan, f);
    if (from && from.o.id === W.o.id) return true; // onto its own opening: it is there, as it was
    const hanging = coversAt(plan, W);
    const it = coverItem(plan, f.model, W);
    Object.assign(f, {x: it.x, y: it.y, rot: it.rot, w: it.w, h: it.h});
    if ('z' in it) f.z = it.z;
    // the opening it left: the others of its kind there widen again; the one it went to: shared, the moved one on the right
    if (from) shareOpening(plan, from, f.model, coversAt(plan, from));
    if (hanging.some(x => x.model === f.model)) shareOpening(plan, W, f.model, [...hanging, f]);
    return true;
  }
  return false;
}
// Remove from the model: the binding goes, and so does the item if it was placed together with the device.
export function unplace(plan: DevicePlan, rec: PlanDevice): void {
  const f = rec.furn ? plan.furniture.find(x => x.id === rec.furn) : undefined;
  const at = f && (f.model === 'blind' || f.model === 'curtains') ? openingOfCover(plan, f) : null;
  plan.devices = (plan.devices || []).filter(x => x !== rec);
  if (rec.made && rec.furn) plan.furniture = plan.furniture.filter(x => x.id !== rec.furn);
  // a section taken away: the others of its kind at that opening share it again
  if (at && f) shareOpening(plan, at, f.model, coversAt(plan, at));
}

// ---------- state ----------
// Number.isFinite is true only for numbers: read as the check it is
const finite = Number.isFinite as (value: unknown) => value is number;
export const MODES = (): Record<string, string> => ({
  off: t('Off'),
  cool: t('Cool'),
  heat: t('Heat'),
  auto: t('Auto'),
  heat_cool: t('Auto'),
  dry: t('Dry'),
  fan_only: t('Fan|mode'),
});
// the mode tone is the color of the airflow and the button: heating is warm, cooling light blue, dry lilac, fan turquoise
export const TONE: Record<string, string> = {
  cool: 'cool',
  heat: 'heat',
  auto: 'auto',
  heat_cool: 'auto',
  dry: 'dry',
  fan_only: 'fan',
};
export {DEFAULT_MIN_TEMP_C, DEFAULT_MAX_TEMP_C} from './thermostat.ts';
// How long a cover's motor takes from fully open to fully closed (D-122): a curtain motor moves about 15 cm/s, each drape over 1–1.5 m;
// a tubular roller-blind motor about 7 cm/s over a 1.5 m window. The demo's covers move at this pace and the model glides at it.
export const COVER_TRAVEL_MS = {curtains: 10000, blind: 20000} as const;
export function acView(x: EntityState | null | undefined): AcView {
  const view = thermostatState(x);
  const mode = view.mode;
  if (!mode) return {ok: false, on: false};
  return {
    ok: true,
    on: view.on,
    mode,
    tone: TONE[mode] || 'cool',
    name: MODES()[mode] || mode,
    temp: view.temperature ?? null,
    current: view.current ?? null,
    min: view.min,
    max: view.max,
    step: view.step,
    fan: view.fan,
    action: view.action,
    modes: view.modes,
  };
}
export function coverView(x: EntityState | null | undefined): CoverView {
  if (!x || ['unavailable', 'unknown'].includes(x.state)) return {ok: false, open: 0};
  const p = x.attributes?.current_position;
  const pos = finite(p) ? p : x.state === 'open' || x.state === 'opening' ? 100 : 0;
  return {
    ok: true,
    pos,
    open: pos / 100,
    moving: x.state === 'opening' || x.state === 'closing',
    closing: x.state === 'closing',
  };
}
// A contact sensor is open while on; a garage door's opener (a cover) while it is not shut: open, opening or closing.
const COVER_NOT_SHUT = ['open', 'opening', 'closing'];
export const contactView = (x: EntityState | null | undefined): ContactView => ({
  ok: !!x && !['unavailable', 'unknown'].includes(x.state),
  open: x?.state === 'on' || COVER_NOT_SHUT.includes(x?.state ?? ''),
});

// What to show in 3D: for covers, how open they are (per item); for air conditioners, the airflow; for openings, whether they are open.
// → {open: Map(furnId → 0…1), climate: [{id, f, on, tone, fan}], contacts: [{id, opening, open, a, b, bottom, top, n}]}
export function liveScene(
  plan: DevicePlan,
  ha: Pick<HaLayer, 'devices' | 'entity'> | null | undefined,
): LiveScene {
  const out: LiveScene = {
    open: new Map(),
    heading: new Map(),
    climate: [],
    contacts: [],
    vacuums: [],
    garages: [],
    doors: [],
    windows: [],
  };
  if (!ha?.devices) return out;
  out.vacuums = vacuumSpots(plan, ha);
  const byE = new Map(ha.devices().map(d => [d.entity, d]));
  for (const rec of plan.devices || []) {
    const d = byE.get(rec.entity);
    if (!d) continue;
    const x = ha.entity(rec.entity);
    const k = deviceKind(d, x);
    if (rec.furn) {
      const f = plan.furniture.find(f => f.id === rec.furn);
      if (!f) continue;
      if (k === 'cover') {
        const view = coverView(x);
        out.open.set(f.id, view.open);
        if (view.moving) out.heading.set(f.id, view.closing ? -1 : 1);
      } else if (k === 'ac' && f.model === 'aircon') {
        const v = acView(x);
        out.climate.push({id: rec.entity, f, on: v.on, tone: v.tone, fan: v.fan});
      }
    } else if (rec.opening && k === 'contact') {
      const o = plan.openings.find(o => o.id === rec.opening);
      const W = o && openingSide(plan, o);
      if (!W) continue;
      out.contacts.push({
        id: rec.entity,
        opening: o.id,
        kind: o.kind,
        open: contactView(x).open,
        a: W.c.a,
        b: W.c.b,
        bottom: W.c.bottom,
        top: W.c.top,
        n: W.e.n,
      });
      if (isGarageDoor(o)) {
        // a garage door with its opener and its sensor both on it: the opener says how far it is open
        const fromOpener = d.domain === 'cover';
        const earlier = out.garages.findIndex(each => each.opening === o.id);
        const state = garageDoorState(o.id, d, x);
        if (earlier < 0) out.garages.push(state);
        else if (fromOpener) out.garages[earlier] = state;
      } else {
        const leaves = o.kind === 'window' ? out.windows : out.doors;
        leaves.push({opening: o.id, open: contactView(x).open});
      }
    }
  }
  return out;
}
// How far a garage door is open (D-148): its opener's position, and which way it runs while HA says it is opening or closing; its
// sensor's open or shut. A device HA does not answer for leaves it shut.
function garageDoorState(opening: string, d: HaDevice, x: EntityState | null | undefined): GarageDoorState {
  if (d.domain !== 'cover') return {opening, open: contactView(x).open ? 1 : 0};
  const view = coverView(x);
  const heading = view.moving ? (view.closing ? -1 : 1) : 0;
  return {opening, open: view.ok ? view.open : 0, heading};
}

// Robot vacuums and their docks (D-125): a robotVacuum item on the plan is the dock of an HA robot vacuum without any binding to
// make: the one bound to it in plan.devices, else the robot whose area is the dock's room, else the next robot left (a home
// with one robot and one dock, the usual one, needs nothing). A dock with no robot left stays still, as any furniture does.
const VACUUM_STATES = new Set(['cleaning', 'returning', 'docked', 'idle', 'paused', 'error']);
export function vacuumSpots(
  plan: Pick<DevicePlan, 'rooms' | 'furniture'> & Partial<Pick<DevicePlan, 'devices'>>,
  ha: Pick<HaLayer, 'devices' | 'entity'>,
): VacuumSpot[] {
  const docks = plan.furniture.filter(f => f.model === 'robotVacuum');
  if (!docks.length) return [];
  const robots = ha
    .devices()
    .filter(d => d.domain === 'vacuum')
    .sort((a, b) => nat(a.entity, b.entity));
  const dockOf = new Map<string, FurnitureItem>();
  const taken = new Set<string>();
  const pair = (robot: HaDevice, dock: FurnitureItem | undefined): void => {
    if (!dock || dockOf.has(robot.entity) || taken.has(dock.id)) return;
    dockOf.set(robot.entity, dock);
    taken.add(dock.id);
  };
  for (const robot of robots) {
    const bound = plan.devices?.find(rec => rec.entity === robot.entity && rec.furn);
    const boundDock = docks.find(dock => dock.id === bound?.furn);
    pair(robot, boundDock);
  }
  for (const robot of robots) {
    const room = roomOfArea(plan, robot.area);
    pair(robot, room ? docks.find(dock => !taken.has(dock.id) && inRoom(dock, room)) : undefined);
  }
  for (const robot of robots) {
    const anyDock = docks.find(dock => !taken.has(dock.id));
    pair(robot, anyDock);
  }
  return robots.flatMap(robot => {
    const dock = dockOf.get(robot.entity);
    if (!dock) return [];
    const state = ha.entity(robot.entity);
    const changed = state?.last_changed ? Date.parse(state.last_changed) : NaN;
    return [
      {
        id: robot.entity,
        f: dock,
        activity: state && VACUUM_STATES.has(state.state) ? state.state : null,
        since: Number.isFinite(changed) ? changed : null,
      },
    ];
  });
}

/**
 * After the user moved Home Assistant areas between rooms by hand (Link rooms: a room that had an area given another, two rooms
 * swapping theirs): the devices standing in those rooms on furniture of another area's room move to the furniture of their own
 * area's room, as placing them would have put them had the rooms been linked so from the start (the owner: the AI build linked
 * the kitchen and the bedroom the wrong way round, its devices went by that, and after he swapped the rooms the bedroom's
 * curtains still opened the kitchen's). Only these rooms, only devices on an item the model already has (not one made for the
 * device), and only to an item the video showed (seenOnly): a device that finds no place of its own area keeps the one it had,
 * so nothing ends with fewer devices placed than before. Returns how many moved.
 */
export function replaceAfterRelink(
  plan: DevicePlan,
  rooms: Room[],
  devs: HaDevice[],
  ent: (entity: string) => EntityState | null | undefined = () => null,
): number {
  const records = plan.devices ?? [];
  const deviceOf = new Map(devs.map(device => [device.entity, device]));
  const roomOfItem = (itemId: string): Room | undefined => {
    const item = plan.furniture.find(candidate => candidate.id === itemId);
    return item ? rooms.find(room => room.area && inRoom(item, room)) : undefined;
  };
  const strays = records.filter(record => {
    if (!record.furn || record.made) return false;
    const room = roomOfItem(record.furn);
    const area = deviceOf.get(record.entity)?.area;
    return !!room && !!area && area !== room.area;
  });
  if (!strays.length) return 0;
  plan.devices = records.filter(record => !strays.includes(record));
  autoPlace(
    plan,
    strays.map(record => deviceOf.get(record.entity)!),
    ent,
    {seenOnly: true},
  );
  let moved = 0;
  for (const record of strays) {
    const now = recOf(plan, record.entity);
    if (now) {
      if (now.furn !== record.furn) moved++;
      continue;
    }
    // no place of its own area: the one it had, unless a device of that room's own area took it just now
    const taken = plan.devices.some(other => other.furn === record.furn);
    if (!taken) plan.devices.push(record);
  }
  return moved;
}

/** What Home Assistant has a piece of furniture linked to: its device, the switch that powers it, or the entity it shows. */
export function entityOfItem(
  plan: Pick<Plan, 'devices' | 'switches'>,
  item: Pick<FurnitureItem, 'id' | 'displayEntity'>,
): string | undefined {
  const device = plan.devices.find(({furn}) => furn === item.id);
  const powered = plan.switches?.find(({furn}) => furn === item.id);
  return device?.entity ?? powered?.entity ?? item.displayEntity;
}
