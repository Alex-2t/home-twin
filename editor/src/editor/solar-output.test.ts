// What the solar panels make (solar-output.ts, D-153): from Home Assistant's Energy dashboard or the sensors chosen, in kW and
// kWh whatever unit a sensor has, since the home's midnight; a sensor that does not answer gives no number, not a zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  powerReading,
  solarPower,
  solarReader,
  solarSources,
  solarToday,
  type SolarHa,
} from './solar-output.ts';
import type {HaSensor, HassEntityState, HaStatisticsQuery, HaStatisticsRow, Plan} from '../core/types.ts';

const stateOf = (state: string, unit: string, attributes = {}): HassEntityState => ({
  state,
  attributes: {unit_of_measurement: unit, ...attributes},
  last_changed: '2026-12-23T10:00:00Z',
});

const STATES: Record<string, HassEntityState> = {
  'sensor.east_power': stateOf('1500', 'W'),
  'sensor.west_power': stateOf('0.75', 'kW'),
  'sensor.night_power': stateOf('-12', 'W'),
  'sensor.gone': stateOf('unavailable', 'W'),
  'sensor.temperature': stateOf('21', '°C'),
  'sensor.energy': stateOf('18230', 'kWh', {state_class: 'total_increasing'}),
  'sensor.by_hand': stateOf('6400', 'Wh'),
};
const entity = (id: string): HassEntityState | null => STATES[id] ?? null;

const sensor = (id: string, device: string, cls: string): HaSensor => ({
  entity: id,
  name: id,
  area: null,
  device,
  cls,
  unit: null,
});

test('the sensors are the Energy dashboard’s; one chosen in the plan takes their place', () => {
  const settings = {
    solar: [
      {energy: 'sensor.a_energy', power: 'sensor.a_power'},
      {energy: 'sensor.b_energy', power: 'sensor.b_power'},
    ],
  };
  assert.deepEqual(solarSources(undefined, settings), {
    power: ['sensor.a_power', 'sensor.b_power'],
    energy: ['sensor.a_energy', 'sensor.b_energy'],
  });
  assert.deepEqual(solarSources({power: 'sensor.mine'}, settings), {
    power: ['sensor.mine'],
    energy: ['sensor.a_energy', 'sensor.b_energy'],
  });
  assert.deepEqual(solarSources({energy: 'sensor.mine'}, null), {power: [], energy: ['sensor.mine']});
  assert.deepEqual(solarSources(undefined, null), {power: [], energy: []});
});

test('with no power in the Energy dashboard it is the meter’s device’s only power sensor; one of several is not guessed', () => {
  const settings = {solar: [{energy: 'sensor.energy'}]};
  const meters = [sensor('sensor.energy', 'inverter', 'energy'), sensor('sensor.ac', 'inverter', 'power')];
  assert.deepEqual(solarSources(undefined, settings, meters).power, ['sensor.ac']);
  const strings = [...meters, sensor('sensor.string_1', 'inverter', 'power')];
  assert.deepEqual(solarSources(undefined, settings, strings).power, []);
  // of two inverters one's power is not known: half the home's is not shown as all of it
  const two = {solar: [{energy: 'sensor.a', power: 'sensor.a_power'}, {energy: 'sensor.b'}]};
  assert.deepEqual(solarSources(undefined, two, []).power, []);
});

test('the power is the sum in kilowatts; at night it is 0; a sensor that does not answer is not a 0', () => {
  assert.equal(solarPower({entity}, ['sensor.east_power', 'sensor.west_power']), 2.25);
  assert.equal(solarPower({entity}, ['sensor.night_power']), 0);
  assert.equal(solarPower({entity}, ['sensor.gone']), null);
  assert.equal(solarPower({entity}, ['sensor.temperature']), null);
  assert.equal(solarPower({entity}, ['sensor.nowhere']), null);
  assert.equal(solarPower({entity}, []), null);
});

const row = (change: number | null): HaStatisticsRow => ({start: 0, end: 1, change});

test('the energy today is what the meters grew by; a meter with no statistics is read as it stands', async () => {
  const asked: HaStatisticsQuery[] = [];
  const answers: Record<string, HaStatisticsRow[]> = {'sensor.energy': [row(1.5), row(null), row(2)]};
  const ha = {
    entity,
    statistics: async (ids: string[], query: HaStatisticsQuery) => {
      asked.push(query);
      return Object.fromEntries(ids.flatMap(id => (answers[id] ? [[id, answers[id]]] : [])));
    },
  };
  assert.equal(await solarToday(ha, ['sensor.energy'], 100, 200), 3.5);
  assert.deepEqual(asked[0], {start: 100, end: 200, period: '5minute', types: ['change']});
  assert.equal(await solarToday(ha, ['sensor.by_hand'], 100, 200), 6.4);
  assert.equal(await solarToday(ha, ['sensor.gone'], 100, 200), null);
  assert.equal(await solarToday(ha, [], 100, 200), null);
  // just after midnight there is no row yet: a life-long count is not today's
  answers['sensor.energy'] = [];
  assert.equal(await solarToday(ha, ['sensor.energy'], 100, 200), null);
});

test('the reader asks once, then again when the energy is old or a new day begins', async () => {
  let now = Date.UTC(2026, 11, 23, 21, 0);
  const starts: number[] = [];
  let changes = 0;
  const ha: SolarHa = {
    entity,
    energy: async () => ({
      grid: [],
      solar: [{energy: 'sensor.energy', power: 'sensor.east_power'}],
      devices: [],
    }),
    statistics: async (_ids, {start}) => {
      starts.push(start);
      return {'sensor.energy': [row(4)]};
    },
    homeConfig: () => ({time_zone: 'Europe/Chisinau'}),
  };
  const roof: Plan['roof'] = {form: 'gable', solar: {blocks: [{at: [0, 0], rows: 1, perRow: 1}]}};
  let plan: Pick<Plan, 'roof'> = {roof: {form: 'gable'}};
  const reader = solarReader({ha, plan: () => plan, changed: () => changes++, now: () => now});
  const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(reader.read(), {power: null, today: null}, 'a home with no panels asks nothing');
  await settled();
  plan = {roof: {form: 'gable', solar: {blocks: [{at: [0, 0], rows: 1, perRow: 1, kind: 'plate'}]}}};
  assert.deepEqual(reader.read(), {power: null, today: null}, 'nor does one with only water heating');
  await settled();
  assert.equal(changes, 0);
  plan = {roof};
  reader.read();
  await settled();
  reader.read();
  await settled();
  assert.deepEqual(reader.read(), {power: 1.5, today: 4});
  assert.deepEqual(starts, [Date.UTC(2026, 11, 22, 22)], 'midnight at home, not in the browser');
  now += 6 * 60_000;
  reader.read();
  await settled();
  assert.equal(starts.length, 2);
  now += 60 * 60_000;
  assert.equal(reader.read().today, null, 'past midnight yesterday’s energy is not today’s');
  await settled();
  assert.equal(starts.at(-1), Date.UTC(2026, 11, 23, 22));
  reader.close();
  assert.deepEqual(reader.read(), {power: null, today: null});
});

test('what is lit on the panels is what is known: the power, or the energy alone', () => {
  assert.deepEqual(powerReading({power: 3.24, today: 14.63}), {
    value: '3.2',
    unit: 'kW',
    more: '14.6 kWh today',
    isOn: true,
  });
  assert.deepEqual(powerReading({power: 0, today: null}), {value: '0', unit: 'kW', more: null, isOn: false});
  assert.deepEqual(powerReading({power: null, today: 14.63}), {
    value: '14.6',
    unit: 'kWh',
    more: 'Energy today',
    isOn: false,
  });
  assert.equal(powerReading({power: null, today: null}), null);
});
