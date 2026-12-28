// Connection to Home Assistant. The editor knows about HA only through this object, so in the HA panel a real one replaces it
// without changes to the rest of the code:
//   areas()     — areas: [{area_id, name}] (in HA: callWS {type:'config/area_registry/list'});
//   lights()    — lamps: [{id, entity, name, area, color, model?, members?}] (entity and device registries, light domain).
//                 Service ones (entity_category config/diagnostic — key backlight, hub indicator) and hidden ones are not
//                 included. members — for a light group: its members (the entity_id attribute). kind and h — demo data only (a shape hint);
//   switches()  — switches (switch domain) with an area: [{entity, name, area, icon?, outlet?, device?, power?, part?}] — a relay
//                 that may have a light behind it, or anything else a switch powers (core/switches.ts, D-147): the icon HA
//                 shows, an outlet, its device's name and power sensor, and whether it is an option of a richer device;
//   identify(e) — blink a lamp in the home to tell which one it is (in HA: light.turn_on with flash: 'short');
//   setArea(e,a) — set a lamp's area (in HA: callWS {type:'config/entity_registry/update', entity_id, area_id};
//                 on the entity, not the device — so the rest of a socket with sensors does not move; admin rights required);
//   sensors()   — numeric sensors (sensor domain): [{entity, name, area, device, cls — device_class, unit, cat — entity_category,
//                 hidden}]. area — the entity's or its device's. Which of them to write on the wall is decided by core/sensors.ts (D-033);
//   state(e)    — the sensor's current number or null (unavailable, unknown, not a number);
//   onState(f)  — readings changed (in HA: subscribe_entities for the sensors); returns an unsubscribe function;
//   an area in areas() may have temperature_entity_id and humidity_entity_id — its own sensors from the HA area settings;
//   onChange(f) — areas or lamps changed (in HA: an area_registry_updated subscription); returns an unsubscribe function;
//   devicesUrl  — where to add a light fixture and set its area: in HA — '/config/devices/dashboard', outside — My Home Assistant;
//   history(e)  — the sensor's readings for the last 3 hours, a point every 5 minutes (in HA — recorder/history_during_period); none — [];
//   devices()   — devices for the model (D-048): [{entity, name, area, domain, cls}] — climate (air conditioner), cover (curtains and blinds;
//                 cls — device_class: curtain, blind, shade…), binary_sensor with cls door / window / garage_door / opening (contact sensor);
//                 for “Security” in Preview — camera, valve (water valve; cls water, gas) and binary_sensor with cls moisture (leak):
//                 it has battery — the charge sensor of the same device (device_class battery) and low — the “battery low” binary_sensor, if any;
//                 vacuum — a robot vacuum for “Cleaning” (area — where its dock is);
//   entity(e)   — the state as in HA: {state, attributes, last_changed} or null (in HA — hass.states[e]); changes — onState.
//                 For lamps — light.* and switch.* relays: on / off / unavailable; a light that can be dimmed (supported_color_modes
//                 other than onoff) has its brightness 0–255 while on; Preview shows it in 3D too;
//   call(domain, service, data) — a command (in HA — hass.callService): climate.set_hvac_mode / set_temperature / turn_on / turn_off,
//                 cover.open_cover / close_cover / set_cover_position, valve.open_valve / close_valve, light and switch — turn_on /
//                 turn_off (Preview and scene lights; light.turn_on with brightness_pct — a room tile's dimmer), vacuum.start / pause / return_to_base. The demo changes the state itself;
//   moreInfo(e) — the entity card in HA (the hass-more-info event): camera, leak sensor. Not in the demo — Preview draws its own;
//   url(path)   — the full URL for an HA path (the camera frame entity_picture; in HA — hass.hassUrl). Not in the demo;
//   weather()   — weather for the “Whole home” header: {entity, condition, temperature, feels, hourly:[{at, condition, temperature}],
//                 sunrise, sunset} or null (no weather in HA). In HA: the first weather.* entity — state (sunny, cloudy…),
//                 temperature, apparent_temperature; hourly — the weather/subscribe_forecast subscription (type: hourly); sunrise and
//                 sunset — next_rising and next_setting of sun.sun; time in ms. Changes — onState;
//   sunDown()   — the sun is below the horizon (in HA — sun.sun below_horizon; the demo — by the weather profile's sunrise and sunset;
//                 no data — false, day). Day and night in 3D follow it (D-068);
//   statistics(ids, {start, end, period, types}) — long-term statistics (in HA — callWS recorder/statistics_during_period;
//                 period: 5minute | hour | day | month, types: mean / min / max / change, time in ms; HA converts energy to kWh itself —
//                 units: {energy: 'kWh'}) → Promise {id: [{start, end, mean?, min?, max?, change?}]}. HA keeps them for numeric
//                 sensors with a state_class, indefinitely; there are none for on / off (lights, relays). Preview “Statistics”;
//   stateHistory(ids, {start, end}) — raw state history (in HA — callWS history/history_during_period, minimal_response,
//                 no_attributes, include_start_time_state, significant_changes_only: false) → Promise {entity: [{s, lu — seconds}]}.
//                 HA keeps it for 10 days (purge_keep_days) — “Connectivity” in “Statistics”;
//   energy()    — the HA “Energy” dashboard (in HA — callWS energy/get_prefs) → Promise {grid: [statistic — grid consumption,
//                 the grid sources' meters], solar: [{energy — statistic, power? — sensor}], devices: [{statistic —
//                 stat_consumption, name?, parent? — included_in_stat}]} or null;
//   entities()  — all entities for “Favorites” in Preview: [{entity, name, area, domain, cls?, unit?}] (in HA — hass.states and
//                 the entity registry: without hidden and service entity_category ones). Commands go through the same call(): toggle, scene / script
//                 turn_on, button press;
//   areasUrl    — where to add an area: in HA — '/config/areas/dashboard', outside — a My Home Assistant link,
//                 which opens the areas page in the user's own HA.
// Until HA is connected — demo data (mockHA).
import {climateCommand, thermostatState, type Thermostat} from '../core/thermostat.ts';
import {fanOptions, humidityModes} from '../core/climate-models.ts';
import {giveSeenBack} from '../core/seen-lamps.ts';
import {demoSolarPower, demoStatistics, demoStateHistory} from './ha-demo.ts';
import {COVER_TRAVEL_MS, coverModel, isGarageCover} from '../core/devices.ts';
import {GARAGE_DOOR} from '../core/garage-door.ts';
import type {
  DemoHaData,
  DemoHaLayer,
  DemoWeatherProfile,
  HaArea,
  HaEntityItem,
  HaLayer,
  HaSwitch,
  HaWeather,
  HaWeatherHour,
  HassAttributes,
  HassEntityState,
  PlanLight,
} from '../core/types.ts';

/** A demo entity: HA's state, and the timer of a move it is making (a robot going home, a script running, a curtain moving). */
type DemoEntity = HassEntityState & {_t?: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>};

// How often a moving demo cover reports its position, as a real one does through HA.
const COVER_REPORT_MS = 1000;

/**
 * The attributes the demo's commands read and change. The demo's climate entities have all of their numbers and its covers a
 * position (demo/kit.ts); _last: the mode an air conditioner goes back to when turned on.
 */
type DemoAttributes = HassAttributes & {
  _last?: string;
  /** Where a moving demo cover is going, 0–100 (a window that joins the link carries the move on). */
  _to?: number;
  temperature: number;
  current_temperature: number;
  current_position: number;
};

/** The fields of a command's data the demo reads: each service's call has the ones it needs (the editor makes them). */
type DemoCallData = {
  entity_id: string;
  hvac_mode: string;
  mode: string;
  humidity: number;
  percentage: number;
  preset_mode: string;
  direction: string;
  oscillating: boolean;
  temperature: number;
  fan_mode: string;
  target_temp_low: number;
  target_temp_high: number;
  swing_mode: string;
  swing_horizontal_mode: string;
  position: number;
  brightness_pct: number;
  rgb_color?: number[];
  color_temp_kelvin?: number;
};

// Only the demo infers the equipment's action from the current readings.
function demoClimateAction(state: Thermostat): string | undefined {
  const {on, mode, current, currentHumidity, humidity, low, high, temperature} = state;
  if (!on) return 'off';
  if (mode === 'fan_only') return 'fan';
  if (mode === 'dry')
    return humidity != null && currentHumidity != null && currentHumidity <= humidity ? 'idle' : 'drying';
  if (current == null || (temperature == null && low == null)) return undefined;
  if (mode !== 'cool' && current < (low ?? temperature ?? current)) return 'heating';
  if (mode !== 'heat' && current > (high ?? temperature ?? current)) return 'cooling';
  return 'idle';
}

/** A lamp of a saved plan as the merge reads it: an older file's lamp may lack its points or segments. */
type SavedLamp = Omit<PlanLight, 'points' | 'segments'> & Partial<Pick<PlanLight, 'points' | 'segments'>>;

/** The demo's weather always has its numbers. */
export type DemoWeather = HaWeather & {temperature: number; feels: number; sunrise: number; sunset: number};

// An entity that is missing right now is no reason to erase its placement from the saved file.
// HA lamps as plan lamps, not placed yet. An HA light group (it has a member list) whose lamps are also in the list is not placed
// on the plan — the lamps themselves are.
// A wall switch's backlight is no lamp of the plan either (switch-light.ts isSwitchBacklight): the Lights list folds it with the
// switches, "It's a light" makes a lamp of it.
export function haPlanLights(ha: Pick<HaLayer, 'lights'>): PlanLight[] {
  const all = ha.lights();
  const ids = new Set(all.map(l => l.entity));
  return all
    .filter(l => !l.members?.some(id => ids.has(id)))
    .filter(l => !l.backlight)
    .map(l => ({...l, on: true, placed: false, points: [], segments: [], room: null}));
}

/** The entities of the wall switches' backlights HA has now (they are no lamps of the plan: haPlanLights). */
export function haBacklights(ha: Pick<HaLayer, 'lights'>): Set<string> {
  const backlights = ha
    .lights()
    .filter(l => l.backlight)
    .map(l => l.entity);
  return new Set(backlights);
}

// A backlight's lamp the owner has not chosen (an older plan made one of every light; the guided step put one in a seen
// lamp's place, a draft) leaves the plan, the seen lamps it held coming back as they were (the owner's kids' room: its
// "Main light" on the switch panel's glow, its relay listed beside it). One placed and confirmed, or marked "It's a light", stays.
function dropBacklight(lamp: PlanLight, backlights: Set<string>): boolean {
  if (!lamp.entity || !backlights.has(lamp.entity) || lamp.backlight) return false;
  return !lamp.placed || !!lamp.draft;
}

// An HA lamp Home Assistant does not list now and the plan has no place for leaves the plan: a light removed, hidden or
// disabled in HA, or an example's demo lamp that came into the owner's own plan opened on our site (its "HA" is the example's
// demo data there) and stayed in it for good. Should the light come back, HA offers it again. A placed one stays (its place is
// the owner's work), and so does one another light is part of; a lamp without an entity is the plan's own. A switch's backlight
// is listed by HA though not offered as a lamp (haPlanLights): one marked "It's a light" stays.
function goneUnplaced(lamp: PlanLight, saved: PlanLight[], backlights: Set<string>): boolean {
  if (!lamp.entity || lamp.placed || backlights.has(lamp.entity)) return false;
  const hasParts = saved.some(other => other.with === lamp.id);
  return !hasParts;
}

export function mergePlanLights(
  savedLights: PlanLight[],
  current: PlanLight[],
  switches: HaSwitch[] = [],
  backlights: Set<string> = new Set(),
): PlanLight[] {
  const dropped = savedLights.filter(lamp => dropBacklight(lamp, backlights));
  const saved = savedLights.filter(lamp => !dropped.includes(lamp));
  for (const lamp of dropped) giveSeenBack(saved, lamp);
  const live = [
    ...current,
    ...saved
      .filter(s => s.relay && !current.some(l => l.id === s.id))
      .flatMap(s => {
        const w = switches.find(w => w.entity === s.entity);
        return w ? [{...s, name: w.name, area: w.area}] : [];
      }),
  ];
  const ids = new Set(live.map(l => l.id));
  const gone = saved.filter(lamp => !ids.has(lamp.id) && goneUnplaced(lamp, saved, backlights));
  for (const lamp of gone) giveSeenBack(saved, lamp);
  return [
    ...live.map(h => {
      const s = saved.find(l => l.id === h.id);
      return s ? {...h, ...s, name: h.name, entity: h.entity, area: h.area} : h;
    }),
    // a lamp from an older file may lack its points or segments: they default to none
    ...saved
      .filter(s => !ids.has(s.id) && !gone.includes(s))
      .map((s: SavedLamp) => ({name: s.id, points: [], segments: [], ...s})),
  ];
}

// Demo weather: a daily temperature cycle (minimum by 4 am, maximum by 4 pm) and hourly conditions from the profile,
// sunrise and sunset from the profile in local time. Computed from the current hour, so the forecast strip is always live.
// p: {low, high, sunrise:'07:05', sunset:'16:40', hours:[24 HA conditions, one per hour of the day]}
export function demoWeather(p: DemoWeatherProfile, now = Date.now()): DemoWeather {
  const H = 3600e3;
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  const temp = (at: number): number => {
    const d = new Date(at);
    const h = d.getHours() + d.getMinutes() / 60;
    return +(p.low + ((p.high - p.low) * (1 - Math.cos(((h - 4) / 24) * 2 * Math.PI))) / 2).toFixed(1);
  };
  const cond = (at: number): string => p.hours[new Date(at).getHours()] || 'cloudy';
  const next = (hm: string): number => {
    const [h, m] = hm.split(':').map(Number);
    const d = new Date(now);
    d.setHours(h, m, 0, 0);
    if (+d <= now) d.setDate(d.getDate() + 1);
    return +d;
  };
  const hourly: HaWeatherHour[] = [];
  for (let i = 1; i <= 48; i++) {
    const at = +start + i * H;
    hourly.push({at, condition: cond(at), temperature: temp(at)});
  }
  const t = temp(now);
  return {
    entity: 'weather.home',
    condition: cond(now),
    temperature: t,
    feels: +(t - 2.4).toFixed(1),
    hourly,
    sunrise: next(p.sunrise),
    sunset: next(p.sunset),
  };
}

// stats — the “Statistics” demo: since — days of statistics, energy — the “Energy” dashboard, outages — who dropped out, restart — how many days ago HA restarted
// extra — other demo entities for “Favorites” (scenes, scripts, relays, toggles): [{entity, name, area, domain}], states are in entities
export function mockHA({
  areas,
  lights,
  switches = [],
  sensors = [],
  states = {},
  areaSensors = {},
  devices = [],
  entities = {},
  weather = null,
  stats = {},
  extra = [],
  heatingSignals = {},
}: DemoHaData): DemoHaLayer {
  const list: HaArea[] = Object.entries(areas).map(([area_id, name]) => ({
    area_id,
    name,
    ...areaSensors[area_id],
  }));
  // the solar panels make what the hour gives them: none in the evening
  for (const {energy, power} of stats.energy?.solar ?? []) {
    const meter = sensors.find(sensor => sensor.entity === energy);
    if (meter && power) states[power] = demoSolarPower(meter, Date.now());
  }
  const subs = new Set<() => void>();
  const ssubs = new Set<() => void>();
  const favoriteSwitches: HaSwitch[] = extra
    .filter(item => item.domain === 'switch' && item.area && !switches.some(sw => sw.entity === item.entity))
    .map(item => ({entity: item.entity, name: item.name, area: item.area}));
  // A demo window cover moves like a motor (D-122): opening or closing at the pace of its kind (COVER_TRAVEL_MS), its position reported
  // every COVER_REPORT_MS, then open or closed; stop leaves it where it has got to, a new command sets off from there. A garage
  // door's opener runs as long as a real one (D-148); one that reports no position, as most do not, is opening or closing for
  // its run, then open or closed. A cover that is not a window's or a garage door's (a valve, a gate) changes at once.
  function moveCover(entity: string, x: DemoEntity, service: string, position?: number): void {
    const A = x.attributes as DemoAttributes;
    clearInterval(x._t);
    delete A._to;
    const device = devices.find(d => d.entity === entity);
    const garage = !!device && isGarageCover(device);
    if (garage && A.current_position == null) {
      runOpener(x, service);
      return;
    }
    const settle = (): void => {
      delete A._to;
      x.state = A.current_position > 0 ? 'open' : 'closed';
    };
    const from = A.current_position;
    const to =
      service === 'open_cover'
        ? 100
        : service === 'close_cover'
          ? 0
          : service === 'set_cover_position' && position != null
            ? Math.max(0, Math.min(100, position))
            : from;
    const kind = device ? coverModel({name: device.name, cls: device.cls}) : null;
    const travelMs = kind ? COVER_TRAVEL_MS[kind] : garage ? GARAGE_DOOR.travelMs : 0;
    if (to === from || !travelMs) {
      A.current_position = to;
      settle();
      return;
    }
    const percentPerMs = 100 / travelMs;
    const direction = to > from ? 1 : -1;
    x.state = direction > 0 ? 'opening' : 'closing';
    A._to = to;
    let reportedAt = Date.now();
    x._t = setInterval(() => {
      const now = Date.now();
      const travelled = percentPerMs * (now - reportedAt);
      reportedAt = now;
      const next = A.current_position + direction * travelled;
      const arrived = direction > 0 ? next >= to : next <= to;
      A.current_position = arrived ? to : next;
      if (arrived) {
        clearInterval(x._t);
        settle();
      }
      ssubs.forEach(f => f());
    }, COVER_REPORT_MS);
  }
  // A garage door's opener with no position: opening or closing for the door's run, then open or closed; stopped on its way, it
  // is open (HA says so of a door not shut).
  function runOpener(x: DemoEntity, service: string): void {
    const moving = x.state === 'opening' || x.state === 'closing';
    if (service === 'stop_cover') {
      if (moving) x.state = 'open';
      return;
    }
    const to = service === 'open_cover' ? 'open' : service === 'close_cover' ? 'closed' : null;
    if (!to || x.state === to) return;
    x.state = to === 'open' ? 'opening' : 'closing';
    x._t = setTimeout(() => {
      x.state = to;
      ssubs.forEach(f => f());
    }, GARAGE_DOOR.travelMs);
  }
  // Demo lamps: the entity state is L.on of the plan lamps (_lightsFrom), a light / switch command changes it. This way the bulb
  // in the Lights list and Preview see the same thing, and Preview talks to lamps only through entity() and call(), as with HA.
  // A demo light.* has a dimmer, as most smart lamps do (a switch.* relay is on / off): its brightness 0–255 is kept here, and
  // like HA it is reported only while the lamp is on.
  let planLights = (): PlanLight[] => [];
  const lampsOf = (e: string): PlanLight[] => planLights().filter(L => L.entity === e);
  const brightness = new Map<string, number>();
  const colors = new Map<string, HassAttributes>();
  const FULL_BRIGHTNESS = 255;
  const lamp = (e: string): HassEntityState | null => {
    const L = lampsOf(e);
    if (!L.length) return null;
    const on = L.some(x => x.on !== false);
    if (!e.startsWith('light.')) return {state: on ? 'on' : 'off', attributes: {}};
    const attributes: HassAttributes = {
      supported_color_modes: ['rgb', 'color_temp'],
      min_color_temp_kelvin: 2000,
      max_color_temp_kelvin: 6500,
    };
    if (on) {
      Object.assign(attributes, colors.get(e) ?? {color_mode: 'color_temp', color_temp_kelvin: 3000});
      attributes.brightness = brightness.get(e) ?? FULL_BRIGHTNESS;
    }
    return {state: on ? 'on' : 'off', attributes};
  };
  return {
    demo: true, // demo data: Preview shows “Demo”; in HA — real data
    areas: () => list,
    lights: () => lights,
    // the light relays, and the switches of the demo's "Favorites" that have an area (a kettle, a towel rail: D-147)
    switches: () => [...switches, ...favoriteSwitches],
    sensors: () => sensors,
    pm25Sensor: entity => {
      const id = devices.find(device => device.entity === entity)?.device;
      if (!id) return;
      const matches = sensors.filter(
        sensor => sensor.device === id && sensor.cls === 'pm25' && !sensor.hidden && !sensor.cat,
      );
      return matches.length === 1 ? matches[0].entity : undefined;
    },
    state: e => {
      const v = states[e];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    },
    onState: f => {
      ssubs.add(f);
      return () => ssubs.delete(f);
    },
    _setState(e, v) {
      states[e] = v;
      ssubs.forEach(f => f());
    },
    // demo: a smooth curve towards the current value; the amplitude depends on the sensor kind, the pattern is unique to each (from the entity name)
    history: e => {
      const v = states[e];
      // the same as !Number.isFinite(v), which takes only numbers
      if (typeof v !== 'number' || !Number.isFinite(v)) return [];
      const cls = sensors.find(x => x.entity === e)?.cls;
      const amplitudes: Record<string, number | undefined> = {
        temperature: 0.6,
        humidity: 3.5,
        carbon_dioxide: 180,
        pm25: 3,
      };
      // String(): a missing class is looked up as 'undefined' or 'null', as before
      const amp = amplitudes[String(cls)] ?? Math.abs(v) * 0.05;
      let h = 0;
      for (const c of e) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const out: number[] = [];
      for (let i = 0; i < 36; i++) {
        const x = i / 35;
        out.push(
          +(
            v +
            amp * (Math.sin(x * 3.1 + (h % 7)) * 0.7 + Math.sin(x * 9.7 + (h % 13)) * 0.3) * (1 - x)
          ).toFixed(2),
        );
      }
      out[35] = v;
      return out;
    },
    currentCondition: () => (weather ? weather.hours[new Date().getHours()] || 'cloudy' : undefined),
    weather: () => (weather ? demoWeather(weather) : null),
    sunDown: (now = Date.now()) => {
      if (!weather) return false;
      const w = demoWeather(weather, now);
      return w.sunrise < w.sunset;
    }, // night: the next sunrise comes before the next sunset
    statistics: (ids, o) =>
      Promise.resolve(
        demoStatistics(sensors, e => states[e] ?? null, ids, o, {
          since: Date.now() - (stats.since ?? 400) * 864e5,
        }),
      ),
    stateHistory: (ids, o) =>
      Promise.resolve(
        demoStateHistory(ids, o, {
          outages: stats.outages,
          restart: stats.restart != null ? Date.now() - stats.restart * 864e5 : null,
          state: e =>
            entities[e]?.state ||
            (/^(light|switch)\./.test(e) ? lamp(e)?.state : null) ||
            (states[e] != null ? String(states[e]) : null),
        }),
      ),
    energy: () => Promise.resolve(stats.energy || null),
    devices: () => devices,
    entities: () => {
      const out = new Map<string, HaEntityItem>();
      const add = (x: HaEntityItem | null | undefined): void => {
        if (x?.entity && !out.has(x.entity)) out.set(x.entity, x);
      };
      for (const l of lights)
        add({entity: l.entity, name: l.name, area: l.area, domain: l.entity.split('.')[0]});
      for (const w of switches) add({entity: w.entity, name: w.name, area: w.area, domain: 'switch'});
      for (const d of devices)
        add({entity: d.entity, name: d.name, area: d.area, domain: d.domain, cls: d.cls});
      for (const s of sensors)
        if (!s.cat && !s.hidden)
          add({entity: s.entity, name: s.name, area: s.area, domain: 'sensor', cls: s.cls, unit: s.unit});
      for (const x of extra) add(x);
      // a class or a unit may be null here
      return [...out.values()];
    },
    // like hass.states: a sensor has its reading as a string, the unit and class in attributes
    entity: e => {
      if (entities[e]) return entities[e];
      if (/^(light|switch)\./.test(e)) return lamp(e);
      const s = sensors.find(x => x.entity === e);
      // the unit and the class may be null here
      return s && states[e] != null
        ? {
            state: String(states[e]),
            attributes: {unit_of_measurement: s.unit, device_class: s.cls},
          }
        : null;
    },
    _lightsFrom(f) {
      planLights = f;
    },
    call: (domain, service, callData = {}) => {
      // The editor's commands: each has the fields its service needs.
      const data = callData as DemoCallData;
      const e = data.entity_id;
      if (
        (domain === 'light' || domain === 'switch') &&
        ['turn_on', 'turn_off', 'toggle'].includes(service) &&
        !lampsOf(e).length &&
        entities[e] &&
        e.startsWith(domain + '.')
      )
        domain = 'input_boolean'; // a relay not behind a lamp — like a toggle
      if (
        (domain === 'light' || domain === 'switch') &&
        ['turn_on', 'turn_off', 'toggle'].includes(service)
      ) {
        const L = lampsOf(e);
        if (!L.length || !e.startsWith(domain + '.')) return Promise.resolve(false);
        const v = service === 'toggle' ? !L.some(x => x.on !== false) : service === 'turn_on';
        for (const x of L) x.on = v;
        if (v && domain === 'light' && data.rgb_color)
          colors.set(e, {color_mode: 'rgb', rgb_color: data.rgb_color});
        if (v && domain === 'light' && data.color_temp_kelvin)
          colors.set(e, {color_mode: 'color_temp', color_temp_kelvin: data.color_temp_kelvin});
        if (v && domain === 'light' && Number.isFinite(data.brightness_pct)) {
          const pct = Math.max(1, Math.min(100, data.brightness_pct));
          brightness.set(e, Math.round((pct / 100) * FULL_BRIGHTNESS));
        }
        return Promise.resolve(true).then(r => {
          ssubs.forEach(f => f());
          return r;
        });
      }
      const x: DemoEntity | undefined = entities[e];
      if (!x) return Promise.resolve(false);
      const A = x.attributes as DemoAttributes;
      if (domain === 'climate') {
        const state = thermostatState(x);
        const last = state.on ? x.state : (A._last ?? state.modes.find(m => m !== 'off') ?? 'cool');
        if (service === 'set_temperature' && state.canRange) {
          const {target_temp_low: low, target_temp_high: high} = data;
          if (
            !Number.isFinite(low) ||
            !Number.isFinite(high) ||
            low > high ||
            low < state.min ||
            high > state.max
          )
            return Promise.resolve(false);
          A.target_temp_low = low;
          A.target_temp_high = high;
        } else {
          const field = service.startsWith('set_') ? service.slice(4) : 'power';
          const value = field === 'power' ? 0 : callData[field];
          if (typeof value !== 'string' && typeof value !== 'number') return Promise.resolve(false);
          const command = climateCommand(state, field, value);
          if (!command || command.service !== service) return Promise.resolve(false);
          if (service === 'turn_off') x.state = 'off';
          else if (service === 'turn_on') x.state = last;
          else if (service === 'set_hvac_mode') x.state = data.hvac_mode;
          else Object.assign(A, command.data);
        }
        A._last = x.state === 'off' ? last : x.state;
        A.hvac_action = demoClimateAction(thermostatState(x));
        // Only the demo simulates heater output. Live heaters report independently.
        const sourceId = heatingSignals[e];
        const source = entities[sourceId];
        if (source) {
          const heating = A.hvac_action === 'heating';
          const fullOutputDegrees = 4;
          const percent = heating
            ? Math.min(100, Math.round((100 * (A.temperature - A.current_temperature)) / fullOutputDegrees))
            : 0;
          if (sourceId.startsWith('switch.')) source.state = heating ? 'on' : 'off';
          else if (sourceId.startsWith('sensor.')) source.state = String(percent);
          else {
            source.state = heating ? 'open' : 'closed';
            source.attributes.current_position = percent;
          }
        }
      } else if (domain === 'fan' && service === 'set_percentage') {
        A.percentage = data.percentage;
        delete A.preset_mode;
      } else if (domain === 'fan' && service === 'set_preset_mode') {
        if (!fanOptions(x).presets.includes(data.preset_mode)) return Promise.resolve(false);
        A.preset_mode = data.preset_mode;
      } else if (domain === 'fan' && service === 'oscillate') {
        if (!fanOptions(x).oscillation || typeof data.oscillating !== 'boolean')
          return Promise.resolve(false);
        A.oscillating = data.oscillating;
      } else if (domain === 'fan' && service === 'set_direction') {
        if (!fanOptions(x).direction || !['forward', 'reverse'].includes(data.direction))
          return Promise.resolve(false);
        A.direction = data.direction;
      } else if (domain === 'humidifier' && service === 'set_humidity') {
        A.humidity = data.humidity;
      } else if (domain === 'humidifier' && service === 'set_mode') {
        if (!humidityModes(x).includes(data.mode)) return Promise.resolve(false);
        A.mode = data.mode;
      } else if (domain === 'cover') moveCover(e, x, service, data.position);
      // the valve moves for a couple of seconds, like a real ball-valve actuator: opening / closing → open / closed
      // robot: cleaning, pause; return to dock — it drives and docks a few seconds later
      else if (domain === 'vacuum' && ['start', 'pause', 'return_to_base', 'stop'].includes(service)) {
        x.last_changed = new Date().toISOString();
        if (service === 'return_to_base') {
          x.state = 'returning';
          clearTimeout(x._t);
          x._t = setTimeout(() => {
            if (x.state === 'returning') {
              x.state = 'docked';
              ssubs.forEach(f => f());
            }
          }, 4000);
        } else
          x.state = ({start: 'cleaning', pause: 'paused', stop: 'idle'} as Record<string, string>)[service];
      }
      // toggle, fan: on / off; scene — the activation time; a script runs for a couple of seconds; button — the press time
      else if (
        ['input_boolean', 'fan', 'siren', 'humidifier'].includes(domain) &&
        ['turn_on', 'turn_off', 'toggle'].includes(service)
      )
        x.state =
          service === 'toggle' ? (x.state === 'on' ? 'off' : 'on') : service === 'turn_on' ? 'on' : 'off';
      else if (domain === 'scene' && service === 'turn_on') x.state = new Date().toISOString();
      else if (domain === 'script' && service === 'turn_on') {
        x.state = 'on';
        clearTimeout(x._t);
        x._t = setTimeout(() => {
          x.state = 'off';
          ssubs.forEach(f => f());
        }, 2500);
      } else if ((domain === 'button' || domain === 'input_button') && service === 'press')
        x.state = new Date().toISOString();
      else if (domain === 'valve' && (service === 'open_valve' || service === 'close_valve')) {
        const to = service === 'open_valve' ? 'open' : 'closed';
        if (x.state === to) return Promise.resolve(true);
        x.state = to === 'open' ? 'opening' : 'closing';
        x.last_changed = new Date().toISOString();
        setTimeout(() => {
          x.state = to;
          x.last_changed = new Date().toISOString();
          ssubs.forEach(f => f());
        }, 1800);
      } else return Promise.resolve(false);
      // The example home's car follows its wallbox. A real car reports independently.
      if (e === 'switch.wallbox' && 'sensor.wallbox_power' in states)
        states['sensor.wallbox_power'] = x.state === 'on' ? 7400 : 0;
      if (domain === 'humidifier' && A.current_humidity != null && A.humidity != null) {
        const drying = A.device_class === 'dehumidifier';
        const working = drying ? A.current_humidity > A.humidity : A.current_humidity < A.humidity;
        A.action = x.state === 'off' ? 'off' : !working ? 'idle' : drying ? 'drying' : 'humidifying';
      }
      return Promise.resolve(true).then(r => {
        ssubs.forEach(f => f());
        return r;
      });
    }, // as in HA — the answer and the new state come later
    _setEntity(e, state, attrs = {}) {
      const x: DemoEntity | undefined = entities[e];
      if (!x) return;
      x.state = state;
      Object.assign(x.attributes, attrs);
      // a cover taken on its way (a window joining the link) carries on moving here
      if (e.startsWith('cover.')) {
        const to = (x.attributes as DemoAttributes)._to;
        if ((state === 'opening' || state === 'closing') && to != null)
          moveCover(e, x, 'set_cover_position', to);
        else clearInterval(x._t);
      }
      ssubs.forEach(f => f());
    },
    onChange: f => {
      subs.add(f);
      return () => subs.delete(f);
    },
    areasUrl: 'https://my.home-assistant.io/redirect/areas/',
    devicesUrl: 'https://my.home-assistant.io/redirect/devices/',
    identify: entity => Promise.resolve(entity), // demo: blinks only in the editor
    setArea: (entity, area) => {
      const l = lights.find(x => x.entity === entity) || sensors.find(x => x.entity === entity);
      if (l) l.area = area;
      return Promise.resolve().then(() => subs.forEach(f => f()));
    }, // as in HA — the answer comes later
    // for tests: as if an area was added to or removed from HA
    _add(a) {
      list.push(a);
      subs.forEach(f => f());
    },
    _addSwitch(w) {
      switches.push(w);
      subs.forEach(f => f());
    },
    _remove(id) {
      const i = list.findIndex(a => a.area_id === id);
      if (i >= 0) list.splice(i, 1);
      subs.forEach(f => f());
    },
  };
}
