import {test} from 'node:test';
import assert from 'node:assert/strict';
import {smartIds} from '../core/accessories.ts';
import {modelLinks, modelSwitches} from '../core/model-links.ts';
import {readPlan} from '../core/plan-file.ts';
import {autoBindSwitches} from '../core/switches.ts';
import type {FurnitureItem} from '../core/types.ts';
import {mockHA} from './ha.ts';
import {modelDevices, splitModelDevices, statusModels} from './model-devices.ts';
import house from '../../demo/homes/house.ts';

const item = (model: string): FurnitureItem => ({
  id: model,
  model,
  x: 1,
  y: 1,
  w: 1,
  d: 1,
  h: 1,
  rot: 0,
});

test('both steps recognize the catalog, heating signals and custom parts with a live display', () => {
  for (const model of smartIds) assert.ok(modelLinks(item(model)), model);
  for (const model of ['radiator', 'towelRail', 'gasBoiler', 'convector'])
    assert.equal(modelLinks(item(model))?.kind, 'heating');
  assert.equal(modelLinks(item('car'))?.kind, 'vehicle');
  assert.equal(modelLinks(item('sofa')), undefined);
  const device = item('parts');
  device.parts = {w: 1, d: 1, h: 1, materials: {}, parts: []};
  assert.equal(modelLinks(device), undefined);
  device.parts.live = [
    {
      kind: 'digits',
      at: [0, 0.4, 0.15],
      size: [0.16, 0.07],
      color: '#7dffb0',
      value: 'current_humidity',
      sample: '55%',
    },
  ];
  assert.equal(modelLinks(device)?.kind, 'parts');
});

test('one car and one wallbox share a single switch and update independently of selection', async () => {
  const {HA, DEMO} = await house();
  const ha = mockHA(HA);
  const plan = readPlan(JSON.stringify(DEMO));
  const room = plan.rooms.find(r => r.id === 'garage')!;
  room.area = 'garage';
  const rows = (): ReturnType<typeof modelDevices> =>
    modelDevices(plan, ha).filter(row => row.area === 'garage');
  const car = rows().find(row => row.kind === 'vehicle')!;
  const station = rows().find(row => row.item.model === 'wallbox')!;
  assert.equal(car.text, '78% · Charging · 7.4 kW');
  assert.equal(station.text, 'On · 7.4 kW');
  assert.equal(rows().filter(row => row.item === car.item).length, 1);
  assert.deepEqual(modelSwitches(plan), new Set(['switch.wallbox']));
  await ha.call('switch', 'turn_off', {entity_id: 'switch.wallbox'});
  assert.equal(rows().find(row => row.item === station.item)?.text, 'Off · 0 W');
  assert.equal(rows().find(row => row.item === car.item)?.text, '78% · Not charging · 0 kW');
  delete station.item.displayEntity;
  assert.equal(rows().find(row => row.item === station.item)?.text, 'Not linked');
  assert.ok(modelSwitches(plan).has('switch.wallbox'));
  delete car.item.vehicle!.control;
  assert.ok(!modelSwitches(plan).has('switch.wallbox'));
});

test('security accessories stay in Furniture without new device rows or markers', async () => {
  const {HA, DEMO} = await house();
  const plan = readPlan(JSON.stringify(DEMO));
  const ha = mockHA(HA);
  const {x, y} = plan.furniture.find(f => f.model === 'wallbox')!;
  const furniture = ['entryBell', 'securityCam', 'smartLock'].map(model => ({
    ...item(model),
    x,
    y,
    displayEntity: model === 'smartLock' ? 'lock.front_door' : 'camera.doorbell',
  }));
  const placed = {rooms: plan.rooms, furniture};
  assert.deepEqual(modelDevices(placed, ha), []);
  assert.deepEqual(statusModels(placed, ha), []);
});

test('a battery joins the garage list without duplicating the car charger', async () => {
  const {HA, DEMO} = await house();
  const plan = readPlan(JSON.stringify(DEMO));
  const ha = mockHA(HA);
  const station = plan.furniture.find(f => f.model === 'wallbox')!;
  const battery = {...item('homeBattery'), x: station.x, y: station.y, displayEntity: 'sensor.storage'};
  const state = {state: '64', attributes: {unit_of_measurement: '%'}};
  const source = {...ha, entity: (id: string) => (id === battery.displayEntity ? state : ha.entity(id))};
  plan.furniture.push(battery, item('wallTablet'));
  const rows = (): ReturnType<typeof statusModels> => statusModels(plan, source);
  assert.deepEqual(
    rows().map(row => [row.item.id, row.text]),
    [[battery.id, '64%']],
  );
  state.state = 'unavailable';
  assert.equal(rows()[0].text, 'Unavailable');
  const car = plan.furniture.find(f => f.model === 'car')!;
  car.vehicle!.home = 'binary_sensor.parked';
  const away = statusModels(plan, {
    ...source,
    entity: id => (id === 'binary_sensor.parked' ? {state: 'off', attributes: {}} : source.entity(id)),
  });
  assert.deepEqual(
    away.map(row => row.item.id),
    [station.id, battery.id],
  );
  station.displayEntity = 'switch.other';
  assert.deepEqual(
    rows().map(row => row.item.id),
    [station.id, battery.id],
  );
  plan.furniture.push({...battery, id: 'second', displayEntity: 'sensor.second'});
  const batteries = rows().filter(row => row.item.model === 'homeBattery');
  assert.equal(new Set(batteries.map(row => row.name)).size, 2);
});

test('unavailable and partial readings retain their links, names and physical room', async () => {
  const {HA, DEMO} = await house();
  const ha = mockHA(HA);
  const plan = readPlan(JSON.stringify(DEMO));
  const car = plan.furniture.find(f => f.model === 'car')!;
  car.name = 'Blue';
  car.vehicle!.remaining = 'sensor.missing';
  const other = {...car, id: 'other', vehicle: {power: 'sensor.missing'}};
  plan.furniture.push(other);
  const rows = modelDevices(plan, ha).filter(m => m.kind === 'vehicle');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Blue');
  assert.notEqual(rows[1].name, 'Blue');
  assert.equal(rows[0].text, '78% · Charging · 7.4 kW');
  assert.equal(rows[1].text, 'Unavailable');
  for (const row of rows) {
    assert.deepEqual(row.missing, ['sensor.missing']);
    assert.equal(row.area, 'room:garage');
  }
});

test('a thermostat keeps its valve setting in its own row and a switch in use cannot be auto-placed', async () => {
  const {HA, DEMO} = await house();
  const plan = readPlan(JSON.stringify(DEMO));
  const rail = plan.furniture.find(f => f.model === 'towelRail')!;
  const room = plan.rooms.find(r => r.id === 'wc')!;
  room.area = 'bathroom';
  const sw = {entity: 'switch.rail', name: 'Towel rail', area: 'bathroom'};
  rail.displayEntity = sw.entity;
  const rows = modelDevices(plan, mockHA(HA));
  const {separate, attached} = splitModelDevices(rows, new Map([[rail.id, 'climate.wc']]));
  assert.equal(attached.get('climate.wc')?.item, rail);
  assert.ok(!separate.some(row => row.item === rail));
  assert.equal(autoBindSwitches(plan, [sw]), 0);
  delete rail.displayEntity;
  plan.storeys![0].furniture.push({...item('wallTablet'), displayEntity: sw.entity});
  assert.ok(modelSwitches(plan).has(sw.entity));
  assert.equal(autoBindSwitches(plan, [sw]), 0);
  plan.storeys![0].furniture.pop();
  assert.equal(autoBindSwitches(plan, [sw]), 1);
});
