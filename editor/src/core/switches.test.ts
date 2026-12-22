// Home Assistant's switches (D-147): what each powers, where it is set up, the item it powers and its room page tile.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  SWITCH_KINDS,
  asksFirst,
  autoBindSwitches,
  bindSwitch,
  deviceSwitches,
  guessKind,
  kindOf,
  makeLampOfSwitch,
  offeredAsLight,
  relayLamp,
  roomSwitches,
  switchModel,
  switchScene,
  switchState,
  switchStep,
  tellSwitch,
  unplaceSwitch,
  wattsText,
} from './switches.ts';
import {migrate} from './plan.ts';
import {readPlan} from './plan-file.ts';
import type {FurnitureItem, HaSwitch, HassEntityState, Plan, Room, SwitchKind} from './types.ts';

const named = (name: string, more: Partial<HaSwitch> = {}): HaSwitch => ({
  entity: 'switch.' + name.toLowerCase().replace(/\W+/g, '_'),
  name,
  area: null,
  ...more,
});

const bathroom: Room = {
  id: 'bath',
  name: 'Bathroom',
  area: 'bathroom',
  polygon: [
    [0, 0],
    [3, 0],
    [3, 2],
    [0, 2],
  ],
} as Room;
const kitchen: Room = {
  id: 'kitchen',
  name: 'Kitchen',
  area: 'kitchen',
  polygon: [
    [3, 0],
    [7, 0],
    [7, 3],
    [3, 3],
  ],
} as Room;

const item = (id: string, model: string, x: number, y: number): FurnitureItem => ({
  id,
  model,
  x,
  y,
  w: 0.6,
  d: 0.4,
  h: 0.8,
  rot: 0,
});

function home(furniture: FurnitureItem[] = []): Plan {
  return {
    rooms: [bathroom, kitchen],
    openings: [],
    furniture,
    lights: [],
    sensors: [],
    devices: [],
  } as unknown as Plan;
}

test('what a switch powers: its icon first, then its name, then its device; a relay or a plug is not known', () => {
  assert.equal(guessKind(named('Relay 2', {icon: 'mdi:radiator'})), 'heat');
  assert.equal(guessKind(named('Kitchen hood')), 'vent');
  assert.equal(guessKind(named('Towel rail')), 'heat');
  assert.equal(guessKind(named('Water heater')), 'boiler', 'a water heater is not heating');
  assert.equal(guessKind(named('Heat pump')), 'heat', 'a heat pump is not a pump');
  assert.equal(guessKind(named('Kettle')), 'kitchen');
  assert.equal(guessKind(named('Fridge')), 'cold');
  assert.equal(guessKind(named('Router')), 'network');
  assert.equal(guessKind(named('Aquarium')), 'aquarium');
  assert.equal(guessKind(named('Garden pump')), 'water');
  assert.equal(guessKind(named('Washing machine')), 'laundry');
  assert.equal(guessKind(named('Living room TV')), 'media');
  assert.equal(guessKind(named('Badlüfter')), 'vent', 'a German word joined to another');
  assert.equal(guessKind(named('Lave-linge')), 'laundry');
  assert.equal(guessKind(named('Полотенцесушитель')), 'heat'); // allow-cyrillic: a Russian towel rail
  assert.equal(guessKind(named('Plug 3', {device: 'Coffee machine'})), 'kitchen', 'by its device');
  assert.equal(guessKind(named('Kitchen Main Light')), 'light');
  assert.equal(guessKind(named('Christmas tree')), 'light', 'a season light');
  assert.equal(
    guessKind(named('Hood light')),
    'vent',
    'the hood’s own light goes with the hood (switch-light.ts)',
  );
  assert.equal(guessKind(named('AC')), 'vent', 'an air conditioner on a plug is no light');
  assert.equal(guessKind(named('Bedroom air conditioner')), 'vent');
  assert.equal(guessKind(named('Lilac lamp')), 'light', 'no "ac" inside a word');
  assert.equal(guessKind(named('Balcony')), null);
  assert.equal(guessKind(named('Relay 2')), null);
});

// Danish joins words as German does: "Garagefryser", "Gulvvarme", "Havevanding" are read inside the word too.
test('what a switch powers by a Danish name, joined words too', () => {
  const kinds: Array<[string, SwitchKind | null]> = [
    ['Vaskemaskine', 'laundry'],
    ['Opvaskemaskine', 'laundry'],
    ['Tørretumbler', 'laundry'],
    ['Køleskab', 'cold'],
    ['Garagefryser', 'cold'],
    ['Elkedel', 'kitchen'],
    ['Kaffemaskine', 'kitchen'],
    ['Emhætte', 'vent'],
    ['Loftsventilator', 'vent'],
    ['Varmepumpe', 'heat'],
    ['Håndklædetørrer', 'heat'],
    ['Gulvvarme bad', 'heat'],
    ['Vandvarmer', 'boiler'],
    ['Gasfyr', 'boiler'],
    ['Havepumpe', 'water'],
    ['Havevanding', 'water'],
    ['Fjernsyn stue', 'media'],
    ['Luftrenser', 'air'],
    ['Akvarium', 'aquarium'],
    ['Router', 'network'],
    ['Juletræ', 'light'],
    ['Lys stue', 'light'],
    ['Altan', null],
    ['Jules room', null],
  ];
  for (const [name, kind] of kinds) assert.equal(guessKind(named(name)), kind, name);
  const models: Array<[string, string | null]> = [
    ['Elkedel', 'kettle'],
    ['Kaffemaskine', 'coffee'],
    ['Ovn', 'stove'],
    ['Fjernsyn', 'tv'],
    ['Vaskemaskine', 'washer'],
    ['Opvaskemaskine', 'dishwasher'],
    ['Tørretumbler', 'dryer'],
    ['Køleskab', 'fridge'],
    ['Fryser', 'freezer'],
    ['Håndklædetørrer', 'towelRail'],
    ['Blæser soveværelse', 'fan'],
    ['Blæser badeværelse', 'extractor'],
  ];
  for (const [name, model] of models) assert.equal(switchModel(named(name)), model, name);
});

test('where a switch is set up: a light in Lights, any other kind in Devices, one not known in both', () => {
  const light = named('Kitchen Main Light');
  const hood = named('Hood');
  const balcony = named('Balcony');
  const socket = named('Socket 2');
  assert.equal(switchStep(light), 'lights');
  assert.equal(switchStep(hood), 'devices');
  assert.equal(switchStep(balcony), 'both');
  assert.equal(switchStep(socket), 'devices', 'its name says it is no light');
  const plan = home();
  assert.deepEqual(
    deviceSwitches(plan, [light, hood, balcony, socket]).map(sw => sw.name),
    ['Hood', 'Balcony', 'Socket 2'],
  );
  assert.equal(offeredAsLight(plan, balcony), true);
  assert.equal(offeredAsLight(plan, hood), false);
  // the owner tells: the balcony's switch powers a heater, the hood's is a light
  tellSwitch(plan, balcony.entity, {kind: 'heat'});
  tellSwitch(plan, hood.entity, {kind: 'light'});
  assert.equal(switchStep(balcony, plan.switches![0]), 'devices');
  assert.equal(offeredAsLight(plan, balcony), false);
  assert.equal(offeredAsLight(plan, hood), true);
  // made a lamp ("It's a light"): neither list offers it again
  plan.lights.push(relayLamp(balcony));
  assert.equal(offeredAsLight(plan, balcony), false);
  assert.ok(!deviceSwitches(plan, [balcony]).length);
  // a richer device's option (a fan's child lock) is not offered at all
  assert.ok(!deviceSwitches(plan, [named('Child lock', {part: true})]).length);
});

test('what is told is kept, and taken away when nothing is left; a kind a newer editor knows reads as something else', () => {
  const plan = home();
  tellSwitch(plan, 'switch.a', {kind: 'vent', ask: true});
  assert.deepEqual(plan.switches, [{entity: 'switch.a', kind: 'vent', ask: true}]);
  tellSwitch(plan, 'switch.a', {ask: undefined});
  assert.deepEqual(plan.switches, [{entity: 'switch.a', kind: 'vent'}]);
  tellSwitch(plan, 'switch.a', {kind: undefined});
  assert.deepEqual(plan.switches, []);
  const sw = named('Relay 2');
  assert.equal(kindOf(sw, {entity: sw.entity, kind: 'sauna' as never}), 'other');
});

test('a fridge, the network and an aquarium ask before turning off, unless the owner says no', () => {
  assert.deepEqual(
    SWITCH_KINDS.filter(kind => kind.ask).map(kind => kind.id),
    ['cold', 'network', 'aquarium'],
  );
  const fridge = named('Fridge');
  assert.equal(asksFirst(fridge), true);
  assert.equal(asksFirst(fridge, {entity: fridge.entity, ask: false}), false);
  assert.equal(asksFirst(named('Kettle')), false);
  assert.equal(asksFirst(named('Kettle'), {entity: 'switch.kettle', ask: true}), true);
});

test('a switch powers one item; "Place automatically" binds it only to the one item of its kind in its room', () => {
  const rail = item('rail', 'towelRail', 1, 1);
  const coffee = item('coffee', 'coffee', 4, 1);
  const kettleOne = item('k1', 'microwave', 5, 1);
  const plan = home([rail, coffee, kettleOne]);
  const railSwitch = named('Towel rail', {area: 'bathroom'});
  const kitchenSwitch = named('Kitchen appliance plug', {area: 'kitchen', icon: 'mdi:coffee'});
  const unknown = named('Relay 2', {area: 'bathroom'});
  assert.equal(
    autoBindSwitches(plan, [railSwitch, kitchenSwitch, unknown]),
    1,
    'two kitchen items: the owner picks',
  );
  assert.deepEqual(plan.switches, [{entity: railSwitch.entity, furn: 'rail'}]);
  assert.equal(bindSwitch(plan, unknown.entity, 'rail'), false, 'another switch powers it');
  assert.equal(bindSwitch(plan, kitchenSwitch.entity, 'coffee'), true);
  plan.devices.push({id: 'd1', entity: 'cover.x', furn: 'k1'});
  assert.equal(bindSwitch(plan, unknown.entity, 'k1'), false, 'a device is on it');
  assert.equal(autoBindSwitches(plan, [railSwitch, kitchenSwitch]), 0, 'bound ones stay as they are');
});

test('state: on, off, no connection; the watts its device draws (kW as watts)', () => {
  const on = {state: 'on', attributes: {}} as HassEntityState;
  const power = {state: '1.2', attributes: {unit_of_measurement: 'kW'}} as HassEntityState;
  assert.deepEqual(switchState(on, power), {ok: true, on: true, watts: 1200});
  assert.deepEqual(switchState({state: 'unavailable'}, null), {ok: false, on: false, watts: null});
  assert.deepEqual(switchState({state: 'off'}, {state: 'unknown', attributes: {}}), {
    ok: true,
    on: false,
    watts: null,
  });
  const format = (value: number, digits: number): string => value.toFixed(digits);
  assert.equal(wattsText(35.4, format), '35 W');
  assert.equal(wattsText(1200, format), '1.2 kW');
});

test('a room page lists its areas’ switches that are not lights, by name, with the kind’s icon and its watts', () => {
  const plan = home();
  const states: Record<string, HassEntityState> = {
    'switch.towel_rail': {state: 'on', attributes: {}} as HassEntityState,
    'sensor.rail_power': {state: '48', attributes: {unit_of_measurement: 'W'}} as HassEntityState,
    'switch.fridge': {state: 'on', attributes: {}} as HassEntityState,
  };
  const switches = [
    named('Towel rail', {area: 'bathroom', power: 'sensor.rail_power'}),
    named('Fridge', {area: 'bathroom'}),
    named('Mirror light', {area: 'bathroom'}),
    named('Plug', {area: 'bathroom', outlet: true}),
    named('Kettle', {area: 'kitchen'}),
  ];
  const tiles = roomSwitches(plan, ['bathroom'], switches, entity => states[entity]);
  assert.deepEqual(
    tiles.map(tile => [tile.name, tile.icon, tile.on, tile.watts, tile.ask, tile.ok]),
    [
      ['Fridge', 'fridge', true, null, true, true],
      ['Plug', 'plug', false, null, false, false],
      ['Towel rail', 'flame', true, 48, false, true],
    ],
  );
});

test('the 3D view: an item a switch powers shows it on or off; a switch of nothing on the plan is its icon at its spot', () => {
  const rail = item('rail', 'towelRail', 1, 1);
  const plan = home([rail]);
  tellSwitch(plan, 'switch.rail', {furn: 'rail'});
  tellSwitch(plan, 'switch.pump', {at: [2, 1.5]});
  tellSwitch(plan, 'switch.gone', {furn: 'nothing'});
  const states: Record<string, HassEntityState> = {
    'switch.rail': {state: 'on', attributes: {}} as HassEntityState,
    'switch.pump': {state: 'unavailable', attributes: {}} as HassEntityState,
  };
  const switches = [named('Rail', {icon: 'mdi:radiator'}), named('Pump'), named('Gone')];
  switches[0].entity = 'switch.rail';
  switches[1].entity = 'switch.pump';
  switches[2].entity = 'switch.gone';
  const scene = switchScene(plan, switches, entity => states[entity]);
  assert.deepEqual([...scene.power], [['rail', {on: true, ok: true, icon: 'flame'}]]);
  assert.deepEqual(scene.marks, [{id: 'switch.pump', at: [2, 1.5], on: false, ok: false, icon: 'waves'}]);
});

test('the model a switch puts on the plan: by its name or its device among its kind, else its kind’s own', () => {
  assert.equal(switchModel(named('Kettle')), 'kettle');
  assert.equal(switchModel(named('Coffee machine plug')), 'coffee');
  assert.equal(switchModel(named('Plug 3', {device: 'Microwave'})), 'microwave');
  assert.equal(switchModel(named('Living room TV')), 'tv');
  assert.equal(switchModel(named('Washing machine')), 'washer');
  assert.equal(switchModel(named('Router')), null, 'a router is no longer offered: its icon');
  assert.equal(switchModel(named('Desk fan')), 'fan');
  assert.equal(switchModel(named('Bathroom fan')), 'extractor', 'a fan in the wall is not a standing one');
  assert.equal(switchModel(named('Garden pump')), null, 'a pump: its icon');
  assert.equal(switchModel(named('Balcony')), null, 'not known: its icon');
});

test('placing a switch: binding it takes away the item it put before; taking it away takes its item too', () => {
  const kettleItem = {...item('kettle1', 'kettle', 4, 1), w: 0.23, d: 0.17, h: 0.26};
  const coffee = item('coffee', 'coffee', 5, 1);
  const plan = home([kettleItem, coffee]);
  tellSwitch(plan, 'switch.kettle', {furn: 'kettle1', made: true});
  assert.equal(bindSwitch(plan, 'switch.kettle', 'coffee'), true);
  assert.deepEqual(plan.switches, [{entity: 'switch.kettle', furn: 'coffee'}]);
  assert.deepEqual(
    plan.furniture.map(each => each.id),
    ['coffee'],
    'the kettle it had put is gone',
  );
  tellSwitch(plan, 'switch.kettle', {furn: undefined, at: [4, 1]});
  unplaceSwitch(plan, 'switch.kettle');
  assert.deepEqual(plan.switches, []);
  plan.furniture.push({...kettleItem});
  tellSwitch(plan, 'switch.kettle', {furn: 'kettle1', made: true, kind: 'kitchen'});
  unplaceSwitch(plan, 'switch.kettle');
  assert.deepEqual(plan.switches, [{entity: 'switch.kettle', kind: 'kitchen'}], 'what it powers is kept');
  assert.deepEqual(
    plan.furniture.map(each => each.id),
    ['coffee'],
  );
});

test('a switch made a light comes off the model: no icon is left in 3D, and it is one lamp however often it is made one', () => {
  const plan = home();
  const desk = named('Desk lamp');
  // placed as its icon in "Devices", then "It's a light" in "Lights": the icon stayed, and "Devices" no longer listed it
  tellSwitch(plan, desk.entity, {at: [2, 1], ask: true});
  const lamp = makeLampOfSwitch(plan, desk);
  assert.equal(lamp.entity, desk.entity);
  assert.deepEqual(plan.switches, []);
  const states = (): HassEntityState => ({state: 'on', attributes: {}}) as HassEntityState;
  assert.deepEqual(switchScene(plan, [desk], states).marks, []);
  assert.equal(makeLampOfSwitch(plan, desk), lamp);
  assert.equal(plan.lights.length, 1);
  // one that had put an item on the plan takes it away
  const kettlePlan = home([item('kettle1', 'kettle', 4, 1)]);
  const kettle = named('Kettle');
  tellSwitch(kettlePlan, kettle.entity, {furn: 'kettle1', made: true, kind: 'kitchen'});
  makeLampOfSwitch(kettlePlan, kettle);
  assert.deepEqual(kettlePlan.furniture, []);
  assert.deepEqual(kettlePlan.switches, []);
});

test('the plan file: switches are an optional list; a broken entry is mended away, a good one kept', () => {
  const base = {rooms: [bathroom], openings: [], furniture: [], lights: [], sensors: [], devices: []};
  const told = [
    {entity: 'switch.a', kind: 'heat', ask: true, furn: 'x', made: true},
    {entity: 'switch.b', at: [1.25, 2]},
  ];
  const good = readPlan(JSON.stringify({...base, switches: told}));
  assert.deepEqual(good.switches, told);
  assert.throws(() => readPlan(JSON.stringify({...base, switches: [{kind: 'heat'}]})));
  assert.throws(() => readPlan(JSON.stringify({...base, switches: [{entity: 'switch.c', at: [1]}]})));
  const mended = migrate({
    ...base,
    switches: [
      {entity: 'switch.a', kind: 4, ask: 'yes', made: 'yes', at: 'here'},
      {entity: 'switch.a'},
      {kind: 'vent'},
      'x',
    ],
  } as never);
  assert.deepEqual(mended.switches, [{entity: 'switch.a'}]);
});
