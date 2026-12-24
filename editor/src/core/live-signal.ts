// What a Home Assistant entity can show on a thing of the user's own (core/custom-models.ts): whether it is only on and off,
// or gives numbers, in which unit and between which values. Asked twice: when the user picks the entity for a new model, so
// that the model is drawn with the places it needs (signalProfile), and at every state change, for those places to show it
// (liveReading). Data only: no DOM, no Three.
import {num} from '../i18n/i18n.ts';
import type {HassAttributes, HassEntityState} from './types.ts';

/** The key of an entity's own state among its values; the others are its attributes' names. */
export const STATE_VALUE = 'state';

/** One number an entity gives. */
export interface SignalValue {
  /** STATE_VALUE, or the attribute it is read from. */
  key: string;
  /** What it is, in English: for the drawing model ('humidity', 'target temperature'). */
  what: string;
  /** '%', '°', 'W'…; '' for none. */
  unit: string;
  /** Between which values it goes, where that is known. */
  min?: number;
  max?: number;
  /** How such a value reads, for its display to be drawn wide enough: never the home's own reading, which stays in it. */
  sample: string;
}

/** What an entity can show. */
export interface SignalProfile {
  /** It is on or off (a switch, a fan); false: it only measures. */
  onOff: boolean;
  values: SignalValue[];
}

/** A value as it is now. */
export interface LiveValue {
  number: number;
  /** The digits and their unit apart: a unit is drawn smaller. */
  text: string;
  unit: string;
  min?: number;
  max?: number;
}

/** An entity's values as they are now, by their keys. */
export interface LiveReading {
  /** Digits and bars are shown: what is turned off has a dark display, what only measures always shows. */
  isShown: boolean;
  values: Record<string, LiveValue>;
}

/** Entities that only measure: their state is a number. */
const MEASURING = ['sensor', 'number', 'input_number', 'counter'];
/** Entities that are on or off, or at work or not (smart-state.ts). */
const SWITCHING = [
  'switch',
  'input_boolean',
  'binary_sensor',
  'light',
  'fan',
  'humidifier',
  'climate',
  'water_heater',
  'media_player',
  'vacuum',
  'lawn_mower',
  'cover',
  'valve',
  'lock',
  'siren',
];

/** Where a number is read from, besides a measuring entity's state. */
interface AttributeValue {
  key: keyof HassAttributes & string;
  what: string;
  unit: string;
  /** What 100 % is in the attribute; none: it is a plain number. */
  full?: number;
}

const FULL_BRIGHTNESS = 255;
const TEMPERATURES: AttributeValue[] = [
  {key: 'current_temperature', what: 'temperature', unit: '°'},
  {key: 'temperature', what: 'target temperature', unit: '°'},
];
/** The numbers a switching entity gives beside its state. */
const ATTRIBUTES: Record<string, AttributeValue[]> = {
  light: [{key: 'brightness', what: 'brightness', unit: '%', full: FULL_BRIGHTNESS}],
  fan: [{key: 'percentage', what: 'fan speed', unit: '%'}],
  humidifier: [
    {key: 'current_humidity', what: 'humidity', unit: '%'},
    {key: 'humidity', what: 'target humidity', unit: '%'},
  ],
  climate: TEMPERATURES,
  water_heater: TEMPERATURES,
  cover: [{key: 'current_position', what: 'how far it is open', unit: '%'}],
  valve: [{key: 'current_position', what: 'how far it is open', unit: '%'}],
};

/** The usual range of a sensor's class, for a bar: a fridge or a street needs its own, which the model then has. */
const CLASS_RANGES: Record<string, [number, number]> = {
  carbon_dioxide: [400, 2000],
  pm25: [0, 50],
  illuminance: [0, 1000],
};
const CELSIUS_RANGE: [number, number] = [0, 40];
const FAHRENHEIT_RANGE: [number, number] = [32, 104];

const UNKNOWN_STATES = ['unknown', 'unavailable', 'none', ''];
const isKnown = (state: string): boolean => !UNKNOWN_STATES.includes(state.trim().toLowerCase());
const domainOf = (entity: string): string => entity.split('.')[0];
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A number's digits: whole from 10 up, but a temperature with its tenths. */
function digitsText(value: number, unit: string): string {
  if (unit === '%') return String(Math.round(value));
  const isTemperature = unit.startsWith('°');
  const tenths = isTemperature || Math.abs(value) < 10;
  return num(value, tenths && value % 1 ? 1 : 0, {grouping: false});
}

/** A reading in as few characters as it can be told in: "1.8 kW", not "1840 W". */
function liveValue(value: number, unit: string, range: [number, number] | null): LiveValue {
  const isLarge = unit === 'W' && Math.abs(value) >= 1000;
  return {
    number: value,
    text: isLarge ? num(value / 1000, 1) : digitsText(value, unit),
    // a temperature's scale is the home's own, so its degree sign is enough
    unit: isLarge ? 'kW' : unit.startsWith('°') ? '°' : unit,
    ...(range ? {min: range[0], max: range[1]} : {}),
  };
}

function stateRange(state: HassEntityState, unit: string): [number, number] | null {
  // a number or input_number tells its own
  const {min, max} = state.attributes as {min?: unknown; max?: unknown};
  if (isNumber(min) && isNumber(max) && max > min) return [min, max];
  if (unit === '%') return [0, 100];
  if (unit.startsWith('°')) return unit === '°F' ? FAHRENHEIT_RANGE : CELSIUS_RANGE;
  return CLASS_RANGES[state.attributes.device_class ?? ''] ?? null;
}

function attributeRange({key, unit}: AttributeValue, attributes: HassAttributes): [number, number] | null {
  if (unit === '%') return [0, 100];
  const {min_temp: min, max_temp: max} = attributes;
  const hasRange = key === 'temperature' || key === 'current_temperature';
  return hasRange && isNumber(min) && isNumber(max) && max > min ? [min, max] : null;
}

/** Every number the entity gives now, by its key. */
function valuesOf(entity: string, state: HassEntityState): Record<string, LiveValue> {
  const values: Record<string, LiveValue> = {};
  const domain = domainOf(entity);
  if (MEASURING.includes(domain)) {
    const value = Number(state.state);
    const unit = state.attributes.unit_of_measurement ?? '';
    if (isKnown(state.state) && Number.isFinite(value))
      values[STATE_VALUE] = liveValue(value, unit, stateRange(state, unit));
    return values;
  }
  for (const attribute of ATTRIBUTES[domain] ?? []) {
    const value = state.attributes[attribute.key];
    if (!isNumber(value)) continue;
    const share = attribute.full ? (value / attribute.full) * 100 : value;
    values[attribute.key] = liveValue(share, attribute.unit, attributeRange(attribute, state.attributes));
  }
  return values;
}

/** What the entity shows now; null: it is not there, or does not answer. */
export function liveReading(entity: string, state: HassEntityState | null | undefined): LiveReading | null {
  if (!state || !isKnown(state.state)) return null;
  return {
    isShown: MEASURING.includes(domainOf(entity)) || state.state !== 'off',
    values: valuesOf(entity, state),
  };
}

/** A value with its unit, as one text. */
export const valueText = ({text, unit}: Pick<LiveValue, 'text' | 'unit'>): string =>
  text + (unit === '' || unit === '%' || unit === '°' ? '' : ' ') + unit;

/** How a share and a temperature read in a sample. */
const SAMPLE_PERCENT = 55;
const SAMPLE_DEGREES = 21.5;
/** The figures of any other sample, one after another: as many as its reading has. */
const SAMPLE_FIGURES = '1234567890';

/** A text as wide as the reading, or as the largest one where that is known, with none of its figures. */
function sampleText(unit: string, now: LiveValue | undefined): string {
  if (unit === '%') return valueText(liveValue(SAMPLE_PERCENT, unit, null));
  if (unit.startsWith('°')) return valueText(liveValue(SAMPLE_DEGREES, unit, null));
  if (!now) return valueText({text: SAMPLE_FIGURES.slice(0, 2), unit});
  let figures = 0;
  const widest = now.max === undefined ? '' : digitsText(now.max, now.unit);
  const reading = widest.length > now.text.length ? widest : now.text;
  const text = reading.replace(/\d/g, () => SAMPLE_FIGURES[figures++ % SAMPLE_FIGURES.length]);
  return valueText({text, unit: now.unit});
}

/** The class of a measuring entity in words: 'carbon dioxide'. */
const classWords = (state: HassEntityState): string =>
  (state.attributes.device_class || 'a reading').replaceAll('_', ' ');

function profileValue(key: string, what: string, unit: string, now: LiveValue | undefined): SignalValue {
  const {min, max} = now ?? {};
  return {key, what, unit, ...(min !== undefined ? {min, max} : {}), sample: sampleText(unit, now)};
}

/** What the entity can show on a thing; null: nothing a model has a place for (a text, a time, a button). */
export function signalProfile(
  entity: string,
  state: HassEntityState | null | undefined,
): SignalProfile | null {
  if (!state) return null;
  const domain = domainOf(entity);
  const now = valuesOf(entity, state);
  if (MEASURING.includes(domain)) {
    const unit = state.attributes.unit_of_measurement ?? '';
    // not answering now, a sensor with a unit is still known to give numbers
    if (!now[STATE_VALUE] && (isKnown(state.state) || !unit)) return null;
    return {onOff: false, values: [profileValue(STATE_VALUE, classWords(state), unit, now[STATE_VALUE])]};
  }
  if (!SWITCHING.includes(domain)) return null;
  // a light tells its brightness only while it is on, a fan its speed: known by what they can do
  const attributes = (ATTRIBUTES[domain] ?? []).filter(
    ({key}) => now[key] || (key === 'brightness' && canDim(state.attributes)),
  );
  return {
    onOff: true,
    values: attributes.map(({key, what, unit}) => profileValue(key, what, unit, now[key])),
  };
}

const canDim = ({supported_color_modes: modes}: HassAttributes): boolean =>
  !!modes?.some(mode => mode !== 'onoff');
