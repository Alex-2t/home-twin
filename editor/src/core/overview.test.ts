import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  overview,
  KIND_NAME,
  roomKind,
  roomClimate,
  homeRange,
  inHomeTemperature,
  roomPower,
  roomDevices,
  kindName,
  localRoomName,
  numberAlike,
  outdoorKind,
} from './overview.ts';
import type {HaArea, HaSensor, HassEntityState, Outline, Plan, SensorContext} from './types.ts';

const sq = (x: number, y: number, w: number, h: number): Outline => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
// HA's sensors as the overview reads them (without the names it does not read)
const sensors = [
  {entity: 'sensor.bed_t', area: 'bedroom', device: 'd1', cls: 'temperature', unit: '°C'},
  {entity: 'sensor.bed_h', area: 'bedroom', device: 'd1', cls: 'humidity', unit: '%'},
  {entity: 'sensor.bed_co2', area: 'bedroom', device: 'd2', cls: 'carbon_dioxide', unit: 'ppm'},
  {entity: 'sensor.wall_t', area: 'kitchen', device: 'd3', cls: 'temperature', unit: '°C'},
  {entity: 'sensor.kitchen_t', area: 'kitchen', device: 'd4', cls: 'temperature', unit: '°C'},
  {entity: 'sensor.fridge_t', area: 'kitchen', device: 'd5', cls: 'temperature', unit: '°C'},
] as HaSensor[];
const states: Partial<Record<string, number>> = {
  'sensor.bed_t': 21.46,
  'sensor.bed_h': 37,
  'sensor.bed_co2': 1200,
  'sensor.wall_t': 23,
  'sensor.kitchen_t': 22,
  'sensor.fridge_t': 4,
};
const ctx: SensorContext = {
  sensors,
  areas: [{area_id: 'bedroom'}, {area_id: 'kitchen'}] as HaArea[], // without the names the overview does not read
  state: e => states[e] ?? null,
};
// The lists the overview reads; the lamps leave out their points and segments, which it does not read.
const plan = (): Pick<Plan, 'rooms' | 'lights' | 'sensors'> =>
  ({
    rooms: [
      {id: 'r1', name: 'Bedroom', area: 'bedroom', polygon: sq(0, 0, 4, 3)},
      {id: 'r2', area: 'kitchen', polygon: sq(4, 0, 3, 3)},
      {id: 'r3', solid: true, polygon: sq(7, 0, 1, 1)},
      {id: 'r4', polygon: sq(8, 0, 1, 1)},
    ],
    lights: [
      {id: 'a', room: 'r1', placed: true, h: 2.6, on: true},
      {id: 'b', room: 'r1', placed: true, kind: 'strip', on: false},
      {id: 'c', room: 'r1', placed: true, with: 'a'},
      {id: 'd', room: 'r2', placed: true, draft: true},
      {id: 'e', room: 'r2', placed: false},
    ],
    sensors: [{id: 's1', entity: 'sensor.wall_t', room: 'r2'}],
  }) as Pick<Plan, 'rooms' | 'lights' | 'sensors'>;
const AREA_NAMES: Partial<Record<string, string>> = {kitchen: 'Kitchen'};

test('overview: rooms in plan order, without solid and unnamed ones; lights: placed ones, without parts and drafts', () => {
  const o = overview(plan(), ctx, id => (id ? AREA_NAMES[id] : undefined));
  assert.deepEqual(
    o.map(r => [r.id, r.name, r.kind]),
    [
      ['r1', 'Bedroom', 'bed'],
      ['r2', 'Kitchen', 'kitchen'],
    ],
  );
  assert.deepEqual(
    o[0].lamps.map(l => [l.id, l.form, l.on]),
    [
      ['a', 'ceiling', true],
      ['b', 'strip', false],
    ],
  );
  assert.equal(o[0].lit, 1);
  assert.deepEqual(o[1].lamps, []);
});

test('room climate: a sensor on this room’s wall comes first, otherwise the best sensor of the area; the fridge is never picked', () => {
  const p = plan();
  const [r1, r2] = p.rooms;
  const c1 = roomClimate(p, r1, ctx);
  assert.equal(c1.t!.entity, 'sensor.bed_t');
  assert.equal(c1.h!.text, '37%');
  assert.equal(c1.co2!.lvl, 1);
  assert.equal(roomClimate(p, r2, ctx).t!.entity, 'sensor.wall_t'); // placed on the kitchen wall
  p.sensors = [];
  assert.notEqual(roomClimate(p, r2, ctx).t!.entity, 'sensor.fridge_t');
  assert.deepEqual(roomClimate(p, {id: 'x', area: 'none', polygon: []}, ctx), {});
});

test('a room outdoors is named by what it is, not all "Balcony"; names that read the same are numbered', () => {
  const asIs = (text: string): string => text;
  assert.equal(kindName('front garden', asIs), 'Garden');
  assert.equal(kindName('rear terrace', asIs), 'Terrace');
  assert.equal(kindName('balcony', asIs), 'Balcony');
  // a British plan's side return (home-mwdn9wlb's patio, renamed so, was built as a room with walls)
  assert.equal(roomKind('Side return'), 'balcony');
  assert.equal(kindName('Side return', asIs), 'Patio');
  assert.equal(kindName('courtyard', asIs), 'Patio');
  assert.equal(kindName('лоджия', asIs), 'Loggia'); // allow-cyrillic: a room name from a Russian plan
  assert.equal(kindName('patio', asIs), 'Patio');
  assert.equal(kindName('bedroom', asIs), 'Bedroom');
  assert.equal(localRoomName('Rear Porch/Utility', asIs), 'Porch/Utility room');
  assert.equal(localRoomName('Bedroom 2', asIs), 'Bedroom 2');
  assert.deepEqual(numberAlike(['Bedroom', 'Kitchen', 'Bedroom']), ['Bedroom 1', 'Kitchen', 'Bedroom 2']);
  assert.deepEqual(numberAlike(['Garden', 'Terrace']), ['Garden', 'Terrace']);
});

test('room kind from name and id; home temperature range; room power button', () => {
  assert.equal(roomKind('Kids bedroom'), 'kids');
  assert.equal(roomKind('Kitchen-living room'), 'kitchen');
  assert.equal(roomKind('WC'), 'bath');
  assert.equal(roomKind('', 'bathroom'), 'bath');
  assert.equal(roomKind('Living room'), 'living');
  assert.equal(roomKind('Pantry'), 'storage');
  assert.equal(roomKind('Room'), 'room');
  assert.equal(roomKind('En-suite'), 'bath');
  assert.equal(roomKind('en-suite shower room'), 'bath');
  assert.equal(roomKind('Ensuite'), 'bath');
  const o = overview(plan(), ctx);
  assert.deepEqual(homeRange(o), [21.46, 23]);
  assert.equal(homeRange([]), null);
  // a terrace's and a sauna's readings are not the home's
  assert.equal(inHomeTemperature('Roof Terrace'), false);
  assert.equal(inHomeTemperature('Balcony'), false);
  assert.equal(inHomeTemperature('Sauna'), false);
  assert.equal(inHomeTemperature('Сауна'), false); // allow-cyrillic: a Russian room name
  assert.equal(inHomeTemperature('Bedroom'), true);
  assert.equal(inHomeTemperature(null), true);
  assert.deepEqual(
    roomPower([
      {id: 'a', on: true},
      {id: 'b', on: false},
    ]),
    {on: false, ids: ['a', 'b']},
  );
  assert.deepEqual(roomPower([{id: 'a', on: false}]), {on: true, ids: ['a']});
});

test('room devices: an air conditioner and a thermostat with a setpoint, covers in name order, a contact sensor; not from other areas', () => {
  const D = [
    {entity: 'climate.a', name: 'Air conditioner', area: 'bedroom', domain: 'climate'},
    {entity: 'climate.f', name: 'Floor heating', area: 'bedroom', domain: 'climate'},
    {entity: 'cover.2', name: 'Blind 2', area: 'bedroom', domain: 'cover', cls: 'blind'},
    {entity: 'cover.1', name: 'Blind 1', area: 'bedroom', domain: 'cover', cls: 'blind'},
    {entity: 'cover.g', name: 'Gate', area: 'bedroom', domain: 'cover', cls: 'gate'},
    {entity: 'binary_sensor.w', name: 'Window', area: 'bedroom', domain: 'binary_sensor', cls: 'window'},
    {entity: 'climate.k', name: 'Kitchen', area: 'kitchen', domain: 'climate'},
  ];
  const E: Partial<Record<string, HassEntityState>> = {
    'climate.a': {state: 'cool', attributes: {hvac_modes: ['off', 'cool'], temperature: 22}},
    'climate.f': {state: 'heat', attributes: {hvac_modes: ['off', 'heat'], temperature: 27}},
    'cover.1': {state: 'open', attributes: {current_position: 100}},
    'cover.2': {state: 'closed', attributes: {current_position: 0}},
    'binary_sensor.w': {state: 'on', attributes: {}},
  };
  const d = roomDevices(plan().rooms[0], {devices: () => D, entity: e => E[e] || null});
  assert.deepEqual(
    d.acs.map(a => [a.title, a.kind, a.temp, a.name]),
    [
      ['Air conditioner', 'ac', 22, 'Cool'],
      ['Floor heating', 'heat', 27, 'Heat'],
    ],
  );
  assert.deepEqual(
    d.covers.map(c => [c.name, c.pos, c.blind]),
    [
      ['Blind 1', 100, true],
      ['Blind 2', 0, true],
    ],
  );
  assert.deepEqual(
    d.contacts.map(c => [c.name, c.open]),
    [['Window', true]],
  );
});

test('a garage door’s opener is a contact with its opener’s state (D-148); one in no area shows in the room of the door it is on', () => {
  const room = plan().rooms[0];
  const opener = {
    entity: 'cover.garage',
    name: 'Garage door',
    area: 'bedroom',
    domain: 'cover',
    cls: 'garage',
  };
  const E: Partial<Record<string, HassEntityState>> = {
    'cover.garage': {state: 'opening', attributes: {current_position: 30}},
  };
  const ha = (devices: (typeof opener)[]) => ({devices: () => devices, entity: (e: string) => E[e] || null});
  const byArea = roomDevices(room, ha([opener]));
  assert.deepEqual(
    byArea.contacts.map(c => [c.name, c.open, c.opener?.pos, c.opener?.moving]),
    [['Garage door', true, 30, true]],
  );
  // set up with no area, put on a door of this room: here all the same, and only once
  const noArea = {...opener, area: ''};
  const placed = {
    lights: [],
    openings: [{id: 'door', kind: 'door' as const, at: {room: room.id, edge: 0, s0: 0.5, s1: 3, d: 0}}],
    devices: [{id: 'd1', entity: 'cover.garage', opening: 'door'}],
  };
  assert.deepEqual(
    roomDevices(room, ha([noArea]), placed).contacts.map(c => c.entity),
    ['cover.garage'],
  );
  assert.deepEqual(roomDevices(room, ha([opener]), placed).contacts.length, 1);
  // not on a door of this room: not here
  placed.openings[0].at.room = 'elsewhere';
  assert.deepEqual(roomDevices(room, ha([noArea]), placed).contacts, []);
});

// Every room name the editor gives, in every language, is known back as its kind (home-mwdhlwq4: a storage room named by
// the catalog category's Russian word was of no kind again; "Balcón", "Pátio", "Hal" were not known either).
test('a room named by its kind in any language is that kind again', async () => {
  const {LANGS, setLang, t} = await import('../i18n/i18n.ts');
  for (const [lang] of LANGS) {
    setLang(lang);
    for (const [kind, key] of Object.entries(KIND_NAME))
      if (kind !== 'room') assert.equal(roomKind(t(key)), kind, `${lang} ${kind} ${t(key)}`);
    for (const outdoors of ['loggia', 'rear terrace', 'patio', 'front garden', 'porch'])
      assert.equal(roomKind(kindName(outdoors, t)), 'balcony', `${lang} ${kindName(outdoors, t)}`);
  }
  setLang('en');
});

// The AI build (home-mwdqg2dp, a Russian owner's build) showed "Sitting room" and "Utility room" in English: no kind knew
// them. Common rooms have kinds of their own now, and a plan's other English words and a British plan's letters name the kind
// they mean.
test('common rooms have kinds of their own: a utility room, a boiler room, a dressing room, a dining room, a garage', () => {
  assert.equal(roomKind('Utility room'), 'utility');
  assert.equal(roomKind('Utility'), 'utility');
  assert.equal(roomKind('Laundry'), 'utility');
  assert.equal(roomKind('Laundry room'), 'utility');
  assert.equal(roomKind('Boiler room'), 'boiler');
  assert.equal(roomKind('Plant room'), 'boiler');
  assert.equal(roomKind('Dressing room'), 'dressing');
  assert.equal(roomKind('Walk-in closet'), 'dressing');
  assert.equal(roomKind('Walk-in wardrobe'), 'dressing');
  assert.equal(roomKind('Walk-in-closet'), 'dressing');
  assert.equal(roomKind('Dining room'), 'dining');
  assert.equal(roomKind('Dining'), 'dining');
  assert.equal(roomKind('Garage'), 'garage');
  assert.equal(roomKind('Double garage'), 'garage');
  // a garage is a room indoors: walls to the ceiling, no railings (not the outdoor kind)
  assert.notEqual(roomKind('Garage'), 'balcony');
});

test('a combined name keeps the kind that comes first, as before; a closet, a pantry, a dining terrace stay what they were', () => {
  assert.equal(roomKind('Kitchen/Dining'), 'kitchen');
  assert.equal(roomKind('Kitchen-dining room'), 'kitchen');
  assert.equal(roomKind('Living/dining room'), 'living');
  assert.equal(roomKind('Reception/Dining Room'), 'living');
  assert.equal(roomKind('Lounge/diner'), 'living');
  assert.equal(roomKind('Dining terrace'), 'balcony');
  assert.equal(roomKind('Dining hall'), 'hall');
  assert.equal(roomKind('Closet'), 'storage');
  assert.equal(roomKind('Pantry'), 'storage');
  assert.equal(roomKind('Storage/utility'), 'storage');
  assert.equal(roomKind('Walk-in shower'), 'bath');
  assert.equal(roomKind('Utility/WC'), 'bath');
  assert.equal(roomKind('Entrance porch'), 'balcony');
  assert.equal(roomKind('Master bedroom'), 'bed');
});

test("an American plan's letters for a bedroom name a bedroom, with a number or not", () => {
  for (const name of ['BR2', 'BR 3', 'BR', 'MBR', 'Bdrm', 'BDRM 2', 'BD3', 'br.4']) {
    assert.equal(roomKind(name), 'bed', name);
  }
  assert.equal(roomKind('Bath'), 'bath');
  assert.equal(roomKind('Brick store'), 'storage');
});

test("a plan's other English words name the kind they mean", () => {
  assert.equal(roomKind('Sitting room'), 'living');
  assert.equal(roomKind('Lounge'), 'living');
  assert.equal(roomKind('Reception room 2'), 'living');
  assert.equal(roomKind('Family room'), 'living');
  assert.equal(roomKind('Landing'), 'hall');
  assert.equal(roomKind('Entrance'), 'hall');
  assert.equal(roomKind('Foyer'), 'hall');
  assert.equal(roomKind('Box room'), 'bed');
  assert.equal(roomKind('Boxroom'), 'bed');
  assert.equal(roomKind('Guest room'), 'bed');
  assert.equal(roomKind('Playroom'), 'kids');
  assert.equal(roomKind('Library'), 'office');
  assert.equal(roomKind('Airing cupboard'), 'storage');
  assert.equal(roomKind('Store'), 'storage');
  assert.equal(roomKind('Larder'), 'storage');
  assert.equal(roomKind('Under-stairs cupboard'), 'storage');
  assert.equal(roomKind('Landing cupboard'), 'storage');
});

test("a British plan's letters for a cupboard name the storage kind, only when they are the whole name", () => {
  for (const letters of ['C', 'Cpd', 'Cupd', 'AC', 'C.', 'cpd 2'])
    assert.equal(roomKind(letters), 'storage', letters);
  assert.equal(roomKind('WIC'), 'dressing');
  // the overview passes the room's id and area after its name
  assert.equal(roomKind('C', undefined, 'r12'), 'storage');
  assert.equal(roomKind('C', 'kitchen', 'r12'), 'kitchen');
  // a letter inside a longer name is no cupboard
  assert.equal(roomKind('Room C'), 'room');
  assert.equal(roomKind('Block C'), 'room');
});

test("such a name reads in the owner's language, its number kept", async () => {
  const {LANGS, setLang, t} = await import('../i18n/i18n.ts');
  for (const [lang] of LANGS) {
    setLang(lang);
    assert.equal(localRoomName('Utility room', t), t('Utility room'), lang);
    assert.equal(localRoomName('Sitting room', t), t('Living room'), lang);
    assert.equal(localRoomName('Lounge/Dining room', t), `${t('Living room')}/${t('Dining room')}`, lang);
    assert.equal(localRoomName('Landing', t), t('Hallway'), lang);
    assert.equal(localRoomName('Box room 2', t), `${t('Bedroom')} 2`, lang);
    assert.equal(localRoomName('C', t), t('Storage|room'), lang);
    assert.equal(localRoomName('Boiler room', t), t('Boiler room'), lang);
    assert.equal(localRoomName('Dressing room', t), t('Dressing room'), lang);
    assert.equal(localRoomName('Garage', t), t('Garage'), lang);
    if (lang !== 'en') assert.notEqual(t('Utility room'), 'Utility room', lang);
  }
  setLang('ru');
  assert.equal(localRoomName('Utility room', t), 'Постирочная'); // allow-cyrillic: the Russian owner's build
  setLang('en');
});

test('a garage and a boiler room have a concrete floor in every language; a dining or dressing room parquet', async () => {
  const {floorGuess} = await import('./surfaces.ts');
  const {LANGS, setLang, t} = await import('../i18n/i18n.ts');
  for (const [lang] of LANGS) {
    setLang(lang);
    const floorOf = (name: string): string => floorGuess({id: 'r1', name: t(name), polygon: []});
    assert.equal(floorOf('Garage'), 'concrete', `${lang} ${t('Garage')}`);
    assert.equal(floorOf('Boiler room'), 'concrete', `${lang} ${t('Boiler room')}`);
    assert.equal(floorOf('Dining room'), 'wood', `${lang} ${t('Dining room')}`);
    assert.equal(floorOf('Dressing room'), 'wood', `${lang} ${t('Dressing room')}`);
  }
  setLang('en');
});

// A Danish home's rooms (the eleventh language): their kinds, joined words ("Dagligstue", "Grovkøkken", "Køkkenhave"), the
// outdoor kinds and the floor; Danish short words do not take an English or Italian name.
test('Danish room names: the kind, joined words too, the outdoor kind and the floor', async () => {
  const {floorGuess} = await import('./surfaces.ts');
  const kinds: Array<[string, string]> = [
    ['Soveværelse', 'bed'],
    ['Forældresoveværelse', 'bed'],
    ['Gæsteværelse', 'bed'],
    ['Børneværelse', 'kids'],
    ['Badeværelse', 'bath'],
    ['Gæstetoilet', 'bath'],
    ['Køkken-alrum', 'kitchen'],
    ['Grovkøkken', 'utility'],
    ['Bryggers', 'utility'],
    ['Vaskerum', 'utility'],
    ['Fyrrum', 'boiler'],
    ['Stue', 'living'],
    ['Dagligstue', 'living'],
    ['Spisestue', 'dining'],
    ['Gang', 'hall'],
    ['Entré', 'hall'],
    ['Forstue', 'hall'],
    ['Hjemmekontor', 'office'],
    ['Walk-in-closet', 'dressing'],
    ['Depotrum', 'storage'],
    ['Garage', 'garage'],
    ['Altan', 'balcony'],
    ['Køkkenhave', 'balcony'],
  ];
  for (const [name, kind] of kinds) assert.equal(roomKind(name), kind, name);
  const outdoors: Array<[string, string]> = [
    ['Loggia', 'loggia'],
    ['Terrasse', 'terrace'],
    ['Gårdhave', 'patio'],
    ['Have', 'garden'],
    ['Forhave', 'garden'],
    ['Overdækket terrasse', 'porch'],
    ['Udestue', 'porch'],
  ];
  for (const [name, kind] of outdoors) assert.equal(outdoorKind(name), kind, name);
  assert.equal(inHomeTemperature('Badstue'), false, 'a sauna');
  const floors: Array<[string, string]> = [
    ['Badeværelse', 'tile'],
    ['Vaskerum', 'tile'],
    ['Bryggers', 'concrete'],
    ['Kælder', 'concrete'],
    ['Fyrrum', 'concrete'],
    ['Køkken-alrum', 'wood'],
    ['Køkken', 'stone'],
    ['Græsplæne', 'grass'],
    ['Terrasse', 'stone'],
  ];
  for (const [name, floor] of floors) assert.equal(floorGuess({id: 'r1', name, polygon: []}), floor, name);
  // English and Italian names are not read as Danish words: an attic, a verb, a roof terrace, a big store
  assert.equal(roomKind('Loft'), 'room');
  assert.equal(roomKind('I have'), 'room');
  assert.equal(roomKind('Behave'), 'room');
  assert.equal(roomKind('Altana'), 'room');
  assert.equal(roomKind('Gangway'), 'room');
  assert.equal(roomKind('Store room'), 'storage');
  assert.equal(roomKind('Store værelse'), 'room', 'a Danish "big room", not a store');
});

test('overview: an unlinked room is listed only with a light, a reading or a device in it', () => {
  const p = plan();
  p.rooms.push(
    {id: 'cupboard', name: 'Room 7', polygon: sq(9, 0, 1, 1)},
    {id: 'den', name: 'Den', polygon: sq(10, 0, 3, 3)},
  );
  p.lights.push({id: 'f', room: 'den', placed: true, on: true} as Plan['lights'][number]);
  const ids = overview(p, ctx).map(r => r.id);
  assert.ok(!ids.includes('cupboard'), 'nothing to switch or read in the cupboard');
  assert.ok(ids.includes('den'), 'a lamp placed in it keeps the room on the panel');
  assert.ok(ids.includes('r1') && ids.includes('r2'), 'linked rooms stay');
});
