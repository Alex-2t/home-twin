import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  METRICS,
  pickAuto,
  recommend,
  rowNames,
  sensorItem,
  wallSpot,
  labelSize,
  layoutSensors,
  facing,
  WELL_SEEN,
  orphans,
  fitsAuto,
} from './sensors.ts';
import type {PlacedSensor, WallSpotContext} from './sensors.ts';
import {syncRuns} from './runs.ts';
import type {
  HaArea,
  HaSensor,
  Metric,
  Plan,
  PlanSensor,
  Point,
  Room,
  SensorContext,
  Vector,
} from './types.ts';

// (The ! below: what each test asks for is there — a quantity, a sensor, a spot, a label.)
const M = (k: string): Metric => METRICS.find(m => m.k === k)!;
const S: HaSensor[] = [
  {
    entity: 'sensor.plug_device_temperature',
    name: 'Plug Device temperature',
    area: 'kitchen',
    device: 'plug',
    cls: 'temperature',
    unit: '°C',
    cat: 'diagnostic',
  },
  {
    entity: 'sensor.fridge_temperature',
    name: 'Refrigerator',
    area: 'kitchen',
    device: 'fridge',
    cls: 'temperature',
    unit: '°C',
  },
  {
    entity: 'sensor.air_temperature',
    name: 'Air monitor Temperature',
    area: 'kitchen',
    device: 'air',
    cls: 'temperature',
    unit: '°C',
  },
  {
    entity: 'sensor.air_humidity',
    name: 'Air monitor Humidity',
    area: 'kitchen',
    device: 'air',
    cls: 'humidity',
    unit: '%',
  },
  {
    entity: 'sensor.air_co2',
    name: 'Air monitor CO2',
    area: 'kitchen',
    device: 'air',
    cls: 'carbon_dioxide',
    unit: 'ppm',
  },
  {
    entity: 'sensor.air_pm25',
    name: 'Air monitor PM2.5',
    area: 'kitchen',
    device: 'air',
    cls: 'pm25',
    unit: 'µg/m³',
  },
  {
    entity: 'sensor.stick_temperature',
    name: 'Thermometer',
    area: 'kitchen',
    device: 'stick',
    cls: 'temperature',
    unit: '°C',
  },
  {
    entity: 'sensor.kettle_power',
    name: 'Kettle Power',
    area: 'kitchen',
    device: 'kettle',
    cls: 'power',
    unit: 'W',
  },
];
const V: Record<string, number> = {
  'sensor.plug_device_temperature': 41,
  'sensor.fridge_temperature': 4.2,
  'sensor.air_temperature': 23.14,
  'sensor.air_humidity': 37.6,
  'sensor.air_co2': 1180,
  'sensor.air_pm25': 9,
  'sensor.stick_temperature': 22.8,
  'sensor.kettle_power': 1840,
};
const ctx = (areas: HaArea[] = [], sensors: HaSensor[] = S): SensorContext => ({
  sensors,
  areas,
  state: e => V[e] ?? null,
});
const kitchen: Room = {
  id: 'k',
  area: 'kitchen',
  polygon: [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ],
};
const plan = (
  sensors: PlanSensor[],
): Pick<Plan, 'rooms' | 'furniture' | 'lights' | 'openings' | 'sensors'> => ({
  rooms: [kitchen],
  furniture: [],
  lights: [],
  openings: [],
  sensors,
});

test('sensors: climate is suggested; diagnostic ones and the fridge are skipped; a climate sensor comes first', () => {
  assert.equal(pickAuto(M('t'), 'kitchen', ctx())!.entity, 'sensor.air_temperature'); // the device measures several quantities
  assert.deepEqual(
    recommend(plan([]), ctx()).map(x => x.entity),
    ['sensor.air_temperature', 'sensor.air_humidity', 'sensor.air_co2'],
  ); // PM2.5 and power only by hand
  assert.equal(
    pickAuto(
      M('t'),
      'kitchen',
      ctx(
        [],
        S.filter(s => s.device !== 'air'),
      ),
    )!.entity,
    'sensor.stick_temperature',
  ); // neither the plug nor the fridge
  assert.equal(
    pickAuto(
      M('t'),
      'kitchen',
      ctx(
        [],
        S.filter(s => s.device === 'fridge'),
      ),
    ),
    null,
  );
  assert.equal(
    pickAuto(
      M('t'),
      'kitchen',
      ctx([{area_id: 'kitchen', name: 'Kitchen', temperature_entity_id: 'sensor.stick_temperature'}]),
    )!.entity,
    'sensor.stick_temperature',
  ); // the area's own sensor in HA
});

test('sensors named in Danish: a fridge, outdoors, water, a battery are not room air; a room’s own sensor is', () => {
  const notRoomAir = [
    'Køleskab temperatur',
    'Fryser',
    'Udetemperatur',
    'Temperatur ude',
    'Udendørs fugtighed',
    'Vandtemperatur',
    'Gulvvarme temperatur',
    'Akvarium',
    'Batteri',
  ];
  for (const name of notRoomAir) assert.equal(fitsAuto({entity: 'sensor.x', name}), false, name);
  const roomAir = ['Stue temperatur', 'Soveværelse luftfugtighed', 'Badeværelse fugtighed'];
  for (const name of roomAir) assert.equal(fitsAuto({entity: 'sensor.x', name}), true, name);
  assert.equal(
    fitsAuto({entity: 'sensor.x', name: 'Temperatuur vandaag'}),
    true,
    'the Dutch "today" is no Danish water',
  );
});

test('sensors: caption and number; climate has its own format, the rest come with a unit', () => {
  const it = (e: string) => sensorItem({entity: e}, ctx());
  assert.deepEqual(it('sensor.air_temperature'), {label: 'TEMP.', text: '23.1°', lvl: 0, k: 1});
  assert.equal(it('sensor.air_co2')!.lvl, 1); // above 1000: ventilate
  assert.deepEqual(it('sensor.kettle_power'), {label: 'POWER', text: '1840 W', lvl: 0, k: 1});
  // digits twice as large make the label twice as big
  const a = labelSize([sensorItem({entity: 'sensor.air_co2'}, ctx())!]);
  const b = labelSize([sensorItem({entity: 'sensor.air_co2', k: 2}, ctx())!]);
  assert.ok(Math.abs(b.ws[0] - 2 * a.ws[0]) < 1e-9 && b.h > a.h * 1.7); // same padding
  assert.equal(sensorItem({entity: 'sensor.kettle_power', label: 'Kettle'}, ctx())!.label, 'KETTLE');
  assert.equal(it('sensor.gone'), null);
});

test('label spot: a visible wall without a window or tall furniture; placed by hand: the nearest wall', () => {
  const W = labelSize(
    ['sensor.air_temperature', 'sensor.air_humidity', 'sensor.air_co2'].map(e =>
      sensorItem({entity: e}, ctx())!,
    ),
  ).w;
  // the default camera looks from the southeast: the north wall (y = 3) and the west wall (x = 0) are visible
  let s = wallSpot(kitchen, {}, W)!;
  assert.equal(s.i, 2);
  assert.ok(Math.abs(s.c[1] - (3 - 0.05)) < 1e-9); // on the wall face, 5 cm from the axis
  s = wallSpot(kitchen, {openings: [{a: [0.3, 3], b: [3.7, 3], bottom: 0.9, top: 2.2}]}, W)!;
  assert.equal(s.i, 3); // a window on the north wall: the west wall
  s = wallSpot(
    kitchen,
    {
      openings: [{a: [0.3, 3], b: [3.7, 3], bottom: 0.9, top: 2.2}],
      furniture: [{x: 0.3, y: 1.5, w: 2.4, d: 0.6, h: 2.2, rot: 90, model: 'wardrobe'}],
    },
    W,
  )!;
  assert.ok(s.i !== 3 || Math.abs(s.t - 1.5) > 1.2); // not on the wardrobe
  s = wallSpot(kitchen, {furniture: [{x: 2, y: 2.7, w: 2, d: 0.5, h: 0.9, rot: 0, model: 'dresser'}]}, W)!;
  assert.equal(s.i, 2); // a low dresser is no obstacle
  const fairyLights = {
    id: 'fairy',
    name: 'Fairy lights',
    form: 'strip' as const,
    h: 1.95,
    points: [],
    segments: [
      [
        [0.2, 3],
        [3.8, 3],
      ],
    ] as Array<[[number, number], [number, number]]>,
  };
  s = wallSpot(kitchen, {lights: [fairyLights]}, W)!;
  assert.notEqual(s.i, 2); // fairy lights along the north wall at the label's height: another wall
  s = wallSpot(kitchen, {lights: [{...fairyLights, h: 2.6}]}, W)!;
  assert.equal(s.i, 2); // a strip under the ceiling is above the label
  s = wallSpot(kitchen, {}, W, [4, 1])!;
  assert.equal(s.i, 1);
  assert.ok(s.own);
});

test('plan labels: one per sensor, several in a row, a hand-placed one separately', () => {
  const L = layoutSensors(
    plan([
      {id: 'a', entity: 'sensor.air_temperature', room: 'k'},
      {id: 'b', entity: 'sensor.air_humidity', room: 'k'},
      {id: 'c', entity: 'sensor.kettle_power', room: 'k', at: [4, 1]},
    ]),
    ctx(),
  );
  assert.equal(L.length, 3);
  const [a, b] = ['a', 'b'].map(id => L.find(x => x.id === id)!);
  const c = L.find(x => x.id === 'c')!;
  assert.equal(a.i, b.i);
  assert.ok(Math.abs(b.t - a.t) > (a.w + b.w) / 2 - 1e-9); // side by side, no overlap
  const rt: Vector = [-a.n[1], a.n[0]];
  assert.ok((b.c[0] - a.c[0]) * rt[0] + (b.c[1] - a.c[1]) * rt[1] > 0); // temperature is to the left of humidity for whoever looks at the wall
  // the spot follows the home view and is static: a camera from the south puts the row on the south wall (i = 0), from the southeast on the north wall
  const at = (cam: Vector | undefined): number =>
    layoutSensors(plan([{id: 'a', entity: 'sensor.air_temperature', room: 'k'}]), ctx(), {cam})[0].i;
  assert.equal(at([0, 1]), 0);
  assert.equal(at(undefined), 2);
  assert.equal(c.i, 1);
  assert.ok(c.own); // on the east wall, where it was placed
  assert.equal(layoutSensors(plan([{id: 'x', entity: 'sensor.gone', room: 'k'}]), ctx()).length, 0);
});

test('a room seen from the other side: its readings come to a wall its view sees; seen already, or placed by hand, they stay', () => {
  const sensors: PlanSensor[] = [
    {id: 'a', entity: 'sensor.air_temperature', room: 'k'},
    {id: 'c', entity: 'sensor.kettle_power', room: 'k', at: [4, 1]},
  ];
  const wall = (env: Parameters<typeof layoutSensors>[2]): {a: number; c: number} => {
    const L = layoutSensors(plan(sensors), ctx(), env);
    return {a: L.find(x => x.id === 'a')!.i, c: L.find(x => x.id === 'c')!.i};
  };
  // the home view from the south puts the row on the south wall (i = 0); the room's view from the north has it near and cut
  const cam: Vector = [0, 1];
  assert.deepEqual(wall({cam}), {a: 0, c: 1});
  const turned = wall({cam, roomView: {room: 'k', cam: [0, -1]}});
  assert.equal(turned.c, 1); // placed by hand on the east wall: there still
  const L = layoutSensors(plan(sensors), ctx(), {cam, roomView: {room: 'k', cam: [0, -1]}});
  assert.ok(
    facing(
      L.find(x => x.id === 'a')!,
      [0, -1],
    ) > WELL_SEEN,
    'the row is on a wall the room view sees',
  );
  // a room view that sees the home view's wall, or another room's view: nothing moves; seen edge on, it moves
  assert.deepEqual(wall({cam, roomView: {room: 'k', cam: [0.6, 0.8]}}), {a: 0, c: 1});
  assert.notEqual(wall({cam, roomView: {room: 'k', cam: [1, 0.1]}}).a, 0);
  assert.deepEqual(wall({cam, roomView: {room: 'other', cam: [0, -1]}}), {a: 0, c: 1});
});

test('a cabinet run takes the walls it runs along: no label behind a sliding wardrobe set by its ends', () => {
  const P = {
    ...plan([{id: 'a', entity: 'sensor.air_temperature', room: 'k'}]),
    furniture: [
      {id: 'w', model: 'wardrobeRun', x: 0.3, y: 1.5, rot: 90, w: 2.9, d: 0.6, h: 2.3, color: 'white'},
    ],
  };
  syncRuns(P); // as the editor does: its ends along the west wall, its own rotation 0
  assert.equal(P.furniture[0].rot, 0);
  const west: Vector = [1, 0]; // seen from the east, the west wall (i = 3) is the one facing the view
  assert.notEqual(layoutSensors(P, ctx(), {cam: west})[0].i, 3);
  assert.equal(layoutSensors({...P, furniture: []}, ctx(), {cam: west})[0].i, 3);
});

test('sensors without a room: ask about climate sensors without an area; not about diagnostic ones, ones on a wall or “Don’t show” ones', () => {
  // (sensors without a device: device null)
  const free: HaSensor[] = [
    ...S,
    {
      entity: 'sensor.aqara_temperature',
      name: 'Aqara thermometer',
      area: null,
      device: null,
      cls: 'temperature',
      unit: '°C',
    },
    {
      entity: 'sensor.garage_temperature',
      name: 'Garage',
      area: 'garage',
      device: null,
      cls: 'temperature',
      unit: '°C',
    }, // the area is not on the plan
    {
      entity: 'sensor.plug2_temperature',
      name: 'Plug Device temperature',
      area: null,
      device: null,
      cls: 'temperature',
      unit: '°C',
      cat: 'diagnostic',
    },
    {entity: 'sensor.desk_power', name: 'Desk Power', area: null, device: null, cls: 'power', unit: 'W'},
  ];
  const c = {...ctx([], free)};
  assert.deepEqual(
    orphans(plan([]), c).map(s => s.entity),
    ['sensor.aqara_temperature', 'sensor.garage_temperature'],
  );
  assert.deepEqual(
    orphans(
      {
        ...plan([{id: 'a', entity: 'sensor.aqara_temperature', room: 'k'}]),
        sensorSkip: ['sensor.garage_temperature'],
      },
      c,
    ),
    [],
  );
});

test('sensor under a sensor: a column takes one place in the row, lower by its own height; a hand-placed one moves with the top one', () => {
  const P0 = [
    {id: 'a', entity: 'sensor.air_temperature', room: 'k'},
    {id: 'b', entity: 'sensor.air_humidity', room: 'k', under: 'a'},
    {id: 'c', entity: 'sensor.air_co2', room: 'k'},
  ];
  let L = layoutSensors(plan(P0), ctx());
  const g = (id: string): PlacedSensor => L.find(x => x.id === id)!;
  assert.ok(Math.hypot(g('a').c[0] - g('b').c[0], g('a').c[1] - g('b').c[1]) < 1e-9); // one point on the wall
  assert.ok(g('b').y < g('a').y - 0.3);
  assert.equal(g('a').col, g('b').col);
  assert.notEqual(g('c').col, g('a').col);
  assert.ok(Math.abs(g('a').y - g('c').y) < 1e-9); // columns hang from a common top
  // the top one was placed by hand: the lower one goes with it
  L = layoutSensors(plan([{...P0[0], at: [4, 1]}, P0[1]]), ctx());
  assert.ok(g('a').own && g('b').own);
  assert.equal(g('a').i, g('b').i);
  // a loop does not hang
  assert.equal(
    layoutSensors(
      plan([
        {id: 'a', entity: 'sensor.air_temperature', room: 'k', under: 'b'},
        {id: 'b', entity: 'sensor.air_humidity', room: 'k', under: 'a'},
      ]),
      ctx(),
    ).length,
    2,
  );
});

test('hand-placed labels next to each other do not overlap: the second shifts to a free spot on the same wall', () => {
  const L = layoutSensors(
    plan([
      {id: 'a', entity: 'sensor.air_temperature', room: 'k', at: [4, 1.5]},
      {id: 'b', entity: 'sensor.air_humidity', room: 'k', at: [4, 1.5]},
    ]),
    ctx(),
  );
  const [a, b] = L;
  assert.equal(a.i, b.i);
  assert.ok(Math.abs(a.t - b.t) >= (a.w + b.w) / 2);
});

test('moving the second toward the third: the neighbors stay on the wall, the free spot is kept after release', () => {
  const P = plan([
    {id: 'a', entity: 'sensor.air_temperature', room: 'k', at: [0.5, 3]},
    {id: 'b', entity: 'sensor.air_humidity', room: 'k', at: [1.9, 3]},
    {id: 'c', entity: 'sensor.air_co2', room: 'k', at: [2.05, 3]},
  ]);
  P.rooms = [
    {
      ...kitchen,
      polygon: [
        [0, 0],
        [2.5, 0],
        [2.5, 3],
        [0, 3],
      ],
    },
  ];
  const L = layoutSensors(P, ctx(), {moving: 'b'});
  const byId = (id: string): PlacedSensor => L.find(x => x.id === id)!;
  assert.ok(Math.abs(byId('a').c[0] - 0.5) < 1e-9);
  assert.ok(Math.abs(byId('c').c[0] - 2.05) < 1e-9);
  assert.ok(L.every(s => s.i === 2)); // CO₂ was not pushed onto a side wall out of view
  assert.ok(byId('a').c[0] < byId('b').c[0] && byId('b').c[0] < byId('c').c[0]);
  const b = byId('b');
  P.sensors[1].at = [b.c[0] - b.n[0] * 0.05, b.c[1] - b.n[1] * 0.05];
  const saved = layoutSensors(JSON.parse(JSON.stringify(P)), ctx());
  for (const s of saved) {
    assert.equal(s.i, byId(s.id).i);
    assert.deepEqual(s.c, byId(s.id).c);
  }
});

test('a neighbor’s wardrobe behind the partition does not take the wall (homes check, D-061)', () => {
  // a narrow room: the long walls are windows, the west one a door — only the east wall is left; behind it, in the next room, a wardrobe
  const room: Room = {
    id: 'a',
    polygon: [
      [0, 0],
      [3, 0],
      [3, 1.2],
      [0, 1.2],
    ],
  };
  const win = (a: Point, b: Point) => ({a, b, bottom: 0.85, top: 2.4, kind: 'window'});
  const ctx: WallSpotContext = {
    openings: [
      win([0.15, 0], [2.85, 0]),
      win([0.15, 1.2], [2.85, 1.2]),
      {a: [0, 0.2], b: [0, 1], bottom: 0, top: 2.1, kind: 'door'},
    ],
    furniture: [{id: 'w', model: 'wardrobe', x: 3.4, y: 0.6, rot: 90, w: 0.6, d: 0.6, h: 2.2}],
    lights: [],
    taken: [],
  };
  const sp = wallSpot(room, ctx, 0.6);
  assert.ok(sp, 'a spot on the east wall');
  assert.equal(sp.i, 1);
});

test('a row in its room says the quantity alone, unless two sensors there measure it; elsewhere the whole name', () => {
  const kitchen = {id: 'k', name: 'Kitchen', area: 'kitchen', polygon: []} as unknown as Room;
  const names = rowNames(S, kitchen);
  assert.equal(names.get('sensor.air_humidity'), 'Humidity');
  assert.equal(names.get('sensor.air_co2'), 'CO₂');
  assert.equal(
    names.get('sensor.air_temperature'),
    'Air monitor Temperature',
    'the thermometer measures it too',
  );
  assert.equal(names.get('sensor.fridge_temperature'), 'Refrigerator', 'not the room’s air');
  assert.equal(rowNames(S, null).get('sensor.air_humidity'), 'Air monitor Humidity', 'no room to tell it by');
});
