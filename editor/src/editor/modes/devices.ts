// The “Devices” mode (D-048): air conditioners, curtains and blinds, door/window sensors from Home Assistant — in the model, like lights.
// On the left — devices by area: in the model or not, what is happening now (heating 25°, open). “Place automatically” —
// everything not yet in the model (core/devices.ts: autoPlace). A device is dragged from the list onto the plan, like furniture from the catalog (or a click,
// then a place): a curtain — onto a window, a sensor — onto a window or a door, an air conditioner — onto a wall (its model appears). On the plan each has
// an icon: for the air conditioner and the curtain — on their object, for the sensor — at the opening. The icon is dragged (the owner: “why not a regular drag”):
// the air conditioner slides along walls, the curtain and the sensor jump to the window or door under the pointer; dropped elsewhere — they stay where they were.
// A click on the icon selects it: “Remove from model” (and Delete).
// Wizard step: after “Lights” a question (wizard-path.ts: askDevices) → begin: place them automatically and check.
// Switches (D-147, core/switches.ts) are listed with them, by area: what each powers (a chip opens the choice, "Ask before
// turning off" under it), and the item it powers on the plan — a row dragged onto the thing (a towel rail, a hood), or a
// click and then the thing. A switch needs no place: one that powers nothing on the plan is still on its room's page.
import {modelSwitches} from '../../core/model-links.ts';
import {deviceLinks, modelDevices, modelIcon, splitModelDevices, type ModelDevice} from '../model-devices.ts';
import {modelSettings} from '../model-settings.ts';
import {num, t} from '../../i18n/i18n.ts';
import {climateModels, suggestedModel, humidityView, humidityStatus} from '../../core/climate-models.ts';
import {segDist, labelPoint, pointIn, openingCoords} from '../../core/geometry.ts';
import {wallRuns} from '../../core/open-plan.ts';
import {roomOfArea} from '../../core/sensors.ts';
import {
  deviceKind,
  isAppliance,
  bindAppliance,
  wallAppliance,
  PLACEABLE,
  coverModel,
  autoPlace,
  placeOn,
  moveTo,
  unplace,
  recOf,
  acView,
  coverView,
  contactView,
  coverFits,
  coverSpotsIn,
} from '../../core/devices.ts';
import type {DeviceKind, DeviceTarget} from '../../core/devices.ts';
import {
  SWITCH_KINDS,
  asksFirst,
  autoBindSwitches,
  bindSwitch,
  deviceSwitches,
  freeForSwitch,
  isLampSwitch,
  itemFitsKind,
  itemOf,
  kindInfo,
  kindOf,
  makeLampOfSwitch,
  noteOf,
  switchState,
  switchModel,
  switchPlaced,
  switchStep,
  tellSwitch,
  unplaceSwitch,
  wattsText,
} from '../../core/switches.ts';
import {byId, zOf} from '../../core/catalog.ts';
import {fitNewItem} from '../../core/ceiling.ts';
import {corners, snapToWall} from '../../core/layout.ts';
import {$, closePop, el, esc, find, panelPop, section} from '../ui.ts';
import {pressGear} from '../press-gear.ts';
import {tryButton} from '../try-opening.ts';
import {pressHold} from '../../look/press-hold.ts';
import {icon, iconD} from '../icons.ts';
import {pal} from '../draw.ts';
import type {
  FurnitureItem,
  HaDevice,
  HaLayer,
  HaSwitch,
  HassEntityState,
  Opening,
  PlacedOpening,
  Plan,
  PlanDevice,
  Room,
  Point,
  SwitchKind,
} from '../../core/types.ts';
import type {PlanView2d} from '../view2d.ts';
import type {CanvasPoint, DevicesMode, Editor, PlanPointer, Selection} from '../editor-types.ts';

/** A room side under the pointer (wallAt): its room and edge, how far along it (metres), its ends, and the distance to it. */
interface WallSide {
  d: number;
  room: string;
  edge: number;
  t: number;
  a: Point;
  b: Point;
}

/** An opening under the pointer (openingAt): the opening, its ends now, and the distance in pixels. */
interface OpeningSpot {
  o: Opening;
  c: PlacedOpening;
  dist: number;
}

/** What the pointer is over while a device is placed or dragged: a room side, an opening or (a switch) an item, and where it would go. */
interface DeviceHover {
  wall?: WallSide | null;
  o?: Opening;
  c?: PlacedOpening;
  dist?: number;
  item?: FurnitureItem | null;
  /** A switch's own model or icon at a spot (applianceSpotAt). */
  spot?: ApplianceSpot | null;
  t?: DeviceTarget;
}

/**
 * Where a switch goes under the pointer: onto an item of its kind already on the plan (it powers that one), or its own model,
 * else its icon, at the spot (a small appliance on top of the item there: a kettle on the counter).
 */
interface ApplianceSpot {
  item?: FurnitureItem;
  at?: Point;
  on?: FurnitureItem | null;
}

/** What the pointer is over while a device is dragged (targetAt): it always says where the device would go. */
type DeviceHoverTarget = DeviceHover & {t: DeviceTarget};

/** A device's icon on the plan: its entity and where the icon is, canvas pixels. */
interface DeviceBadge {
  e: string;
  model?: boolean;
  X: number;
  Y: number;
}

/** A device's icon dragged on the plan: from where (canvas pixels), and where the pointer is now. */
interface DeviceDrag {
  d: HaDevice;
  start: CanvasPoint;
  moved: boolean;
  at?: CanvasPoint;
}

/** A row of the list dragged onto the plan: where the press was (client pixels); at: the pointer over the plan, null: not over it. */
interface ListDrag {
  d: HaDevice;
  x: number;
  y: number;
  dragging?: boolean;
  at?: CanvasPoint | null;
}

const ICON: Partial<Record<string, string>> = {
  heat: 'flame',
  fan: 'fan',
  humidifier: 'droplet',
  ac: 'airVent',
  contact: 'doorOpen',
};
export const deviceIcon = (d: HaDevice): string =>
  deviceKind(d) === 'cover'
    ? coverModel(d) === 'blind'
      ? 'blinds'
      : 'curtain'
    : deviceKind(d) === 'contact' && d.cls === 'window'
      ? 'pane'
      : ICON[deviceKind(d) as string] || 'zap'; // null (not for the model) finds no icon

export function devicesMode(ed: Editor): DevicesMode {
  const m = {id: 'devices'} as DevicesMode; // its members are set below, before app.ts calls any
  let placing: HaDevice | null = null;
  let hover: DeviceHover | null = null;
  let hits: DeviceBadge[] = [];
  let updatingReadings = false;
  let separate: ModelDevice[] = [];
  let attached = new Map<string, ModelDevice>();
  let stepKey: string | null = null;
  let drag: DeviceDrag | null = null;
  let listDrag: ListDrag | null = null;
  let dropOk = false;
  const plan = (): Plan => ed.plan;
  const sel = (): Selection => ed.sel;
  const v = (): PlanView2d => ed.v;
  const ha = (): HaLayer => ed.ha;
  const kind = (d: HaDevice): DeviceKind | null => deviceKind(d, ha().entity?.(d.entity));
  let choice: {device: HaDevice; model: string} | null = null;
  function placedModel(device: HaDevice): string | undefined {
    const record = recOf(plan(), device.entity);
    if (record?.floorRoom) return 'floorHeat';
    return record?.furn ? plan().furniture.find(item => item.id === record.furn)?.model : undefined;
  }
  function appliance(device: HaDevice): boolean {
    if (!['climate', 'fan', 'humidifier'].includes(device.domain)) return false;
    if (choice && placing === choice.device && choice.device.entity === device.entity)
      return choice.model !== 'aircon';
    const model = placedModel(device);
    return model ? climateModels(device).includes(model) : isAppliance(device, kind(device));
  }
  const onItem = (device: HaDevice): boolean => isSwitch(device) || appliance(device);
  const split = (device: HaDevice): boolean => device.domain === 'climate' && !appliance(device);
  const selectionModel = (device: HaDevice): string =>
    choice && placing === choice.device && choice.device.entity === device.entity
      ? choice.model
      : (placedModel(device) ?? suggestedModel(device));
  const floorAt = (p: Point): Room | undefined =>
    plan().rooms.find(room => !room.solid && pointIn(p, room.polygon));
  // a null kind is simply not in the set
  // a home of several floors: a floor's own devices, not one placed on another floor or in another floor's area
  const placedElsewhere = (entity: string): boolean =>
    (plan().storeys || []).some(storey => (storey.devices || []).some(device => device.entity === entity));
  const devs = (): HaDevice[] =>
    (ha().devices?.() || []).filter(d => {
      if (!PLACEABLE.has(kind(d)!)) return false;
      const record = recOf(plan(), d.entity);
      if (!record) return !placedElsewhere(d.entity) && ed.areaHere(d.area);
      return !ed.buildings.active || ed.buildings.point(spotOf(record), d.area);
    });
  // Home Assistant's switches set up here (D-147): not lamps, lights or a richer device's options; of this floor's areas,
  // or powering an item on it. Each is listed as a device of the domain 'switch'.
  const haSwitches = (): HaSwitch[] => ha().switches?.() || [];
  // A switch put in the model on another floor is that floor's, though its area is on both (a hall with the stairs): it
  // is not offered here to be put a second time.
  const placedOnOtherFloor = (sw: HaSwitch): boolean =>
    (plan().storeys ?? []).some(storey => switchPlaced(storey, sw.entity));
  const switchesHere = (): HaSwitch[] => {
    const used = modelSwitches(plan());
    return deviceSwitches(plan(), haSwitches()).filter(sw => {
      if (switchPlaced(plan(), sw.entity)) return ed.buildings.point(switchSpotOf(sw.entity), sw.area);
      return !used.has(sw.entity) && ed.areaHere(sw.area) && !placedOnOtherFloor(sw);
    });
  };
  const asDevice = (sw: HaSwitch): HaDevice => ({
    entity: sw.entity,
    name: sw.name,
    area: sw.area,
    domain: 'switch',
  });
  const isSwitch = (d: HaDevice | null | undefined): boolean => d?.domain === 'switch';
  const switchOf = (d: HaDevice): HaSwitch | undefined => haSwitches().find(sw => sw.entity === d.entity);
  // the item a switch powers, if it is on the plan
  const itemOfSwitch = (entity: string | null | undefined): FurnitureItem | undefined =>
    itemOf(plan(), noteOf(plan(), entity));
  // what a switch powers: the owner's choice or the guess (null: not known)
  const kindOfSwitch = (d: HaDevice): SwitchKind | null => {
    const sw = switchOf(d);
    return sw ? kindOf(sw, noteOf(plan(), sw.entity)) : null;
  };
  // a device, or a switch, is in the model: on its item or opening; a switch on the item it powers, or its icon at its spot
  const inModel = (d: HaDevice): boolean =>
    isSwitch(d) ? switchPlaced(plan(), d.entity) : !!recOf(plan(), d.entity);
  // where a switch's badge is on the plan: its item's middle, or its icon's spot
  const switchSpotOf = (entity: string): Point | null => {
    const item = itemOfSwitch(entity);
    if (item) return [item.x, item.y];
    return noteOf(plan(), entity)?.at ?? null;
  };
  // A selected climate model, or the model suggested for a switch. Null leaves a standalone switch icon.
  const applianceModel = (d: HaDevice): string | null => {
    if (!isSwitch(d)) return selectionModel(d);
    const sw = switchOf(d);
    return sw ? switchModel(sw, noteOf(plan(), sw.entity)) : null;
  };
  const byE = (e: string | null | undefined): HaDevice | undefined =>
    devs().find(d => d.entity === e) ??
    switchesHere()
      .map(asDevice)
      .find(d => d.entity === e);
  // a switch's icon: its kind's, else a plug's or a plain switch's
  const iconOf = (d: HaDevice): string => {
    if (appliance(d) && d.domain === 'climate') return 'flame';
    if (!isSwitch(d)) return deviceIcon(d);
    const sw = switchOf(d);
    const fallback = sw?.outlet ? 'plug' : 'power';
    return kindInfo(kindOfSwitch(d))?.icon ?? fallback;
  };
  // the item under the pointer a switch may power: the smallest there that no device or other switch has (a TV on its stand)
  function itemUnder(p: Point, d: HaDevice): FurnitureItem | null {
    const under = plan().furniture.filter(
      item => pointIn(p, corners(item)) && freeForSwitch(plan(), item, d.entity),
    );
    under.sort((a, b) => a.w * a.d - b.w * b.d);
    return under[0] ?? null;
  }
  // the items of a switch's kind on the plan that it may take (a towel rail for a towel rail's switch): outlined while it is put
  const kindItems = (d: HaDevice): FurnitureItem[] =>
    plan().furniture.filter(
      item =>
        (isSwitch(d) ? itemFitsKind(item, kindOfSwitch(d)) : item.model === selectionModel(d)) &&
        freeForSwitch(plan(), item, d.entity),
    );
  function applianceSpotAt(p: Point, d: HaDevice): ApplianceSpot {
    if (!isSwitch(d)) {
      const model = selectionModel(d);
      if (model === 'floorHeat') return {at: p};
      const item = kindItems(d).find(candidate => pointIn(p, corners(candidate)));
      if (item) return {item};
      return {at: p, on: ON_TOP.has(model) ? itemUnder(p, d) : null};
    }
    const under = itemUnder(p, d);
    if (under && itemFitsKind(under, kindOfSwitch(d))) return {item: under};
    return {at: p, on: under};
  }
  // Small appliances stand on what is under them (a kettle on a nightstand, a TV on its stand); the rest on the floor by a wall.
  const ON_TOP = new Set([
    'kettle',
    'coffee',
    'microwave',
    'tv',
    'monitor',
    'printer',
    'speaker',
    'soundbar',
    'humidifier',
  ]);
  // the height of the top an item stands on: a table's own (a dressing table's under its mirror), else the item's top
  function topOf(item: FurnitureItem): number {
    const table = byId(item.model)?.table;
    if (typeof table === 'number') return zOf(item) + table;
    return zOf(item) + item.h;
  }
  // a new catalog item for a switch, in the catalog's size and colour
  function newApplianceItem(model: string): FurnitureItem | null {
    const entry = byId(model);
    if (!entry) return null;
    const item: FurnitureItem = {
      id: 'f' + Date.now().toString(36),
      model,
      w: entry.w,
      d: entry.d,
      h: entry.h,
      rot: 0,
      x: 0,
      y: 0,
      ...(entry.color ? {color: entry.color} : {}),
      ...(entry.vars?.length ? {v: entry.vars[0][0] as string} : {}),
    };
    return fitNewItem(item, plan());
  }
  // Use the same pose for the dashed preview and the committed model.
  function positionItem(original: FurnitureItem, spot: ApplianceSpot): FurnitureItem | null {
    if (!spot.at) return null;
    const item = {...original};
    const at: Point = [Math.round(spot.at[0] * 100) / 100, Math.round(spot.at[1] * 100) / 100];
    if (spot.on && spot.on.id !== item.id && ON_TOP.has(item.model)) {
      item.x = at[0];
      item.y = at[1];
      item.rot = spot.on.rot || 0;
      item.z = Math.round(topOf(spot.on) * 1000) / 1000;
      return item;
    }
    if (ON_TOP.has(item.model)) item.z = byId(item.model)?.lift ?? 0;
    if (
      [
        'radiator',
        'thermostat',
        'ventGrille',
        'extractor',
        'hood',
        'towelRail',
        'gasBoiler',
        'convector',
      ].includes(item.model) &&
      zOf(item) > 0
    ) {
      const wall = wallAt(at);
      return wall ? wallAppliance(plan(), item, wall) : null;
    }
    const snapped = snapToWall(plan(), item, at);
    return {...item, x: snapped.x, y: snapped.y, rot: snapped.rot};
  }
  function putAppliance(device: HaDevice, spot: ApplianceSpot): boolean {
    if (spot.item) return bindAppliance(plan(), device, {item: spot.item});
    if (!spot.at) return false;
    const model = selectionModel(device);
    if (model === 'floorHeat') {
      const room = floorAt(spot.at);
      return !!room && bindAppliance(plan(), device, {floorRoom: room.id});
    }
    const record = recOf(plan(), device.entity);
    const current = record?.made
      ? plan().furniture.find(item => item.id === record.furn && item.model === model)
      : undefined;
    const original = current ?? newApplianceItem(model);
    const posed = original && positionItem(original, spot);
    if (!posed) return false;
    if (current) {
      Object.assign(current, posed);
      return true;
    }
    return bindAppliance(plan(), device, {item: posed, made: true});
  }
  // Put a switch where the pointer is (applianceSpotAt): onto its kind's item, or its own item there (made, or moved if it has
  // one), or its icon. → whether it went.
  function putAtSpot(d: HaDevice, spot: ApplianceSpot): boolean {
    if (!isSwitch(d)) return putAppliance(d, spot);
    if (spot.item) return bindSwitch(plan(), d.entity, spot.item.id);
    if (!spot.at) return false;
    const at: Point = [Math.round(spot.at[0] * 100) / 100, Math.round(spot.at[1] * 100) / 100];
    const model = applianceModel(d);
    if (!model) {
      unplaceSwitch(plan(), d.entity);
      tellSwitch(plan(), d.entity, {at});
      return true;
    }
    const note = noteOf(plan(), d.entity);
    const current = note?.made ? itemOfSwitch(d.entity) : undefined;
    const original = current ?? newApplianceItem(model);
    const posed = original && positionItem(original, spot);
    if (!posed) return false;
    if (current) Object.assign(current, posed);
    else {
      unplaceSwitch(plan(), d.entity);
      plan().furniture.push(posed);
      tellSwitch(plan(), d.entity, {furn: posed.id, made: true});
    }
    return true;
  }
  // what is happening now: “Heat · 25°”, “40% open”, “Open”
  function stateText(d: HaDevice): string {
    const x = ha().entity?.(d.entity);
    if (isSwitch(d)) {
      const sw = switchOf(d);
      const power = sw?.power ? ha().entity?.(sw.power) : null;
      const state = switchState(x, power);
      if (!state.ok) return t('No connection');
      if (!state.on) return t('Off|entity');
      const drawing = state.watts != null && state.watts > 0;
      return drawing
        ? `${t('On|entity')} · ${wattsText(state.watts!, (value, digits) => num(value, digits))}`
        : t('On|entity');
    }
    const k = kind(d);
    if (k === 'humidifier') {
      const view = humidityView(x);
      return humidityStatus(view) + (view.target == null ? '' : ' · ' + num(view.target, 0) + '%');
    }
    if (k === 'fan') {
      if (!x || x.state === 'unavailable' || x.state === 'unknown') return t('No connection');
      if (x.state === 'off') return t('Off|entity');
      const value = x.attributes.percentage;
      return typeof value === 'number' ? num(value, 0) + '%' : t('On|entity');
    }
    if (k === 'ac' || k === 'heat') {
      const a = acView(x);
      if (a.ok && a.on && a.action === 'idle') return t('Idle|climate');
      return !a.ok
        ? t('No connection')
        : !a.on
          ? t('Off')
          : a.temp != null
            ? `${a.name} · ${Math.round(a.temp * 2) / 2}°`
            : a.name!; // an air conditioner that answers has its mode's name (acView)
    }
    if (k === 'cover') {
      const c = coverView(x);
      // a cover that answers has its position (coverView)
      return !c.ok
        ? t('No connection')
        : c.pos! >= 100
          ? t('Open')
          : c.pos! <= 0
            ? t('Closed')
            : t('{0}% open', Math.round(c.pos!));
    }
    const c = contactView(x);
    return !c.ok ? t('No connection') : c.open ? t('Open') : t('Closed');
  }
  const want = (d: HaDevice): string =>
    onItem(d)
      ? applianceModel(d) === 'floorHeat'
        ? t('Click the room with underfloor heating')
        : t('Click where it stands')
      : kind(d) === 'ac'
        ? t('Click a wall to place the air conditioner')
        : kind(d) === 'cover'
          ? t('Click a window')
          : d.cls === 'window'
            ? t('Click a window')
            : d.cls === 'opening'
              ? t('Click a door or a window')
              : t('Click a door');
  const fits = (d: HaDevice, o: Opening): boolean =>
    kind(d) === 'cover'
      ? coverFits(o)
      : d.cls === 'window'
        ? o.kind === 'window'
        : d.cls === 'opening' || o.kind === 'door';

  // ---------- what is under the pointer ----------
  // the opening under the pointer (in screen pixels, up to 14 px) that suits the device
  function openingAt(e: Pick<PlanPointer, 'offsetX' | 'offsetY'>, d: HaDevice | null): OpeningSpot | null {
    let best: OpeningSpot | null = null;
    for (const o of plan().openings) {
      if (d && !fits(d, o)) continue;
      const c = openingCoords(plan().rooms, o);
      if (!c) continue;
      const [ax, ay] = v().S(c.a);
      const [bx, by] = v().S(c.b);
      const [dist] = segDist([e.offsetX, e.offsetY], [ax, ay], [bx, by]);
      if (dist < 14 && (!best || dist < best.dist)) best = {o, c, dist};
    }
    return best;
  }
  // the room side under the pointer: the nearest wall of the room under it, otherwise of the nearest room → {room, edge, t, a, b}
  function wallAt(p: Point): WallSide | null {
    const rooms = plan().rooms.filter(r => !r.solid);
    const inR = rooms.find(r => pointIn(p, r.polygon));
    let best: WallSide | null = null;
    for (const r of inR ? [inR] : rooms)
      for (const {edge, from, a, b} of wallRuns(plan(), r)) {
        const [d, share] = segDist(p, a, b);
        const t = from + share * Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!best || d < best.d) best = {d, room: r.id, edge, t, a, b};
      }
    return best && (inR || best.d < 1.2) ? best : null;
  } // inside a room — to its nearest wall, outside — no farther than 1.2 m
  // where the device icon is on the plan: for an object — its middle, for a sensor — the middle of the opening, slightly into the room
  function spotOf(rec: PlanDevice): Point | null {
    if (rec.floorRoom) {
      const room = plan().rooms.find(candidate => candidate.id === rec.floorRoom);
      return room ? labelPoint(room.polygon) : null;
    }
    if (rec.furn) {
      const f = plan().furniture.find(f => f.id === rec.furn);
      return f ? [f.x, f.y] : null;
    }
    const o = plan().openings.find(o => o.id === rec.opening);
    const c = o && openingCoords(plan().rooms, o);
    return c ? [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2] : null;
  }

  // ---------- plan ----------
  const BADGE_RADIUS_PX = 12;
  function badge(
    g: CanvasRenderingContext2D,
    X: number,
    Y: number,
    name: string,
    on: boolean,
    warm: boolean,
  ): void {
    g.save();
    g.beginPath();
    // Fitting the plan above the phone's settings sheet brings the badges close together.
    if (innerWidth <= 640 && sel().furn && !on) g.globalAlpha *= 0.36;
    g.arc(X, Y, BADGE_RADIUS_PX, 0, 7);
    g.fillStyle = on ? pal.acc : warm ? pal.warn : pal.cv;
    g.fill();
    g.lineWidth = on ? 2 : 1.2;
    g.strokeStyle = on ? pal.acc : warm ? pal.warn : pal.label2;
    g.stroke();
    g.translate(X - 7, Y - 7);
    g.scale(14 / 24, 14 / 24);
    g.lineWidth = 2.1;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = on || warm ? (pal.dark ? '#0b0c10' : '#fff') : pal.label;
    for (const d of iconD(name)) g.stroke(new Path2D(d));
    g.restore();
  }
  // what is being placed or dragged now (to highlight the places)
  const active = (): HaDevice | null =>
    placing || (drag?.moved ? drag.d : null) || (listDrag?.dragging ? listDrag.d : null);
  m.draw = () => {
    const g = v().ctx;
    hits = [];
    // placing or dragging: suitable openings — accented, the one under the pointer — thicker; for an air conditioner — the side under the pointer
    {
      const d = active();
      if (d && onItem(d)) drawApplianceTargets(g, d);
      else if (d) {
        if (kind(d) === 'ac') {
          if (hover?.wall) {
            const w = hover.wall;
            g.strokeStyle = pal.acc;
            g.lineWidth = 5;
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(...v().S(w.a));
            g.lineTo(...v().S(w.b));
            g.stroke();
            g.lineCap = 'butt';
          }
        } else
          for (const o of plan().openings) {
            if (!fits(d, o)) continue;
            const c = openingCoords(plan().rooms, o);
            if (!c) continue;
            const on = hover?.o === o;
            g.strokeStyle = pal.acc;
            g.globalAlpha = on ? 1 : 0.45;
            g.lineWidth = on ? 7 : 4;
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(...v().S(c.a));
            g.lineTo(...v().S(c.b));
            g.stroke();
            g.globalAlpha = 1;
            g.lineCap = 'butt';
          }
      }
    }
    // a curtain or a sensor is dragged — the icon follows the pointer (the air conditioner moves by itself, together with the object)
    const ghost = drag?.moved && !split(drag.d) ? drag : listDrag?.dragging && listDrag.at ? listDrag : null;
    const represented = new Set<string>();
    for (const rec of plan().devices || []) {
      const d = byE(rec.entity);
      if (d && rec.furn) represented.add(rec.furn);
      if (!d || !recOf(plan(), d.entity) || ghost?.d.entity === d.entity) continue;
      const q = spotOf(rec);
      if (!q) continue;
      const [X, Y] = v().S(q);
      const k = kind(d);
      const warm = k === 'contact' && contactView(ha().entity?.(d.entity)).open;
      badge(g, X, Y, iconOf(d), sel().device === d.entity, warm);
      hits.push({e: d.entity, X, Y});
    }
    // a switch on the item it powers: its icon on the item's middle; a switch of nothing the catalog has: at its spot (D-147)
    for (const sw of switchesHere()) {
      const item = itemOfSwitch(sw.entity);
      if (item) represented.add(item.id);
      const spot = switchSpotOf(sw.entity);
      if (!spot || ghost?.d.entity === sw.entity) continue;
      const [X, Y] = v().S(spot);
      badge(g, X, Y, iconOf(asDevice(sw)), sel().device === sw.entity, false);
      hits.push({e: sw.entity, X, Y});
    }
    let selected: {X: number; Y: number; icon: string} | undefined;
    for (const item of plan().furniture) {
      if (represented.has(item.id)) continue;
      const model = deviceLinks(item);
      if (!model || (ed.buildings.active && !separate.some(row => row.item.id === item.id))) continue;
      const [X, Y] = v().S([item.x, item.y]);
      if (sel().furn === item.id) selected = {X, Y, icon: modelIcon(model)};
      else badge(g, X, Y, modelIcon(model), false, false);
      hits.push({e: item.id, model: true, X, Y});
    }
    if (selected) badge(g, selected.X, selected.Y, selected.icon, true, false);
    if (ghost?.at) {
      g.globalAlpha = 0.9;
      badge(g, ghost.at[0], ghost.at[1], iconOf(ghost.d), true, false);
      g.globalAlpha = 1;
    }
  };
  // A switch being put: the items of its kind outlined (a towel rail for a towel rail's switch), the one under the pointer
  // thicker; elsewhere its own model's outline follows the pointer (a kettle), standing on what is under it.
  function drawApplianceTargets(g: CanvasRenderingContext2D, d: HaDevice): void {
    const spot = hover?.spot;
    g.save();
    g.lineJoin = 'round';
    g.strokeStyle = pal.acc;
    g.fillStyle = pal.acc;
    const outlineOf = (points: Point[]): void => {
      g.beginPath();
      points.map(q => v().S(q)).forEach(([X, Y], i) => (i ? g.lineTo(X, Y) : g.moveTo(X, Y)));
      g.closePath();
    };
    for (const item of kindItems(d)) {
      const under = spot?.item?.id === item.id;
      outlineOf(corners(item));
      if (under) {
        g.globalAlpha = 0.16;
        g.fill();
      }
      g.globalAlpha = under ? 1 : 0.7;
      g.lineWidth = under ? 3 : 1.6;
      g.stroke();
    }
    const model = applianceModel(d);
    const entry = model ? byId(model) : null;
    if (model === 'floorHeat' && spot?.at) {
      const room = floorAt(spot.at);
      if (room) {
        outlineOf(room.polygon);
        g.globalAlpha = 0.16;
        g.fill();
        g.globalAlpha = 1;
        g.stroke();
      }
    }
    if (spot?.at && spot.on) {
      outlineOf(corners(spot.on)); // what it will stand on
      g.globalAlpha = 0.5;
      g.lineWidth = 1.2;
      g.stroke();
    }
    if (spot?.at && entry) {
      const rec = recOf(plan(), d.entity);
      const current = rec?.made
        ? plan().furniture.find(item => item.id === rec.furn && item.model === model)
        : undefined;
      const ghostItem = positionItem(current ?? newApplianceItem(model!)!, spot);
      if (!ghostItem) {
        g.restore();
        return;
      }
      outlineOf(corners(ghostItem));
      g.globalAlpha = 0.18;
      g.fill();
      g.globalAlpha = 0.95;
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
  }
  // the place under the pointer for device d: for an air conditioner — a room side, for the others — a suitable opening
  const targetAt = (
    e: Pick<PlanPointer, 'offsetX' | 'offsetY'>,
    p: Point,
    d: HaDevice,
  ): DeviceHoverTarget | null => {
    if (onItem(d)) {
      const spot = applianceSpotAt(p, d);
      return {spot, item: spot.item ?? null, t: {furn: spot.item?.id ?? ''}}; // a switch goes anywhere: putAtSpot
    }
    if (kind(d) === 'ac') {
      const w = wallAt(p);
      return w ? {wall: w, t: {room: w.room, edge: w.edge, t: w.t}} : null;
    }
    const h = openingAt(e, d);
    return h ? {o: h.o, t: {opening: h.o.id}} : null;
  };
  function hitAt(e: Pick<PlanPointer, 'offsetX' | 'offsetY'>): DeviceBadge | undefined {
    let nearest: DeviceBadge | undefined;
    let distance = BADGE_RADIUS_PX + 1;
    for (const hit of hits) {
      const gap = Math.hypot(e.offsetX - hit.X, e.offsetY - hit.Y);
      if (gap <= distance) {
        nearest = hit;
        distance = gap;
      }
    }
    return nearest;
  }
  m.down = (e, p) => {
    if (placing) {
      const d = placing;
      if (onItem(d)) {
        if (!putAtSpot(d, applianceSpotAt(p, d))) return true; // taken by another switch — keep waiting (Esc to cancel)
        placing = null;
        hover = null;
        ed.sel = {device: d.entity};
        ed.commit();
        return true;
      }
      let r: PlanDevice | null = null;
      if (kind(d) === 'ac') {
        const w = wallAt(p);
        if (w) r = placeOn(plan(), d, {room: w.room, edge: w.edge, t: w.t});
      } else {
        const h = openingAt(e, d);
        if (h) r = placeOn(plan(), d, {opening: h.o.id});
      }
      if (!r) return true; // missed — keep waiting (Esc to cancel)
      placing = null;
      hover = null;
      ed.sel = {device: d.entity};
      ed.commit();
      return true;
    }
    const h = hitAt(e);
    if (h?.model) {
      selectModel(h.e);
      return true;
    }
    const d = h && byE(h.e);
    if (!d) return false;
    const was = sel().device;
    ed.sel = {device: d.entity};
    drag = {d, start: [e.offsetX, e.offsetY], moved: false};
    ed.drag = drag;
    if (was !== d.entity) m.refresh();
    ed.draw();
    return true;
  };
  m.move = (e, p) => {
    if (drag) {
      if (!drag.moved && Math.hypot(e.offsetX - drag.start[0], e.offsetY - drag.start[1]) < 4) return;
      if (!drag.moved) {
        drag.moved = true;
        ed.showCtx(null);
      }
      const nh = targetAt(e, p, drag.d);
      drag.at = [e.offsetX, e.offsetY];
      hover = nh;
      if (split(drag.d)) {
        if (nh && moveTo(plan(), drag.d, nh.t)) ed.update();
        else ed.draw();
      } else ed.draw();
      v().cv.style.cursor = nh ? 'grabbing' : 'no-drop';
      return;
    }
    if (placing) {
      const nh: DeviceHover | null = onItem(placing)
        ? {spot: applianceSpotAt(p, placing)}
        : kind(placing) === 'ac'
          ? {wall: wallAt(p)}
          : openingAt(e, placing);
      const keyOf = (h: DeviceHover | null): string | null =>
        h?.spot?.item?.id ||
        (h?.spot?.at && h.spot.at.join(',')) ||
        h?.o?.id ||
        (h?.wall && h.wall.room + ':' + h.wall.edge) ||
        null;
      if (keyOf(nh) !== keyOf(hover)) {
        hover = nh;
        ed.draw();
      }
      v().cv.style.cursor = nh?.o || nh?.wall || nh?.spot ? 'copy' : 'crosshair';
      return;
    }
    const hit = hitAt(e);
    v().cv.style.cursor = hit?.model ? 'pointer' : hit ? 'move' : 'grab';
  };
  m.up = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    ed.drag = null;
    const ac = split(d.d);
    let ok = false;
    if (d.moved && onItem(d.d)) ok = !!hover?.spot && putAtSpot(d.d, hover.spot);
    else if (d.moved) ok = ac || (!!hover?.t && moveTo(plan(), d.d, hover.t));
    hover = null; // missed — it stays where it was
    if (ok) ed.commit();
    else {
      m.refresh();
      ed.draw();
    }
  };
  m.dragCursor = () => 'grabbing';
  m.cancelDrag = () => {
    drag = null;
    hover = null;
  };
  m.deselect = () => {
    if (placing) {
      placing = null;
      hover = null;
      m.refresh();
      ed.draw();
      return;
    }
    if (sel().device || sel().furn) {
      const restoreFit = sel().furn && v().fitted;
      ed.sel = {};
      m.refresh();
      if (restoreFit) ed.fit();
      else ed.draw();
    }
  };
  m.closeHint = () => {
    if (!placing) return false;
    placing = null;
    hover = null;
    m.refresh();
    ed.draw();
    return true;
  }; // Esc
  m.key = e => {
    if (e.key === 'Escape') {
      m.deselect();
      return;
    }
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    const rec = (plan().devices || []).find(x => x.entity === sel().device);
    if (rec) {
      unplace(plan(), rec);
      ed.sel = {};
      ed.commit();
      return;
    }
    const entity = sel().device;
    if (entity && switchPlaced(plan(), entity)) {
      unplaceSwitch(plan(), entity); // the switch stays on its room's page
      ed.sel = {};
      ed.commit();
    }
  };
  // A car's eight fields would cover its marker if the panel followed the car.
  m.ctxSteady = () => !!sel().furn && innerWidth > 640;
  m.anchor = () => {
    const item = sel().furn && plan().furniture.find(f => f.id === sel().furn);
    if (item) {
      const points = corners(item);
      const xs = points.map(p => p[0]);
      const ys = points.map(p => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    const rec: PlanDevice | null = recOf(plan(), sel().device);
    const entity = sel().device;
    const q: Point | null = rec ? spotOf(rec) : entity ? switchSpotOf(entity) : null;
    return q ? [q[0] - 0.3, q[1] - 0.3, q[0] + 0.3, q[1] + 0.3] : null;
  };
  m.reset = () => {
    placing = null;
    hover = null;
    stepKey = null;
    drag = null;
    listDrag = null;
  };
  m.leave = () => {
    choice = null;
    placing = null;
    hover = null;
    listDrag = null;
    $('side').classList.remove('aside');
  };
  m.available = () =>
    devs().some(d => roomOfArea(plan(), d.area)) || switchesHere().some(sw => roomOfArea(plan(), sw.area));
  m.placing = () => placing; // for tests
  m.counts = () => {
    const c = {air: 0, ac: 0, cover: 0, contact: 0};
    for (const d of devs()) c[appliance(d) ? 'air' : (kind(d) as keyof typeof c)]++; // devs() holds only the kinds the model places
    return {...c, switch: switchesHere().length};
  }; // for the wizard question
  // Place automatically: devices on their spots, and switches on the one item of their kind in their room.
  const placeAll = (target: Plan): number =>
    autoPlace(target, devs(), e => ha().entity?.(e)) + autoBindSwitches(target, switchesHere());

  // ---------- panel above the selection ----------
  function selectModel(id: string): void {
    placing = null;
    choice = null;
    hover = null;
    ed.select('furn', id);
    if (innerWidth <= 640 && v().fitted) ed.fit();
  }

  function modelRow(model: ModelDevice): HTMLElement {
    const linked = !!model.entities.length;
    const selected = sel().furn === model.item.id;
    const warning = model.missing.length > 0;
    const title = [model.name, model.text, ...model.missing].join(' · ');
    const row =
      el(`<div class="row device two-lines model-device ${linked ? 'on' : ''} ${selected ? 'sel' : ''}" title="${esc(title)}">
      <span class="dev-ic">${icon(model.icon, 15)}</span><span class="nm">${esc(model.name)}</span>
      <small>${esc(model.text)}</small></div>`);
    row.dataset.item = model.item.id;
    row.insertAdjacentHTML(
      'beforeend',
      warning
        ? icon('alert', 15, 'missing')
        : linked
          ? icon('check', 14)
          : `<em class="chip">${esc(t('Set up|device'))}</em>`,
    );
    row.onclick = () => selectModel(model.item.id);
    return row;
  }

  function showLinks(line: HTMLElement, model?: ModelDevice): void {
    if (!model) {
      ed.showCtx([line]);
      return;
    }
    const settings = modelSettings(ed, model);
    settings.classList.add('model-settings');
    const warning = el('<small class="model-warning warn"></small>');
    updateWarning(warning, model);
    ed.showCtx([line, warning, settings]);
  }

  function updateWarning(warning: HTMLElement, model: ModelDevice): void {
    warning.hidden = !model.missing.length;
    warning.textContent = [t('Unavailable'), ...model.missing].join(' · ');
  }

  function modelPanel(model: ModelDevice): void {
    const line = el(`<div class="line model-heading"><span class="dev-ic">${icon(model.icon, 16)}</span>
      <b>${esc(model.name)}</b><small>${esc(model.text)}</small></div>`);
    const close = el(
      `<button class="ib" title="${esc(t('Close'))}" aria-label="${esc(t('Close'))}">${icon('x', 15)}</button>`,
    );
    close.onclick = () => m.deselect();
    line.append(close);
    showLinks(line, model);
  }

  function ctxPanel(): void {
    const model = separate.find(row => row.item.id === sel().furn);
    // Receiving a reading must not close an open selector or erase a name being typed.
    if (updatingReadings && $('ctx').querySelector('.model-settings')) {
      const source = model ?? attached.get(sel().device ?? '');
      if (source) {
        const status = $('ctx').querySelector('.line small');
        const device = !model && byE(sel().device);
        if (status) status.textContent = device ? stateText(device) : source.text;
        const warning = $('ctx').querySelector<HTMLElement>('.model-warning');
        if (warning) updateWarning(warning, source);
        return;
      }
    }
    if (model) return modelPanel(model);
    const d = byE(sel().device);
    if (d && isSwitch(d) && switchPlaced(plan(), d.entity)) {
      switchPanel(d);
      return;
    }
    const rec = d && recOf(plan(), d.entity);
    if (!d || !rec) {
      ed.showCtx(null);
      return;
    }
    const line = el(
      `<div class="line"><span class="dev-ic">${icon(iconOf(d), 15)}</span><b>${esc(d.name)}</b><small>${esc(stateText(d))}</small></div>`,
    );
    const del = el(
      `<button class="ib bad" title="${esc(t('Remove from model (Delete)'))}">${icon('trash', 15)}</button>`,
    );
    del.onclick = () => {
      unplace(plan(), rec);
      ed.sel = {};
      ed.commit();
    };
    if (appliance(d) || split(d)) line.append(modelChip(d));
    line.append(el('<span class="sep"></span>'));
    if (rec.opening && kind(d) === 'contact') line.append(tryButton(ed, rec.opening));
    line.append(gearOf(d, spotOf(rec)), del);
    showLinks(line, attached.get(d.entity));
  }
  // A switch on its item: its name and state, what it powers (a chip: the choice), and taking it off the item.
  function switchPanel(d: HaDevice): void {
    const line = el(
      `<div class="line"><span class="dev-ic">${icon(iconOf(d), 15)}</span><b>${esc(d.name)}</b><small>${esc(stateText(d))}</small></div>`,
    );
    const chip = kindChip(d, false);
    const off = el(
      `<button class="ib bad" title="${esc(t('Remove from model (Delete)'))}">${icon('trash', 15)}</button>`,
    );
    off.onclick = () => {
      unplaceSwitch(plan(), d.entity);
      ed.sel = {};
      ed.commit();
    };
    line.append(chip, el('<span class="sep"></span>'), gearOf(d, switchSpotOf(d.entity)), off);
    showLinks(line, attached.get(d.entity));
  }
  /** What a press on the device does; spot: where it stands, for one whose room Home Assistant does not know. */
  function gearOf({entity}: HaDevice, spot: Point | null): HTMLElement {
    const room = spot && floorAt(spot);
    return pressGear(ed, {room: room?.id ?? null, device: entity});
  }

  function modelChip(device: HaDevice): HTMLButtonElement {
    const name = (model: string): string =>
      model === 'floorHeat' ? t('Underfloor heating') : t(byId(model)?.name ?? 'Choose a model');
    const current = split(device) ? 'aircon' : selectionModel(device);
    const chip = el<HTMLButtonElement>(
      `<button class="chip kind" title="${esc(t('Choose a model'))}">${esc(name(current))}</button>`,
    );
    chip.onpointerdown = event => event.stopPropagation();
    chip.onclick = event => {
      event.stopPropagation();
      const content = el(
        `<div class="kind-pick"><div class="menu-head"><b>${esc(t('Choose a model'))}</b><small>${esc(device.name)}</small></div></div>`,
      );
      const grid = el('<div class="kind-grid"></div>');
      const models = climateModels(device);
      // whatever its name says: a thermostat that cools can stand for the air conditioner it runs
      const options = kind(device) === 'ac' ? ['aircon', ...models] : models;
      for (const model of options) {
        const button = el<HTMLButtonElement>(
          `<button class="${model === current ? 'cur' : ''}"><span>${esc(name(model))}</span></button>`,
        );
        button.onclick = () => {
          closePop();
          placing = device;
          choice = {device, model};
          ed.sel = {};
          hover = null;
          m.refresh();
          ed.draw();
        };
        grid.append(button);
      }
      content.append(grid);
      panelPop(chip, content, 'kind-pop');
    };
    return chip;
  }
  // ---------- what a switch powers ----------
  // The chip with a switch's kind, or "What does it power?" while not known; a click opens the choice. In the narrow row of
  // the list the kind's short name ("Kitchen"), in the panel of the switch selected its whole name ("Kitchen appliance").
  function kindChip(d: HaDevice, short: boolean): HTMLButtonElement {
    const kindNow = kindInfo(kindOfSwitch(d));
    let label: string;
    if (kindNow) label = short ? t(kindNow.chip) : t(kindNow.name);
    else label = short ? t('Choose|switch chip') : t('What does it power?');
    const chip = el<HTMLButtonElement>(
      `<button class="chip kind ${kindNow ? '' : 'unknown'}" title="${esc(t('What it powers'))}" aria-label="${esc(t('What it powers'))}">${esc(label)}</button>`,
    );
    chip.onpointerdown = e => e.stopPropagation(); // not a drag of its row
    chip.onclick = e => {
      e.stopPropagation(); // not a click on its row
      kindPicker(chip, d);
    };
    return chip;
  }
  // The choice of what a switch powers, the most common first, and "Ask before turning off" under it (a fridge's switch
  // asks by default: a tap by mistake would spoil the food).
  function kindPicker(anchor: HTMLElement, d: HaDevice): void {
    const sw = switchOf(d);
    if (!sw) return;
    const content = el('<div class="kind-pick"></div>');
    content.appendChild(
      el(`<div class="menu-head"><b>${esc(t('What does it power?'))}</b><small>${esc(d.name)}</small></div>`),
    );
    const grid = el('<div class="kind-grid"></div>');
    const current = kindOfSwitch(d);
    for (const info of SWITCH_KINDS) {
      const button = el<HTMLButtonElement>(
        `<button class="${info.id === current ? 'cur' : ''}">${icon(info.icon, 15)}<span>${esc(t(info.name))}</span></button>`,
      );
      button.onclick = () => {
        closePop();
        chooseKind(sw, info.id);
      };
      grid.appendChild(button);
    }
    content.appendChild(grid);
    content.appendChild(el('<hr>'));
    const askNow = asksFirst(sw, noteOf(plan(), sw.entity));
    const askRow = el(
      `<label class="menu-row check ask-first"><span>${esc(t('Ask before turning off'))}</span><input type="checkbox"${askNow ? ' checked' : ''}></label>`,
    );
    const askBox = askRow.querySelector('input')!; // the label above holds one
    askBox.onchange = () => {
      const note = noteOf(plan(), sw.entity);
      const byKind = !!kindInfo(kindOf(sw, note))?.ask;
      const asks = askBox.checked;
      tellSwitch(plan(), sw.entity, {ask: asks === byKind ? undefined : asks}); // as its kind asks: nothing to keep
      ed.commit();
    };
    content.appendChild(askRow);
    panelPop(anchor, content, 'kind-pop');
  }
  // A kind chosen. "Light" makes it a lamp on its relay, set up in "Lights" from then on; any other is kept in the plan.
  function chooseKind(sw: HaSwitch, kindId: SwitchKind): void {
    if (kindId === 'light') {
      makeLampOfSwitch(plan(), sw);
      if (sel().device === sw.entity) ed.sel = {};
      ed.commit();
      ed.banner(t('“{0}” is a light now: it’s in Lights.', sw.name), [
        [t('Open Lights'), () => ed.setMode('lights')],
        [t('Got it'), () => ed.banner()],
      ]);
      return;
    }
    tellSwitch(plan(), sw.entity, {kind: kindId});
    ed.commit();
  }

  // ---------- top row and list ----------
  // On a phone the list lies over the plan: out of the way while a device waits for its spot, back once it has one.
  const makeRoom = (): void => {
    $('side').classList.toggle('aside', !!(placing || sel().furn) && ed.mode === m);
  };
  m.refresh = () => {
    if (ed.mode !== m) return;
    makeRoom();
    const tools = $('tools');
    tools.innerHTML = '';
    tools.appendChild(ed.selectButton());
    const D = devs();
    const S = switchesHere().map(asDevice);
    const owners = new Map<string, string>();
    for (const device of D) {
      const id = recOf(plan(), device.entity)?.furn;
      if (id) owners.set(id, device.entity);
    }
    for (const sw of S) {
      const item = itemOfSwitch(sw.entity);
      if (item) owners.set(item.id, sw.entity);
    }
    const models = modelDevices(plan(), ha()).filter(({item, area}) =>
      ed.buildings.point([item.x, item.y], area),
    );
    ({separate, attached} = splitModelDevices(models, owners));
    // The button is there only while it would place something (the owner: it stayed after a press that placed nothing):
    // cameras, valves and leak sensors are not placed by it, nor a curtain whose room has no window, so a device without a
    // place is not enough. It is tried on a copy of the plan.
    const placeable = placeAll(structuredClone(plan()));
    if (placing) {
      tools.appendChild(el(`<span class="hint">${esc(want(placing))}</span>`));
      const c = el(`<button class="soft">${t('Cancel')}</button>`);
      c.onclick = () => m.closeHint();
      tools.appendChild(c);
    } else if (placeable) {
      const b = el(
        `<button class="primary" title="${esc(t('Air conditioners go on a free wall, curtains on windows, sensors on their room’s windows and doors, a switch on the one thing of its kind in its room'))}">${icon('sparkles', 15)}${t('Place automatically')}</button>`,
      );
      b.onclick = () => {
        ed.versions.mark('before', 'autoDevices');
        const placed = placeAll(plan());
        ed.commit();
        ed.banner(t('Placed {0, plural, one {# device} other {# devices}}. Move any that are off.', placed), [
          [t('Got it'), () => ed.banner()],
        ]);
      };
      tools.appendChild(b);
    }
    const side = $('side-body');
    side.innerHTML = '';
    const linked = (model: ModelDevice): boolean => model.entities.length > 0;
    const on = [...D, ...S].filter(inModel).length + separate.filter(linked).length;
    ed.sideHead(t('Devices'), D.length || S.length || separate.length ? t('{0} in the model', on) : '');
    if (!D.length && !S.length && !separate.length) {
      side.appendChild(
        el(
          `<p class="empty">${ed.buildings.active ? t('No devices in this building.') : t('Home Assistant has no air conditioners, curtains, door/window sensors or switches.')}</p>`,
        ),
      );
      lightSwitchesLine(side);
      stepBanner();
      ctxPanel();
      return;
    }
    const byName = (a: {name: string}, b: {name: string}): number =>
      a.name.localeCompare(b.name, undefined, {numeric: true});
    for (const ar of ed.sortAreas(new Set([...D, ...S, ...separate].map(d => d.area || '')))) {
      const ds = D.filter(d => (d.area || '') === ar).sort(byName);
      const ss = S.filter(d => (d.area || '') === ar).sort(byName);
      const models = separate.filter(model => model.area === ar).sort(byName);
      const switchedModels = ss.filter(sw => attached.has(sw.entity)).length;
      const n = ds.filter(inModel).length + models.filter(linked).length + switchedModels;
      const total = ds.length + models.length + switchedModels;
      const ownRoom = plan().rooms.find(room => 'room:' + room.id === ar);
      const room = ownRoom || roomOfArea(plan(), ar);
      // the count is of the devices to place; a switch needs no place, an area of switches alone has none
      const body = section(side, 'dev:' + ar, ownRoom?.name || (ar ? ed.areaName(ar) : t('No area')), {
        count: total ? `${n}/${total}` : '',
        open: !!room || !ar || !!models.length,
      });
      for (const model of models) body.append(modelRow(model));
      // why it is not in the model: a curtain needs a window (or a glazed door) in its room
      const why = (d: HaDevice): string =>
        room && kind(d) === 'cover' && !coverSpotsIn(plan(), room) ? t('no window') : t('not in the model');
      if (!room && ds.length)
        body.appendChild(
          el(`<p class="empty">${t('This area isn’t on the plan — click a device, then its spot.')}</p>`),
        );
      for (const d of ds) {
        if (appliance(d) || split(d)) {
          body.appendChild(applianceRow(d));
          if (placing?.entity === d.entity && appliance(d)) body.appendChild(placingNote(d));
          continue;
        }
        const placed = !!recOf(plan(), d.entity);
        const cur = placing?.entity === d.entity || sel().device === d.entity;
        const row =
          el(`<div class="row device two-lines ${placed ? 'on' : ''} ${cur ? 'sel' : ''}" title="${esc(placed ? t('In the model · click to select, drag to move') : t('Drag onto the plan, or click and then pick a spot'))}">
          <span class="dev-ic">${icon(iconOf(d), 15)}</span><span class="nm">${esc(d.name)}</span><small>${esc(stateText(d))}</small>${placed ? icon('check', 14) : `<em>${esc(why(d))}</em>`}</div>`);
        row.onpointerdown = e => {
          if (e.button !== 0) return;
          e.preventDefault();
          listDrag = {d, x: e.clientX, y: e.clientY};
        };
        row.onclick = () => {
          if (dropOk) {
            dropOk = false;
            return;
          }
          if (placed) {
            ed.sel = {device: d.entity};
            placing = null;
          } else {
            placing = d;
            ed.sel = {};
          }
          hover = null;
          m.refresh();
          ed.draw();
        };
        body.appendChild(row);
      }
      for (const d of ss) {
        body.appendChild(applianceRow(d));
        if (placing?.entity === d.entity) body.appendChild(placingNote(d));
      }
    }
    lightSwitchesLine(side);
    stepBanner();
    ctxPanel();
  };
  // A switch's row: its kind's icon, name and state, the chip of what it powers, a tick while it is on its item. Dragged onto
  // the plan, or clicked and then the item: it powers that item. On its item a click selects it.
  function applianceRow(d: HaDevice): HTMLElement {
    const placed = inModel(d);
    const cur = placing?.entity === d.entity || sel().device === d.entity;
    const tip = placed
      ? t('In the model · click to select, drag to move')
      : t('Drag onto the plan, or click and then pick a spot');
    const row =
      el(`<div class="row device switch ${isSwitch(d) ? '' : 'appliance'} ${placed ? 'on' : ''} ${cur ? 'sel' : ''}" title="${esc(tip)}">
      <span class="dev-ic">${icon(iconOf(d), 15)}</span><span class="nm">${esc(d.name)}</span><small>${esc(stateText(d))}</small></div>`);
    const model = attached.get(d.entity);
    if (model?.entities.length) {
      const reading = find(row, 'small');
      reading.textContent += ' · ' + model.text;
      reading.title = [reading.textContent, ...model.missing].join(' · ');
    }
    row.appendChild(isSwitch(d) ? kindChip(d, true) : modelChip(d));
    if (placed)
      row.insertAdjacentHTML(
        'beforeend',
        model?.missing.length ? icon('alert', 15, 'missing') : icon('check', 14),
      );
    row.onpointerdown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      listDrag = {d, x: e.clientX, y: e.clientY};
    };
    row.onclick = () => {
      if (dropOk) {
        dropOk = false;
        return;
      }
      choice = null;
      if (placed) {
        ed.sel = {device: d.entity};
        placing = null;
      } else if (placing?.entity === d.entity) {
        placing = null; // a second click on its row: never mind
      } else {
        placing = d;
        ed.sel = {};
      }
      hover = null;
      m.refresh();
      ed.draw();
    };
    return row;
  }
  // Under the row of a switch being put: what to click, where the eye is (the owner clicked a kettle and saw nothing happen:
  // the only words were in the bar at the bottom). Its model goes where it stands, or its icon when the catalog has none.
  function placingNote(d: HaDevice): HTMLElement {
    const model = applianceModel(d);
    const entry = model ? byId(model) : null;
    const hasKindItems = kindItems(d).length > 0;
    let text: string;
    if (model === 'floorHeat') text = t('Click the room with underfloor heating');
    else if (entry && hasKindItems)
      text = t(
        'Click where it stands: its model ({0}) appears there and shows when it’s on. Or click one outlined on the plan.',
        t(entry.name),
      );
    else if (entry)
      text = t('Click where it stands: its model ({0}) appears there and shows when it’s on.', t(entry.name));
    else if (hasKindItems)
      text = t('Click what it powers, outlined on the plan, or where it is: its icon shows when it’s on.');
    else text = t('Click where it is: its icon appears there and shows when it’s on.');
    const note = el(`<p class="switch-placing">${esc(text)} </p>`);
    const cancel = el<HTMLButtonElement>(`<button>${esc(t('Cancel'))}</button>`);
    cancel.onclick = () => m.closeHint();
    note.appendChild(cancel);
    return note;
  }
  // Under the list: how many of this floor's switches are lights, set up in "Lights" (the owner looking for a switch here
  // finds where it went).
  function lightSwitchesLine(side: HTMLElement): void {
    const lights = haSwitches().filter(
      sw => !sw.part && ed.areaHere(sw.area) && switchStep(sw, noteOf(plan(), sw.entity)) === 'lights',
    );
    const lamps = haSwitches().filter(
      sw => !sw.part && ed.areaHere(sw.area) && isLampSwitch(plan(), sw.entity),
    );
    const count = new Set([...lights, ...lamps].map(sw => sw.entity)).size;
    if (!count) return;
    const line = el(
      `<p class="empty switch-lights">${esc(t('{0, plural, one {# switch is a light} other {# switches are lights}}: they’re in Lights.', count))} </p>`,
    );
    const go = el<HTMLButtonElement>(`<button class="link">${esc(t('Open Lights'))}</button>`);
    go.onclick = () => ed.setMode('lights');
    line.appendChild(go);
    side.appendChild(line);
  }
  // Home Assistant's states redraw the list and the tools; a press on them holds that until it is over, or the button or row
  // redrawn under the pointer gets no click (look/press-hold.ts). The pointer may come up over the plan: the window hears it.
  const refreshForStates = (): void => {
    if (ed.mode !== m || drag || listDrag?.dragging) return;
    updatingReadings = true;
    try {
      m.refresh();
    } finally {
      updatingReadings = false;
    }
  };
  const press = pressHold(refreshForStates);
  addEventListener(
    'pointerdown',
    e => {
      const target = e.target as Element;
      if (target.closest?.('#side-body, #tools')) press.down(e.pointerId);
    },
    {capture: true},
  );
  addEventListener('pointerup', e => press.up(e.pointerId, false), {capture: true});
  addEventListener('pointercancel', e => press.up(e.pointerId, true), {capture: true});
  addEventListener('click', () => press.click(), {capture: true});
  ed.ha?.onState?.(() => {
    if (press.held()) {
      press.defer();
      return;
    }
    refreshForStates();
  });
  // from the list onto the plan: a row is dragged, over the plan the place under the pointer is highlighted, released there — it lands; not dragged — it is a click
  addEventListener('pointermove', e => {
    if (!listDrag || ed.mode !== m) return;
    if (!listDrag.dragging) {
      if (Math.hypot(e.clientX - listDrag.x, e.clientY - listDrag.y) < 6) return;
      listDrag.dragging = true;
      // Keep the chosen model through the drop, even if HA refreshed the row in the meantime.
      if (placing?.entity !== listDrag.d.entity) placing = null;
      ed.sel = {};
      ed.showCtx(null);
    }
    const r = v().cv.getBoundingClientRect();
    const X = e.clientX - r.left;
    const Y = e.clientY - r.top;
    const over =
      X >= 0 &&
      Y >= 0 &&
      X <= r.width &&
      Y <= r.height &&
      document.elementFromPoint(e.clientX, e.clientY) === v().cv;
    listDrag.at = over ? [X, Y] : null;
    hover = over ? targetAt({offsetX: X, offsetY: Y}, v().W([X, Y]), listDrag.d) : null;
    ed.draw();
  });
  addEventListener('pointerup', () => {
    if (!listDrag) return;
    const L = listDrag;
    listDrag = null;
    if (!L.dragging) return;
    // The click that follows this release is not a click on a row. Released over the plan, the click goes to what holds both
    // and never reaches the row to clear this, so it is cleared after that click (the next row clicked lost its click).
    dropOk = true;
    setTimeout(() => {
      dropOk = false;
    });
    const h = hover;
    hover = null;
    const landed = onItem(L.d) ? !!h?.spot && putAtSpot(L.d, h.spot) : !!h?.t && moveTo(plan(), L.d, h.t);
    if (landed) {
      placing = null;
      ed.sel = {device: L.d.entity};
      ed.commit();
    } else {
      m.refresh();
      ed.draw();
    }
  });
  addEventListener('pointercancel', () => {
    if (listDrag) {
      listDrag = null;
      hover = null;
      m.refresh();
      ed.draw();
    }
  });

  // ---------- wizard step ----------
  const wizOn = (): boolean => !!ed.wizard?.get(plan().id)?.dev;
  m.wizardOn = wizOn;
  function stepBanner(): void {
    if (!wizOn()) {
      if (stepKey) {
        stepKey = null;
        if (ed.stepNow()?.mode === m) ed.step(null);
      }
      return;
    }
    const placedDevices = (plan().devices || []).filter(x => recOf(plan(), x.entity)).length;
    const boundSwitches = switchesHere().filter(sw => switchPlaced(plan(), sw.entity)).length;
    const n = placedDevices + boundSwitches + separate.filter(model => model.entities.length).length;
    const key = 'on:' + n;
    if (stepKey === key && ed.stepNow()?.mode === m) return;
    stepKey = key;
    ed.step(
      `${t('Check where the devices are, and what each switch powers.')}<small>${t('Wrong spot? Drag it into place. When you’re done, click “Done”.')}</small>`,
      [
        [
          t('Done'),
          () => {
            ed.wizard.set(plan().id, null);
            stepKey = null;
            ed.step(null);
            m.refresh();
            ed.path.after('devices');
          },
          true,
        ],
      ],
      null,
      {id: 'devices', short: t('Devices in the model: {0}. Check their spots.', n)},
    );
  }
  m.begin = () => {
    placeAll(plan());
    ed.wizard.set(plan().id, {dev: true});
    stepKey = null;
    ed.setMode('devices');
    ed.commit();
    ed.view.focus?.(null);
  };
  return m;
}
