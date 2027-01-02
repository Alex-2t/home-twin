// HA layer on a real hass (the Home Twin panel): the same answers as the demo, from HA registries and states.
import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantSunLocation} from './solar.ts';
import {floorLayers, defaultComfort} from '../core/room-map.ts';
import {sensorContext} from '../core/sensors.ts';
import {roomClimate} from '../core/overview.ts';
import {emptyPlan} from '../core/plan.ts';
import {storeyPhotos} from './underlay.ts';
import {readPlan} from '../core/plan-file.ts';
import {
  pendingPhotoClears,
  photoReadQueue,
  retirePhotoClears,
  liveHA,
  hassPlans,
  hassPhotos,
  hassPrevious,
  readUnitChoice,
  saveUnitChoice,
} from './ha-live.ts';
import type {LocalPhotos, PhotoTodo, PlanUnsent, UnsentMark} from './ha-live.ts';
import type {Hass, HassAttributes, HassEntityState, HassMessage, UnderlayPlace} from '../core/types.ts';
import type {RemoteSaveState} from './editor-types.ts';
import type {UnderlaySave} from './underlay.ts';

globalThis.requestAnimationFrame ??= (callback: FrameRequestCallback) => setTimeout(callback, 0);
globalThis.cancelAnimationFrame ??= id => clearTimeout(id);
const st = (state: string, attributes: HassAttributes = {}): HassEntityState => ({
  state,
  attributes,
  last_changed: '2026-11-08T10:00:00Z',
});

interface FakeHassOptions {
  /** HA's answer to a WebSocket message; an Error: it fails. */
  ws?: (message: HassMessage) => unknown;
  hass?: Partial<Hass>;
}

interface FakeHass {
  h: Hass;
  calls: Array<[string, string, Record<string, unknown> | undefined]>;
  ws: HassMessage[];
}

function fakeHass(over: FakeHassOptions = {}): FakeHass {
  const calls: FakeHass['calls'] = [];
  const ws: HassMessage[] = [];
  // a fake: no fetchWithAuth, liveHA does not use it
  const h = {
    language: 'en',
    areas: {
      kitchen: {area_id: 'kitchen', name: 'Kitchen'},
      bed: {area_id: 'bed', name: 'Bedroom', temperature_entity_id: 'sensor.t'},
    },
    devices: {d1: {id: 'd1', area_id: 'kitchen'}, d2: {id: 'd2', area_id: 'bed'}},
    entities: {
      'light.k': {entity_id: 'light.k', device_id: 'd1'},
      'light.own': {entity_id: 'light.own', area_id: 'bed', name: 'Wall lamp'},
      'light.hidden': {entity_id: 'light.hidden', hidden: true},
      'sensor.t': {entity_id: 'sensor.t', device_id: 'd2'},
      'sensor.diag': {entity_id: 'sensor.diag', device_id: 'd2', entity_category: 'diagnostic'},
      'binary_sensor.leak': {entity_id: 'binary_sensor.leak', device_id: 'd1'},
      'sensor.leak_bat': {entity_id: 'sensor.leak_bat', device_id: 'd1'},
    },
    states: {
      'light.k': st('on', {friendly_name: 'Kitchen light'}),
      'light.own': st('off', {friendly_name: 'Wall lamp'}),
      'light.hidden': st('off'),
      'light.group': st('on', {entity_id: ['light.k', 'light.own']}),
      'sensor.t': st('21.5', {device_class: 'temperature', unit_of_measurement: '°C'}),
      'sensor.diag': st('-60', {unit_of_measurement: 'dBm'}),
      'sensor.ts': st('2026-11-08', {device_class: 'timestamp'}),
      'binary_sensor.leak': st('off', {device_class: 'moisture'}),
      'sensor.leak_bat': st('80', {device_class: 'battery', unit_of_measurement: '%'}),
      'fan.vent': st('on', {percentage: 60}),
      'humidifier.dry': st('on', {device_class: 'dehumidifier', humidity: 55}),
      'climate.ac': st('cool', {temperature: 22}),
      'weather.home': st('cloudy', {temperature: 12, apparent_temperature: 10}),
      'sun.sun': st('above_horizon', {
        next_rising: '2026-11-09T05:05:00Z',
        next_setting: '2026-11-08T14:40:00Z',
      }),
    },
    callService: (d, s, data) => {
      calls.push([d, s, data]);
      return Promise.resolve();
    },
    callWS: msg => {
      ws.push(msg);
      const r = over.ws?.(msg);
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    },
    connection: {
      subscribeMessage: (cb, msg) => {
        ws.push(msg);
        cb({forecast: [{datetime: '2026-11-08T13:00:00Z', condition: 'rainy', temperature: 11}]});
        return Promise.resolve(() => {});
      },
    },
    hassUrl: p => 'http://ha.local:8123' + p,
    ...over.hass,
  } as Hass;
  return {h, calls, ws};
}

test('unit choices belong to the HA user, including a return to Auto', async () => {
  const user = (): Hass => {
    let value: unknown = null;
    return fakeHass({
      ws: message => {
        assert.equal(message.key, 'home_twin.units');
        if (message.type === 'frontend/get_user_data') return {value};
        assert.equal(message.type, 'frontend/set_user_data');
        value = message.value;
      },
    }).h;
  };
  const first = user();
  const second = user();
  assert.equal(await readUnitChoice(first), 'auto');
  await saveUnitChoice(first, 'ft');
  await saveUnitChoice(second, 'm');
  assert.equal(await readUnitChoice(first), 'ft');
  assert.equal(await readUnitChoice(second), 'm');
  await saveUnitChoice(first, 'auto');
  assert.equal(await readUnitChoice(first), 'auto');
  assert.equal(await readUnitChoice(second), 'm');
});

test('an unavailable or unknown unit preference uses Auto without a write, save errors reach the editor', async () => {
  for (const answer of [new Error('offline'), undefined, null, {}, {value: 'km'}, {value: ['ft']}]) {
    const {h, ws} = fakeHass({ws: () => answer});
    assert.equal(await readUnitChoice(h), 'auto');
    assert.deepEqual(ws, [{type: 'frontend/get_user_data', key: 'home_twin.units'}]);
  }
  const {h} = fakeHass({ws: () => new Error('offline')});
  await assert.rejects(saveUnitChoice(h, 'm'), /offline/);
});

test('the map follows the home unit for Celsius, Fahrenheit and mixed sensors across updates', () => {
  const temperature = (value: string, unit: string): HassEntityState =>
    st(value, {device_class: 'temperature', unit_of_measurement: unit});
  const cold = {'sensor.cold': temperature('19.8', '°C')};
  const warm = {'sensor.warm': temperature('73.04', '°F')};
  for (const states of [cold, warm, {...cold, ...warm}]) {
    const {h} = fakeHass({hass: {states}});
    const ha = liveHA(h);
    for (const unit of ['°C', '°F']) {
      ha.update({...h, config: {unit_system: {temperature: unit}}});
      const ctx = sensorContext(ha);
      const rooms = ctx.sensors.map(({entity}) => ({
        id: entity,
        sens: {t: {entity, v: ha.state(entity)!, text: '', lvl: 0}},
      }));
      const layer = floorLayers(rooms, ctx).get('t')!;
      const isF = unit === '°F';
      assert.equal(layer.fromHome, true);
      assert.deepEqual([layer.low, layer.high], isF ? ['68°F', '75.2°F'] : ['20°C', '24°C']);
      assert.equal(layer.rooms.size, Object.keys(states).length);
      if ('sensor.cold' in states) {
        assert.equal(layer.rooms.get('sensor.cold')?.label, isF ? '67.64°F' : '19.8°C');
        assert.equal(layer.rooms.get('sensor.cold')?.deviation?.amount, isF ? '0.36°F' : '0.2°C');
      }
      if ('sensor.warm' in states)
        assert.equal(layer.rooms.get('sensor.warm')?.label, isF ? '73.04°F' : '22.8°C');
      if (rooms.length === 2) assert.equal(layer.average, isF ? '70.3°F' : '21.3°C');
      const inclusive = floorLayers(rooms, ctx, {...defaultComfort, low: 19.8, high: 22.8}).get('t')!;
      for (const reading of inclusive.rooms.values()) assert.equal(reading.deviation, undefined);
    }
    ha.close();
  }
});

test('the configured scale and saved limits survive missing, unavailable and returning temperature sensors', () => {
  const humidity = st('49', {device_class: 'humidity', unit_of_measurement: '%'});
  const attributes = {device_class: 'temperature', unit_of_measurement: '°C'};
  const limits = {...defaultComfort, low: 19.8, high: 22.8};
  const snapshots: Hass['states'][] = [
    {},
    {'sensor.diag': humidity},
    {'sensor.t': st('unavailable', attributes)},
    {'sensor.t': st('22.8', attributes)},
    {},
  ];
  const {h} = fakeHass({hass: {states: {}}});
  const ha = liveHA(h);
  for (const temperature of ['°F', '°C']) {
    const isF = temperature === '°F';
    for (const states of snapshots) {
      ha.update({...h, states, config: {unit_system: {temperature}}});
      const ctx = sensorContext(ha);
      const sens = roomClimate({sensors: []}, {id: 'bed', area: 'bed', polygon: []}, ctx);
      const rooms = [{id: 'bed', sens}];
      const data = floorLayers(rooms, ctx).get('t')!;
      assert.equal(data.fromHome, true);
      assert.deepEqual([data.low, data.high], isF ? ['68°F', '75.2°F'] : ['20°C', '24°C']);
      const saved = floorLayers(rooms, ctx, limits).get('t')!;
      assert.deepEqual([saved.low, saved.high], isF ? ['67.64°F', '73.04°F'] : ['19.8°C', '22.8°C']);
      const available = states['sensor.t']?.state === '22.8';
      assert.equal(saved.rooms.size, available ? 1 : 0);
      assert.equal(saved.average, available ? (isF ? '73.0°F' : '22.8°C') : '—');
      assert.equal(saved.rooms.get('bed')?.deviation, undefined);
    }
  }
  ha.close();
});

test("areas, lamps, sensors: the area is its own or the device's; no hidden or service ones", () => {
  const {h} = fakeHass();
  const ha = liveHA(h);
  assert.deepEqual(
    ha.areas().map(a => a.name),
    ['Bedroom', 'Kitchen'],
  );
  assert.equal(ha.areas()[0].temperature_entity_id, 'sensor.t');
  const L = ha.lights();
  assert.deepEqual(
    L.map(l => [l.id, l.area]),
    [
      ['group', null],
      ['k', 'kitchen'],
      ['own', 'bed'],
    ],
    "no hidden one; light.k has the device's area",
  );
  assert.deepEqual(L[0].members, ['light.k', 'light.own'], 'a light group — with members');
  assert.equal(L[1].name, 'Kitchen light');
  const S = ha.sensors();
  assert.equal(S.find(s => s.entity === 'sensor.t')?.area, 'bed');
  assert.equal(
    S.find(s => s.entity === 'sensor.diag')?.cat,
    'diagnostic',
    'a service one — flagged, core/sensors.js decides',
  );
  assert.equal(
    S.some(s => s.entity === 'sensor.ts'),
    false,
    'a timestamp is not a reading',
  );
  assert.equal(ha.state('sensor.t'), 21.5);
  assert.equal(ha.state('light.k'), null);
  assert.equal(ha.entity('climate.ac')?.attributes.temperature, 22);
  assert.equal(ha.devices().find(device => device.entity === 'fan.vent')?.domain, 'fan');
  assert.equal(ha.devices().find(device => device.entity === 'humidifier.dry')?.cls, 'dehumidifier');
  const leak = ha.devices().find(d => d.entity === 'binary_sensor.leak');
  assert.equal(leak?.battery, 'sensor.leak_bat', 'the charge is an entity of the same device');
  assert.equal(leak?.device, 'd1', "its device id: Preview's statistics show a device's entities as one row");
  assert.equal(
    ha.devices().find(d => d.entity === 'climate.ac')?.device,
    undefined,
    'an entity without a registry entry has no device',
  );
});

test('registries not received — ready() false: an empty area list does not mean “deleted”', () => {
  assert.equal(liveHA({states: {}} as Hass).ready(), false);
  assert.equal(liveHA(fakeHass().h).ready(), true);
});

test('new states — onState once per frame; registries — onChange', async () => {
  const {h} = fakeHass();
  const ha = liveHA(h);
  let n = 0;
  let c = 0;
  ha.onState(() => n++);
  ha.onChange(() => c++);
  ha.update({...h, states: {...h.states}});
  ha.update({...h, states: {...h.states}});
  await new Promise(r => setTimeout(r, 5));
  assert.equal(n, 1, 'two events — one redraw');
  assert.equal(c, 0);
  ha.update({...h, areas: {...h.areas}});
  assert.equal(c, 1);
});

test('commands and area: HA does not give an area to an entity without its own name — write it to the device', async () => {
  const err = Object.assign(new Error('x'), {code: 'invalid_info'});
  const {h, calls, ws} = fakeHass({ws: m => (m.type === 'config/entity_registry/update' ? err : {})});
  const ha = liveHA(h);
  assert.equal(await ha.call('climate', 'set_temperature', {entity_id: 'climate.ac', temperature: 23}), true);
  assert.deepEqual(calls[0], ['climate', 'set_temperature', {entity_id: 'climate.ac', temperature: 23}]);
  await ha.setArea('light.k', 'bed');
  assert.deepEqual(ws.at(-1), {type: 'config/device_registry/update', device_id: 'd1', area_id: 'bed'});
  await assert.rejects(
    () => ha.setArea('light.own', 'kitchen'),
    'for an own entity without a device, the error goes up',
  );
});

test('weather with an hourly forecast, sunrise and sunset from sun.sun', async () => {
  const {h} = fakeHass();
  const ha = liveHA(h);
  ha.weather();
  await new Promise(r => setTimeout(r, 5));
  const w = ha.weather();
  assert.ok(w);
  assert.deepEqual([w.entity, w.condition, w.temperature, w.feels], ['weather.home', 'cloudy', 12, 10]);
  assert.deepEqual(w.hourly, [{at: Date.parse('2026-11-08T13:00:00Z'), condition: 'rainy', temperature: 11}]);
  assert.equal(w.sunset, Date.parse('2026-11-08T14:40:00Z'));
  assert.equal(ha.currentCondition?.(), 'cloudy');
  ha.update({...h, states: {...h.states, 'weather.home': st('snowy')}});
  assert.equal(ha.currentCondition?.(), 'snowy');
  ha.update({...h, states: {}});
  assert.equal(ha.currentCondition?.(), undefined);
});

test('history for 3 hours — 36 points 5 minutes apart; statistics and “Energy” in the demo format', async () => {
  const now = Date.now();
  const {h} = fakeHass({
    ws: m =>
      m.type === 'history/history_during_period'
        ? {
            'sensor.t': [
              {s: '20', lu: (now - 3 * 3600e3) / 1000},
              {s: '22', lu: (now - 30 * 60e3) / 1000},
              {s: 'bad', lu: (now - 10 * 60e3) / 1000},
            ],
          }
        : m.type === 'recorder/statistics_during_period'
          ? {'sensor.e': [{start: 1, end: 2, change: 3}]}
          : m.type === 'energy/get_prefs'
            ? {
                energy_sources: [{type: 'grid', flow_from: [{stat_energy_from: 'sensor.grid'}]}],
                device_consumption: [{stat_consumption: 'sensor.tv', included_in_stat: 'sensor.grid'}],
              }
            : {},
  });
  const ha = liveHA(h);
  assert.deepEqual(ha.history('sensor.t'), [], 'right away — whatever there is, the request is sent');
  await new Promise(r => setTimeout(r, 5));
  const H = ha.history('sensor.t');
  assert.equal(H.length, 36);
  assert.equal(H[0], 20);
  assert.equal(H[35], 22);
  assert.deepEqual(await ha.statistics(['sensor.e'], {start: 0, end: 1, period: 'day', types: ['change']}), {
    'sensor.e': [{start: 1, end: 2, change: 3}],
  });
  assert.deepEqual(await ha.energy(), {
    grid: ['sensor.grid'],
    solar: [],
    devices: [{statistic: 'sensor.tv', name: undefined, parent: 'sensor.grid'}],
  });
});

test('the Energy dashboard: a grid meter is read as HA kept it up to 2026.2 and as it does since 2026.3', async () => {
  const gridOf = async (source: Record<string, unknown>): Promise<string[] | undefined> => {
    const {h} = fakeHass({ws: () => ({energy_sources: [{type: 'grid', ...source}]})});
    return (await liveHA(h).energy())?.grid;
  };
  const twoMeters = [{stat_energy_from: 'sensor.day'}, {stat_energy_from: 'sensor.night'}];
  assert.deepEqual(await gridOf({flow_from: twoMeters, flow_to: []}), ['sensor.day', 'sensor.night']);
  assert.deepEqual(await gridOf({stat_energy_from: 'sensor.grid', stat_energy_to: 'sensor.export'}), [
    'sensor.grid',
  ]);
  assert.deepEqual(await gridOf({stat_energy_from: null, stat_energy_to: 'sensor.export'}), []);
});

test('the Energy dashboard: its solar sources, each with its power sensor where it has one', async () => {
  const east = {type: 'solar', stat_energy_from: 'sensor.east_energy', stat_rate: 'sensor.east_power'};
  const west = {type: 'solar', stat_energy_from: 'sensor.west_energy', config_entry_solar_forecast: null};
  const {h} = fakeHass({ws: () => ({energy_sources: [east, west]})});
  assert.deepEqual((await liveHA(h).energy())?.solar, [
    {energy: 'sensor.east_energy', power: 'sensor.east_power'},
    {energy: 'sensor.west_energy'},
  ]);
});

test('plan in HA: written with a delay and a revision number; changed in another window — do not write, ask', async () => {
  let rev = 3;
  let conflicts = 0;
  const sent: HassMessage[] = [];
  const hass = {
    callWS: async (m: HassMessage) => {
      sent.push(m);
      if (m.type === 'home_twin/plan/get') return {plan: {rooms: []}, rev};
      if (m.rev != null && m.rev !== rev) throw Object.assign(new Error('c'), {code: 'conflict'});
      return {rev: ++rev};
    },
  };
  const P = hassPlans(() => hass, {onConflict: () => conflicts++});
  assert.deepEqual(await P.load(), {plan: {rooms: []}, rev: 3});
  P.save({rooms: [1]});
  P.save({rooms: [1, 2]});
  await P.flush();
  assert.equal(
    sent.filter(m => m.type === 'home_twin/plan/save').length,
    1,
    'two edits in a row — one write',
  );
  assert.deepEqual(sent.at(-1), {type: 'home_twin/plan/save', plan: {rooms: [1, 2]}, rev: 3});
  rev = 10; // another window wrote its own
  P.save({rooms: [9]});
  await P.flush();
  assert.equal(conflicts, 1);
  P.keepMine();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(sent.at(-1)?.rev, undefined, '“Keep mine” — without a revision, on top');
});

test('plan in HA of a newer format (D-121): HA refuses ours — this editor stops writing, even “Keep mine”', async () => {
  let outdated = 0;
  const sent: HassMessage[] = [];
  const hass = {
    callWS: async (m: HassMessage) => {
      sent.push(m);
      if (m.type === 'home_twin/plan/get') return {plan: {version: 1, rooms: []}, rev: 1};
      throw Object.assign(new Error('newer'), {code: 'newer_plan'});
    },
  };
  const P = hassPlans(() => hass, {onOutdated: () => outdated++});
  await P.load();
  P.save({version: 1, rooms: [1]});
  await P.flush();
  assert.equal(outdated, 1);
  assert.equal(P.state(), 'outdated');
  const writes = (): number => sent.filter(m => m.type === 'home_twin/plan/save').length;
  assert.equal(writes(), 1);
  P.save({version: 1, rooms: [1, 2]});
  P.keepMine();
  await P.flush();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(writes(), 1, 'nothing more is sent');
});

const memMark = <Value>(v: Value | null = null): UnsentMark<Value> & {v: Value | null} => ({
  v,
  get() {
    return this.v;
  },
  set(x) {
    this.v = x;
  },
  clear() {
    this.v = null;
  },
});

test('opening a plan with legacy units in HA makes no write until the first edit', async () => {
  const home = {...emptyPlan(), id: 'kept', docArea: 64};
  const old = {...home, units: 'm'};
  const {h, ws} = fakeHass({ws: () => ({plan: old, rev: 3})});
  const plans = hassPlans(() => h, {mark: memMark()});
  await plans.load();
  plans.save(home);
  await plans.flush();
  assert.deepEqual(ws, [{type: 'home_twin/plan/get'}]);
  assert.equal(old.units, 'm');
  const changed = {...home, docArea: 71};
  plans.save(changed);
  await plans.flush();
  assert.deepEqual(ws.at(-1), {type: 'home_twin/plan/save', plan: changed, rev: 3});
});

test('plan in HA: no connection — retried, the state is “offline”; the plan HA already has is not written again', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let rev = 1;
  let down = true;
  const sent: HassMessage[] = [];
  const states: RemoteSaveState[] = [];
  const mark = memMark<PlanUnsent>();
  const hass = {
    callWS: async (m: HassMessage) => {
      if (down) throw new Error('lost');
      sent.push(m);
      return m.type === 'home_twin/plan/get' ? {plan: {rooms: []}, rev} : {rev: ++rev};
    },
  };
  const P = hassPlans(() => hass, {onStatus: s => states.push(s), mark});
  down = false;
  await P.load(null);
  down = true;
  P.save({rooms: []});
  assert.equal(mark.v, null, 'the same plan as in HA — nothing to send');
  P.save({rooms: [1]});
  assert.deepEqual(mark.v, {rev: 1}, 'not sent yet — marked, from revision 1');
  await P.flush();
  assert.deepEqual(states, ['saving', 'offline']);
  assert.equal(P.state(), 'offline');
  down = false;
  await P.flush();
  assert.deepEqual(states, ['saving', 'offline', 'saved']);
  assert.equal(mark.v, null, 'sent — the mark is gone');
  assert.deepEqual(sent.at(-1), {type: 'home_twin/plan/save', plan: {rooms: [1]}, rev: 1});
});

test('plan in HA: the editor changes its plan in place — every change after a write is still sent', async () => {
  let rev = 1;
  const sent: HassMessage[] = [];
  const hass = {
    callWS: async (m: HassMessage) => {
      sent.push(structuredClone(m));
      return m.type === 'home_twin/plan/get' ? {plan: {rooms: []}, rev} : {rev: ++rev};
    },
  };
  const P = hassPlans(() => hass, {mark: memMark()});
  const plan = (await P.load(null)).plan as {rooms: number[]}; // the fake HA's plan
  plan.rooms.push(1);
  P.save(plan);
  await P.flush();
  plan.rooms.push(2);
  P.save(plan);
  await P.flush();
  assert.deepEqual(
    sent.filter(m => m.type === 'home_twin/plan/save').map(m => (m.plan as {rooms: number[]}).rooms),
    [[1], [1, 2]],
  );
});

test('plan in HA: edits that did not reach HA last time — sent at the start if HA has not changed, otherwise asked', async () => {
  let rev = 4;
  const sent: HassMessage[] = [];
  let conflicts = 0;
  const hass = {
    callWS: async (m: HassMessage) => {
      sent.push(m);
      return m.type === 'home_twin/plan/get' ? {plan: {rooms: ['ha']}, rev} : {rev: ++rev};
    },
  };
  // HA is still at revision 4 — the browser's plan wins and goes up
  let P = hassPlans(() => hass, {mark: memMark({rev: 4})});
  assert.deepEqual((await P.load({rooms: ['mine']})).plan, {rooms: ['mine']});
  await P.flush();
  assert.deepEqual(sent.at(-1), {type: 'home_twin/plan/save', plan: {rooms: ['mine']}, rev: 4});
  // another window has written since — nothing is written, the editor asks
  sent.length = 0;
  P = hassPlans(() => hass, {mark: memMark({rev: 2}), onConflict: () => conflicts++});
  assert.deepEqual((await P.load({rooms: ['mine']})).plan, {rooms: ['mine']});
  await P.flush();
  assert.equal(conflicts, 1);
  assert.equal(P.state(), 'conflict');
  assert.equal(sent.filter(m => m.type === 'home_twin/plan/save').length, 0);
  // the mark is there, but the browser has exactly what HA has (the last write did arrive) — nothing to do
  const mark = memMark({rev: 1});
  P = hassPlans(() => hass, {mark});
  assert.deepEqual((await P.load({rooms: ['ha']})).plan, {rooms: ['ha']});
  assert.equal(mark.v, null);
});

test('plan in HA: another window that only showed another floor is no conflict; one that changed the home is', async () => {
  // a home here is its rooms; `floor` is the floor shown, which is saved with the plan too
  interface FakePlan {
    rooms: string[];
    floor: string;
  }
  let theirs: FakePlan = {rooms: ['hall'], floor: 'ground'};
  let rev = 1;
  let conflicts = 0;
  const hass = {
    callWS: async (m: HassMessage) => {
      if (m.type === 'home_twin/plan/get') return {plan: structuredClone(theirs), rev};
      if (m.rev != null && m.rev !== rev) throw Object.assign(new Error('c'), {code: 'conflict'});
      theirs = structuredClone(m.plan as FakePlan);
      return {rev: ++rev};
    },
  };
  const inOtherWindow = (plan: FakePlan): void => {
    theirs = plan;
    rev += 1;
  };
  const mark = memMark<PlanUnsent>();
  const P = hassPlans(() => hass, {
    mark,
    onConflict: () => conflicts++,
    same: (one, other) =>
      JSON.stringify((one as FakePlan).rooms) === JSON.stringify((other as FakePlan).rooms),
  });
  const settle = (): Promise<void> => new Promise(done => setTimeout(done, 20));
  await P.load(null);

  inOtherWindow({rooms: ['hall'], floor: 'upper'});
  P.save({rooms: ['hall', 'kitchen'], floor: 'ground'});
  await P.flush();
  await settle();
  assert.equal(conflicts, 0);
  assert.deepEqual(theirs, {rooms: ['hall', 'kitchen'], floor: 'ground'}, 'ours is written over it');
  assert.equal(P.state(), 'saved');
  assert.equal(mark.v, null);

  inOtherWindow({rooms: ['hall', 'kitchen', 'study'], floor: 'ground'});
  P.save({rooms: ['hall', 'kitchen', 'study'], floor: 'upper'});
  await P.flush();
  assert.equal(conflicts, 0, 'HA has the very home of ours already');
  assert.equal(P.state(), 'saved');
  assert.equal(mark.v, null);

  inOtherWindow({rooms: ['hall'], floor: 'ground'});
  P.save({rooms: ['hall', 'kitchen', 'study', 'attic'], floor: 'upper'});
  await P.flush();
  await settle();
  assert.equal(conflicts, 1, 'the home itself was changed: asked');
  assert.equal(P.state(), 'conflict');
  assert.deepEqual(theirs.rooms, ['hall'], 'and nothing written over it');
  P.keepMine();
  await settle();
  assert.deepEqual(theirs.rooms, ['hall', 'kitchen', 'study', 'attic']);
  assert.equal(P.state(), 'saved');
});

// the plan photo: a fake HA (websocket + HTTP) and a fake browser store
interface FakePhotoHa {
  photo: {id: string; type: string; place: UnderlayPlace | null} | null;
  never: boolean;
  file: Uint8Array<ArrayBuffer> | null;
  down: boolean;
  calls: string[];
  hass: Pick<Hass, 'callWS' | 'fetchWithAuth'>;
}
function photoHA(): FakePhotoHa {
  // hass is set just below: its fakes read this object
  const ha = {photo: null, never: true, file: null, down: false, calls: []} as unknown as FakePhotoHa;
  const fail = () => {
    if (ha.down) throw new Error('lost');
  };
  ha.hass = {
    callWS: async (m: HassMessage) => {
      fail();
      ha.calls.push(m.type);
      if (m.type === 'home_twin/photo/get') return {photo: ha.photo, never: ha.never};
      if (m.type === 'home_twin/photo/place') {
        if (ha.photo?.id !== m.photo) throw Object.assign(new Error('x'), {code: 'no_photo'});
        ha.photo!.place = m.place as UnderlayPlace; // the id matched, so there is a photo
        return {};
      }
      if (m.type === 'home_twin/photo/delete') {
        ha.photo = null;
        ha.never = false;
        ha.file = null;
        return {};
      }
    },
    // fake responses: only what hassPhotos reads; the photo and the file are there when they are read
    fetchWithAuth: async (path: string, init: RequestInit = {}) => {
      fail();
      ha.calls.push((init.method || 'GET') + ' ' + path);
      if (init.method === 'POST') {
        ha.file = new Uint8Array(await (init.body as Blob).arrayBuffer());
        ha.photo = {
          id: 'p' + ha.file.length,
          type: (init.headers as Record<string, string>)['Content-Type'],
          place: null,
        };
        ha.never = false;
        return {ok: true, json: async () => ({id: ha.photo!.id})} as Response;
      }
      return ha.file
        ? ({ok: true, blob: async () => new Blob([ha.file!], {type: ha.photo!.type})} as Response)
        : ({ok: false, status: 404} as Response);
    },
  };
  return ha;
}
function memPhotos(): LocalPhotos & {src: string | null; at: UnderlaySave | null} {
  const m: LocalPhotos & {src: string | null; at: UnderlaySave | null} = {
    src: null,
    at: null,
    where: () => m.at,
    load: async () => (m.src && m.at ? {src: m.src, place: m.at} : null),
    put: async s => {
      m.src = s;
    },
    place: p => {
      m.at = p;
      return true;
    },
    clear: async () => {
      m.src = null;
      m.at = null;
    },
  };
  return m;
}
// Node has no FileReader: a stand-in with what hassPhotos uses
globalThis.FileReader ??= class {
  declare result: string;
  declare onload: () => void;
  readAsDataURL(b: Blob): void {
    b.arrayBuffer().then(x => {
      this.result = `data:${b.type};base64,` + Buffer.from(x).toString('base64');
      this.onload();
    });
  }
} as unknown as typeof FileReader;
const SRC = 'data:image/png;base64,' + Buffer.from('fake-png-bytes').toString('base64');
const AT: UnderlayPlace = {a: [0.01, 0], b: [0, 5], opacity: 0.7, visible: true};

test('plan photo in HA: the image goes over HTTP, then its placement; another device reads both', async () => {
  const ha = photoHA();
  const local = memPhotos();
  const mark = memMark<PhotoTodo>();
  const P = hassPhotos(() => ha.hass, {local, mark});
  assert.equal(await P.load(), null, 'HA has no photo, the browser neither');
  await P.put(SRC);
  P.place(AT);
  await P.flush();
  assert.equal(ha.photo?.type, 'image/png');
  assert.deepEqual(ha.photo?.place, AT);
  assert.equal(local.src, null, 'sent — the browser copy is not needed');
  assert.equal(mark.v, null);
  P.place({...AT, opacity: 0.3});
  await P.flush();
  assert.equal(ha.photo?.place?.opacity, 0.3, 'only the placement changed — only it is sent');
  const other = hassPhotos(() => ha.hass, {local: memPhotos(), mark: memMark()});
  const r = await other.load();
  assert.ok(r);
  assert.equal(r.src, SRC);
  assert.equal((r.place as UnderlayPlace).opacity, 0.3);
  await other.clear();
  await other.flush();
  assert.equal(ha.photo, null);
  assert.equal(ha.file, null);
});

test('plan photo in HA: no connection — kept in the browser, sent on the next start; one kept before D-058 is brought over once', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const local = memPhotos();
  const mark = memMark<PhotoTodo>();
  const states: RemoteSaveState[] = [];
  let P = hassPhotos(() => ha.hass, {local, mark, onStatus: s => states.push(s)});
  await P.load();
  ha.down = true;
  await P.put(SRC);
  P.place(AT);
  await P.flush();
  assert.equal(P.state(), 'offline');
  assert.deepEqual(states, ['offline']);
  assert.equal(local.src, SRC, 'not sent — the browser keeps it');
  // the tab was closed; next time HA is back
  ha.down = false;
  P = hassPhotos(() => ha.hass, {local, mark});
  assert.equal((await P.load())?.src, SRC, 'shown right away from the browser');
  await P.flush();
  assert.deepEqual(ha.photo?.place, AT);
  assert.equal(local.src, null);
  // before D-058 the photo was only in this browser and HA has never had one — it moves to HA
  const ha2 = photoHA();
  const old = memPhotos();
  await old.put(SRC);
  old.place(AT);
  P = hassPhotos(() => ha2.hass, {local: old, mark: memMark()});
  assert.equal((await P.load())?.src, SRC);
  await P.flush();
  assert.deepEqual(ha2.photo?.place, AT);
  // HA had a photo and it was removed — the old browser copy does not come back
  const ha3 = photoHA();
  ha3.never = false;
  const stale = memPhotos();
  await stale.put(SRC);
  stale.place(AT);
  P = hassPhotos(() => ha3.hass, {local: stale, mark: memMark()});
  assert.equal(await P.load(), null);
  await P.flush();
  assert.equal(ha3.photo, null);
});

test('the sun from sun.sun (D-068)', () => {
  const {h} = fakeHass();
  const ha = liveHA(h);
  assert.equal(ha.sunDown(), false);
  h.states['sun.sun'] = {...h.states['sun.sun'], state: 'below_horizon'};
  assert.equal(liveHA(h).sunDown(), true);
  assert.equal(liveHA({states: {}} as Hass).sunDown(), false, 'no sun.sun — day');
});

test('a blinked lamp is put back as it was: one without flash is switched over and back, one with it flashes', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const {h, calls} = fakeHass();
  h.states['light.flash'] = st('off', {supported_features: 8});
  // HA's answer: the light's new state, as a lamp without `flash` just turns on
  h.callService = (domain, service, data) => {
    calls.push([domain, service, data]);
    const entity = String(data?.entity_id);
    h.states[entity] = {...h.states[entity], state: service === 'turn_off' ? 'off' : 'on'};
    return Promise.resolve({context: {id: 'c' + calls.length}});
  };
  const ha = liveHA(h);
  await ha.identify('light.own');
  assert.deepEqual(calls.at(-1), ['light', 'turn_on', {entity_id: 'light.own'}]);
  t.mock.timers.tick(5000);
  await Promise.resolve();
  assert.deepEqual(calls.at(-1), ['light', 'turn_off', {entity_id: 'light.own'}]);
  assert.equal(h.states['light.own'].state, 'off');

  await ha.identify('light.k');
  assert.deepEqual(calls.at(-1), ['light', 'turn_off', {entity_id: 'light.k'}]);
  t.mock.timers.tick(5000);
  await Promise.resolve();
  assert.equal(h.states['light.k'].state, 'on');

  await ha.identify('light.flash');
  assert.deepEqual(calls.at(-1), ['light', 'turn_on', {entity_id: 'light.flash', flash: 'short'}]);
  t.mock.timers.tick(5000);
  await Promise.resolve();
  assert.equal(h.states['light.flash'].state, 'off');
});

test('the home kept before, in HA: kept and swapped after what waits is sent; an integration without it keeps nothing', async () => {
  const calls: string[] = [];
  let kept: {name: string | null; rooms: number} | null = null;
  const hass = {
    callWS: async (message: HassMessage): Promise<unknown> => {
      calls.push(message.type);
      if (message.type === 'home_twin/previous/get') return {previous: kept};
      if (message.type === 'home_twin/previous/keep') {
        kept = {name: 'Flat', rooms: 5};
        return {kept: true};
      }
      if (message.type === 'home_twin/previous/swap') {
        assert.equal(message.keep_current, false);
        kept = null;
        return {rev: 7};
      }
      throw new Error('unknown');
    },
  };
  const previous = hassPrevious(() => hass, {
    flush: async () => calls.push('flush'),
    reload: async () => ({rooms: []}),
  });
  assert.equal(await previous.refresh(), null);
  assert.equal(await previous.keep(), true);
  assert.deepEqual(previous.known(), {name: 'Flat', rooms: 5});
  assert.deepEqual(await previous.swap(false), {rooms: []});
  assert.equal(previous.known(), null);
  assert.deepEqual(calls, [
    'home_twin/previous/get',
    'flush',
    'home_twin/previous/keep',
    'home_twin/previous/get',
    'flush',
    'home_twin/previous/swap',
    'home_twin/previous/get',
  ]);
  // updated, HA not restarted: the commands are unknown — nothing kept, no swap
  const old = hassPrevious(() => ({callWS: async () => Promise.reject(new Error('unknown_command'))}), {
    flush: async () => {},
    reload: async () => ({}),
  });
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await old.refresh(), null);
    assert.equal(await old.keep(), false);
    assert.equal(await old.swap(true), null);
  } finally {
    console.warn = warn;
  }
});

test('each dashboard publishes its own card once, including concurrent requests', async () => {
  const {h, ws} = fakeHass();
  const board = liveHA(h).board;
  await board.add('Home');
  assert.ok(board.exists());
  assert.ok(!board.exists('hall'));
  await Promise.all([board.add('Hall', 'hall'), board.add('Hall', 'hall')]);
  await board.add('Hall', 'hall');
  assert.ok(board.exists('hall'));
  assert.deepEqual(
    ws.filter(m => m.type === 'lovelace/dashboards/create').map(m => m.url_path),
    ['home-twin-3d', 'home-twin-3d-hall'],
  );
  assert.deepEqual(
    ws.filter(m => m.type === 'lovelace/config/save').map(m => m.config),
    ['Home', 'Hall'].map((title, i) => ({
      title,
      views: [
        {
          title,
          path: 'home',
          type: 'panel',
          cards: [{type: 'custom:home-twin-card', ...(i ? {dashboard: 'hall', compact: false} : {})}],
        },
      ],
    })),
  );
});

test('publishing leaves existing HA dashboards alone and rejects invalid IDs', async () => {
  const {h, ws} = fakeHass({hass: {panels: {'home-twin-3d-hall': {}}}});
  const board = liveHA(h).board;
  await board.add('Hall', 'hall');
  await assert.rejects(board.add('Home', '../bad'));
  assert.ok(!ws.some(m => m.type.startsWith('lovelace/')));
});

test('retry a failed card save without creating another HA sidebar entry', async () => {
  let failed = false;
  const {h, ws} = fakeHass({
    ws: message => {
      if (!failed && message.type === 'lovelace/config/save') {
        failed = true;
        return new Error('Offline');
      }
      return {};
    },
  });
  const ha = liveHA(h);
  await assert.rejects(ha.board.add('Hall', 'hall'), /Offline/);
  ha.update({...h, panels: {'home-twin-3d-hall': {}}});
  assert.equal(ha.board.exists('hall'), false);
  await ha.board.add('Hall', 'hall');
  assert.equal(ha.board.exists('hall'), true);
  assert.equal(ws.filter(m => m.type === 'lovelace/dashboards/create').length, 1);
  ha.update({...h, panels: {}});
  assert.equal(ha.board.exists('hall'), false);
});

test('the island uses the HA home first, then its home zone, without any weather entity', () => {
  const {h} = fakeHass();
  h.config = {latitude: 0, longitude: 0, time_zone: 'UTC'};
  h.states = {'zone.home': st('1', {latitude: 47.01, longitude: 28.86}), 'sun.sun': h.states['sun.sun']};
  const ha = liveHA(h);
  assert.deepEqual(assistantSunLocation({ha, plan: {}}), {lat: 0, lng: 0, north: 0});
  const ed = {ha, plan: {...emptyPlan(), north: 93}};
  assert.deepEqual(assistantSunLocation(ed), {lat: 0, lng: 0, north: 93});
  ha.update({...h, config: {latitude: 100, longitude: 15}});
  assert.deepEqual(assistantSunLocation(ed), {lat: 47.01, lng: 28.86, north: 93});
  ha.update({...h, config: undefined, states: {'sun.sun': h.states['sun.sun']}});
  assert.equal(assistantSunLocation(ed), null);
  assert.equal(ha.weather(), null);
  assert.deepEqual(ha.sunEvents?.(), {
    sunrise: Date.parse('2026-11-09T05:05:00Z'),
    sunset: Date.parse('2026-11-08T14:40:00Z'),
  });
  ha.update({...h, config: {latitude: -33.865, longitude: 151.21, time_zone: 'Australia/Sydney'}});
  assert.equal(ha.homeConfig?.()?.time_zone, 'Australia/Sydney');
  assert.equal(assistantSunLocation(ed)?.lng, 151.21);
});

test('a fan uses only one visible PM2.5 sensor with the same HA device id', () => {
  const {h} = fakeHass();
  const attributes = {device_class: 'pm25', unit_of_measurement: 'µg/m³'};
  const states = {...h.states, 'sensor.one': st('12', attributes), 'sensor.two': st('42', attributes)};
  const entities = {
    ...h.entities,
    'fan.vent': {entity_id: 'fan.vent', device_id: 'd1'},
    'sensor.one': {entity_id: 'sensor.one', device_id: 'd1'},
    'sensor.two': {entity_id: 'sensor.two', device_id: 'd2'},
  };
  const ha = liveHA({...h, states, entities});
  assert.equal(ha.pm25Sensor?.('fan.vent'), 'sensor.one');
  assert.equal(ha.pm25Sensor?.('fan.missing'), undefined);
  const both = {...entities, 'sensor.two': {entity_id: 'sensor.two', device_id: 'd1'}};
  ha.update({...h, states, entities: both});
  assert.equal(ha.pm25Sensor?.('fan.vent'), undefined);
  ha.update({...h, states, entities: {...both, 'sensor.one': {...both['sensor.one'], hidden: true}}});
  assert.equal(ha.pm25Sensor?.('fan.vent'), 'sensor.two');
});

test('climate readings use the HA temperature unit without changing the original entity', () => {
  const {h} = fakeHass({
    hass: {
      config: {unit_system: {temperature: '°F'}},
      states: {
        'climate.room': st('heat', {temperature: 70}),
        'climate.other': st('heat', {temperature_unit: '°C'}),
      },
    },
  });
  const ha = liveHA(h);
  assert.equal(ha.entity('climate.room')?.attributes.temperature_unit, '°F');
  assert.equal(h.states['climate.room'].attributes.temperature_unit, undefined);
  assert.equal(ha.entity('climate.other')?.attributes.temperature_unit, '°C');
});

test('a rejected floor deletion is terminal, even after reload', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const mark = memMark<PhotoTodo>();
  const local = memPhotos();
  const sent: HassMessage[] = [];
  ha.hass.callWS = async m => {
    sent.push(m);
    if (m.type === 'home_twin/photo/get') return {photo: {id: 'old'}};
    throw {code: 'bad_storey'};
  };
  const options = {local, mark, storey: 'ground', home: 'one'};
  const photos = hassPhotos(() => ha.hass, options);
  await photos.load();
  await photos.clear();
  assert.equal(photos.state(), 'saving');
  await photos.flush();
  assert.equal(photos.state(), 'issue');
  assert.equal(photos.detail().issue?.operation, 'delete');
  assert.deepEqual(sent[1], {type: 'home_twin/photo/delete', home: 'one', photo: 'old', storey: 'ground'});
  assert.equal(mark.v, null);
  await hassPhotos(() => ha.hass, options).load();
  t.mock.timers.tick(60000);
  assert.equal(sent.filter(m => m.type === 'home_twin/photo/delete').length, 1);
});

test('legacy floor deletes without a target are retired without touching uploads or unrelated keys', () => {
  const prefix = 'home-twin-editor:photo-unsent:';
  const data: Record<string, string> = {
    [prefix + 'ground']: '{"clear":true}',
    [prefix + 'basement']: '{"src":true}',
    unrelated: '{"clear":true}',
  };
  const storage = Object.assign(data, {
    getItem: (key: string) => data[key],
    removeItem: (key: string) => delete data[key],
  });
  assert.deepEqual(retirePhotoClears(storage as unknown as Storage), ['ground']);
  assert.equal(data[prefix + 'ground'], undefined);
  assert.ok(data[prefix + 'basement'] && data.unrelated);
});

test('R08 and native control: import, save two floors, switch homes, then restore the right photos', async () => {
  for (const [ground, basement] of [
    ['ground', 'basement'],
    ['main', 's1'],
  ]) {
    const fixed = readPlan(JSON.stringify({id: 'fixed', rooms: []}));
    const custom = readPlan(
      JSON.stringify({
        id: 'other',
        rooms: [],
        storey: {id: ground, name: 'Ground', level: 0},
        storeys: [{id: basement, name: 'Basement', level: -1, rooms: []}],
      }),
    );
    const files = new Map<string, FakePhotoHa>();
    const photos = storeyPhotos((storey, home) => {
      const key = JSON.stringify([home, storey]);
      const ha = files.get(key) ?? photoHA();
      files.set(key, ha);
      return hassPhotos(() => ha.hass, {home, storey, local: memPhotos(), mark: memMark()});
    });
    photos.use(null, fixed.id);
    assert.equal(await photos.load(), null);
    for (const [key, opacity] of [
      [custom.storey?.id, 0.2],
      [custom.storeys?.[0].id, 0.8],
    ] as const) {
      assert.ok(key);
      photos.use(key === 'main' ? null : key, custom.id);
      await photos.put(SRC);
      photos.place({...AT, opacity});
      assert.equal(photos.state(), 'saving');
      await photos.flush();
      assert.equal(photos.state(), 'saved');
    }
    photos.use(null, fixed.id);
    assert.equal(await photos.load(), null);
    photos.use(ground === 'main' ? null : ground, custom.id);
    assert.equal(((await photos.load())?.place as UnderlayPlace).opacity, 0.2);
    assert.equal(((await photos.peek(basement))?.place as UnderlayPlace).opacity, 0.8);
    assert.ok([...files.values()].every(h => !h.calls.includes('home_twin/photo/delete')));
  }
});

test('a refused upload stops, including when HA has never had a photo', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const local = memPhotos();
  const mark = memMark<PhotoTodo>();
  const options = {home: 'one', storey: 'ground', local, mark};
  let attempts = 0;
  ha.hass.fetchWithAuth = async () => {
    attempts++;
    return new Response(null, {status: 400});
  };
  const photo = hassPhotos(() => ha.hass, options);
  await photo.put(SRC);
  photo.place(AT);
  await photo.flush();
  assert.equal(photo.state(), 'issue');
  assert.equal(mark.v, null);
  const reload = hassPhotos(() => ha.hass, options);
  await reload.load();
  await reload.flush();
  assert.equal(attempts, 1);
});

test('a connection loss retries a guarded deletion only for the original photo', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const mark = memMark<PhotoTodo>();
  const options = {local: memPhotos(), mark, home: 'a', storey: 'ground'};
  let id = 'old';
  const attempts: HassMessage[] = [];
  ha.hass.callWS = async m => {
    if (m.type === 'home_twin/photo/get') return {photo: {id}};
    attempts.push(m);
    if (ha.down) throw new Error('offline');
    if (m.photo !== id) throw {code: 'no_photo'};
    id = '';
  };
  const old = hassPhotos(() => ha.hass, options);
  await old.load();
  ha.down = true;
  await old.clear();
  await old.flush();
  assert.equal(old.state(), 'offline');
  assert.equal(mark.v?.target, 'old');
  id = 'new';
  ha.down = false;
  const reload = hassPhotos(() => ha.hass, options);
  await reload.load();
  await reload.flush();
  assert.equal(id, 'new');
  assert.equal(reload.state(), 'issue');
  assert.equal(mark.v, null);
  assert.deepEqual(
    attempts.map(m => m.photo),
    ['old', 'old'],
  );
});

test('a disconnected floor read is refreshed when the connection returns, without writes', async () => {
  const ha = photoHA();
  const photos = hassPhotos(() => ha.hass, {
    storey: 'ground',
    home: 'one',
    mark: memMark(),
    local: memPhotos(),
  });
  ha.down = true;
  await photos.load();
  assert.equal(photos.state(), 'offline');
  ha.down = false;
  await photos.flush();
  assert.equal(photos.state(), 'saved');
  assert.deepEqual(ha.calls, ['home_twin/photo/get']);
});

test('a rejected position is not a saved photo after reload or in a clean browser', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const options = {home: 'one', storey: 'ground', local: memPhotos(), mark: memMark<PhotoTodo>()};
  const call = ha.hass.callWS;
  let attempts = 0;
  ha.hass.callWS = async message => {
    if (message.type === 'home_twin/photo/place') {
      attempts++;
      throw {code: 'bad_storey'};
    }
    return call(message);
  };
  const original = hassPhotos(() => ha.hass, options);
  await original.put(SRC);
  original.place(AT);
  await original.flush();
  assert.equal(ha.photo?.place, null);
  assert.equal(original.state(), 'issue');
  assert.deepEqual(original.detail().issue, {operation: 'place', code: 'bad_storey'});
  const reload = hassPhotos(() => ha.hass, options);
  const fresh = hassPhotos(() => ha.hass, {...options, local: memPhotos(), mark: memMark()});
  for (const photos of [reload, fresh]) {
    await photos.load(true);
    assert.equal(photos.state(), 'issue');
    assert.equal(photos.detail().issue?.operation, 'place');
    assert.equal(await photos.load(), null);
    await photos.flush();
    t.mock.timers.tick(60000);
    assert.equal(photos.state(), 'issue');
  }
  assert.equal(attempts, 1);
  assert.equal(ha.calls.filter(c => c.startsWith('POST')).length, 1);
  ha.hass.callWS = call;
  await fresh.put(SRC);
  fresh.place(AT);
  await fresh.flush();
  assert.equal(fresh.state(), 'saved');
  assert.deepEqual((await reload.load())?.place, AT);
  assert.equal(reload.state(), 'saved');
  assert.equal(options.mark.v, null);
});

test('a rejected move keeps the previous position and the warning until a successful edit', async () => {
  const ha = photoHA();
  const options = {home: 'one', storey: 'ground', local: memPhotos(), mark: memMark<PhotoTodo>()};
  const photos = hassPhotos(() => ha.hass, options);
  await photos.put(SRC);
  photos.place(AT);
  await photos.flush();
  const call = ha.hass.callWS;
  ha.hass.callWS = async () => {
    throw {code: 'bad_storey'};
  };
  const moved = {...AT, opacity: 0.2};
  photos.place(moved);
  await photos.flush();
  ha.hass.callWS = call;
  const reload = hassPhotos(() => ha.hass, options);
  assert.deepEqual((await reload.load())?.place, AT);
  assert.equal(reload.state(), 'issue');
  assert.equal(reload.detail().issue?.operation, 'place');
  reload.place(moved);
  await reload.flush();
  assert.equal(reload.state(), 'saved');
  assert.deepEqual(ha.photo?.place, moved);
  assert.equal(options.mark.v, null);
});

test('a file without a usable transform is never counted as a saved floor photo', async () => {
  const ha = photoHA();
  ha.hass.callWS = async () => ({photo: {id: 'file', place: {...AT, a: [0, 0]}}});
  const photos = hassPhotos(() => ha.hass, {local: memPhotos(), mark: memMark()});
  const read = photos.load(true);
  assert.equal(photos.state(), 'saving');
  await read;
  assert.equal(photos.detail().issue?.operation, 'place');
  assert.equal(await photos.load(), null);
  assert.equal(photos.state(), 'issue');
});

test('a permanent rejection stops queued drag events but allows a new manual position', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const photos = hassPhotos(() => ha.hass, {local: memPhotos(), mark: memMark()});
  const call = ha.hass.callWS;
  let attempts = 0;
  ha.hass.callWS = async () => {
    attempts++;
    photos.place({...AT, opacity: 0.4});
    throw {code: 'bad_storey'};
  };
  await photos.put(SRC);
  photos.place(AT);
  await photos.flush();
  t.mock.timers.tick(60000);
  await photos.flush();
  assert.equal(attempts, 1);
  assert.equal(photos.state(), 'issue');
  ha.hass.callWS = call;
  photos.place(AT);
  await photos.flush();
  assert.deepEqual(ha.photo?.place, AT);
  assert.equal(photos.state(), 'saved');
});

test('an offline move follows its original image only, including on an unvisited floor', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  for (const metadataOnly of [true, false])
    for (const replaced of [false, true]) {
      const ha = photoHA();
      const mark = memMark<PhotoTodo>();
      const options = {local: memPhotos(), home: 'house', storey: 'ground', mark};
      const first = hassPhotos(() => ha.hass, options);
      await first.put(SRC);
      first.place(AT);
      await first.flush();
      const saved = ha.photo!;
      ha.down = true;
      first.place({...AT, opacity: 0.3});
      await first.flush();
      assert.equal(mark.v?.target, saved.id);
      if (replaced) ha.photo = {...saved, id: 'replacement'};
      ha.down = false;
      ha.calls = [];
      const next = hassPhotos(() => ha.hass, options);
      const result = await next.load(metadataOnly);
      await next.flush();
      assert.equal(ha.photo?.place?.opacity, replaced ? AT.opacity : 0.3);
      if (!metadataOnly) assert.deepEqual(result?.place, ha.photo?.place);
      assert.equal(ha.calls.filter(c => c.endsWith('/place')).length, replaced ? 0 : 1);
      assert.equal(mark.v, null);
    }
});

test('a drag during or after a refused replacement cannot move its predecessor', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const mark = memMark<PhotoTodo>();
  const photos = hassPhotos(() => ha.hass, {local: memPhotos(), mark, home: 'house'});
  await photos.put(SRC);
  photos.place(AT);
  await photos.flush();
  const upload = ha.hass.fetchWithAuth;
  ha.hass.fetchWithAuth = async () => {
    photos.place({...AT, opacity: 0.1});
    assert.equal(mark.v?.src, true);
    return new Response(null, {status: 413});
  };
  const next = 'data:image/png;base64,AAAA';
  await photos.put(next);
  photos.place({...AT, opacity: 0.2});
  await photos.flush();
  assert.equal(photos.place({...AT, opacity: 0.4}), false);
  await photos.flush();
  assert.equal(photos.detail().issue?.operation, 'upload');
  assert.deepEqual(ha.photo?.place, AT);
  assert.equal(mark.v, null);
  ha.hass.fetchWithAuth = upload;
  await photos.put(next);
  photos.place({...AT, opacity: 0.6});
  await photos.flush();
  assert.equal(photos.state(), 'saved');
  assert.equal(ha.photo?.place?.opacity, 0.6);
});

test('a removed floor resumes its guarded delete only after this home is saved', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const key = (home: string, floor: string): string =>
    'home-twin-editor:pending-photo:' + JSON.stringify([home, floor]);
  const marker = JSON.stringify({clear: true, target: 'original'});
  const values: Record<string, string> = {
    [key('other', 'upper')]: marker,
    [key('home', 'basement')]: marker,
    [key('home', 'ground')]: '{"place":true}',
    'home-twin-editor:pending-photo:broken': marker,
  };
  const storage = Object.assign(values, {getItem: (k: string) => values[k]}) as unknown as Storage;
  const clears = (home: string): (string | null)[] => pendingPhotoClears(home, storage);
  assert.deepEqual(clears('home'), ['basement']);
  for (const replaced of [true, false]) {
    const ha = photoHA();
    const mark = memMark<PhotoTodo>();
    mark.set({clear: true, target: 'original'});
    let saved = false;
    const requests: HassMessage[] = [];
    ha.hass.callWS = async m => {
      assert.ok(saved);
      if (m.type.endsWith('/get')) return {photo: {id: replaced ? 'new' : 'original', place: AT}};
      requests.push(m);
      if (replaced) throw {code: 'no_photo'};
      return {};
    };
    const photos = storeyPhotos(
      (storey, home) =>
        hassPhotos(() => ha.hass, {
          home,
          storey,
          local: memPhotos(),
          mark,
          beforeWrite: async () => {
            saved = true;
          },
        }),
      clears,
    );
    photos.use('ground', 'home');
    assert.equal(photos.state(), 'saving');
    await new Promise<void>(resolve => setImmediate(resolve));
    await photos.flush();
    await photos.flush();
    assert.deepEqual(requests, [
      {type: 'home_twin/photo/delete', storey: 'basement', home: 'home', photo: 'original'},
    ]);
    assert.equal(photos.state(), replaced ? 'issue' : 'saved');
    assert.equal(mark.v, null);
  }
});

test('large imports bound parallel floor reads and release slots on failure', async () => {
  for (const count of [6, 60]) {
    const queue = photoReadQueue();
    let active = 0;
    let peak = 0;
    const results = await Promise.allSettled(
      Array.from({length: count}, (_, i) =>
        queue(async () => {
          peak = Math.max(peak, ++active);
          await Promise.resolve();
          active--;
          if (!i) throw Error('missing');
          return {photo: null};
        }),
      ),
    );
    assert.equal(results.filter(r => r.status === 'fulfilled').length, count - 1);
    assert.equal(peak, 4);
  }
});

test('reopening offline keeps the original placement target until reconnect', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  ha.photo = {id: 'first', type: 'image/png', place: AT};
  const mark = memMark<PhotoTodo>();
  mark.set({place: true, target: 'first'});
  const local = memPhotos();
  local.place({...AT, opacity: 0.2});
  const photos = hassPhotos(() => ha.hass, {home: 'one', local, mark});
  ha.down = true;
  await photos.load(true);
  await photos.flush();
  assert.equal(photos.state(), 'offline');
  ha.down = false;
  await photos.flush();
  assert.equal(photos.state(), 'saved');
  assert.equal(ha.photo.place?.opacity, 0.2);
  assert.equal(mark.v, null);
});

test('a pending plan defers the photo decision and rechecks the image before a move', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  for (const choice of ['keep', 'discard', 'replaced']) {
    const ha = photoHA();
    ha.photo = {id: 'first', type: 'image/png', place: AT};
    const mark = memMark<PhotoTodo>();
    const local = memPhotos();
    local.place({...AT, opacity: 0.2});
    mark.set({place: true, target: 'first'});
    let waiting = true;
    const options = {
      home: 'house',
      storey: 'ground',
      local,
      mark,
      async beforeWrite() {
        if (waiting) throw {code: 'plan_pending'};
      },
    };
    const photos = hassPhotos(() => ha.hass, options);
    await photos.load(true);
    await photos.flush();
    assert.equal(photos.state(), 'saving');
    assert.equal(mark.v?.target, 'first');
    assert.deepEqual(ha.calls, []);
    if (choice === 'discard') photos.discard();
    if (choice === 'replaced') ha.photo.id = 'second';
    waiting = false;
    await photos.flush();
    // The panel reads metadata first, then the visible drawing after the decision.
    if (choice === 'replaced') {
      ha.file = new Uint8Array([1, 2]);
      const drawing = await photos.load();
      assert.deepEqual(drawing?.place, AT);
      assert.equal(photos.detail().issue?.code, 'no_photo');
    }
    assert.equal(photos.state(), choice === 'replaced' ? 'issue' : 'saved');
    assert.equal(mark.v, null);
    assert.equal(ha.photo.place?.opacity, choice === 'keep' ? 0.2 : AT.opacity);
  }
});

test('an upload waiting for a plan save survives a temporary delay', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  let waiting = true;
  const photos = hassPhotos(() => ha.hass, {
    local: memPhotos(),
    mark: memMark(),
    home: 'house',
    async beforeWrite() {
      if (waiting) throw {code: 'plan_pending'};
    },
  });
  await photos.put(SRC);
  photos.place(AT);
  await photos.flush();
  assert.equal(photos.state(), 'saving');
  assert.deepEqual(ha.calls, []);
  waiting = false;
  await photos.flush();
  assert.deepEqual(ha.photo?.place, AT);
  assert.equal(photos.state(), 'saved');
});

test('returning to a floor during POST displays its replacement with the latest placement', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const ha = photoHA();
  const post = ha.hass.fetchWithAuth;
  let notify!: () => void;
  let release!: () => void;
  const started = new Promise<void>(resolve => {
    notify = resolve;
  });
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  ha.hass.fetchWithAuth = async (path, init) => {
    if (init?.method === 'POST') {
      notify();
      await gate;
    }
    return post(path, init);
  };
  const photos = hassPhotos(() => ha.hass, {local: memPhotos(), mark: memMark(), home: 'house'});
  await photos.put(SRC);
  photos.place(AT);
  const writing = photos.flush();
  await started;
  const moved = {...AT, opacity: 0.2};
  photos.place(moved);
  assert.deepEqual(await photos.load(), {src: SRC, place: moved});
  release();
  await writing;
  await photos.flush();
  assert.deepEqual(ha.photo?.place, moved);
  assert.equal(photos.state(), 'saved');
});
