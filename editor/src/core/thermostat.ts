// A climate entity supplies both a selected mode and, optionally, what the equipment is doing.
// Keep these separate: a thermostat left in heat can be idle for most of the day.
import type {HassAttributes, HassEntityState} from './types.ts';

export const DEFAULT_MIN_TEMP_C = 7;
export const DEFAULT_MAX_TEMP_C = 35;
// ClimateEntityFeature in homeassistant/components/climate/const.py. Older integrations may omit the mask.
const TARGET = 1;
const RANGE = 2;
const HUMIDITY = 4;
const FAN = 8;
const PRESET = 16;
const SWING = 32;
const TURN_OFF = 128;
const TURN_ON = 256;
const HORIZONTAL = 512;

type ClimateEntity = Pick<HassEntityState, 'state'> & {attributes?: HassAttributes};
export interface Thermostat {
  status: 'available' | 'unavailable';
  on: boolean;
  mode?: string;
  action?: string;
  unit: string;
  current?: number;
  temperature?: number;
  low?: number;
  high?: number;
  min: number;
  max: number;
  step: number;
  currentHumidity?: number;
  humidity?: number;
  minHumidity: number;
  maxHumidity: number;
  humidityStep: number;
  modes: string[];
  fan?: string;
  fans: string[];
  preset?: string;
  presets: string[];
  swing?: string;
  swings: string[];
  horizontal?: string;
  horizontals: string[];
  canTemperature: boolean;
  canRange: boolean;
  canHumidity: boolean;
  canPower: boolean;
}

const numeric = (value?: number): number | undefined => (Number.isFinite(value) ? value : undefined);
const percent = (value?: number): number | undefined =>
  value != null && value >= 0 && value <= 100 ? numeric(value) : undefined;
const label = (value?: string): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;
const choices = (values?: string[]): string[] =>
  Array.isArray(values) ? values.filter(value => label(value)) : [];

export function thermostatState(entity: ClimateEntity | null | undefined): Thermostat {
  const available = !!entity && !['unknown', 'unavailable', ''].includes(entity.state);
  const mode = available ? entity.state : undefined;
  const on = available && mode !== 'off';
  const attr = available ? (entity.attributes ?? {}) : {};
  const supports = (flag: number): boolean =>
    attr.supported_features == null || !!(attr.supported_features & flag);
  const unit = attr.temperature_unit === '°F' ? '°F' : '°C';
  const min = numeric(attr.min_temp) ?? (unit === '°F' ? 45 : DEFAULT_MIN_TEMP_C);
  const max = numeric(attr.max_temp) ?? (unit === '°F' ? 95 : DEFAULT_MAX_TEMP_C);
  const step = numeric(attr.target_temp_step);
  const low = numeric(attr.target_temp_low);
  const high = numeric(attr.target_temp_high);
  const temperature = mode === 'fan_only' ? undefined : numeric(attr.temperature);
  const range =
    mode !== 'fan_only' &&
    low != null &&
    high != null &&
    low <= high &&
    (mode === 'heat_cool' || temperature == null || !supports(TARGET));
  const minHumidity = percent(attr.min_humidity) ?? 30;
  const maxHumidity = percent(attr.max_humidity) ?? 99;
  const humidity = percent(attr.humidity);
  const humidityStep = numeric(attr.target_humidity_step);
  return {
    status: available ? 'available' : 'unavailable',
    on,
    mode,
    unit,
    action: on ? label(attr.hvac_action) : undefined,
    current: numeric(attr.current_temperature),
    temperature: range ? undefined : temperature,
    low: range ? low : undefined,
    high: range ? high : undefined,
    min,
    max,
    step: step && step > 0 ? step : unit === '°F' ? 1 : 0.5,
    currentHumidity: percent(attr.current_humidity),
    humidity,
    minHumidity,
    maxHumidity,
    humidityStep: humidityStep && humidityStep > 0 ? humidityStep : 1,
    modes: choices(attr.hvac_modes),
    fan: label(attr.fan_mode),
    fans: supports(FAN) ? choices(attr.fan_modes) : [],
    preset: label(attr.preset_mode),
    presets: supports(PRESET) ? choices(attr.preset_modes) : [],
    swing: label(attr.swing_mode),
    swings: supports(SWING) ? choices(attr.swing_modes) : [],
    horizontal: label(attr.swing_horizontal_mode),
    horizontals: supports(HORIZONTAL) ? choices(attr.swing_horizontal_modes) : [],
    canTemperature: on && !range && supports(TARGET) && temperature != null && max > min,
    canRange: on && range && supports(RANGE) && low >= min && high <= max && max > min,
    canHumidity:
      on &&
      supports(HUMIDITY) &&
      humidity != null &&
      humidity >= minHumidity &&
      humidity <= maxHumidity &&
      maxHumidity > minHumidity,
    canPower: available && supports(on ? TURN_OFF : TURN_ON),
  };
}

export interface ClimateCommand {
  service: string;
  data: Record<string, string | number>;
}

// Check each command against the latest state. A preset may have replaced the dial with a range.
export function climateCommand(s: Thermostat, field: string, value: string | number): ClimateCommand | null {
  if (s.status !== 'available') return null;
  if (field === 'power') return s.canPower ? {service: s.on ? 'turn_off' : 'turn_on', data: {}} : null;
  if (!s.on && field !== 'hvac_mode') return null;
  if (typeof value === 'string') {
    const options: Record<string, string[]> = {
      hvac_mode: s.modes,
      fan_mode: s.fans,
      preset_mode: s.presets,
      swing_mode: s.swings,
      swing_horizontal_mode: s.horizontals,
    };
    if (!Object.hasOwn(options, field) || !options[field].includes(value)) return null;
    return {service: 'set_' + field, data: {[field]: value}};
  }
  if (!Number.isFinite(value)) return null;
  const humidity = field === 'humidity';
  const min = humidity ? s.minHumidity : s.min;
  const max = humidity ? s.maxHumidity : s.max;
  const step = humidity ? s.humidityStep : s.step;
  const next = Number(Math.max(min, Math.min(max, min + Math.round((value - min) / step) * step)).toFixed(3));
  if (humidity && s.canHumidity) return {service: 'set_humidity', data: {humidity: next}};
  if (field === 'temperature' && s.canTemperature)
    return {service: 'set_temperature', data: {temperature: next}};
  if ((field === 'low' || field === 'high') && s.canRange && s.low != null && s.high != null) {
    const low = field === 'low' ? next : s.low;
    const high = field === 'high' ? next : s.high;
    if (low <= high)
      return {service: 'set_temperature', data: {target_temp_low: low, target_temp_high: high}};
  }
  return null;
}
