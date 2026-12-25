import {readPlan} from './plan-file.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  deviceKind,
  bindAppliance,
  wallAppliance,
  coverModel,
  isWaterValve,
  autoPlace,
  placeOn,
  unplace,
  recOf,
  liveScene,
  acView,
  coverView,
  moveTo,
  shareStackedCovers,
  replaceAfterRelink,
  coverSpotsIn,
  entityOfItem,
} from './devices.ts';
import {emptyPlan, migrate, removeRoom} from './plan.ts';
import type {HaDevice, HassEntityState, Plan} from './types.ts';

// (The ! below: what each test placed is there — a binding, its item.)

// a 4×3 kitchen: a window in the north wall (edge 2 runs east to west), a door in the south wall
const plan = (): Plan => ({
  ...emptyPlan(),
  rooms: [
    {
      id: 'k',
      name: 'Kitchen',
      area: 'kitchen',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ],
    },
  ],
  openings: [
    {id: 'op_1', kind: 'window', at: {room: 'k', edge: 2, s0: 1, s1: 3, d: 0}, bottom: 0.85, top: 2.4},
    {id: 'op_2', kind: 'door', at: {room: 'k', edge: 0, s0: 1.5, s1: 2.3, d: 0}, bottom: 0, top: 2.1},
  ],
  devices: [],
});
const devs: HaDevice[] = [
  {entity: 'climate.k', name: 'Kitchen air conditioner', area: 'kitchen', domain: 'climate'},
  ...[3, 1, 2].map(i => ({
    entity: 'cover.k' + i,
    name: 'Roller blind · section ' + i,
    area: 'kitchen',
    domain: 'cover',
    cls: 'blind',
  })),
  {entity: 'binary_sensor.door', name: 'Kitchen door', area: 'kitchen', domain: 'binary_sensor', cls: 'door'},
  {entity: 'binary_sensor.motion', name: 'Motion', area: 'kitchen', domain: 'binary_sensor', cls: 'motion'},
  {entity: 'climate.x', name: 'Somewhere', area: 'garage', domain: 'climate'},
];

test('device kind and cover model', () => {
  assert.deepEqual(
    devs.map(d => deviceKind(d)),
    ['ac', 'cover', 'cover', 'cover', 'contact', null, 'ac'],
  );
  assert.equal(coverModel({cls: 'curtain'}), 'curtains');
  assert.equal(coverModel({name: 'Venetian blinds'}), 'blind');
  assert.equal(coverModel({name: 'Bedroom curtains'}), 'curtains');
});

test('a Danish cover, valve and heating by name', () => {
  assert.equal(coverModel({name: 'Rullegardin soveværelse'}), 'blind');
  assert.equal(coverModel({name: 'Persienne stue'}), 'blind');
  assert.equal(coverModel({name: 'Persienner køkken'}), 'blind');
  assert.equal(coverModel({name: 'Gardin stue'}), 'curtains');
  assert.equal(
    coverModel({name: 'Gardin store vindue'}),
    'curtains',
    'the Danish "store" is "big", no blind',
  );
  assert.equal(coverModel({name: 'Store salon'}), 'blind', 'the French store is a blind still');
  assert.equal(coverModel({name: 'Markise terrasse'}), null);
  assert.equal(coverModel({name: 'Indkørselsport'}), null);
  assert.equal(coverModel({name: 'Havelåge'}), null);
  assert.equal(coverModel({name: 'Porten'}), null);
  assert.equal(isWaterValve({domain: 'cover', name: 'Hovedhane'}), true);
  assert.equal(isWaterValve({domain: 'valve', name: 'Gashane'}), false);
  assert.equal(
    deviceKind({domain: 'cover', cls: 'door', name: 'Garageport'}),
    'contact',
    "a garage door's opener",
  );
  // no state: by the name; a heat pump cools, so it is left to the air conditioner as in English
  assert.equal(deviceKind({domain: 'climate', name: 'Gulvvarme bad'}), 'heat');
  assert.equal(deviceKind({domain: 'climate', name: 'Varmepumpe stue'}), 'ac');
});

// the owner's live HA (2026-11-08): a motorized valve is a cover without a class; the boiler holds a range (heat_cool) but is not an air conditioner
test('a valve is not a curtain; a boiler with heat_cool is not an air conditioner', () => {
  const tap = {
    entity: 'cover.sonoff_10014a8dc7',
    name: 'Water shutoff valve',
    area: 'kitchen',
    domain: 'cover',
  };
  assert.equal(coverModel(tap), null);
  assert.equal(deviceKind(tap), null);
  assert.equal(isWaterValve(tap), true);
  assert.equal(isWaterValve({domain: 'valve', name: 'Main'}), true);
  assert.equal(isWaterValve({domain: 'valve', cls: 'water', name: 'Water'}), true);
  assert.equal(isWaterValve({domain: 'valve', cls: 'gas', name: 'Gas'}), false);
  assert.equal(isWaterValve({domain: 'cover', name: 'Gas valve'}), false);
  assert.equal(isWaterValve({domain: 'cover', cls: 'shade', name: 'Curtains · right'}), false);
  assert.equal(isWaterValve({domain: 'cover', name: 'Curtains'}), false);
  assert.equal(deviceKind({domain: 'cover', cls: 'shade', name: 'Curtains · right'}), 'cover');
  // Russian names from HA: “tap” matches, but not inside “projector screen”; “ventilation” is not a valve
  assert.equal(isWaterValve({domain: 'cover', name: 'Экран проектора'}), false); // allow-cyrillic
  assert.equal(isWaterValve({domain: 'cover', name: 'Вентиляция'}), false); // allow-cyrillic
  assert.equal(isWaterValve({domain: 'cover', name: 'Кран'}), true); // allow-cyrillic
  const st = (modes: string[]): HassEntityState => ({state: 'heat', attributes: {hvac_modes: modes}});
  assert.equal(
    deviceKind({domain: 'climate', name: 'Boiler thermostat'}, st(['off', 'heat_cool', 'heat'])),
    'heat',
  );
  assert.equal(
    deviceKind({domain: 'climate', name: 'Radiator thermostat'}, st(['off', 'auto', 'heat'])),
    'heat',
  );
  assert.equal(
    deviceKind(
      {domain: 'climate', name: 'Air conditioner'},
      st(['auto', 'cool', 'dry', 'fan_only', 'heat', 'off']),
    ),
    'ac',
  );
});

test('auto: an air conditioner goes on a free upper wall facing into the room; three covers on one window become sections from left to right; a sensor goes on the door', () => {
  const p = plan();
  assert.equal(autoPlace(p, devs), 5); // the garage area is not on the plan, and motion is not a contact sensor
  const ac = p.furniture.find(f => f.id === recOf(p, 'climate.k')!.furn)!;
  assert.equal(ac.model, 'aircon');
  assert.ok(Math.abs(ac.x - (4 - 0.05 - 0.11)) < 1e-6 && Math.abs(Math.abs(ac.rot) - 90) < 1e-6); // the east wall: the south wall has the door, the north wall the window
  const xs = [1, 2, 3].map(i => p.furniture.find(f => f.id === recOf(p, 'cover.k' + i)!.furn)!);
  assert.ok(xs.every(f => f.model === 'blind' && Math.abs(f.w - (2 / 3 - 0.02)) < 1e-3 && f.z === 0.81));
  assert.ok(xs[0].x < xs[1].x && xs[1].x < xs[2].x); // looking north from the kitchen: west is on the left
  assert.equal(recOf(p, 'binary_sensor.door')!.opening, 'op_2');
  assert.equal(autoPlace(p, devs), 0); // the second time: nothing new
});

test('a roller blind on a window from an older file without heights: as on a usual window, not NaN', () => {
  const p = plan();
  delete p.openings[0].bottom;
  delete p.openings[0].top;
  const blind = placeOn(p, devs[1], {opening: 'op_1'})!;
  const item = p.furniture.find(x => x.id === blind.furn)!;
  assert.equal(item.z, 0.81);
  assert.equal(item.h, 1.69);
});

test('auto: an air conditioner placed in “Furniture” and curtains at the window get bound, no second one is placed', () => {
  const p = plan();
  p.furniture.push(
    {id: 'f9', model: 'aircon', x: 0.2, y: 1.5, w: 0.8, d: 0.22, h: 0.29, rot: 90},
    {id: 'f8', model: 'curtains', x: 2, y: 2.88, w: 2.4, d: 0.14, h: 2.55, rot: 0},
  );
  autoPlace(p, [
    devs[0],
    {entity: 'cover.c', name: 'Curtains', area: 'kitchen', domain: 'cover', cls: 'curtain'},
  ]);
  assert.equal(recOf(p, 'climate.k')!.furn, 'f9');
  assert.equal(recOf(p, 'cover.c')!.furn, 'f8');
  assert.equal(p.furniture.length, 2);
});

test('auto: of two windows, the curtains already at the right one take the device; no new ones at the left', () => {
  const p = plan();
  // looking north from the kitchen the window on the right is the east one (edge 2 runs east to west)
  p.openings[0] = {
    id: 'op_1',
    kind: 'window',
    at: {room: 'k', edge: 2, s0: 0.3, s1: 1.5, d: 0},
    bottom: 0.85,
    top: 2.4,
  };
  p.openings.push({
    id: 'op_3',
    kind: 'window',
    at: {room: 'k', edge: 2, s0: 2.5, s1: 3.7, d: 0},
    bottom: 0.85,
    top: 2.4,
  });
  p.furniture.push({id: 'f8', model: 'curtains', x: 3.1, y: 2.88, w: 1.6, d: 0.14, h: 2.55, rot: 0});
  autoPlace(p, [{entity: 'cover.c', name: 'Curtains', area: 'kitchen', domain: 'cover', cls: 'curtain'}]);
  assert.equal(recOf(p, 'cover.c')!.furn, 'f8');
  assert.equal(p.furniture.length, 1);
});

test('auto, only what is in the model (an AI home taken in HA): its unit and covers are bound, nothing new is hung', () => {
  const p = plan();
  assert.equal(
    autoPlace(p, devs, () => null, {seenOnly: true}),
    1,
  ); // the door sensor, on its door
  assert.equal(recOf(p, 'binary_sensor.door')!.opening, 'op_2');
  assert.equal(p.furniture.length, 0);
  assert.equal(recOf(p, 'climate.k'), null);
  p.furniture.push(
    {id: 'f9', model: 'aircon', x: 0.2, y: 1.5, w: 0.8, d: 0.22, h: 0.29, rot: 90},
    {id: 'f7', model: 'blind', x: 2, y: 2.95, w: 2, d: 0.05, h: 1.6, rot: 0},
  );
  assert.equal(
    autoPlace(p, devs, () => null, {seenOnly: true}),
    2,
  );
  assert.equal(recOf(p, 'climate.k')!.furn, 'f9');
  // the blind at the window takes the first of the three by name; the other two are left for the Devices step
  assert.equal(recOf(p, 'cover.k1')!.furn, 'f7');
  assert.equal(recOf(p, 'cover.k2'), null);
  assert.equal(p.furniture.length, 2);
  // HA says roller blind where the video showed curtains: the curtains are what hangs there
  const q = plan();
  q.furniture.push({id: 'f8', model: 'curtains', x: 2, y: 2.88, w: 2.4, d: 0.14, h: 2.55, rot: 0});
  autoPlace(q, [devs[1]], () => null, {seenOnly: true});
  assert.equal(recOf(q, 'cover.k3')!.furn, 'f8');
  // without seenOnly a blind is hung for it, the curtains stay in front
  const r = plan();
  r.furniture.push({id: 'f8', model: 'curtains', x: 2, y: 2.88, w: 2.4, d: 0.14, h: 2.55, rot: 0});
  autoPlace(r, [devs[1]]);
  assert.notEqual(recOf(r, 'cover.k3')!.furn, 'f8');
});

test('by hand: a cooling thermostat onto a wall as the air conditioner it runs, and along that wall', () => {
  const p = plan();
  const thermostat: HaDevice = {
    entity: 'climate.study',
    name: 'Study thermostat',
    area: 'kitchen',
    domain: 'climate',
    cls: '',
  };
  assert.equal(deviceKind(thermostat), 'heat', 'by its name alone it heats');
  const placed = placeOn(p, thermostat, {room: 'k', edge: 3, t: 1.5});
  assert.ok(placed, 'and it still takes the unit');
  const unit = p.furniture.find(item => item.id === placed.furn);
  assert.equal(unit?.model, 'aircon');
  const before = unit?.y;
  assert.ok(moveTo(p, thermostat, {room: 'k', edge: 3, t: 2}));
  assert.notEqual(unit?.y, before);
});

test('by hand: an air conditioner onto a wall, a cover only onto a window, a door sensor only onto a door; removing it also removes its own item', () => {
  const p = plan();
  assert.equal(placeOn(p, devs[1], {opening: 'op_2'}), null);
  assert.equal(placeOn(p, devs[4], {opening: 'op_1'}), null);
  const r = placeOn(p, devs[0], {room: 'k', edge: 3, t: 1.5})!;
  assert.ok(r.made);
  const f = p.furniture.find(x => x.id === r.furn)!;
  assert.ok(f.x > 0 && f.x < 0.3);
  const c = placeOn(p, devs[1], {opening: 'op_1'})!;
  assert.ok(Math.abs(p.furniture.find(x => x.id === c.furn)!.w - 1.98) < 1e-6); // a roller blind covers the whole window
  unplace(p, r);
  assert.equal(
    p.furniture.some(x => x.id === r.furn),
    false,
  );
  assert.equal(recOf(p, 'climate.k'), null);
  p.furniture = p.furniture.filter(x => x.id !== c.furn);
  assert.equal(recOf(p, 'cover.k3'), null); // the item was deleted in “Furniture”: the device is not in the model
});

// A living room 4×3 with a window in its east wall and a glazed door (D-071) onto the balcony north of it, drawn from the
// balcony's side (edge 0 of the balcony runs along the living room's north wall).
const withBalcony = (window = true): Plan => ({
  ...emptyPlan(),
  rooms: [
    {
      id: 'l',
      name: 'Living room',
      area: 'living',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ],
    },
    {
      id: 'b',
      name: 'Balcony',
      area: 'balcony',
      polygon: [
        [0, 3.1],
        [4, 3.1],
        [4, 4.5],
        [0, 4.5],
      ],
    },
  ],
  openings: [
    ...(window
      ? [
          {
            id: 'w',
            kind: 'window' as const,
            at: {room: 'l', edge: 1, s0: 1, s1: 2.2, d: 0},
            bottom: 0.85,
            top: 2.4,
          },
        ]
      : []),
    {id: 'g', kind: 'door', at: {room: 'b', edge: 0, s0: 1, s1: 1.9, d: 0}, bottom: 0, top: 2.1, glass: true},
  ],
  devices: [],
});
const balconyBlind: HaDevice = {
  entity: 'cover.balcony_door',
  name: 'Balcony door blind',
  area: 'living',
  domain: 'cover',
  cls: 'blind',
};

test('a blind goes onto a glazed door, hung indoors even when the door is drawn from the balcony; a plain door takes none', () => {
  const p = withBalcony();
  const rec = placeOn(p, balconyBlind, {opening: 'g'})!;
  const blind = p.furniture.find(x => x.id === rec.furn)!;
  assert.ok(blind.y < 3 && blind.y > 2.8, `in the living room, at the door's wall: ${blind.y}`);
  assert.ok(blind.x > 1 && blind.x < 1.9, `across the door: ${blind.x}`);
  assert.equal(blind.z, 0, "a door's glass from the floor");
  assert.ok(moveTo(p, balconyBlind, {opening: 'w'}), 'and onto the window');
  assert.ok(moveTo(p, balconyBlind, {opening: 'g'}), 'and back');
  p.openings[1].glass = false;
  assert.equal(moveTo(p, balconyBlind, {opening: 'g'}), false);
  assert.equal(placeOn(p, {...balconyBlind, entity: 'cover.x'}, {opening: 'g'}), null);
});

test('auto: a blind already on the balcony door is bound to the device named for it; a room with only a glazed door gets its cover there', () => {
  const p = withBalcony();
  p.furniture.push(
    {id: 'f1', model: 'blind', x: 1.45, y: 2.92, w: 0.9, d: 0.06, h: 2.2, z: 0, rot: 0},
    {id: 'f2', model: 'blind', x: 3.92, y: 1.6, w: 1.2, d: 0.06, h: 1.6, z: 0.8, rot: 90},
  );
  autoPlace(p, [
    {entity: 'cover.window', name: 'Living room blind', area: 'living', domain: 'cover', cls: 'blind'},
    balconyBlind,
  ]);
  assert.equal(recOf(p, 'cover.balcony_door')!.furn, 'f1');
  assert.equal(recOf(p, 'cover.window')!.furn, 'f2');
  assert.equal(p.furniture.length, 2, 'no new blind');
  const noWindow = withBalcony(false);
  autoPlace(noWindow, [balconyBlind]);
  const made = noWindow.furniture.find(x => x.id === recOf(noWindow, 'cover.balcony_door')!.furn)!;
  assert.ok(made.y < 3 && made.x > 1 && made.x < 1.9, `on the glazed door, indoors: ${made.x}, ${made.y}`);
});

test('a window drawn from the terrace\'s side is the room\'s within: its blind hangs there, not "no window"', () => {
  // the living room's only window is in the wall it shares with the balcony, drawn on the balcony's edge 0
  const p = withBalcony(false);
  p.openings = [
    {id: 'w', kind: 'window', at: {room: 'b', edge: 0, s0: 2.5, s1: 3.5, d: 0}, bottom: 0.85, top: 2.4},
  ];
  assert.equal(coverSpotsIn(p, p.rooms[0]), true);
  const blind: HaDevice = {
    entity: 'cover.living',
    name: 'Living room blind',
    area: 'living',
    domain: 'cover',
    cls: 'blind',
  };
  autoPlace(p, [blind]);
  const made = p.furniture.find(x => x.id === recOf(p, 'cover.living')!.furn)!;
  assert.ok(
    made.y < 3 && made.x > 2.5 && made.x < 3.5,
    `at the window, in the living room: ${made.x}, ${made.y}`,
  );
});

test('state: air conditioner, covers, opening, for 3D', () => {
  const p = plan();
  autoPlace(p, devs);
  const E: Record<string, HassEntityState> = {
    'climate.k': {state: 'heat', attributes: {temperature: 25, current_temperature: 22}},
    'cover.k1': {state: 'open', attributes: {current_position: 40}},
    'cover.k2': {state: 'closed', attributes: {}},
    'binary_sensor.door': {state: 'on', attributes: {}},
  };
  const L = liveScene(p, {devices: () => devs, entity: e => E[e] || null});
  assert.deepEqual(
    L.climate.map(c => [c.id, c.on, c.tone]),
    [['climate.k', true, 'heat']],
  );
  assert.equal(L.open.get(recOf(p, 'cover.k1')!.furn!), 0.4);
  assert.equal(L.open.get(recOf(p, 'cover.k2')!.furn!), 0);
  assert.deepEqual(
    L.contacts.map(c => [c.id, c.opening, c.open, c.n.map(v => v + 0)]),
    [['binary_sensor.door', 'op_2', true, [0, 1]]],
  );
  assert.equal(acView({state: 'unavailable'}).ok, false);
  assert.equal(coverView({state: 'open', attributes: {}}).pos, 100);
});

test('dragged: an air conditioner moves along the wall as the same item, a cover onto a window at its width, a sensor only onto an opening of its kind', () => {
  const p = plan();
  p.openings.push({
    id: 'op_3',
    kind: 'window',
    at: {room: 'k', edge: 1, s0: 0.5, s1: 2.5, d: 0},
    bottom: 0.85,
    top: 2.4,
  });
  autoPlace(p, devs);
  const ac = p.furniture.find(f => f.id === recOf(p, 'climate.k')!.furn)!;
  ac.color = 'graphite';
  assert.ok(moveTo(p, devs[0], {room: 'k', edge: 3, t: 2}));
  assert.ok(ac.x < 0.3 && Math.abs(ac.y - 1) < 1e-6 && ac.color === 'graphite' && p.furniture.includes(ac));
  const b = p.furniture.find(f => f.id === recOf(p, 'cover.k1')!.furn)!;
  assert.ok(moveTo(p, devs[2], {opening: 'op_3'}));
  assert.ok(Math.abs(b.w - 1.98) < 1e-6 && b.x > 3.5);
  assert.equal(moveTo(p, devs[4], {opening: 'op_3'}), false);
  assert.equal(recOf(p, 'binary_sensor.door')!.opening, 'op_2');
  assert.equal(moveTo(p, devs[2], {opening: 'op_2'}), false); // a cover onto a door: no
});

test('a floor thermostat heats its room without a split; gates, a wicket gate, a damper are not covers; a garage door’s opener goes on its door', () => {
  const heat = {entity: 'climate.floor', name: 'Floor heating', area: 'kitchen', domain: 'climate'};
  const split = {entity: 'climate.a', name: 'Climate', area: 'kitchen', domain: 'climate'};
  const E: Record<string, HassEntityState> = {
    'climate.floor': {state: 'heat', attributes: {hvac_modes: ['off', 'heat']}},
    'climate.a': {state: 'cool', attributes: {hvac_modes: ['off', 'cool', 'heat']}},
  };
  assert.equal(deviceKind(heat, E['climate.floor']), 'heat');
  assert.equal(deviceKind(split, E['climate.a']), 'ac');
  assert.equal(deviceKind(heat), 'heat');
  assert.equal(deviceKind({domain: 'climate', name: 'Air conditioner in the boiler room'}), 'ac'); // without a state: by name
  for (const c of [{cls: 'gate', name: 'Gate'}, {cls: 'damper'}, {cls: 'awning'}, {name: 'Wicket gate'}])
    assert.equal(deviceKind({domain: 'cover', ...c}), null, JSON.stringify(c));
  // a garage door's opener (D-148): on its door, open or shut, as the door's sensor is; a blind in the garage is a blind
  for (const c of [
    {cls: 'garage', name: 'Garage'},
    {cls: 'garage', name: 'Main entrance'},
    {name: 'Garage door'},
    {cls: 'door', name: 'Гараж'}, // allow-cyrillic
  ])
    assert.equal(deviceKind({domain: 'cover', ...c}), 'contact', JSON.stringify(c));
  assert.notEqual(deviceKind({domain: 'cover', name: 'Garage blind'}), 'contact');
  const p = plan();
  const gate = {entity: 'cover.gate', name: 'Gate', area: 'kitchen', domain: 'cover', cls: 'gate'};
  assert.equal(
    autoPlace(p, [heat, split, gate], e => E[e] || null),
    2,
  );
  assert.equal(recOf(p, 'climate.floor')?.floorRoom, 'k');
  assert.equal(recOf(p, 'cover.gate'), null);
});

test('a terrace, garden or garage door contact finds its door; a central thermostat gets no split on the wall (homes check, D-061)', () => {
  // a kitchen with a door into the hallway and one out; a garage with a wide gate and a side door
  const p = migrate({
    rooms: [
      {
        id: 'k',
        name: 'Kitchen',
        area: 'kitchen',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3],
        ],
      },
      {
        id: 'h',
        name: 'Hallway',
        area: 'hall',
        polygon: [
          [4.1, 0],
          [6, 0],
          [6, 3],
          [4.1, 3],
        ],
      },
      {
        id: 'g',
        name: 'Garage',
        area: 'garage',
        polygon: [
          [6.1, 0],
          [12, 0],
          [12, 3],
          [6.1, 3],
        ],
      },
    ],
    openings: [
      {kind: 'door', a: [4.05, 1], b: [4.05, 1.8]},
      {kind: 'door', a: [1, 3], b: [1.9, 3]},
      {kind: 'door', a: [7, 0], b: [9.4, 0]},
      {kind: 'door', a: [12, 1], b: [12, 1.9]},
    ],
  });
  const ids = p.openings.map(o => o.id);
  const devs = [
    {
      entity: 'binary_sensor.terrace_door',
      name: 'Terrace door',
      area: 'kitchen',
      domain: 'binary_sensor',
      cls: 'door',
    },
    {
      entity: 'binary_sensor.garage',
      name: 'Garage door',
      area: 'garage',
      domain: 'binary_sensor',
      cls: 'garage_door',
    },
    {entity: 'climate.ecobee', name: 'Ecobee Thermostat', area: 'hall', domain: 'climate'},
  ];
  const ent = (e: string): HassEntityState | null =>
    e === 'climate.ecobee'
      ? {state: 'heat_cool', attributes: {hvac_modes: ['off', 'heat', 'cool', 'heat_cool']}}
      : null;
  assert.equal(deviceKind(devs[2], ent(devs[2].entity)), 'ac');
  autoPlace(p, devs, ent);
  assert.equal(recOf(p, 'binary_sensor.terrace_door')?.opening, ids[1], 'the kitchen’s only door out');
  assert.equal(recOf(p, 'binary_sensor.garage')?.opening, ids[2], 'the wide gate');
  assert.ok(!recOf(p, 'climate.ecobee'), 'a central thermostat: nothing hung on the wall');
  assert.ok(!p.furniture.some(f => f.model === 'aircon'));
});

test('by hand: three roller blinds onto one window share it as sections, left to right; one taken away — the two share it again', () => {
  const p = plan();
  const blinds = [1, 2, 3].map(i => devs.find(d => d.entity === 'cover.k' + i)!);
  for (const d of blinds) assert.ok(placeOn(p, d, {opening: 'op_1'}));
  const items = blinds.map(d => p.furniture.find(f => f.id === recOf(p, d.entity)!.furn)!);
  // the window is 2 m wide: three sections of about 2/3 m, side by side, not on top of each other
  assert.ok(
    items.every(f => Math.abs(f.w - (2 / 3 - 0.02)) < 1e-3),
    items.map(f => f.w).join(),
  );
  const xs = items.map(f => f.x).sort((a, b) => a - b);
  assert.ok(xs[1] - xs[0] > 0.6 && xs[2] - xs[1] > 0.6, xs.join());
  unplace(p, recOf(p, 'cover.k2')!);
  const left = [1, 3].map(i => p.furniture.find(f => f.id === recOf(p, 'cover.k' + i)!.furn)!);
  assert.ok(
    left.every(f => Math.abs(f.w - (1 - 0.02)) < 1e-3),
    left.map(f => f.w).join(),
  );
});

test('three roller blinds an older editor stacked on one window, each the whole window wide: they share it as sections', () => {
  const p = plan();
  const blinds = [1, 2, 3].map(i => devs.find(d => d.entity === 'cover.k' + i)!);
  for (const d of blinds) assert.ok(placeOn(p, d, {opening: 'op_1'}));
  // as an older editor left them: every one the whole window wide, at the same place
  const items = blinds.map(d => p.furniture.find(f => f.id === recOf(p, d.entity)!.furn)!);
  for (const f of items) Object.assign(f, {x: items[0].x, y: items[0].y, w: 1.98});
  assert.equal(shareStackedCovers(p), 1);
  assert.ok(
    items.every(f => Math.abs(f.w - (2 / 3 - 0.02)) < 1e-3),
    items.map(f => f.w).join(),
  );
  const xs = items.map(f => f.x);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], xs.join()); // in the order they were placed, left to right
  assert.equal(shareStackedCovers(p), 0, 'shared once: the next time nothing changes');
});

// Two rooms side by side, each with an air conditioner the video showed; the rooms were linked to the wrong areas at first.
const twoRooms = (bedroomUnit = true): Plan => {
  const square = (x0: number): [number, number][] => [
    [x0, 0],
    [x0 + 4, 0],
    [x0 + 4, 3],
    [x0, 3],
  ];
  const unit = (id: string, x: number) => ({id, model: 'aircon', x, y: 0.2, w: 0.8, d: 0.2, h: 0.3, rot: 0});
  return {
    ...emptyPlan(),
    rooms: [
      {id: 'a', name: 'Kitchen', area: 'kitchen', polygon: square(0)},
      {id: 'b', name: 'Bedroom', area: 'bedroom', polygon: square(4)},
    ],
    furniture: bedroomUnit ? [unit('ac_a', 2), unit('ac_b', 6)] : [unit('ac_a', 2)],
    devices: [],
  };
};
const units: HaDevice[] = [
  {entity: 'climate.kitchen', name: 'Air conditioner', area: 'kitchen', domain: 'climate'},
  {entity: 'climate.bedroom', name: 'Air conditioner', area: 'bedroom', domain: 'climate'},
];

test('rooms swapped by hand: their devices move to the furniture of their own area, nothing else changes', () => {
  const p = twoRooms();
  autoPlace(p, units, () => null, {seenOnly: true});
  assert.equal(recOf(p, 'climate.kitchen')!.furn, 'ac_a');
  // the user swaps the two rooms' areas in Link rooms
  p.rooms[0].area = 'bedroom';
  p.rooms[1].area = 'kitchen';
  const furnitureBefore = structuredClone(p.furniture);
  assert.equal(replaceAfterRelink(p, p.rooms, units), 2);
  assert.equal(recOf(p, 'climate.kitchen')!.furn, 'ac_b');
  assert.equal(recOf(p, 'climate.bedroom')!.furn, 'ac_a');
  assert.deepEqual(p.furniture, furnitureBefore);
  // asked again, nothing is off any more
  assert.equal(replaceAfterRelink(p, p.rooms, units), 0);
});

test('a device whose own area has no free item keeps the place it had; rooms not relinked are not looked at', () => {
  const p = twoRooms(false);
  autoPlace(p, units, () => null, {seenOnly: true});
  p.rooms[0].area = 'bedroom';
  p.rooms[1].area = 'kitchen';
  assert.equal(replaceAfterRelink(p, p.rooms, units), 0);
  assert.equal(recOf(p, 'climate.kitchen')!.furn, 'ac_a');
  const q = twoRooms();
  autoPlace(q, units, () => null, {seenOnly: true});
  q.rooms[0].area = 'bedroom';
  q.rooms[1].area = 'kitchen';
  assert.equal(replaceAfterRelink(q, [], units), 0);
  assert.equal(recOf(q, 'climate.kitchen')!.furn, 'ac_a');
});

test('a garage door’s opener and sensor (D-148): onto the door drawn as a garage door; the opener says how far it is open in 3D', () => {
  // a garage with a wide door out that is not marked, a narrower one marked as the garage door, and a window
  const p = migrate({
    rooms: [
      {
        id: 'g',
        name: 'Garage',
        area: 'garage',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 4],
          [0, 4],
        ],
      },
    ],
    openings: [
      {kind: 'door', a: [0.5, 0], b: [3.5, 0]},
      {kind: 'door', a: [6, 0.8], b: [6, 3.2], garage: true},
      {kind: 'window', a: [2, 4], b: [3.5, 4]},
    ],
  });
  const [wide, marked, window] = p.openings.map(o => o.id);
  const opener: HaDevice = {
    entity: 'cover.garage',
    name: 'Door',
    area: 'garage',
    domain: 'cover',
    cls: 'garage',
  };
  const sensor: HaDevice = {
    entity: 'binary_sensor.garage',
    name: 'Garage door',
    area: 'garage',
    domain: 'binary_sensor',
    cls: 'garage_door',
  };
  autoPlace(p, [opener, sensor]);
  assert.equal(recOf(p, 'cover.garage')?.opening, marked, 'the door drawn as a garage door, not the widest');
  assert.equal(
    recOf(p, 'binary_sensor.garage')?.opening,
    wide,
    'the marked one is taken: the widest door out',
  );
  // by hand: onto a door only
  assert.equal(placeOn(p, opener, {opening: window}), null);
  assert.ok(placeOn(p, opener, {opening: marked}));
  placeOn(p, sensor, {opening: marked});
  const states: Record<string, HassEntityState> = {
    'cover.garage': {state: 'opening', attributes: {current_position: 40}},
    'binary_sensor.garage': {state: 'on', attributes: {}},
  };
  const ha = {devices: () => [sensor, opener], entity: (e: string) => states[e] || null};
  assert.deepEqual(liveScene(p, ha).garages, [{opening: marked, open: 0.4, heading: 1}]);
  assert.deepEqual(liveScene(p, ha).doors, [], 'a garage door has no leaf');
  p.devices!.reverse();
  assert.deepEqual(
    liveScene(p, ha).garages,
    [{opening: marked, open: 0.4, heading: 1}],
    'whichever is bound first',
  );
  p.devices!.reverse();
  // its open label is there as a sensor's is
  assert.deepEqual(
    liveScene(p, ha).contacts.map(c => [c.id, c.open]),
    [
      ['cover.garage', true],
      ['binary_sensor.garage', true],
    ],
  );
  // the sensor alone: open or shut; an opener HA does not answer for: shut
  states['cover.garage'] = {state: 'unavailable', attributes: {}};
  assert.deepEqual(liveScene(p, {...ha, devices: () => [sensor]}).garages, [{opening: marked, open: 1}]);
  assert.deepEqual(liveScene(p, {...ha, devices: () => [opener]}).garages, [
    {opening: marked, open: 0, heading: 0},
  ]);
  // a door that is not a garage door: its sensor shows "Open", nothing lifts
  delete p.openings[1].garage;
  assert.deepEqual(liveScene(p, ha).garages, []);
  // but it has a leaf, open while either says so (D-149)
  assert.deepEqual(liveScene(p, ha).doors, [
    {opening: marked, open: false},
    {opening: marked, open: true},
  ]);
  assert.deepEqual(liveScene(p, ha).windows, []);
  // on a window the sensor opens its sashes (D-152), and it is no door
  p.openings[1].kind = 'window';
  const onWindow = liveScene(p, {...ha, devices: () => [sensor]});
  assert.deepEqual([onWindow.doors, onWindow.windows], [[], [{opening: marked, open: true}]]);
  assert.equal(onWindow.contacts[0].kind, 'window');
});

test('a garage door’s opener or sensor put on a door wide enough for a car makes it a garage door (D-148); a narrow door stays a door', () => {
  // a garage beside a hallway: a wide door out, a narrow side door out, and the door into the hallway
  const p = migrate({
    rooms: [
      {
        id: 'g',
        name: 'Garage',
        area: 'garage',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 4],
          [0, 4],
        ],
      },
      {
        id: 'h',
        name: 'Hallway',
        area: 'hall',
        polygon: [
          [6.1, 0],
          [9, 0],
          [9, 4],
          [6.1, 4],
        ],
      },
    ],
    openings: [
      {kind: 'door', a: [0.5, 0], b: [3, 0], leaf: false},
      {kind: 'door', a: [0, 1], b: [0, 1.9]},
      {kind: 'door', a: [6.05, 2], b: [6.05, 2.9]},
    ],
  });
  const [wide, side, inner] = p.openings;
  const opener: HaDevice = {
    entity: 'cover.garage',
    name: 'Garage door',
    area: 'garage',
    domain: 'cover',
    cls: 'garage',
  };
  autoPlace(p, [opener]);
  assert.equal(recOf(p, 'cover.garage')?.opening, wide.id);
  assert.equal(wide.garage, true, 'the opener made it a garage door');
  assert.equal(wide.leaf, undefined, 'with a door in it');
  assert.equal(wide.swing, 0, 'lifting into the garage');
  // by hand onto a narrow door: it stays a door, the opener only says open or shut
  assert.ok(moveTo(p, opener, {opening: side.id}));
  assert.equal(side.garage, undefined);
  assert.ok(placeOn(p, opener, {opening: inner.id}));
  assert.equal(inner.garage, undefined, 'the door into the house is not a garage door');
  // a plain door sensor leaves a wide door as it is
  delete wide.garage;
  const doorSensor: HaDevice = {
    entity: 'binary_sensor.door',
    name: 'Door',
    area: 'garage',
    domain: 'binary_sensor',
    cls: 'door',
  };
  assert.ok(placeOn(p, doorSensor, {opening: wide.id}));
  assert.equal(wide.garage, undefined);
});

test('a room binding survives export, moving to a missing room is a no-op and deleting the room frees it', () => {
  const home = plan();
  const floor = {entity: 'climate.floor', domain: 'climate', name: 'Underfloor heating', area: 'kitchen'};
  assert.equal(
    autoPlace(home, [floor], () => null, {seenOnly: true}),
    0,
  );
  assert.equal(autoPlace(home, [floor]), 1);
  const copy = readPlan(JSON.stringify(home));
  assert.equal(recOf(copy, floor.entity)?.floorRoom, 'k');
  assert.equal(bindAppliance(copy, floor, {floorRoom: 'missing'}), false);
  assert.equal(bindAppliance(copy, {...floor, entity: 'climate.second'}, {floorRoom: 'k'}), false);
  assert.equal(recOf(copy, floor.entity)?.floorRoom, 'k');
  assert.deepEqual(copy.furniture, []);
  removeRoom(copy, 'k');
  assert.deepEqual(copy.devices, []);
  assert.equal(recOf(copy, floor.entity), null);
});

test('two thermostats wait for their owner, and a heater under a window leaves room for the blind', () => {
  const home = plan();
  const heater = {entity: 'climate.radiator', domain: 'climate', area: 'kitchen', name: 'Radiator'};
  const radiator = wallAppliance(
    home,
    {id: 'rad', model: 'radiator', x: 1, y: 1, w: 1, h: 0.5, d: 0.1, rot: 0},
    {room: 'k', edge: 2, t: 2},
  )!;
  assert.ok(radiator.y > 2.7 && radiator.y < 3);
  home.furniture.push(radiator);
  assert.equal(autoPlace(home, [heater, {...heater, entity: 'climate.other'}]), 0);
  const blind = {entity: 'cover.blind', domain: 'cover', area: 'kitchen', name: 'Blind', cls: 'blind'};
  assert.equal(autoPlace(home, [heater, blind]), 2);
  assert.equal(recOf(home, heater.entity)?.furn, radiator.id);
  assert.ok(recOf(home, blind.entity)?.made);
  unplace(home, recOf(home, heater.entity)!);
  assert.ok(home.furniture.includes(radiator));
});

test('a fan can change models without losing a user model or taking a switch’s item', () => {
  const home = plan();
  const fan = {entity: 'fan.room', domain: 'fan', area: 'kitchen', name: 'Fan'};
  const item = {id: 'grille', model: 'ventGrille', x: 1, y: 1, w: 0.4, h: 0.2, d: 0.08, rot: 0};
  const other = {...item, id: 'other', model: 'fan'};
  home.furniture.push(other);
  home.switches = [{entity: 'switch.fan', furn: other.id}];
  assert.equal(autoPlace(home, [fan]), 0);
  assert.ok(bindAppliance(home, fan, {item, made: true}));
  assert.equal(bindAppliance(home, fan, {item: other}), false);
  assert.equal(recOf(home, fan.entity)?.furn, item.id);
  home.switches = [];
  assert.ok(bindAppliance(home, fan, {item: other}));
  assert.deepEqual(home.furniture, [other]);
  unplace(home, recOf(home, fan.entity)!);
  assert.deepEqual(home.furniture, [other]);
});

test('what a piece of furniture is linked to: its device, else the switch that powers it, else the entity it shows', () => {
  const devices = [{id: 'd1', entity: 'climate.bedroom', furn: 'aircon'}];
  const switches = [
    {entity: 'switch.kettle', furn: 'kettle'},
    {entity: 'switch.hood', furn: 'aircon'},
  ];
  const linked = {devices, switches};
  assert.equal(entityOfItem(linked, {id: 'aircon', displayEntity: 'sensor.bedroom'}), 'climate.bedroom');
  assert.equal(entityOfItem(linked, {id: 'kettle'}), 'switch.kettle');
  assert.equal(entityOfItem(linked, {id: 'display', displayEntity: 'sensor.bedroom'}), 'sensor.bedroom');
  assert.equal(entityOfItem(linked, {id: 'sofa'}), undefined);
  assert.equal(entityOfItem({devices: []}, {id: 'kettle'}), undefined);
});
