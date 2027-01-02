// HA layer on a real Home Assistant (the Home Twin panel). The same interface as mockHA (editor/ha.ts describes each
// method), only built from the hass object that HA hands to the panel and replaces with a new one on every event:
//   registries — hass.areas / hass.entities / hass.devices (changed — onChange), states — hass.states (changed —
//   onState; events within a frame are merged into one: in a home they come constantly). History, statistics, energy — callWS, the answer comes later.
// An entity's area is its own or its device's. Setting the area: HA 2026.11 does not allow it for an entity without its own name
// (“set the area on its device instead”) — then it goes to the device.
import type {
  HaBoard,
  HaDevice,
  HaLayer,
  LogbookEntry,
  HaStateChange,
  HaStatisticsRow,
  HaSwitch,
  HaWeatherHour,
  Hass,
  HassEntityEntry,
  HassDeviceEntry,
  HassMessage,
} from '../core/types.ts';
import {dashboardPath, isDashboardId} from '../core/dashboards.ts';
import {comparablePlan} from '../core/plan-format.ts';
import type {UnitChoice} from '../core/units.ts';
import {isSwitchBacklight} from '../core/switch-light.ts';
import type {PhotoStore, PhotoState, PhotoDetail, UnderlaySave} from './underlay.ts';
import {isPlace} from './underlay.ts';
import type {PreviousHome, PreviousStore, RemoteSaveState} from './editor-types.ts';
import {rememberOwnCall, holdOwnLamp} from './own-changes.ts';

// HA scopes frontend data to the signed-in user. Keep this separate from both the shared plan and HA's own settings.
const UNIT_KEY = 'home_twin.units';

export async function readUnitChoice(hass: Pick<Hass, 'callWS'>): Promise<UnitChoice> {
  try {
    const answer = await hass.callWS({type: 'frontend/get_user_data', key: UNIT_KEY});
    if (answer && typeof answer === 'object' && 'value' in answer) {
      if (answer.value === 'm' || answer.value === 'ft') return answer.value;
    }
  } catch {
    // A missing preference must not prevent opening the plan.
  }
  return 'auto';
}

export async function saveUnitChoice(hass: Pick<Hass, 'callWS'>, choice: UnitChoice): Promise<void> {
  await hass.callWS({type: 'frontend/set_user_data', key: UNIT_KEY, value: choice});
}

const HOUR = 3600e3;
// A device with one of these is a thing of its own: its switches are its options (an air conditioner's "Sleep", a camera's
// "Privacy", a TV's "Picture mode"), not things a switch powers (D-147).
const RICHER_DOMAINS = new Set([
  'climate',
  'cover',
  'fan',
  'vacuum',
  'camera',
  'media_player',
  'water_heater',
  'humidifier',
  'lock',
  'lawn_mower',
  'alarm_control_panel',
  'valve',
]);

/** The live layer has every member the demo lacks, and sets areas. */
export type LiveHaLayer = HaLayer &
  Required<Pick<HaLayer, 'ready' | 'update' | 'moreInfo' | 'url' | 'close' | 'setArea'>> & {board: HaBoard};

/** A sensor's last 3 hours as history() keeps it: when it was asked for (ms), the points, and a request in flight. */
interface HistoryCache {
  at: number;
  data: number[];
  busy: boolean;
}

/** A row of HA's history answer: the minimal form (s, lu in seconds) or the full one (state, last_updated as ISO). */
interface HassHistoryRow {
  s?: string;
  lu?: number;
  state?: string;
  last_updated?: string;
}

/** HA's answer to history/history_during_period: rows by entity. Not checked: a broken answer throws where it is read. */
type HassHistoryAnswer = Record<string, HassHistoryRow[]> | null | undefined;

/** An hour of HA's weather forecast (weather/subscribe_forecast). */
interface HassForecastRow {
  datetime: string;
  condition: string;
  temperature: number;
}

/** A period of HA's statistics answer: its times come as ms or as ISO text. */
type HassStatisticsRow = Omit<HaStatisticsRow, 'start' | 'end'> & {
  start: number | string;
  end: number | string;
};

/**
 * A source of HA's "Energy" dashboard, only what is read. A grid's meters were a list (flow_from) up to HA 2026.2; since 2026.3
 * a grid has one meter, its own stat_energy_from (null: it only exports).
 */
interface HassEnergySource {
  type: string;
  flow_from?: Array<{stat_energy_from: string}>;
  stat_energy_from?: string | null;
  /** Its power sensor (since HA 2025.12). */
  stat_rate?: string;
}

/** HA's "Energy" dashboard settings (energy/get_prefs), only what is read. */
interface HassEnergyPrefs {
  energy_sources?: HassEnergySource[];
  device_consumption?: Array<{
    stat_consumption: string;
    name?: string | null;
    included_in_stat?: string | null;
  }>;
}

// HA's own navigation from the panel's iframe or from the card in HA's page
const navigate = (path: string): void => {
  const w = window.parent !== window ? window.parent : window;
  w.history.pushState(null, '', path);
  w.dispatchEvent(new CustomEvent('location-changed'));
};
const num = (s: string | null | undefined): number =>
  s == null || s === '' || s === 'unknown' || s === 'unavailable' ? NaN : Number(s);
// binary_sensor for the model and “Security”; null is a class too (has(null) is false)
const SENSOR_DEVICE = new Set<string | null>(['door', 'window', 'garage_door', 'opening', 'moisture']);
const iso = (ms: number): string => new Date(ms).toISOString();
/** The code HA's error came with ('invalid_info', 'conflict', 'no_photo'…); none: undefined. */
const errorCode = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

// A lamp's blink (identify): a lamp that can flash (LightEntityFeature.FLASH) flashes, any other is switched over and back. Either way
// it is put back as it was: Home Assistant drops `flash` for a lamp without it and only turns it on, and the lights step left every
// lamp it was shown on lit (the walks of 12.12: 26 lamps on after the setup).
const LIGHT_FLASH = 8;
// How long a lamp stays switched over; how long a flash may take before the lamp is put back.
const BLINK_MS = 1000;
const FLASH_BACK_MS = 3000;

export function liveHA(initial: Hass): LiveHaLayer {
  let hass = initial;
  let raf = 0;
  // HA refreshes its sidebar asynchronously. Remember a new entry until it appears,
  // and allow retrying the card save if only the first of the two writes succeeded.
  const created = new Set<string>();
  const needsCard = new Set<string>();
  const creating = new Map<string, Promise<void>>();
  const subs = new Set<() => void>();
  const ssubs = new Set<() => void>();
  const hist = new Map<string, HistoryCache>();
  const forecast = new Map<string, HaWeatherHour[]>();
  const fsubs = new Map<string, (() => void) | null>();
  const reg = (entity: string): HassEntityEntry | null => hass.entities?.[entity] || null;
  // The lamps blinking now: the state each goes back to. A click again during a blink keeps the state from before the first one.
  const blinking = new Map<string, {before: string; timer: ReturnType<typeof setTimeout>}>();
  async function lightCall(service: 'turn_on' | 'turn_off', data: Record<string, unknown>): Promise<void> {
    try {
      const answer = await hass.callService('light', service, data);
      rememberOwnCall(answer);
    } catch {
      // a lamp that did not answer stays as it is
    }
  }
  async function blinkLamp(entity: string): Promise<void> {
    const state = hass.states[entity];
    const earlier = blinking.get(entity);
    if (earlier) clearTimeout(earlier.timer);
    const before = earlier?.before ?? state?.state ?? 'unknown';
    const features = Number(state?.attributes?.supported_features) || 0;
    const canFlash = (features & LIGHT_FLASH) !== 0;
    // the stack of notifications leaves the lamp alone while it blinks, and a little after it is put back
    holdOwnLamp(entity, (canFlash ? FLASH_BACK_MS : BLINK_MS) + 3000);
    if (canFlash) await lightCall('turn_on', {entity_id: entity, flash: 'short'});
    else if (before === 'on') await lightCall('turn_off', {entity_id: entity});
    else await lightCall('turn_on', {entity_id: entity});
    const timer = setTimeout(
      () => {
        blinking.delete(entity);
        void putLampBack(entity, before);
      },
      canFlash ? FLASH_BACK_MS : BLINK_MS,
    );
    blinking.set(entity, {before, timer});
  }
  // Back to how it was before the blink; a lamp whose state was not known (unavailable) is left alone.
  async function putLampBack(entity: string, before: string): Promise<void> {
    const now = hass.states[entity]?.state;
    if (before === 'off' && now === 'on') await lightCall('turn_off', {entity_id: entity});
    if (before === 'on' && now === 'off') await lightCall('turn_on', {entity_id: entity});
  }
  const devOf = (entry: HassEntityEntry | null): HassDeviceEntry | null =>
    entry?.device_id ? hass.devices?.[entry.device_id] || null : null;
  const areaOf = (entity: string): string | null => {
    const entry = reg(entity);
    return entry?.area_id || devOf(entry)?.area_id || null;
  };
  const deviceText = (entity: string): string | null => {
    const device = devOf(reg(entity));
    const words = [device?.manufacturer, device?.model].filter(Boolean).join(' ').trim();
    return words || null;
  };
  const nameOf = (entity: string): string =>
    hass.states[entity]?.attributes?.friendly_name || reg(entity)?.name || entity;
  // The switches (D-147, core/switches.ts) with what tells what each powers: the icon HA shows for it, an outlet, its
  // device's name, its device's power sensor (when the device has this one switch) and whether it is an option of a richer
  // device. The list is read at every redraw of the dashboard, so it is made once for each states and registries HA has.
  let switchesMade: {
    states: unknown;
    entities: unknown;
    devices: unknown;
    list: HaSwitch[];
    byDevice: Map<string, string[]>;
  } | null = null;
  function liveSwitches(): HaSwitch[] {
    const made = switchesMade;
    if (
      made &&
      made.states === hass.states &&
      made.entities === hass.entities &&
      made.devices === hass.devices
    )
      return made.list;
    const byDevice = new Map<string, string[]>();
    for (const entry of Object.values(hass.entities ?? {})) {
      if (!entry.device_id) continue;
      const ids = byDevice.get(entry.device_id) ?? [];
      ids.push(entry.entity_id);
      byDevice.set(entry.device_id, ids);
    }
    const list = ofDomain('switch')
      .filter(shown)
      .filter(areaOf)
      .map(entity => {
        const attributes = hass.states[entity].attributes;
        const deviceId = reg(entity)?.device_id;
        const device = deviceId ? hass.devices?.[deviceId] : undefined;
        const siblings = deviceId ? (byDevice.get(deviceId) ?? []) : [];
        const sw: HaSwitch = {entity, name: nameOf(entity), area: areaOf(entity)};
        const icon = attributes.icon || reg(entity)?.icon;
        if (icon) sw.icon = icon;
        if (attributes.device_class === 'outlet') sw.outlet = true;
        const deviceName = device?.name_by_user || device?.name;
        if (deviceName) sw.device = deviceName;
        const power = powerSensorOf(siblings);
        if (power) sw.power = power;
        if (siblings.some(id => RICHER_DOMAINS.has(id.split('.')[0]) && shown(id))) sw.part = true;
        return sw;
      });
    switchesMade = {states: hass.states, entities: hass.entities, devices: hass.devices, list, byDevice};
    return list;
  }
  // A device's power sensor (W, kW), when the device has one switch: a plug's or a one-channel relay's own meter.
  function powerSensorOf(siblings: string[]): string | null {
    const switches = siblings.filter(id => id.startsWith('switch.') && shown(id));
    if (switches.length !== 1) return null;
    const meters = siblings.filter(id => {
      const attributes = hass.states[id]?.attributes;
      return id.startsWith('sensor.') && attributes?.device_class === 'power';
    });
    return meters.length === 1 ? meters[0] : null;
  }
  // hidden and service ones (config, diagnostic) are not shown; an entity without a registry entry (from YAML) is shown
  const shown = (entity: string): boolean => {
    const entry = reg(entity);
    return !entry || (!entry.hidden && !entry.entity_category);
  };
  const ofDomain = (domain: string): string[] =>
    Object.keys(hass.states)
      .filter(e => e.startsWith(domain + '.'))
      .sort();
  const pulse = (): void => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      ssubs.forEach(f => f());
    });
  };
  const ws = (message: HassMessage): Promise<unknown> => hass.callWS(message);

  // sensor history for 3 hours: 36 points 5 minutes apart, the last one is now; between records — the last value.
  // Drawn right away (whatever there is), one request per sensor every 5 minutes; when the answer arrives — redraw (onState)
  async function loadHistory(entity: string, cache: HistoryCache): Promise<void> {
    cache.busy = true;
    cache.at = Date.now();
    try {
      const end = Date.now();
      const start = end - 3 * HOUR;
      const answer = (await ws({
        type: 'history/history_during_period',
        start_time: iso(start),
        end_time: iso(end),
        entity_ids: [entity],
        minimal_response: true,
        no_attributes: true,
        include_start_time_state: true,
        significant_changes_only: false,
      })) as HassHistoryAnswer;
      // Date.parse of a missing time is NaN, as Date.parse(undefined) was
      const points = (answer?.[entity] || [])
        .map((row): [number, number] => [
          (row.lu ?? Date.parse(row.last_updated ?? '') / 1000) * 1000,
          num(row.s ?? row.state),
        ])
        .filter(point => Number.isFinite(point[1]));
      const out: number[] = [];
      let j = 0;
      let value: number | null = null;
      for (let i = 0; i < 36; i++) {
        const t = start + (i + 1) * 5 * 60e3;
        while (j < points.length && points[j][0] <= t) {
          value = points[j][1];
          j++;
        }
        if (value != null) out.push(value);
      }
      cache.data = out;
    } catch {
      cache.data = [];
    } finally {
      cache.busy = false;
    }
    pulse();
  }
  // hourly forecast — a weather/subscribe_forecast subscription, one per entity
  function watchForecast(entity: string): void {
    if (fsubs.has(entity) || !hass.connection) return;
    fsubs.set(entity, null);
    hass.connection
      .subscribeMessage(
        message => {
          // HA's forecast message; not checked
          const rows = (message as {forecast?: HassForecastRow[]} | null | undefined)?.forecast || [];
          forecast.set(
            entity,
            rows.map(row => ({
              at: Date.parse(row.datetime),
              condition: row.condition,
              temperature: row.temperature,
            })),
          );
          pulse();
        },
        {type: 'weather/subscribe_forecast', entity_id: entity, forecast_type: 'hourly'},
      )
      .then(unsubscribe => fsubs.set(entity, unsubscribe))
      .catch(() => {});
  }
  const chooseWeather = (): string | null => {
    const all = ofDomain('weather').filter(shown);
    if (!all.length) return null;
    const home = hass.config?.location_name?.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return (
      all.find(e => e === 'weather.home' || (home && e === 'weather.' + home)) ||
      all.find(e => reg(e)?.platform === 'met') ||
      all[0]
    );
  };

  // HA sends new states for unrelated devices constantly. Resolve the source once,
  // then read its live state directly until the registry or the minute changes.
  let source: string | null = null;
  let refreshAt = 0;
  function weatherEntity() {
    const now = Date.now();
    if (now >= refreshAt || (source && !hass.states[source])) {
      source = chooseWeather();
      refreshAt = now + 60000;
    }
    return source;
  }

  // sun.sun can be present without a weather entity.
  const sunEvents = () => {
    const sun = hass.states['sun.sun']?.attributes;
    return {
      sunrise: Date.parse(sun?.next_rising ?? '') || null,
      sunset: Date.parse(sun?.next_setting ?? '') || null,
    };
  };

  const ha: LiveHaLayer = {
    demo: false,
    get temperatureUnit() {
      const unit = hass.config?.unit_system?.temperature;
      return unit === '°C' || unit === '°F' ? unit : undefined;
    },
    // registries are loaded: before that an empty area list does not mean “areas were deleted” (app.ts: syncAreas)
    ready: () => !!hass.areas && !!hass.entities,
    update(next) {
      const previous = hass;
      hass = next;
      if (next.entities !== previous.entities || next.config !== previous.config) refreshAt = 0;
      if (next.panels !== previous.panels) {
        for (const path of created) if (next.panels?.[path]) created.delete(path);
      }
      if (
        next.areas !== previous.areas ||
        next.floors !== previous.floors ||
        next.entities !== previous.entities ||
        next.devices !== previous.devices
      )
        subs.forEach(f => f());
      if (next.states !== previous.states || next.config !== previous.config) pulse();
    },
    areas: () =>
      Object.values(hass.areas || {})
        .map(a => ({
          area_id: a.area_id,
          name: a.name,
          floor_id: a.floor_id || null,
          temperature_entity_id: a.temperature_entity_id || null,
          humidity_entity_id: a.humidity_entity_id || null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    // HA's floors, the top one first: by their level, those without one after, by name (D-145)
    floors: () =>
      Object.values(hass.floors || {})
        .map(f => ({floor_id: f.floor_id, name: f.name, level: typeof f.level === 'number' ? f.level : null}))
        .sort((a, b) => (b.level ?? -1e9) - (a.level ?? -1e9) || a.name.localeCompare(b.name)),
    lights: () => {
      // the devices with a relay on them: a light of one of them may be the switch's own backlight (switch-light.ts)
      const relayDevices = new Set(
        ofDomain('switch')
          .filter(shown)
          .map(e => reg(e)?.device_id)
          .filter(Boolean),
      );
      return ofDomain('light')
        .filter(shown)
        .map(e => {
          const attributes = hass.states[e].attributes;
          const members = attributes.entity_id;
          const device = reg(e)?.device_id;
          const onRelayDevice = !!device && relayDevices.has(device);
          const backlight = isSwitchBacklight(
            attributes.supported_color_modes,
            attributes.effect_list,
            onRelayDevice,
          );
          return {
            id: e.slice(6),
            entity: e,
            name: nameOf(e),
            area: areaOf(e),
            color: '#ffce87',
            ...(Array.isArray(members) ? {members} : {}),
            ...(backlight ? {backlight} : {}),
          };
        });
    },
    switches: () => liveSwitches(),
    pm25Sensor: entity => {
      const id = reg(entity)?.device_id;
      if (!id) return;
      // Reuse the switch list's index, even if this device has no switch.
      liveSwitches();
      const sensors = switchesMade?.byDevice
        .get(id)
        ?.filter(
          key =>
            key.startsWith('sensor.') && shown(key) && hass.states[key]?.attributes.device_class === 'pm25',
        );
      return sensors?.length === 1 ? sensors[0] : undefined;
    },
    sensors: () =>
      ofDomain('sensor')
        .map(e => {
          const attributes = hass.states[e].attributes;
          const entry = reg(e);
          return {
            entity: e,
            name: nameOf(e),
            area: areaOf(e),
            device: entry?.device_id || null,
            cls: attributes.device_class || null,
            unit: attributes.unit_of_measurement || null,
            cat: entry?.entity_category || null,
            hidden: !!entry?.hidden,
          };
        })
        .filter(
          x => x.cls !== 'timestamp' && (x.unit != null || Number.isFinite(num(hass.states[x.entity].state))),
        ),
    state: e => {
      const value = num(hass.states[e]?.state);
      return Number.isFinite(value) ? value : null;
    },
    entity: e => {
      const state = hass.states[e];
      const unit = hass.config?.unit_system?.temperature;
      if (state && unit && e.startsWith('climate.') && !state.attributes.temperature_unit)
        return {...state, attributes: {...state.attributes, temperature_unit: unit}};
      return state || null;
    },
    onState: f => {
      ssubs.add(f);
      return () => ssubs.delete(f);
    },
    onChange: f => {
      subs.add(f);
      return () => subs.delete(f);
    },
    history: e => {
      let cache = hist.get(e);
      if (!cache) {
        cache = {at: 0, data: [], busy: false};
        hist.set(e, cache);
      }
      if (!cache.busy && Date.now() - cache.at > 5 * 60e3) loadHistory(e, cache);
      return cache.data;
    },
    homeConfig: () => hass.config,
    sunEvents,
    sunDown: () => hass.states['sun.sun']?.state === 'below_horizon',
    currentCondition: () => {
      const entity = weatherEntity();
      return entity ? hass.states[entity]?.state : undefined;
    },
    weather: () => {
      const e = weatherEntity();
      if (!e) return null;
      watchForecast(e);
      const entityState = hass.states[e];
      const attributes = entityState.attributes;
      return {
        entity: e,
        condition: entityState.state,
        temperature: attributes.temperature ?? null,
        feels: attributes.apparent_temperature ?? null,
        hourly: forecast.get(e) || [],
        ...sunEvents(),
      };
    },
    statistics: (ids, {start, end, period, types}) =>
      ids.length
        ? ws({
            type: 'recorder/statistics_during_period',
            start_time: iso(start),
            end_time: iso(end),
            statistic_ids: ids,
            period,
            types,
            units: {energy: 'kWh'},
          }).then(answer =>
            Object.fromEntries(
              // HA's statistics answer: rows by statistic id; not checked
              Object.entries((answer as Record<string, HassStatisticsRow[]> | null | undefined) || {}).map(
                ([id, rows]) => [
                  id,
                  rows.map(x => ({
                    ...x,
                    start: typeof x.start === 'number' ? x.start : Date.parse(x.start),
                    end: typeof x.end === 'number' ? x.end : Date.parse(x.end),
                  })),
                ],
              ),
            ),
          )
        : Promise.resolve({}),
    stateHistory: (ids, {start, end}) =>
      ids.length
        ? ws({
            type: 'history/history_during_period',
            start_time: iso(start),
            end_time: iso(end),
            entity_ids: ids,
            minimal_response: true,
            no_attributes: true,
            include_start_time_state: true,
            significant_changes_only: false,
          }).then(answer =>
            Object.fromEntries(
              Object.entries((answer as HassHistoryAnswer) || {}).map(([id, rows]) => [
                id,
                rows.map((row): HaStateChange => ({
                  // a row has one of the two forms, so one of s and state is there
                  s: (row.s ?? row.state) as string,
                  lu: row.lu ?? Date.parse(row.last_updated ?? '') / 1000,
                })),
              ]),
            ),
          )
        : Promise.resolve({}),
    // what caused each change (look/home-events.ts markAutomated): the logbook answers with a list of entries
    logbook: (ids, {start, end}) =>
      ids.length
        ? ws({type: 'logbook/get_events', start_time: iso(start), end_time: iso(end), entity_ids: ids}).then(
            answer => (Array.isArray(answer) ? (answer as LogbookEntry[]) : []),
          )
        : Promise.resolve([]),
    energy: () =>
      ws({type: 'energy/get_prefs'})
        .then(answer => {
          // HA's settings; not checked: a missing answer throws here and the catch gives null
          const prefs = answer as HassEnergyPrefs;
          return {
            grid: (prefs.energy_sources || [])
              .filter(s => s.type === 'grid')
              .flatMap(s => s.flow_from?.map(f => f.stat_energy_from) ?? s.stat_energy_from ?? [])
              .filter(Boolean),
            solar: (prefs.energy_sources || []).flatMap(source =>
              source.type === 'solar' && source.stat_energy_from
                ? {energy: source.stat_energy_from, ...(source.stat_rate ? {power: source.stat_rate} : {})}
                : [],
            ),
            devices: (prefs.device_consumption || []).map(d => ({
              statistic: d.stat_consumption,
              name: d.name || undefined,
              parent: d.included_in_stat || undefined,
            })),
          };
        })
        .catch(() => null),
    devices: () =>
      Object.keys(hass.states)
        .sort()
        .flatMap(e => {
          const domain = e.split('.')[0];
          const attributes = hass.states[e].attributes;
          const cls = attributes.device_class || null;
          if (
            !shown(e) ||
            !(
              ['climate', 'fan', 'humidifier', 'cover', 'camera', 'valve', 'vacuum'].includes(domain) ||
              (domain === 'binary_sensor' && SENSOR_DEVICE.has(cls))
            )
          )
            return [];
          const device: HaDevice = {entity: e, name: nameOf(e), area: areaOf(e), domain, cls};
          const entry = reg(e);
          // Preview's statistics show the entities of one device as one row (look/stats.ts health)
          if (entry?.device_id) device.device = entry.device_id;
          // leak sensor: charge and “battery low” are entities of the same device
          if (cls === 'moisture' && entry?.device_id) {
            // an entry came from hass.entities, so it is there
            const siblings = Object.values(hass.entities ?? {}).filter(
              o => o.device_id === entry.device_id && o.entity_id !== e,
            );
            const isBattery = (o: HassEntityEntry): boolean =>
              hass.states[o.entity_id]?.attributes.device_class === 'battery';
            const charge = siblings.find(o => o.entity_id.startsWith('sensor.') && isBattery(o));
            const low = siblings.find(o => o.entity_id.startsWith('binary_sensor.') && isBattery(o));
            if (charge) device.battery = charge.entity_id;
            if (low) device.low = low.entity_id;
          }
          return [device];
        }),
    entities: () =>
      Object.keys(hass.states)
        .filter(shown)
        .sort()
        .map(e => {
          const attributes = hass.states[e].attributes;
          const device = reg(e)?.device_id;
          return {
            entity: e,
            name: nameOf(e),
            area: areaOf(e),
            domain: e.split('.')[0],
            ...(device ? {device} : {}),
            ...(attributes.device_class ? {cls: attributes.device_class} : {}),
            ...(attributes.unit_of_measurement ? {unit: attributes.unit_of_measurement} : {}),
          };
        }),
    call: (domain, service, data = {}) =>
      hass.callService(domain, service, data).then(
        () => true,
        () => false,
      ),
    identify: async entity => {
      await blinkLamp(entity);
      return entity;
    },
    setArea: async (e, area) => {
      try {
        await ws({type: 'config/entity_registry/update', entity_id: e, area_id: area});
      } catch (err) {
        const deviceId = reg(e)?.device_id;
        if (errorCode(err) !== 'invalid_info' || !deviceId) throw err;
        await ws({type: 'config/device_registry/update', device_id: deviceId, area_id: area});
      }
    },
    // the entity card — via an event on the HA root (the panel is in an iframe of the same origin: the parent document is accessible;
    // the dashboard card is in HA's own document)
    moreInfo: e => {
      let root: Element | null = null;
      try {
        root = (window.parent !== window ? window.parent.document : document).querySelector('home-assistant');
      } catch {}
      (root || document.body).dispatchEvent(
        new CustomEvent('hass-more-info', {detail: {entityId: e}, bubbles: true, composed: true}),
      );
    },
    deviceOf: deviceText,
    url: path => (hass.hassUrl ? hass.hassUrl(path) : path),
    // Each published view has its own sidebar entry. Never overwrite an existing HA dashboard.
    board: {
      exists(id) {
        const path = dashboardPath(id);
        return !needsCard.has(path) && (created.has(path) || !!hass.panels?.[path]);
      },
      async add(title, id) {
        if (id !== undefined && !isDashboardId(id)) throw new Error('Invalid dashboard id');
        const path = dashboardPath(id);
        if (creating.has(path)) return creating.get(path);
        if (ha.board.exists(id)) return;
        const publish = async () => {
          if (!needsCard.has(path)) {
            await ws({
              type: 'lovelace/dashboards/create',
              url_path: path,
              title,
              icon: 'mdi:home-modern',
              show_in_sidebar: true,
              require_admin: false,
              mode: 'storage',
            });
            needsCard.add(path);
          }
          const card = {type: 'custom:home-twin-card', ...(id ? {dashboard: id, compact: false} : {})};
          await ws({
            type: 'lovelace/config/save',
            url_path: path,
            config: {title, views: [{title, path: 'home', type: 'panel', cards: [card]}]},
          });
          needsCard.delete(path);
          if (!hass.panels?.[path]) created.add(path);
        };
        creating.set(path, publish());
        try {
          await creating.get(path);
        } finally {
          creating.delete(path);
        }
      },
      open: id => navigate(`/${dashboardPath(id)}/home`),
    },
    areasUrl: '/config/areas/dashboard',
    devicesUrl: '/config/devices/dashboard',
    // no longer needed (the dashboard card was removed): forecast subscriptions end, nobody is told about changes
    close() {
      for (const unsubscribe of fsubs.values()) unsubscribe?.();
      fsubs.clear();
      cancelAnimationFrame(raf);
      raf = 0;
      subs.clear();
      ssubs.clear();
    },
  };
  return ha;
}

/** What was not sent to HA yet, kept in this browser (localStorage) so the next start sends it. */
export interface UnsentMark<Value> {
  /** What set wrote; null: nothing. */
  get(): Value | null;
  set(value: Value): void;
  clear(): void;
}

/** The plan's mark: the edits were made from this revision of HA's plan. */
export interface PlanUnsent {
  rev: number | null;
}

/** HA's answer to home_twin/plan/get: its plan (none yet: null) and the revision; save answers with the new revision. */
export interface HassPlanAnswer {
  plan: unknown;
  rev: number | null;
}

export interface HassPlansOptions {
  /** The plan was changed in another window: ask which one to keep. */
  onConflict?: () => void;
  /** HA refused the plan: it has one of a newer format, saved by a newer Home Twin (D-121). This editor stops saving. */
  onOutdated?: () => void;
  onStatus?: (state: RemoteSaveState) => void;
  mark?: UnsentMark<PlanUnsent>;
  /** Whether two plans hold the same home (core/storeys.ts sameHome): a window that only showed another floor changed nothing. */
  same?: (one: unknown, other: unknown) => boolean;
}

/** The plan kept in HA (hassPlans). Plans are opaque here: they are sent and compared as JSON. */
export interface HassPlans {
  /** local: the browser's plan; the answer has the plan to open. */
  load(local?: unknown): Promise<HassPlanAnswer>;
  save(plan: unknown): void;
  /** “Keep mine”: our plan goes over the one in HA. */
  keepMine(): void;
  /** “Load from HA”: forget what was not sent. */
  discard(): void;
  flush(): Promise<void>;
  state(): RemoteSaveState;
}

// The plan in HA (the home_twin integration): read at startup, written with a delay after edits. rev — the revision the plan
// was changed from: if it was changed in another window, HA does not write (conflict) and reports onConflict; keepMine — write ours on top.
// No connection (HA restarts, the network dropped): the write is retried every 5 s and the state is 'offline' (onStatus). The browser
// keeps the plan (history.ts) and a mark “not sent yet, edited from revision N”, so the next start sends it instead of losing it:
// load(local) — the browser's plan; HA has not changed since — ours goes up, it has — ask (D-058).
// A newer revision is not yet a change: the floor shown is saved with the plan, so another window that only looked at another
// floor writes one too. HA's plan is read then, and the user is asked only when the home itself is not the one ours came from.
const UNSENT = 'home-twin-editor:ha-unsent';
const keep = <Value>(key: string): UnsentMark<Value> => ({
  get: () => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || 'null');
      // what set wrote in this browser; not checked
      return value as Value | null;
    } catch {
      return null;
    }
  },
  set: value => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
  clear: () => {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
});
const json = (plan: unknown): string => JSON.stringify(plan ?? null);
export function hassPlans(
  getHass: () => Pick<Hass, 'callWS'>,
  {
    onConflict,
    onOutdated,
    onStatus,
    mark = keep<PlanUnsent>(UNSENT),
    same = (one, other) => json(one) === json(other),
  }: HassPlansOptions = {},
): HassPlans {
  // base, last — snapshots (JSON) of the plan this browser started from and of the plan HA has: the editor changes its plan in place
  let rev: number | null = null;
  let base: string | undefined;
  let last: string | undefined;
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  let want: unknown = null;
  let sending = false;
  let active: Promise<void> | undefined;
  let stop = false;
  let state: RemoteSaveState = 'saved';
  const status = (next: RemoteSaveState): void => {
    if (next !== state) {
      state = next;
      onStatus?.(next);
    }
  };
  const conflict = (): void => {
    stop = true;
    status('conflict');
    onConflict?.();
  };
  // HA has the plan in a newer format (the integration's check, D-121): writing ours would take it back. Nothing more is sent
  // from this editor, not even “Keep mine”; the edits stay in this browser until the page is reloaded.
  const outdated = (): void => {
    stop = true;
    status('outdated');
    onOutdated?.();
  };
  // HA's answers to home_twin/plan/get and save; not checked
  const ws = (message: HassMessage): Promise<HassPlanAnswer> =>
    getHass().callWS(message) as Promise<HassPlanAnswer>;
  // a snapshot (base, last) against a plan
  const sameAs = (snapshot: string | undefined, plan: unknown): boolean =>
    snapshot !== undefined && (snapshot === json(plan) || same(JSON.parse(snapshot), plan));
  /**
   * HA has another revision than the one ours came from: what of it. 'ours' — HA has our plan already; 'unchanged' — the home
   * is the one we came from, ours can go over it (the revision is taken); 'changed' — another window changed the home.
   */
  async function newerRevision(ours: unknown): Promise<'ours' | 'unchanged' | 'changed'> {
    const answer = await ws({type: 'home_twin/plan/get'});
    const isOurs = sameAs(json(ours), answer.plan);
    if (!isOurs && !sameAs(last, answer.plan)) return 'changed';
    rev = answer.rev;
    last = comparablePlan(json(answer.plan));
    return isOurs ? 'ours' : 'unchanged';
  }
  function send(force = false): Promise<void> {
    if (active) return active;
    active = writePlan(force).finally(() => {
      active = undefined;
    });
    return active;
  }
  async function writePlan(force = false): Promise<void> {
    if (sending || !want || (stop && !force) || state === 'outdated') return;
    sending = true;
    const plan = want;
    want = null;
    let wait = 700;
    try {
      // the start could not read HA: read now; HA has a plan other than the one this browser started from — ask
      if (rev == null && !force) {
        const answer = await ws({type: 'home_twin/plan/get'});
        if (answer.plan && !sameAs(base, answer.plan)) {
          want ??= plan;
          conflict();
          return;
        }
        rev = answer.rev;
      }
      const sent = json(plan);
      const answer = await ws({type: 'home_twin/plan/save', plan, ...(force ? {} : {rev})});
      rev = answer.rev;
      last = sent;
      stop = false;
      if (want) mark.set({rev});
      else mark.clear();
      status(want ? 'saving' : 'saved');
    } catch (e) {
      if (errorCode(e) === 'conflict') {
        // not read (no connection): asked for again with the next try
        const theirs = await newerRevision(plan).catch(() => null);
        if (theirs === 'ours') {
          if (want) mark.set({rev});
          else mark.clear();
          status(want ? 'saving' : 'saved');
        } else want ??= plan;
        if (theirs === 'changed') conflict();
        if (theirs === 'unchanged') wait = 0;
        if (theirs === null) {
          status('offline');
          wait = 5000;
        }
      } else {
        want ??= plan;
        if (errorCode(e) === 'newer_plan') outdated();
        else if (permanent(e)) {
          stop = true;
          status('issue');
        } else if (errorCode(e) === 'busy') {
          status('saving');
          wait = 500;
        } else {
          status('offline');
          wait = 5000;
        }
      }
    } finally {
      sending = false;
      if (want && !stop) schedule(wait);
    }
  }
  const schedule = (ms = 700): void => {
    clearTimeout(timer);
    timer = setTimeout(() => send(), ms);
  };
  return {
    async load(local) {
      base = json(local);
      const answer = await ws({type: 'home_twin/plan/get'});
      rev = answer.rev;
      last = comparablePlan(json(answer.plan));
      const unsent = mark.get();
      if (!unsent || !local || sameAs(base, answer.plan)) {
        mark.clear();
        return answer;
      }
      // the last edits did not reach HA (no connection, the tab was closed): HA unchanged since — send them, changed — ask
      want = local;
      if (unsent.rev === answer.rev) {
        status('saving');
        schedule();
      } else conflict();
      return {...answer, plan: local};
    },
    // the same plan HA already has (the start, an edit undone) is not written: a write would make other windows see a conflict
    save(plan) {
      if (!want && !sending && json(plan) === last) return;
      want = plan;
      mark.set({rev});
      if (state === 'issue') {
        stop = false;
        status('saving');
      }
      if (!stop) {
        if (state === 'saved') status('saving');
        schedule();
      }
    },
    keepMine: () => {
      stop = false;
      send(true);
    },
    // “Load from HA”: forget what was not sent
    discard: () => {
      want = null;
      mark.clear();
    },
    flush: async () => {
      if (active) await active;
      clearTimeout(timer);
      await send();
    },
    state: () => state,
  };
}

/** What the photo still has to send to HA: remove it, the image, its placement. */
export interface PhotoTodo {
  clear?: boolean;
  /** Expected HA image for a move or removal, never inferred from a later read. */
  target?: string | null;
  src?: boolean;
  place?: boolean;
  /** A warning only. Never send a rejected move again on reload. */
  rejectedPlace?: {id: string; previous: string; code: string};
}

/** The photo kept in this browser (underlay.ts browserPhotos): the store, and its placement read at once. */
export interface LocalPhotos extends PhotoStore {
  /** The placement kept in this browser, unchecked; null: none. */
  where(): unknown;
}

/** HA's answer to home_twin/photo/get: the photo HA has (null: none) and whether it has never had one. */
interface HassPhotoAnswer {
  photo?: {id: string; place?: unknown} | null;
  never?: boolean;
}

// A file can contain more floors than the UI creates. Limit concurrent metadata
// requests across the home, including reads started by recovery after reconnect.
export function photoReadQueue(): (read: () => Promise<HassPhotoAnswer>) => Promise<HassPhotoAnswer> {
  const maxReads = 4;
  let active = 0;
  const waiting: (() => void)[] = [];
  return async read => {
    if (active < maxReads) active++;
    else await new Promise<void>(resolve => waiting.push(resolve));
    try {
      return await read();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

export interface HassPhotosOptions {
  queueRead?: ReturnType<typeof photoReadQueue>;
  home?: string;
  beforeWrite?: () => Promise<void>;
  legacyLocal?: LocalPhotos;
  changed?: () => void;
  local: LocalPhotos;
  onStatus?: (state: RemoteSaveState) => void;
  mark?: UnsentMark<PhotoTodo>;
  /** Another floor's photo, of a home of several (D-145); none: the home's first floor. */
  storey?: string | null;
}

/** The plan photo kept in HA (hassPhotos): a photo store that sends what changed. */
export interface HassPhotos extends PhotoStore {
  load(metadataOnly?: boolean): Promise<{src: string; place: unknown} | null>;
  put(src: string): Promise<void>;
  clear(): Promise<void>;
  /** Sends what waits now; nothing waits: undefined. */
  flush(): Promise<void> | undefined;
  state(): PhotoState;
  detail(): PhotoDetail;
  discard(): void;
  inspect(): void;
}

// The plan photo in HA (D-058): the image goes to /api/home_twin/photo over HTTP, its placement — home_twin/photo/place.
// The same interface as underlay.ts: browserPhotos. Writes wait a moment (dragging) and are retried while there is no
// connection; until HA confirms them they also sit in the browser (local — browserPhotos, and the mark of what is not sent yet),
// so a closed tab does not lose them. HA has never had a photo, but this browser kept one (before D-058) — it is sent once.
const PHOTO_UNSENT = 'home-twin-editor:photo-unsent';
const PHOTO = '/api/home_twin/photo';
const PHOTO_PENDING = 'home-twin-editor:pending-photo:';

// A removed floor no longer appears in the plan. Reopen only its scoped delete,
// never an upload from a different home or an old unguarded removal.
export function pendingPhotoClears(home: string, storage: Storage): (string | null)[] {
  const floors: (string | null)[] = [];
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(PHOTO_PENDING)) continue;
    try {
      const scope: unknown = JSON.parse(key.slice(PHOTO_PENDING.length));
      if (!Array.isArray(scope) || scope.length !== 2 || scope[0] !== home) continue;
      const floor: unknown = scope[1];
      if (floor !== null && (typeof floor !== 'string' || !floor)) continue;
      const record: unknown = JSON.parse(storage.getItem(key) ?? 'null');
      if (record && typeof record === 'object' && 'clear' in record && record.clear === true)
        floors.push(floor);
    } catch {}
  }
  return floors;
}
// A validation error cannot be fixed by reconnecting. Keep transient failures retryable.
function permanent(error: unknown): boolean {
  const code = errorCode(error);
  return (
    typeof code === 'string' &&
    [
      'bad_storey',
      'wrong_home',
      'no_photo',
      'invalid_format',
      'too_large',
      'unauthorized',
      'rejected',
    ].includes(code)
  );
}

function checkPhoto(response: Response): void {
  if (response.ok) return;
  const error = new Error('plan photo: HTTP ' + response.status);
  throw Object.assign(error, {
    code: [400, 401, 403, 404, 409, 413, 415, 422].includes(response.status) ? 'rejected' : 'retry',
  });
}

// Old delete requests lack both the home and an expected photo. Never replay them
// against whichever home happens to be open now, even on a floor never visited again.
export function retirePhotoClears(storage: Storage): string[] {
  const stopped: string[] = [];
  for (const key of Object.keys(storage)) {
    if (key !== PHOTO_UNSENT && !key.startsWith(PHOTO_UNSENT + ':')) continue;
    try {
      const old: unknown = JSON.parse(storage.getItem(key) ?? 'null');
      if (old && typeof old === 'object' && 'clear' in old && old.clear === true && !('target' in old)) {
        storage.removeItem(key);
        stopped.push(key.slice(PHOTO_UNSENT.length + 1) || 'main');
      }
    } catch {}
  }
  return stopped;
}

export function hassPhotos(
  getHass: () => Pick<Hass, 'callWS' | 'fetchWithAuth'>,
  {
    local,
    onStatus,
    storey = null,
    home,
    beforeWrite,
    legacyLocal,
    queueRead,
    changed,
    mark = keep<PhotoTodo>(
      home
        ? PHOTO_PENDING + JSON.stringify([home, storey])
        : storey
          ? `${PHOTO_UNSENT}:${storey}`
          : PHOTO_UNSENT,
    ),
  }: HassPhotosOptions,
): HassPhotos {
  // another floor's photo is asked for by its floor (D-145); the first floor's as before floors
  const onStorey = {...(storey ? {storey} : {}), ...(home ? {home} : {})};
  const storeyQuery = new URLSearchParams(onStorey).toString();
  // todo: {clear, src, place} — what HA does not have yet; gen grows with “Remove”: what was not sent before it is dropped
  let id: string | null = null;
  let todo: PhotoTodo = mark.get() || {};
  let confirmedPlace = json(null);
  const oldMark = keep<PhotoTodo>(storey ? PHOTO_UNSENT + ':' + storey : PHOTO_UNSENT);
  let gen = 0;
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  let busy = false;
  let uploading = false;
  let replacing = false;
  let waitingForPlan = false;
  let fails = 0;
  let issue: PhotoDetail['issue'];
  let known = false;
  let reading = 0;
  let active: Promise<void> | undefined;
  const pending = (): boolean => !!(todo.clear || todo.src || todo.place);
  const state = (): PhotoState =>
    issue
      ? 'issue'
      : fails
        ? 'offline'
        : waitingForPlan || busy || pending() || (!known && reading)
          ? 'saving'
          : 'saved';
  // HA's answers to home_twin/photo/get, place and delete; not checked
  const ws = (message: HassMessage): Promise<HassPhotoAnswer> =>
    getHass().callWS(message) as Promise<HassPhotoAnswer>;
  const schedule = (ms = 400): void => {
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  };
  const need = (more: PhotoTodo): void => {
    issue = undefined;
    todo = {...todo, ...more, rejectedPlace: undefined};
    changed?.();
    // Until POST acknowledges the new image a drag must not turn the upload
    // into a move of the old image if the tab closes.
    mark.set(uploading && todo.place ? {...todo, src: true} : todo);
    schedule();
  };
  // photoId is null only when a sync in between dropped it
  async function image(photoId: string | null): Promise<string> {
    const response = await getHass().fetchWithAuth(
      PHOTO + '?v=' + photoId + (storeyQuery ? '&' + storeyQuery : ''),
    );
    checkPhoto(response);
    const blob = await response.blob();
    return await new Promise((ok, err) => {
      const reader = new FileReader();
      // readAsDataURL gives the data URL as text
      reader.onload = () => ok(reader.result as string);
      reader.onerror = () => err(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  function sync(): Promise<void> {
    if (active) {
      schedule();
      return active;
    }
    active = writePhoto().finally(() => {
      active = undefined;
    });
    return active;
  }
  async function writePhoto(): Promise<void> {
    busy = true;
    timer = 0;
    const sending: PhotoTodo = {...todo};
    replacing = uploading = !!sending.src;
    const sendingGen = gen;
    todo = {};
    try {
      await beforeWrite?.();
      if (sendingGen !== gen) return;
      if (sending.clear) {
        await ws({type: 'home_twin/photo/delete', ...onStorey, photo: sending.target ?? null});
        id = null;
        sending.clear = false;
      }
      if (sending.src) {
        const stored = await local.load();
        if (!stored) throw {code: 'rejected'};
        if (sendingGen !== gen) return;
        const blob = await (await fetch(stored.src)).blob();
        const response = await getHass().fetchWithAuth(PHOTO + (storeyQuery ? '?' + storeyQuery : ''), {
          method: 'POST',
          headers: {'Content-Type': blob.type || 'image/jpeg'},
          body: blob,
        });
        checkPhoto(response);
        const answer: unknown = await response.json();
        // HA answers with the new photo's id; not checked
        id = (answer as {id: string}).id;
        confirmedPlace = json(null);
        known = true;
        if (sendingGen !== gen) {
          if (todo.clear) todo.target = id;
          return;
        }
        uploading = false;
        sending.target = id;
        mark.set({place: true, target: id});
        if (todo.place) todo.target = id;
        sending.src = false;
        sending.place = true;
      }
      if (sending.place) {
        const place = local.where();
        // A tab can reopen offline before the first metadata read. HA still
        // checks the original target atomically when the connection returns.
        const target = sending.target;
        if (!isPlace(place) || !target || (known && target !== id)) throw {code: 'no_photo'};
        await ws({type: 'home_twin/photo/place', photo: target, place, ...onStorey});
        if (sendingGen !== gen) return;
        id = target;
        known = true;
        confirmedPlace = json(place);
        sending.place = false;
      }
      if (fails) {
        fails = 0;
        onStatus?.('saved');
      }
    } catch (e) {
      if (sendingGen === gen && errorCode(e) === 'plan_pending') {
        waitingForPlan = true;
      } else if (sendingGen === gen && permanent(e)) {
        issue = {
          operation: sending.clear ? 'delete' : sending.src ? 'upload' : 'place',
          code: String(errorCode(e)),
        };
        fails = 0;
        onStatus?.('issue');
      } else if (sendingGen === gen && !fails++) onStatus?.('offline');
    } finally {
      busy = false;
      replacing = uploading = false;
      const left: PhotoTodo = sendingGen === gen && !issue ? sending : {};
      todo = {
        clear: !!(left.clear || todo.clear),
        target: todo.clear || todo.place ? todo.target : left.target,
        src: !!(left.src || todo.src),
        place: !!(left.place || todo.place),
      };
      if (issue?.operation === 'upload' && sendingGen === gen) {
        // A drag during a rejected upload belongs to the rejected image, never its predecessor.
        clearTimeout(timer);
        timer = 0;
        todo = {};
        mark.clear();
      } else if (issue?.operation === 'place' && id && sendingGen === gen) {
        // Dragging can queue another position while HA is rejecting this one.
        clearTimeout(timer);
        timer = 0;
        todo = {rejectedPlace: {id, previous: confirmedPlace, code: issue.code}};
        mark.set(todo);
      } else if (todo.clear || todo.src || todo.place) {
        mark.set(todo);
        if (!timer && !waitingForPlan) schedule(fails ? Math.min(3e5, 1e4 * 2 ** (fails - 1)) : 400);
      } else {
        todo = {};
        mark.clear();
        if (sendingGen === gen && !issue) await local.clear();
      }
      changed?.();
    }
  }
  async function loadPhoto(metadataOnly: boolean): Promise<{src: string; place: unknown} | null> {
    const generation = gen;
    // The old HA image (or a POST still awaiting its position) cannot tell
    // us what to draw on a quick return to this floor. Use this floor's draft.
    if (replacing) {
      if (metadataOnly) return null;
      const draft = await local.load();
      if (generation !== gen) return null;
      if (draft) return draft;
    }
    const read = async (): Promise<HassPhotoAnswer> => {
      await beforeWrite?.();
      return ws({type: 'home_twin/photo/get', ...onStorey});
    };
    const answer = await (queueRead ? queueRead(read) : read());
    if (generation !== gen) return null;
    if (replacing) return metadataOnly ? null : local.load();
    waitingForPlan = false;
    known = true;
    if (issue?.operation === 'load') issue = undefined;
    if (!pending()) fails = 0;
    // After a plan conflict the panel first inspects metadata, then reads
    // the visible image. That second read has not fixed a rejected move.
    const sameDrawing = id === (answer.photo?.id || null) && confirmedPlace === json(answer.photo?.place);
    id = answer.photo?.id || null;
    confirmedPlace = json(answer.photo?.place);
    // The upload and the position are separate writes. A new browser can detect
    // an incomplete upload from HA alone. A refused move leaves the old position
    // usable, so remember that warning only while the same photo is unchanged.
    if (!busy && !pending()) {
      const rejected = todo.rejectedPlace;
      if (rejected && rejected.id === id && rejected.previous === confirmedPlace) {
        issue = {operation: 'place', code: rejected.code};
      } else {
        if (rejected) {
          todo = {};
          if (json(mark.get()?.rejectedPlace) === json(rejected)) mark.clear();
        }
        if (issue?.operation === 'place' && !(sameDrawing && issue.code === 'no_photo')) issue = undefined;
        if (id && !isPlace(answer.photo?.place) && !issue)
          issue = {operation: 'place', code: 'missing_position'};
      }
    }
    changed?.();
    // Only migrate drafts belonging to the home last saved in this browser.
    // Never move an unscoped deletion or infer ownership from a matching floor name alone.
    if (legacyLocal && !pending() && !busy) {
      const old = oldMark.get();
      const source = old?.src || (!old && answer.never) ? await legacyLocal.load() : null;
      if (generation !== gen) return null;
      if (source || old?.place) {
        const placement = source?.place ?? legacyLocal.where();
        if (source && (await local.put(source.src)) === false) throw {code: 'rejected'};
        if (!placement || !local.place(placement as UnderlaySave)) throw {code: 'rejected'};
        need({src: !!source, place: true, target: old?.target});
        await legacyLocal.clear();
        legacyLocal = undefined;
        oldMark.clear();
      }
    }
    const waiting = todo;
    if (waiting.clear) {
      schedule(0);
      return null;
    }
    // Scoped drafts have explicit pending marks. A failed validation must not
    // resurrect the same draft as a legacy browser photo on the next load.
    const stored = waiting.src || (!home && answer.never) ? await local.load() : null;
    if (stored) {
      need({src: true, place: true});
      return stored;
    }
    if (waiting.src) throw {code: 'rejected'};
    if (waiting.place && (!id || waiting.target !== id)) {
      // A different browser replaced the image, or an older draft lacks a target.
      // Retire the move but still show the current image at its confirmed position.
      todo = {};
      mark.clear();
      issue = {operation: 'place', code: 'no_photo'};
      changed?.();
    }
    const place = todo.place && id ? local.where() : null;
    if (place) {
      need({place: true});
      if (metadataOnly) return null;
      return {src: await image(id), place};
    }
    if (todo.place) throw {code: 'no_photo'};
    if (metadataOnly) return null;
    return isPlace(answer.photo?.place) ? {src: await image(id), place: answer.photo.place} : null;
  }
  let inspecting = false;
  return {
    inspect() {
      if (inspecting || known || busy || issue || waitingForPlan) return;
      inspecting = true;
      void this.load(true).finally(() => {
        inspecting = false;
      });
    },
    async load(metadataOnly = false) {
      const generation = gen;
      reading++;
      if (!known) changed?.();
      try {
        return await loadPhoto(metadataOnly);
      } catch (error) {
        if (generation !== gen) return null;
        if (errorCode(error) === 'plan_pending') {
          waitingForPlan = true;
        } else if (permanent(error)) {
          issue = {operation: 'load', code: String(errorCode(error))};
          mark.clear();
          todo = {};
        } else {
          fails++;
          if (pending()) schedule();
        }
        return null;
      } finally {
        reading--;
        changed?.();
      }
    },
    async put(src) {
      const generation = ++gen;
      const stored = await local.put(src);
      if (generation !== gen) return;
      if (stored === false) {
        issue = {operation: 'upload', code: 'local'};
        changed?.();
        return;
      }
      need({src: true, place: true, clear: false});
    },
    place(place) {
      if (issue?.operation === 'upload') return false;
      if (!local.place(place)) {
        issue = {operation: 'place', code: 'local'};
        changed?.();
        return false;
      }
      need({place: true, target: id});
      return true;
    },
    async clear() {
      gen++;
      const target = id;
      id = null;
      known = true;
      await local.clear();
      todo = {};
      need({clear: true, target});
    },
    discard() {
      ++gen;
      clearTimeout(timer);
      timer = 0;
      if (pending() || busy) mark.clear();
      todo = {};
    },
    async flush() {
      if (active) await active;
      if (waitingForPlan) {
        await this.load(true);
        if (waitingForPlan || issue) return;
      }
      if (fails && !pending() && !issue) await this.load(true);
      if (timer) {
        clearTimeout(timer);
        timer = 0;
        return sync();
      }
    },
    state,
    detail: () => ({
      state: state(),
      ...(waitingForPlan ? {waitingForPlan} : {}),
      issue,
      hasPhoto: known ? !!id : undefined,
    }),
  };
}

/** HA's answer to home_twin/previous/get. */
interface HassPreviousAnswer {
  previous?: PreviousHome | null;
}

// The home kept before lives in HA (the integration's home_twin/previous/…): any browser brings it back, and the dashboard shows
// it while the new plan has no room. What waits to be sent (the plan, its photos) is sent first: HA keeps what it has. An HA
// whose integration has no such commands yet (updated, not restarted) keeps nothing: the editor keeps the home in the browser.
// reload: the plan HA has now, read again after a swap (the plan store takes up its revision).
export function hassPrevious(
  getHass: () => Pick<Hass, 'callWS'>,
  {flush, reload}: {flush: () => Promise<unknown>; reload: () => Promise<unknown>},
): PreviousStore {
  let known: PreviousHome | null = null;
  // HA's answers to home_twin/previous/…; not checked
  const ws = (message: HassMessage): Promise<unknown> => getHass().callWS(message);
  const refresh = async (): Promise<PreviousHome | null> => {
    try {
      const answer = (await ws({type: 'home_twin/previous/get'})) as HassPreviousAnswer;
      known = answer.previous ?? null;
    } catch {
      known = null;
    }
    return known;
  };
  return {
    known: () => known,
    refresh,
    async keep() {
      try {
        await flush();
        const answer = (await ws({type: 'home_twin/previous/keep'})) as {kept?: boolean};
        await refresh();
        return !!answer.kept;
      } catch (e) {
        console.warn('Home Twin:', e);
        return false;
      }
    },
    async swap(keepCurrent) {
      try {
        await flush();
        await ws({type: 'home_twin/previous/swap', keep_current: keepCurrent});
      } catch (e) {
        console.warn('Home Twin:', e);
        return null;
      }
      await refresh();
      return await reload();
    },
  };
}
