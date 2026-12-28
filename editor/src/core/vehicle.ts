// Each car can use readings from different devices, including the charger itself.
import {validSignal} from './smart-state.ts';
import type {FurnitureItem, HaEntityItem, HassEntityState, VehicleLinks, Plan} from './types.ts';
import type {SwitchPower} from './switches.ts';

export type VehicleField = keyof VehicleLinks;
const domains: Record<VehicleField, string[]> = {
  home: ['device_tracker', 'binary_sensor'],
  battery: ['sensor'],
  charging: ['binary_sensor', 'sensor', 'switch'],
  power: ['sensor'],
  remaining: ['sensor'],
  range: ['sensor'],
  control: ['switch'],
};
export const vehicleFields = Object.keys(domains) as VehicleField[];

export function chargingSignal(links: VehicleLinks, entity: string): boolean {
  return [links.control, links.charging, links.power].includes(entity);
}

export function validVehicle(value: unknown): value is VehicleLinks {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return vehicleFields.every(field => {
    if (!Object.hasOwn(value, field)) return true;
    const id: unknown = Reflect.get(value, field);
    return validSignal(id) && id !== 'switch.all' && domains[field].includes(id.split('.')[0]);
  });
}

const units: Partial<Record<VehicleField, string[]>> = {
  battery: ['%'],
  power: ['W', 'kW'],
  remaining: ['s', 'min', 'h'],
  range: ['km', 'mi', 'm'],
};

// An unclassified template sensor is fine. Skip unrelated readings with the same unit, such as humidity.
const classes: Partial<Record<VehicleField, string>> = {
  battery: 'battery',
  power: 'power',
  remaining: 'duration',
  range: 'distance',
};

export function vehicleSource(field: VehicleField, source: HaEntityItem): boolean {
  if (!domains[field].includes(source.domain) || source.entity === 'switch.all') return false;
  if (source.domain === 'binary_sensor' && source.cls) {
    return field === 'home'
      ? ['presence', 'occupancy', 'connectivity'].includes(source.cls)
      : ['battery_charging', 'power', 'running'].includes(source.cls);
  }
  if (field === 'charging') return !source.unit && (!source.cls || source.cls === 'enum');
  if (classes[field] && source.cls && source.cls !== classes[field]) return false;
  return !source.unit || !units[field] || units[field].includes(source.unit);
}

type Reader = (id: string) => HassEntityState | null | undefined;

export interface VehicleState {
  home: boolean | null;
  battery: number | null;
  charging: boolean | null;
  power: number | null; // kW
  remaining: number | null; // minutes
  range: {distance: number; unit: string} | null;
  control: boolean | null;
}

export function carAtHome(links: VehicleLinks, read: Reader): boolean | null {
  if (!links.home) return null;
  const location = read(links.home)?.state.trim().toLowerCase();
  // A tracker can name a zone away from home. Unknown and unavailable never remove a car.
  if (!location || ['unknown', 'unavailable', 'none'].includes(location)) return null;
  if (links.home.startsWith('device_tracker.')) return location === 'home';
  return location === 'on' ? true : location === 'off' ? false : null;
}

const STOPPED = [
  'off',
  'idle',
  'stopped',
  'disconnected',
  'complete',
  'fully_charged',
  'not_charging',
  'paused',
  'plugged_in',
];

function chargingNow(status: string | undefined, power: number | null): boolean | null {
  if (status === undefined) return power === null ? null : power > 0;
  if (status === 'on' || status === 'charging') return true;
  return STOPPED.includes(status) ? false : null;
}

/** The other floors have static furniture. Only a departure or arrival changes that list. */
export function parkedFloors(plan: Plan, read: Reader): Plan {
  if (!plan.storeys?.length) return plan;
  let changed = false;
  const storeys = plan.storeys.map(floor => {
    const away = (item: FurnitureItem): boolean =>
      item.model === 'car' && !!item.vehicle && carAtHome(item.vehicle, read) === false;
    if (!floor.furniture.some(away)) return floor;
    changed = true;
    return {...floor, furniture: floor.furniture.filter(item => !away(item))};
  });
  return changed ? {...plan, storeys} : plan;
}

export function vehicleState(links: VehicleLinks, read: Reader): VehicleState {
  const signals: Partial<Record<VehicleField, HassEntityState>> = {};
  for (const field of vehicleFields) {
    const id = links[field];
    if (id && field !== 'home') signals[field] = read(id) ?? undefined;
  }
  const measurement = (field: VehicleField): number | null => {
    const state = signals[field];
    if (!state?.state.trim()) return null;
    const unit = state.attributes.unit_of_measurement;
    if (unit && !units[field]?.includes(unit)) return null;
    const number = Number(state.state);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };
  const status = (field: VehicleField): string => signals[field]?.state.trim().toLowerCase() ?? '';
  const home = carAtHome(links, read);
  const battery = measurement('battery');
  const watts = measurement('power');
  const power =
    watts === null ? null : signals.power?.attributes.unit_of_measurement === 'kW' ? watts : watts / 1000;
  const duration = measurement('remaining');
  const timeUnit = signals.remaining?.attributes.unit_of_measurement;
  const distance = measurement('range');
  const toggle = status('control');
  const control = toggle === 'on' ? true : toggle === 'off' ? false : null;
  // A switch that allows charging does not tell whether current is flowing.
  const charging = chargingNow(links.charging ? status('charging') : undefined, power);
  return {
    home,
    battery: battery !== null && battery <= 100 ? battery : null,
    charging,
    power,
    remaining:
      duration === null
        ? null
        : Math.round(duration * (timeUnit === 'h' ? 60 : timeUnit === 's' ? 1 / 60 : 1)),
    range: distance === null ? null : {distance, unit: signals.range?.attributes.unit_of_measurement || 'km'},
    control,
  };
}

export function vehiclePower(links: VehicleLinks, read: Reader): SwitchPower {
  const {home, charging} = vehicleState(links, read);
  return {icon: 'car', on: home !== false && charging === true, ok: charging !== null, away: home === false};
}

/** Only a dashboard hides an absent car. Its parking spot stays editable. */
export function parked(item: {model: string; power?: SwitchPower}): boolean {
  return item.model !== 'car' || !item.power?.away;
}
