// The windows with a window sensor (D-152): how a window is parted, which sashes open and which way, what is in their way, and
// what the 3D is given.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {DOOR_LEAF} from './door-leaf.ts';
import type {Doorway} from './door-leaf.ts';
import {openingOut} from './geometry.ts';
import type {LeafSurroundings} from './leaf-driver.ts';
import {lowerStoreys, openingsBelow, planWalls} from './plan-scene.ts';
import {migrate} from './plan.ts';
import {WINDOW_SASH, hangSashes, opensOutOfRoom, windowParts} from './window-sash.ts';
import {windowSashes} from './window-sash3d.ts';
import type {HaDevice, HassEntityState, Opening, Outline, PlacedOpening, Plan, Point} from './types.ts';

// a window along x in a wall whose faces are 5 and 20 cm from its line; its room is north of it (y up)
const windowOf = (width: number): Doorway => ({
  a: [1, 0],
  b: [1 + width, 0],
  outOfRoom: [0, -1],
  faceInRoom: 0.05,
  faceBeyond: 0.2,
});
const at = (width: number) => ({at: {room: 'r', edge: 0, s0: 1, s1: 1 + width, d: 0}});
const alwaysClear = (): boolean => true;
const ROOM_EDGE_METRES = 5;

test('a window is parted into sashes about a metre wide at most; the outer ones open', () => {
  const hinges = (width: number): Array<0 | 1 | null> => windowParts(width).map(part => part.hinge);
  assert.deepEqual(hinges(0.6), [0]);
  assert.deepEqual(hinges(1), [0]);
  assert.deepEqual(hinges(1.4), [0, 1]);
  assert.deepEqual(hinges(2.4), [0, null, 1]);
  assert.deepEqual(hinges(3.6), [0, null, null, 1]);
  for (const width of [0.4, 1.4, 2.4, 3.6]) {
    const parts = windowParts(width);
    const [first] = parts;
    const last = parts[parts.length - 1];
    assert.ok(Math.abs(first.from - WINDOW_SASH.frameShows) < 1e-9);
    assert.ok(Math.abs(width - last.to - WINDOW_SASH.frameShows) < 1e-9);
    for (const {from, to} of parts) assert.ok(Math.abs(to - from - (first.to - first.from)) < 1e-9);
  }
});

test('one sash hangs at the nearer corner of the room, or where it opens further', () => {
  const window = windowOf(0.6);
  const [sash] = hangSashes(at(0.6), window, false, ROOM_EDGE_METRES, alwaysClear);
  assert.deepEqual([sash.hinge, sash.tilts, sash.openDegrees], [0, false, DOOR_LEAF.openDegrees]);
  // the room's other corner is nearer
  assert.equal(hangSashes(at(0.6), window, false, 2, alwaysClear)[0].hinge, 1);
  // a cupboard at the near end, not quite at the wall
  const cupboard = (sashAt: Outline): boolean => sashAt.every(([x, y]) => x > 1.2 || y < 0.42);
  assert.equal(hangSashes(at(0.6), window, false, ROOM_EDGE_METRES, cupboard)[0].hinge, 1);
});

test('a sash with no room to swing tilts, and the one beside it swings', () => {
  const monitor = (sashAt: Outline): boolean => sashAt.every(([x]) => x > 1.7);
  const [left, right] = hangSashes(at(1.4), windowOf(1.4), false, ROOM_EDGE_METRES, monitor);
  assert.deepEqual([left.hinge, left.tilts, left.openDegrees], [0, true, WINDOW_SASH.tiltDegrees]);
  assert.deepEqual([right.hinge, right.tilts, right.openDegrees], [1, false, DOOR_LEAF.openDegrees]);
});

// a room 4 × 3 m with a balcony south of it
function home(): Plan {
  const room = (id: string, name: string, polygon: Point[]) => ({id, name, area: id, polygon});
  return migrate({
    rooms: [
      room('living', 'Living room', [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ]),
      room('balcony', 'Balcony', [
        [0, -1.5],
        [4, -1.5],
        [4, 0],
        [0, 0],
      ]),
    ],
    openings: [
      {id: 'inside', kind: 'window', a: [1, 0], b: [2.4, 0], bottom: 0.85, top: 2.4},
      {id: 'street', kind: 'window', a: [4, 1], b: [4, 1.8], bottom: 0.85, top: 2.4},
      {id: 'glazing', kind: 'window', a: [1, -1.5], b: [3.4, -1.5], bottom: 1, top: 2.4},
    ],
    furniture: [],
    lights: [],
  } as unknown as Parameters<typeof migrate>[0]);
}

/** The side of its wall a window opens to: north (into the living room), south, east or west. */
function opensTo(plan: Plan, id: string): [number, number] {
  const window = planWalls(plan).ops.find(opening => opening.id === id)!;
  const [x, y] = openingOut(plan.rooms, window);
  const out = opensOutOfRoom(window, plan.rooms, [x, y]);
  return (out ? [x, y] : [-x, -y]).map(each => Math.round(each) + 0) as [number, number];
}

test('a window opens into the home, whichever side of its wall it is drawn from', () => {
  const plan = home();
  assert.deepEqual(opensTo(plan, 'street'), [-1, 0]);
  assert.deepEqual(opensTo(plan, 'glazing'), [0, 1], "the balcony's own glazing: into the balcony");
  assert.deepEqual(opensTo(plan, 'inside'), [0, 1]);
  // the same window as the balcony's own: its room is on the wall's other side
  const window = plan.openings.find(({id}) => id === 'inside')!;
  const south = plan.rooms.find(({id}) => id === 'balcony')!.polygon.findIndex(([, y]) => y === 0);
  window.at = {room: 'balcony', edge: south, s0: 1.6, s1: 3, d: 0};
  assert.deepEqual(opensTo(plan, 'inside'), [0, 1]);
});

/** A window of the plan in 3D: its meshes in a facade of the home, and its sashes. */
function drawn(id: string, isClear: () => boolean = alwaysClear) {
  const plan = home();
  const window: PlacedOpening = planWalls(plan).ops.find(opening => opening.id === id)!;
  const model = new THREE.Group();
  const facade = new THREE.Group();
  const pane = new THREE.Group();
  model.add(facade);
  const around: LeafSurroundings = {
    rooms: plan.rooms,
    openings: [window],
    home: model,
    facadeOf: () => facade,
    lookOf: () => null,
    faceOf: () => 0.05,
    isClear,
    stillPane: () => pane,
    glass: new THREE.MeshStandardMaterial(),
  };
  const sashes = windowSashes(() => 0);
  sashes.rebuild(around);
  return {sashes, facade, pane, set: (open: boolean) => sashes.setStates([{opening: id, open}], true)};
}
const boxOf = (object: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(object);

test('shut, a window fills its hole in the wall; open, its sashes stand in the room, and hide with their wall', () => {
  const {sashes, facade, pane, set} = drawn('street');
  assert.equal(facade.children.length, 0, 'no sensor: the pane of glass alone');
  assert.equal(pane.visible, true);
  set(false);
  assert.equal(pane.visible, false, 'its sashes have their own glass');
  const shut = boxOf(facade);
  const near = (actual: number, expected: number): void =>
    assert.ok(Math.abs(actual - expected) < 0.002, `${actual} is not ${expected}`);
  near(shut.min.y, 0.85);
  near(shut.max.y, 2.4);
  // the plan's y is three's −z
  near(shut.min.z, -1.8);
  near(shut.max.z, -1);
  set(true);
  const reach = 4 - 0.05 - boxOf(facade).min.x;
  assert.ok(reach > 0.65 && reach < 0.8, `a sash 0.74 m wide stands ${reach} m into the room`);
  sashes.setStates([], true);
  assert.equal(facade.children.length, 0, 'the sensor is gone');
  assert.equal(pane.visible, true);
});

test('a tilted window leans into the room by its top', () => {
  const {facade, set} = drawn('street', () => false);
  set(true);
  const reach = 4 - 0.05 - boxOf(facade).min.x;
  const lean = Math.sin(THREE.MathUtils.degToRad(WINDOW_SASH.tiltDegrees)) * (2.4 - 0.85);
  assert.ok(Math.abs(reach - lean) < 0.06, `${reach} m, not ${lean}`);
  assert.ok(boxOf(facade).max.y <= 2.4 + 1e-6);
});

test('the whole home: the windows and doors of the floors under the top one follow their own sensors', () => {
  const plan = home();
  plan.openings.push(
    {id: 'front', kind: 'door', a: [0, 1], b: [0, 1.9], bottom: 0, top: 2.1} as unknown as Opening,
    {
      id: 'car',
      kind: 'door',
      garage: true,
      a: [0.5, 3],
      b: [3, 3],
      bottom: 0,
      top: 2.1,
    } as unknown as Opening,
  );
  const sensorOn = (entity: string) => [{id: 'd1', entity, opening: 'street'}];
  const ground = {...plan, id: 'ground', name: 'Ground floor', level: 0};
  // each floor numbers its openings by itself: the same id is another window upstairs
  const upstairs = migrate({
    ...structuredClone(plan),
    storey: {id: 'top', name: 'Upper floor', level: 1},
    devices: sensorOn('binary_sensor.top'),
    storeys: [
      {
        ...structuredClone(ground),
        devices: [
          ...sensorOn('binary_sensor.ground'),
          {id: 'd2', entity: 'binary_sensor.front', opening: 'front'},
          {id: 'd3', entity: 'binary_sensor.car', opening: 'car'},
        ],
      },
    ],
  } as unknown as Parameters<typeof migrate>[0]);
  const states: Record<string, string> = {
    'binary_sensor.top': 'off',
    'binary_sensor.ground': 'on',
    'binary_sensor.front': 'on',
    'binary_sensor.car': 'on',
  };
  const ha = {
    devices: () =>
      Object.keys(states).map(
        entity => ({entity, name: entity, area: null, domain: 'binary_sensor', cls: 'window'}) as HaDevice,
      ),
    entity: (entity: string) => ({state: states[entity], attributes: {}}) as HassEntityState,
  };
  assert.deepEqual(openingsBelow(upstairs, ha), [
    {
      floor: 'ground',
      windows: [{opening: 'street', open: true}],
      doors: [{opening: 'front', open: true}],
      garages: [{opening: 'car', open: 1}],
    },
  ]);
  // and each looks as its floor's own plan has it
  const [ground3d] = lowerStoreys(upstairs, 'stacked');
  assert.equal(ground3d.whole?.doorLooks.length, ground3d.openings.length);
  assert.ok(ground3d.whole?.doorLooks.some(look => look !== null));
});
