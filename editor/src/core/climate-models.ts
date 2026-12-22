// Home Assistant describes the controls. The same fan control can belong to a purifier, a vent or a standing fan.
import {t} from '../i18n/i18n.ts';
import type {HaDevice, HassEntityState} from './types.ts';
import type {SwitchPower} from './switches.ts';

const heating = ['thermostat', 'radiator', 'convector', 'towelRail', 'fireplace', 'gasBoiler', 'floorHeat'];
const air = ['fan', 'extractor', 'ventGrille', 'purifier', 'hood'];
const moisture = ['humidifier', 'dehumidifier'];

export function climateModels(device: Pick<HaDevice, 'domain'>): string[] {
  if (device.domain === 'fan') return air;
  if (device.domain === 'humidifier') return moisture;
  return device.domain === 'climate' ? heating : [];
}

export function suggestedModel(device: HaDevice): string {
  const name = (device.name || '').replace(/\u00ad/g, '');
  if (device.domain === 'humidifier') return device.cls === 'dehumidifier' ? 'dehumidifier' : 'humidifier';
  if (device.domain === 'fan') {
    if (
      /purifier|air cleaner|очистител|luftreiniger|purificat|luchtreiniger|oczyszczacz|luftrenser|净化器/i.test(
        name,
      )
    )
      return 'purifier';
    if (/hood|кухонн.*вытяж|hotte|dunstabzug|cappa|campana|emhætte|afzuigkap|okap|coifa|油烟机/i.test(name))
      return 'hood';
    if (/bath|extract|exhaust|toilet|ванн|санузел|вытяж|туалет|udsugning|排气扇/i.test(name))
      return 'extractor';
    if (/ventilation|supply|hrv|erv\b|ventilación|lüftung|вентиляц|приток|бризер|рекупер|新风/i.test(name))
      return 'ventGrille';
    return 'fan';
  }
  if (
    /underfloor|floor heat|heated floor|т[её]пл\S* пол|fußboden|plancher chauffant|suelo radiante|pavimento radiante|vloerverwarming|podłog|piso radiante|gulvvarme|地暖/i.test(
      name,
    )
  )
    return 'floorHeat';
  if (/towel|полотенц|handtuch|toallero|serviette|håndklæde|毛巾/i.test(name)) return 'towelRail';
  if (/convector|konvektor|конвектор|convecteur|termoconvettore/i.test(name)) return 'convector';
  if (
    /radiator|radiateur|radiador|термоголов|батаре|радиатор|heizkörper|grzejnik|termosifone|\btrv\b|暖气/i.test(
      name,
    )
  )
    return 'radiator';
  if (/fireplace|камин|kamin|cheminée|pejs|壁炉/i.test(name)) return 'fireplace';
  if (/boiler|кот[её]л|chaudière|kessel|caldera|caldaia|ketel|kocioł|caldeira|gasfyr|锅炉/i.test(name))
    return 'gasBoiler';
  return 'thermostat';
}

// A thermostat set to heat can spend most of the day idle. When no action is reported,
// only the explicit heating mode is evidence of heat, never an automatic or cooling mode.
export function appliancePower(entity: string, state: HassEntityState | null | undefined): SwitchPower {
  const ok = !!state && !['unknown', 'unavailable', ''].includes(state.state);
  const attr = state?.attributes;
  if (entity.startsWith('climate.')) {
    const active = attr?.hvac_action
      ? ['heating', 'preheating'].includes(attr.hvac_action)
      : state?.state === 'heat';
    return {ok, on: ok && state?.state !== 'off' && active, icon: 'flame'};
  }
  if (entity.startsWith('humidifier.')) {
    const humidity = humidityView(state);
    return {ok: humidity.action !== 'unavailable', on: state?.state === 'on', icon: 'droplet', humidity};
  }
  const speed =
    typeof attr?.percentage === 'number' && Number.isFinite(attr.percentage)
      ? Math.min(1, Math.max(0, attr.percentage / 100))
      : undefined;
  const available = state?.state === 'on' || state?.state === 'off';
  const fan: FanView = {
    action: !available ? 'unavailable' : state.state === 'off' ? 'off' : speed === 0 ? 'idle' : 'on',
  };
  if (state?.state === 'on') {
    if (typeof attr?.preset_mode === 'string' && attr.preset_mode.trim()) fan.preset = attr.preset_mode;
    if (typeof attr?.oscillating === 'boolean') fan.oscillating = attr.oscillating;
    if (attr?.direction === 'forward' || attr?.direction === 'reverse') fan.direction = attr.direction;
  }
  return {ok: available, on: fan.action === 'on', icon: 'fan', speed, fan};
}

export interface FanView {
  action: 'on' | 'idle' | 'off' | 'unavailable';
  preset?: string;
  oscillating?: boolean;
  direction?: 'forward' | 'reverse';
  pm25?: number;
}

const OSCILLATE = 2;
const DIRECTION = 4;
const PRESET_MODE = 8;

export function fanOptions(state: HassEntityState | null | undefined): {
  presets: string[];
  oscillation: boolean;
  direction: boolean;
} {
  const features = state?.state === 'on' ? (state.attributes.supported_features ?? 0) : 0;
  const presets = state?.attributes.preset_modes;
  return {
    presets:
      features & PRESET_MODE && Array.isArray(presets)
        ? presets.filter(value => typeof value === 'string' && value.trim())
        : [],
    oscillation: !!(features & OSCILLATE),
    direction: !!(features & DIRECTION),
  };
}

export interface HumidityView {
  action: 'unavailable' | 'off' | 'on' | 'idle' | 'humidifying' | 'drying';
  target?: number;
  current?: number;
  mode?: string;
  /** Position in the adjustable range, independent of the measured humidity and mist output. */
  level?: number;
}

export function validHumidity(value: number | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= 0 && value <= 100;
}

// Power and action arrive separately. An old action must never wake up a powered-down model,
// and a target alone cannot say whether a humidistat with hysteresis is working.
export function humidityView(state: HassEntityState | null | undefined): HumidityView {
  if (state?.state === 'off') return {action: 'off'};
  if (state?.state !== 'on') return {action: 'unavailable'};
  const reported = state.attributes.action;
  let action: HumidityView['action'] = 'on';
  if (reported === 'idle' || reported === 'off') action = 'idle';
  if (reported === 'humidifying') action = 'humidifying';
  if (reported === 'drying' || reported === 'dehumidifying') action = 'drying';
  const view: HumidityView = {action};
  const {current_humidity, mode} = state.attributes;
  if (validHumidity(current_humidity)) view.current = current_humidity;
  if (typeof mode === 'string' && mode.trim()) view.mode = mode.trim();
  const setting = humiditySetting(state.attributes);
  if (setting) {
    const {min, max, value} = setting;
    view.target = value;
    if (max > min) view.level = (value - min) / (max - min);
  }
  return view;
}

// A reported mode can be read-only. Offer only choices advertised by a powered device.
export function humidityModes(state: HassEntityState | null | undefined): string[] {
  const modes = state?.attributes.available_modes;
  const supportsModes = (state?.attributes.supported_features ?? 0) & 1;
  if (state?.state !== 'on' || !supportsModes || !Array.isArray(modes)) return [];
  return modes.filter(mode => typeof mode === 'string' && mode.trim().length > 0);
}

export function humidityStatus(view: HumidityView): string {
  switch (view.action) {
    case 'unavailable':
      return t('Unavailable');
    case 'off':
      return t('Off|entity');
    case 'idle':
      return t('Idle|climate');
    case 'humidifying':
      return t('Humidifying');
    case 'drying':
      return t('Drying');
    case 'on':
      return t('On|entity');
  }
}

interface AirSetting {
  key: 'percentage' | 'humidity';
  value: number;
  step: number;
  min: number;
  max: number;
}

const SET_SPEED = 1;

function humiditySetting(attr: HassEntityState['attributes']): AirSetting | null {
  const value = attr.humidity;
  if (!validHumidity(value)) return null;
  const min = validHumidity(attr.min_humidity) ? attr.min_humidity : 0;
  const max = validHumidity(attr.max_humidity) ? attr.max_humidity : 100;
  if (value < min || value > max) return null;
  const step = attr.target_humidity_step;
  return {key: 'humidity', value, step: step && Number.isInteger(step) && step > 0 ? step : 1, min, max};
}

/** A read-only speed or a missing target leaves just the power button. */
export function airSetting(id: string, state: HassEntityState | null | undefined): AirSetting | null {
  const attr = state?.attributes;
  if (!attr) return null;
  if (
    id.startsWith('fan.') &&
    typeof attr.percentage === 'number' &&
    Number.isFinite(attr.percentage) &&
    (attr.supported_features ?? 0) & SET_SPEED
  ) {
    const step =
      attr.percentage_step && Number.isFinite(attr.percentage_step) && attr.percentage_step > 0
        ? attr.percentage_step
        : 1;
    return {key: 'percentage', value: attr.percentage, step, min: Math.floor(step), max: 100};
  }
  return id.startsWith('humidifier.') ? humiditySetting(attr) : null;
}
