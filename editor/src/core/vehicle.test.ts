import test from 'node:test';
import assert from 'node:assert/strict';
import type {FurnitureItem, HassEntityState, VehicleLinks} from './types.ts';
import {vehicleState, vehicleSource, vehiclePower, validVehicle, parked, parkedFloors} from './vehicle.ts';
import {makeObject} from './furniture3d.ts';
import {switchScene} from './switches.ts';
import type {SceneItem} from './plan-scene.ts';
import {planFurniture} from './plan-scene.ts';
import {readPlan} from './plan-file.ts';
import {emptyPlan, migrate} from './plan.ts';
import {plantModel, yardItems} from './yard.ts';
import {mockHA} from '../editor/ha.ts';
import house from '../../demo/homes/house.ts';

const links: VehicleLinks = {
  home: 'device_tracker.car',
  battery: 'sensor.battery',
  charging: 'binary_sensor.charging',
  power: 'sensor.charge',
  remaining: 'sensor.duration',
  range: 'sensor.range',
  control: 'switch.charge',
};
const car: FurnitureItem = {
  id: 'car',
  model: 'car',
  x: 2,
  y: 3,
  w: 1.85,
  d: 4.7,
  h: 1.44,
  rot: 0,
  vehicle: links,
};
const reading = (state: string, unit?: string): HassEntityState => ({
  state,
  attributes: {unit_of_measurement: unit},
});

test('a parked car reads independent devices, distinguishes permission from current and respects a stopped session', () => {
  const states: Record<string, HassEntityState> = {
    'device_tracker.car': reading('home'),
    'sensor.battery': reading('0', '%'),
    'binary_sensor.charging': reading('off'),
    'sensor.charge': reading('7400', 'W'),
    'sensor.duration': reading('1.5', 'h'),
    'sensor.range': reading('170', 'mi'),
    'switch.charge': reading('on'),
  };
  const read = (id: string): HassEntityState => states[id];
  assert.deepEqual(vehicleState(links, read), {
    home: true,
    battery: 0,
    charging: false,
    power: 7.4,
    remaining: 90,
    range: {distance: 170, unit: 'mi'},
    control: true,
  });
  assert.equal(vehicleState({control: links.control}, read).charging, null);
  assert.equal(vehicleState({power: links.power}, read).charging, true);
  assert.equal(vehicleState({power: 'sensor.kw'}, () => reading('4.1', 'kW')).power, 4.1);
  assert.equal(vehicleState({remaining: 'sensor.seconds'}, () => reading('4800', 's')).remaining, 80);
  assert.equal(vehicleState({charging: 'sensor.status'}, () => reading('charging')).charging, true);
  assert.equal(vehicleState({charging: 'sensor.status'}, () => reading('plugged_in')).charging, false);
});

test('missing readings cannot masquerade as an empty battery, a departure or a working charger', () => {
  for (const state of ['', 'unknown', 'unavailable', 'none']) {
    const result = vehicleState(links, () => reading(state));
    assert.ok(Object.values(result).every(value => value === null));
  }
  assert.equal(vehicleState(links, () => reading('110', '%')).battery, null);
  assert.equal(vehicleState(links, () => reading('35', '°C')).power, null);
  assert.equal(vehicleState(links, () => reading('35', '°C')).range, null);
  assert.equal(vehicleState(links, () => reading('-2', 'min')).remaining, null);
  assert.equal(vehicleState(links, () => null).home, null);
  assert.equal(vehicleState({home: 'binary_sensor.parked'}, () => reading('off')).home, false);
  assert.equal(vehicleState({home: 'binary_sensor.parked'}, () => reading('on')).home, true);
});

function garageAndDriveway(): ReturnType<typeof emptyPlan> {
  const plan = emptyPlan();
  plan.furniture.push(car);
  plan.yard = {
    boundary: [
      [0, 0],
      [12, 0],
      [12, 12],
      [0, 12],
    ],
    surface: 'grass',
    height: 1,
    stonePosts: false,
    fences: ['wood', 'wood', 'wood', 'wood'],
    gates: [],
    beds: [],
    plants: [{id: 'drive', model: 'car', vehicle: links, point: [3, 4], rotation: 90, scale: 1}],
  };
  return plan;
}

test('an absent car leaves its garage or plot on the dashboard without deleting the parking spot', () => {
  const plan = garageAndDriveway();
  const saved = readPlan(JSON.stringify(plan));
  assert.deepEqual(saved.furniture[0].vehicle, links);
  assert.deepEqual(saved.yard?.plants[0].vehicle, links);
  for (const location of ['work', 'not_home', 'home', 'unknown', 'unavailable']) {
    const read = (id: string): HassEntityState => reading(id === links.home ? location : 'on');
    const outside = yardItems(saved, read);
    const power = switchScene(saved, [], read).power.get(car.id);
    assert.deepEqual(power, outside[0].power);
    const visible = !['work', 'not_home'].includes(location);
    assert.equal(parked({...car, power}), visible);
    assert.equal(outside.filter(parked).length, Number(visible));
    assert.equal(power?.on, visible);
  }
  assert.equal(saved.yard?.plants.length, 1);
  assert.equal(saved.furniture.length, 1);
  const damaged = JSON.stringify(plan).replaceAll('switch.charge', 'lock.front');
  assert.throws(() => readPlan(damaged));
  const restored = migrate(JSON.parse(damaged));
  assert.equal(restored.furniture[0].vehicle, undefined);
  assert.equal(restored.yard?.plants[0].vehicle, undefined);
  assert.equal(restored.yard?.plants[0].model, 'car');
});

test('a driveway car saves its body and finish independently of its charging links', () => {
  const saved = readPlan(JSON.stringify(garageAndDriveway()));
  const spot = saved.yard!.plants[0];
  const before = plantModel(spot)!;
  assert.deepEqual([before.w, before.d, before.h, before.color], [1.85, 4.7, 1.44, 'navy']);
  spot.v = 'pickup';
  spot.color = 'sage';
  const [truck] = yardItems(readPlan(JSON.stringify(saved)), id =>
    reading(id === links.home ? 'home' : 'on'),
  );
  assert.deepEqual([truck.v, truck.w, truck.d, truck.h, truck.color], ['pickup', 2.02, 5.32, 1.88, 'sage']);
  assert.deepEqual(truck.vehicle, links);
  assert.equal(truck.power?.on, true);
  assert.deepEqual(plantModel({...spot, v: 'future', color: 'future'}), before);
  const badPaint = JSON.stringify(saved, (key, value) => (key === 'color' ? {} : value));
  assert.throws(() => readPlan(badPaint));
  const repaired = migrate(JSON.parse(badPaint)).yard!.plants[0];
  assert.equal(repaired.color, undefined);
  assert.equal(repaired.v, 'pickup');
  assert.deepEqual(repaired.vehicle, links);
});

test('the car picker leaves out other percentages and door contacts', () => {
  const source = {entity: 'sensor.level', domain: 'sensor', name: 'Level', area: null, unit: '%'};
  assert.equal(vehicleSource('battery', {...source, cls: 'humidity'}), false);
  assert.equal(vehicleSource('battery', {...source, cls: 'battery'}), true);
  assert.equal(vehicleSource('battery', source), true);
  const contact = {
    entity: 'binary_sensor.door',
    domain: 'binary_sensor',
    name: 'Door',
    area: null,
    cls: 'door',
  };
  assert.equal(vehicleSource('home', contact), false);
  assert.equal(vehicleSource('charging', contact), false);
  assert.equal(vehicleSource('charging', {...contact, cls: 'battery_charging'}), true);
});

test('only a switch chosen for charging is accepted as the control', () => {
  assert.ok(validVehicle(links));
  for (const control of ['lock.front', 'switch.a,switch.b', 'switch.', 'switch.all', 3, {}])
    assert.equal(validVehicle({control}), false);
  assert.equal(
    vehicleSource('control', {entity: 'light.x', domain: 'light', area: null, name: 'Lamp'}),
    false,
  );
  assert.equal(
    vehicleSource('range', {entity: 'sensor.x', domain: 'sensor', area: null, name: 'Power', unit: 'W'}),
    false,
  );
  assert.equal(
    vehicleSource('home', {entity: 'device_tracker.x', domain: 'device_tracker', area: null, name: 'EV'}),
    true,
  );
});

test('the two-storey example charges through the demo switch and tracks a car on another floor', async () => {
  const {HA, DEMO} = await house();
  const ha = mockHA(HA);
  const plan = readPlan(JSON.stringify(DEMO));
  const vehicle = plan.furniture.find(item => item.model === 'car')!.vehicle!;
  const state = (): ReturnType<typeof vehicleState> => vehicleState(vehicle, ha.entity);
  const parkedCar = (): SceneItem =>
    planFurniture(plan, {open: new Map(), ...switchScene(plan, ha.switches(), ha.entity)}).find(
      item => item.model === 'car',
    )!;
  assert.ok(parkedCar().power?.charger);
  assert.equal(state().battery, 78);
  assert.equal(state().charging, true);
  await ha.call('switch', 'turn_off', {entity_id: vehicle.control});
  assert.equal(parkedCar().power?.charger, undefined);
  assert.equal(state().power, 0);
  assert.equal(state().charging, false);
  await ha.call('switch', 'turn_on', {entity_id: vehicle.control});
  assert.equal(state().power, 7.4);
  plan.furniture.find(item => item.model === 'wallbox')!.displayEntity = 'switch.other';
  assert.equal(parkedCar().power?.charger, undefined);
  const other = plan.storeys![0];
  other.furniture.push(car);
  assert.equal(parkedFloors(plan, ha.entity), plan);
  ha._setEntity('device_tracker.car', 'not_home');
  assert.equal(parkedFloors(plan, ha.entity).storeys![0].furniture.includes(car), false);
  assert.equal(other.furniture.includes(car), true);
});

test('a powered car has its own lead, with moving lights only while charging', () => {
  const power = vehiclePower(links, () => reading('on'));
  const object = makeObject({...car, power});
  const lead = object.children[0].children.find(child => child.userData.moves);
  assert.ok(lead);
  assert.equal(lead.visible, false);
  object.userData.setPower(true);
  assert.equal(lead.visible, true);
  const light = lead.children.at(-1)!;
  const from = light.position.clone();
  object.userData.tickPower(0.25);
  assert.ok(light.position.distanceTo(from) > 0);
  object.userData.setPower(false);
  assert.equal(lead.visible, false);
  assert.equal(makeObject({...car, vehicle: undefined}).userData.tickPower, undefined);
});
