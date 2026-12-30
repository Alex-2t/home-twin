// The dashboard compares room sensors, never thermostat targets.
import {toC} from './sensors.ts';
import {num} from '../i18n/i18n.ts';
import type {RoomClimate, SensorContext} from './types.ts';

export const mapMetrics = ['t', 'h', 'co2'] as const;
export type MapMetric = (typeof mapMetrics)[number];
export interface MapRoom {
  id: string;
  sens: RoomClimate;
}

export interface Comfort {
  low: number;
  high: number;
  dry: number;
  wet: number;
  co2: number;
}

export const defaultComfort: Comfort = {low: 20, high: 24, dry: 40, wet: 60, co2: 1000};

export function validComfort(value: unknown): value is Comfort {
  if (!value || typeof value !== 'object') return false;
  const {low, high, dry, wet, co2} = value as Partial<Comfort>;
  return (
    typeof low === 'number' &&
    typeof high === 'number' &&
    low >= -40 &&
    low < high &&
    high <= 60 &&
    typeof dry === 'number' &&
    typeof wet === 'number' &&
    dry >= 0 &&
    dry < wet &&
    wet <= 100 &&
    typeof co2 === 'number' &&
    co2 >= 1 &&
    co2 <= 100000
  );
}

export interface MapTemperature {
  text: string;
  unit: '°C' | '°F';
}

export interface LayerReading {
  temperature?: MapTemperature;
  label: string;
  color: string;
  deviation?: {direction: 'above' | 'below'; amount: string};
  /** Continuous readings in a common unit, even on a floor with mixed sensors. */
  value: number;
}

export interface FloorReadings {
  rooms: Map<string, LayerReading>;
  fahrenheit: boolean;
  fromHome: boolean;
  average: string;
  low?: string;
  high: string;
}

function tint(scale: string[], fraction: number): string {
  const position = fraction * (scale.length - 1);
  const lower = Math.min(Math.floor(position), scale.length - 2);
  const channels = [1, 3, 5].map(offset => {
    const channel = (i: number): number => parseInt(scale[i].slice(offset, offset + 2), 16);
    return Math.round(channel(lower) + (channel(lower + 1) - channel(lower)) * (position - lower))
      .toString(16)
      .padStart(2, '0');
  });
  return '#' + channels.join('');
}

function deviation(value: number, [low, high]: [number, number], unit: string): LayerReading['deviation'] {
  const difference = value - Math.min(high, Math.max(low, value));
  // Converting an exact Fahrenheit boundary to Celsius can leave a rounding error.
  if (Math.abs(difference) < 1e-9) return;
  const delta = Math.abs(difference) * (unit === '°F' ? 1.8 : 1);
  return {
    direction: difference > 0 ? 'above' : 'below',
    amount: (delta < 0.01 ? '<' + num(0.01) : num(delta)) + unit,
  };
}

export function floorLayers(
  items: MapRoom[],
  ctx: SensorContext,
  comfort = defaultComfort,
): Map<MapMetric, FloorReadings> {
  const layers = new Map<MapMetric, FloorReadings>();
  const units = new Map(ctx.sensors.map(s => [s.entity, s.unit]));
  // Decide once for the whole house. Changing floors or losing a reading must not change units.
  const configured = ctx.sensors.find(sensor => sensor.displayUnit)?.displayUnit;
  const temperatures = ctx.sensors.filter(sensor => sensor.cls === 'temperature' && sensor.unit);
  const fahrenheit = configured
    ? configured === '°F'
    : temperatures.length > 0 && temperatures.every(sensor => sensor.unit === '°F');
  const unit = fahrenheit ? '°F' : '°C';
  const display = (celsius: number): number => (fahrenheit ? celsius * 1.8 + 32 : celsius);
  const degrees = (value: number, digits?: number): string => num(display(value), digits) + unit;
  const percent = (value: number): string => num(value) + '%';
  const ppm = (value: number): string => num(value) + ' ppm';
  const continuous = (
    metric: MapMetric,
    range: [number, number],
    scale: string[],
    format: (value: number) => string,
    band: [number, number],
  ): void => {
    const [min, max] = range;
    let sum = 0;
    const rooms = new Map<string, LayerReading>();
    for (const room of items) {
      const sensor = room.sens[metric];
      if (!sensor || !Number.isFinite(sensor.v)) continue;
      const value = sensor.v;
      const normalized = metric === 't' ? toC(value, units.get(sensor.entity)) : value;
      // Keep fractions near a limit so a reading of 60.2% does not look
      // exactly on the 60% boundary while its arrow says it is above.
      const temperature: MapTemperature | undefined =
        metric === 't'
          ? {text: num(display(normalized), undefined, {minimumFractionDigits: 1}), unit}
          : undefined;
      const label = temperature ? temperature.text + temperature.unit : format(value);
      sum += normalized;

      const suffix = metric === 't' ? unit : metric === 'h' ? '%' : ' ppm';
      const offset = deviation(normalized, band, suffix);
      const fraction = Math.max(0, Math.min(1, (normalized - min) / (max - min)));
      // Even a slight deviation must be distinct from the muted comfort band.
      const color = !offset ? '#999999' : tint(scale, fraction);
      rooms.set(room.id, {label, temperature, value: normalized, color, deviation: offset});
    }
    const mean = rooms.size ? sum / rooms.size : undefined;
    layers.set(metric, {
      rooms,
      fahrenheit,
      fromHome: configured !== undefined,
      average: mean === undefined ? '—' : metric === 't' ? degrees(mean, 1) : format(Math.round(mean)),
      low: metric === 'co2' ? undefined : format(band[0]),
      high: format(band[1]),
    });
  };
  // The middle half stays close to grey. Colour rises quickly just beyond
  // either limit, so even a small excursion stands out on a furnished floor.
  const band = (low: number, high: number): [number, number] => [
    low - (high - low) / 2,
    high + (high - low) / 2,
  ];
  const {low, high, dry, wet, co2} = comfort;
  continuous(
    't',
    band(low, high),
    ['#568ff0', '#70afff', '#79aff4', '#989ea7', '#a09fa3', '#a49f9c', '#ffa676', '#ffaa78', '#ff824e'],
    degrees,
    [low, high],
  );
  continuous(
    'h',
    band(dry, wet),
    ['#ff9c50', '#ffbb7a', '#ffab70', '#a39f9d', '#9c9fa2', '#999faa', '#79aff4', '#65b0ff', '#4587ff'],
    percent,
    [dry, wet],
  );
  const baseline = Math.min(400, co2 / 2);
  continuous(
    'co2',
    [baseline, 2 * co2 - baseline],
    ['#929fa7', '#9b9fa4', '#ffa676', '#ff9d69', '#ff7143'],
    ppm,
    [-Infinity, co2],
  );
  return layers;
}

// The list and the map share this choice. With no exceptions keep the
// measurements visible, without changing the saved filter.
interface MeasuredRoom<T> {
  room: T;
  reading: LayerReading;
}

export function groupReadings<T extends MapRoom>(
  items: T[],
  data: FloorReadings,
  deviationsOnly: boolean,
): {
  outside: MeasuredRoom<T>[];
  inside: MeasuredRoom<T>[];
  missing: T[];
  filtered: boolean;
  allNormal: boolean;
} {
  const measured = items
    .flatMap(room => {
      const reading = data.rooms.get(room.id);
      return reading ? [{room, reading}] : [];
    })
    .sort((a, b) => b.reading.value - a.reading.value);
  const outside = measured.filter(item => item.reading.deviation);
  const inside = measured.filter(item => !item.reading.deviation);
  const missing = items.filter(room => !data.rooms.has(room.id));
  const filtered = deviationsOnly && outside.length > 0;
  return {outside, inside, missing, filtered, allNormal: inside.length > 0 && !outside.length};
}
