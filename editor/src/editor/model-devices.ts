// One row per physical item. A heater controlled by a thermostat can have a
// second, independent valve reading. Its controls stay on the thermostat row.
import {nameOf} from '../core/catalog.ts';
import {pointIn} from '../core/geometry.ts';
import {markerNames} from '../core/marker-layout.ts';
import {modelLinks, type ModelLinks} from '../core/model-links.ts';
import {roomAt, zoneParts} from '../core/plan.ts';
import {smartState} from '../core/smart-state.ts';
import {carAtHome, chargingSignal, vehicleState} from '../core/vehicle.ts';
import type {FurnitureItem, HaLayer, HassEntityState, Plan, Point, Room} from '../core/types.ts';
import {num, t} from '../i18n/i18n.ts';
import {vehicleNames, vehicleReadings} from './vehicle-links.ts';

export interface ModelDevice extends ModelLinks {
  name: string;
  area: string;
  icon: string;
  text: string;
  missing: string[];
}

const icons: Record<string, string> = {
  car: 'car',
  wallbox: 'zap',
  homeBattery: 'battery',
  solarArray: 'sun',
  wallTablet: 'monitor',
  heatPump: 'flame',
  condenser: 'fan',
  meteo: 'cloud',
  mower: 'gear',
  vacuumBase: 'gear',
  fountain: 'droplet',
};

// Security accessories keep their existing status links in Furniture.
export function deviceLinks(item: FurnitureItem): ModelLinks | undefined {
  if (item.model === 'securityCam' || item.model === 'entryBell' || item.model === 'smartLock') return;
  return modelLinks(item);
}

export function modelIcon({item, kind}: ModelLinks): string {
  return icons[item.model] ?? (kind === 'heating' ? 'flame' : kind === 'light' ? 'bulb' : 'power');
}

function signalText(state: HassEntityState): string {
  const value = state.state.trim();
  const unit = state.attributes.unit_of_measurement;
  if (value && Number.isFinite(Number(value))) {
    const number = Number(value);
    if (unit === 'W' && Math.abs(number) >= 1000) return num(number / 1000) + ' ' + t('kW');
    if (unit === 'kW') return num(number) + ' ' + t('kW');
    return num(number) + (unit === '%' ? '%' : unit ? ' ' + unit : '');
  }
  const action = state.attributes.hvac_action;
  const status = typeof action === 'string' && value !== 'off' ? action : value;
  switch (status) {
    case 'on':
      return t('On|entity');
    case 'off':
      return t('Off|entity');
    case 'open':
      return t('Open');
    case 'closed':
      return t('Closed');
    case 'opening':
      return t('Opening…');
    case 'closing':
      return t('Closing…');
    case 'idle':
      return t('Idle|climate');
    case 'heating':
      return t('Heating');
    case 'cooling':
      return t('Cooling');
    case 'drying':
      return t('Drying');
    case 'fan':
      return t('Fan|mode');
    case 'charging':
      return t('Charging');
    case 'cleaning':
      return t('Cleaning');
    case 'docked':
      return t('Docked');
    case 'paused':
      return t('Pause');
    case 'playing':
      return t('Playing');
    case 'mowing':
      return t('Mowing');
    default:
      return value;
  }
}

type Home = Pick<HaLayer, 'entity' | 'entities' | 'switches'>;

function carText({item}: ModelLinks, readings: Map<string, HassEntityState | null>): string {
  const state = vehicleState(item.vehicle ?? {}, id => readings.get(id));
  const values = vehicleReadings(state);
  if (state.home === false) return [values.home, values.battery].filter(Boolean).join(' · ');
  return (
    [values.battery, values.charging, values.power].filter(Boolean).join(' · ') ||
    values.home ||
    values.range ||
    values.remaining ||
    values.control ||
    t('Unknown state')
  );
}

function areaOf(room: Room, point: Point): string {
  const area = room.zone?.area;
  const parts = area && zoneParts(room);
  if (area && parts && pointIn(point, parts.zone)) return area;
  return room.area || 'room:' + room.id;
}

export function modelDevices(plan: Pick<Plan, 'rooms' | 'furniture'>, ha: Home): ModelDevice[] {
  const models = plan.furniture.flatMap(item => deviceLinks(item) ?? []);
  if (!models.length) return [];
  const cars = models.filter(m => m.kind === 'vehicle');
  const names = vehicleNames(
    cars.map(({item}) => ({name: item.name, links: item.vehicle})),
    ha,
  );
  const meters = new Map(ha.switches().map(sw => [sw.entity, sw.power]));
  // The entity registry can be large. Only an item outside every room needs it.
  let sources: Map<string, string | null> | undefined;
  function sourceArea(ids: string[]): string {
    if (!ids.length) return '';
    sources ??= new Map(ha.entities().map(entity => [entity.entity, entity.area]));
    for (const id of ids) {
      const area = sources.get(id);
      if (area) return area;
    }
    return '';
  }
  return models.map(model => {
    const {item, kind, entities} = model;
    const at: Point = [item.x, item.y];
    const room = roomAt(plan, at);
    const area = room ? areaOf(room, at) : sourceArea(entities);
    const name = kind === 'vehicle' ? names[cars.indexOf(model)] : nameOf(item);
    const readings = new Map(entities.map(id => [id, ha.entity(id)]));
    const missing = entities.filter(id => !smartState(readings.get(id)).ok);
    let text = t('Not linked');
    if (entities.length) {
      const id = entities[0];
      const state = readings.get(id);
      if (missing.length === entities.length) text = t('Unavailable');
      else if (kind === 'vehicle') text = carText(model, readings);
      else if (state) {
        text = signalText(state);
        const meter = meters.get(id);
        const power = meter && ha.entity(meter);
        if (power && smartState(power).ok) text += ' · ' + signalText(power);
      }
    }
    return {...model, area, name, icon: modelIcon(model), text, missing};
  });
}

// A charger's reading already on the
// parked car should not turn that car's single marker into a menu.
export function statusModels(plan: Pick<Plan, 'rooms' | 'furniture'>, ha: Home): ModelDevice[] {
  const furniture = plan.furniture.filter(item => {
    const entity = item.displayEntity;
    if (!entity || entity.startsWith('camera.') || entity.startsWith('lock.')) return false;
    const kind = deviceLinks(item)?.kind;
    if (kind !== 'status' && kind !== 'parts') return false;
    return !!roomAt(plan, [item.x, item.y]);
  });
  const models = modelDevices({rooms: plan.rooms, furniture}, ha);
  const names = markerNames(
    models.map(row => row.name),
    (number, name) => name + ' ' + number,
  );
  for (const [index, model] of models.entries()) model.name = names[index];
  return models.filter(({item, entities}) => {
    if (item.model !== 'wallbox') return true;
    const room = roomAt(plan, [item.x, item.y]);
    return !plan.furniture.some(
      car =>
        car.model === 'car' &&
        car.vehicle &&
        chargingSignal(car.vehicle, entities[0]) &&
        roomAt(plan, [car.x, car.y]) === room &&
        carAtHome(car.vehicle, id => ha.entity(id)) !== false,
    );
  });
}

// A device with a placement already has its own row, drag behaviour and
// controls. Extend that row, retaining a standalone row if the device vanished.
export function splitModelDevices(
  models: ModelDevice[],
  owners: Map<string, string>,
): {
  separate: ModelDevice[];
  attached: Map<string, ModelDevice>;
} {
  const separate: ModelDevice[] = [];
  const attached = new Map<string, ModelDevice>();
  for (const model of models) {
    const owner = owners.get(model.item.id);
    if (owner) attached.set(owner, model);
    else separate.push(model);
  }
  return {separate, attached};
}
