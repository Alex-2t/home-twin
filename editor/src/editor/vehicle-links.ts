import {markerNames} from '../core/marker-layout.ts';
import {vehicleFields, vehicleSource} from '../core/vehicle.ts';
import type {VehicleField, VehicleState} from '../core/vehicle.ts';
import type {HaLayer, VehicleLinks} from '../core/types.ts';
import {num, t} from '../i18n/i18n.ts';

export function vehicleLabels(): Record<VehicleField, string> {
  return {
    home: t('Car at home'),
    battery: t('Battery level'),
    charging: t('Charging status'),
    power: t('Charging power'),
    remaining: t('Time to full'),
    range: t('Driving range'),
    control: t('Charging switch'),
  };
}

type Car = {vehicle?: VehicleLinks; name?: string};

export function vehicleName(car: Car, change: (edit: () => void) => void): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = t('Electric car');
  input.value = car.name ?? '';
  input.onkeydown = event => {
    event.stopPropagation();
    if (event.key === 'Enter') input.blur();
  };
  input.onchange = () =>
    change(() => {
      const name = input.value.trim();
      if (name) car.name = name;
      else delete car.name;
    });
  return input;
}
type Selector = (
  title: string,
  choices: Record<string, string>,
  current: string,
  update: (id: string) => void,
) => void;

/** The two editors share the links, but keep their own selection and undo history. */
export function vehicleSelectors(
  car: Car,
  ha: Pick<HaLayer, 'entities' | 'sensors'>,
  select: Selector,
  change: (edit: () => void) => void,
): void {
  const labels = vehicleLabels();
  const entities = ha.entities();
  // Numeric readings can be diagnostics in HA. A car's battery is still useful here.
  const sensors = ha
    .sensors()
    .filter(s => !s.hidden && s.cat !== 'config')
    .map(({entity, name, area, cls, unit}) => ({entity, name, area, cls, unit, domain: 'sensor'}));
  for (const field of vehicleFields) {
    const current = car.vehicle?.[field] ?? '';
    const choices: Record<string, string> = {'': t('None')};
    const sources = ['home', 'charging', 'control'].includes(field) ? entities : sensors;
    for (const source of sources)
      if (vehicleSource(field, source)) choices[source.entity] = source.name + ' · ' + source.entity;
    if (current && !choices[current]) choices[current] = current;
    select(labels[field], choices, current, id =>
      change(() => {
        const links = {...car.vehicle};
        if (id) links[field] = id;
        else delete links[field];
        if (Object.keys(links).length) car.vehicle = links;
        else delete car.vehicle;
      }),
    );
  }
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && num(hours) + ' ' + t('h'), (!hours || rest) && num(rest) + ' ' + t('min|minutes')]
    .filter(Boolean)
    .join(' ');
}

export function vehicleReadings(state: VehicleState): Partial<Record<VehicleField, string>> {
  const readings: Partial<Record<VehicleField, string>> = {};
  if (state.home !== null) readings.home = state.home ? t('Home') : t('Away|presence');
  if (state.battery !== null) readings.battery = num(state.battery) + '%';
  if (state.charging !== null) readings.charging = state.charging ? t('Charging') : t('Not charging');
  if (state.power !== null) readings.power = num(state.power) + ' ' + t('kW');
  if (state.remaining !== null && state.charging !== false) readings.remaining = duration(state.remaining);
  if (state.range) readings.range = num(state.range.distance) + ' ' + state.range.unit;
  if (state.control !== null) readings.control = state.control ? t('On') : t('Off');
  return readings;
}

export function vehicleNames(
  cars: {name?: string; links?: VehicleLinks}[],
  ha: Pick<HaLayer, 'entity'>,
): string[] {
  return markerNames(
    cars.map(car => {
      const tracker = car.links?.home;
      const friendly = tracker?.startsWith('device_tracker.') && ha.entity(tracker)?.attributes.friendly_name;
      return car.name?.trim() || (typeof friendly === 'string' ? friendly.trim() : '');
    }),
    number => (cars.length > 1 ? t('Car {0}', number) : t('Electric car')),
  );
}
