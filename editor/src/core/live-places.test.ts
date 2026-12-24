// The live places of an item from parts: what is wrong with one, what fits an entity, how they lie on the thing and look.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {makeObject} from './furniture3d.ts';
import {barShare, canShow, isLive, livePlaces, livePower, liveProblems, placeValue} from './live-places.ts';
import {samplePower} from './live-places-3d.ts';
import {settleLivePlaces} from './live-settle.ts';
import {liveReading} from './live-signal.ts';
import {checkItem, validateItem} from './parts.ts';
import {switchScene} from './switches.ts';
import type {Item3d} from './furniture3d.ts';
import type {SignalProfile} from './live-signal.ts';
import type {
  FurnitureItem,
  HassAttributes,
  HassEntityState,
  LiveDigits,
  LivePlace,
  PartsItem,
} from './types.ts';

const digits: LiveDigits = {
  kind: 'digits',
  at: [0, 0.4, 0.15],
  size: [0.16, 0.07],
  color: '#7dffb0',
  value: 'current_humidity',
  sample: '55%',
};

/** A dehumidifier: a body, a sloped lid with a light, and two blades behind a grille. */
const dryer = (live: unknown[] | undefined): PartsItem => ({
  w: 0.4,
  d: 0.3,
  h: 0.6,
  materials: {body: {color: '#f4f4f2'}, dark: {color: '#222222'}},
  parts: [
    {kind: 'box', mat: 'body', size: [0.4, 0.6, 0.3], at: [0, 0, 0]},
    {kind: 'box', mat: 'dark', size: [0.2, 0.02, 0.01], at: [0, 0.2, 0.14]},
    {
      kind: 'repeat',
      count: 2,
      step: [0, 0.03, 0],
      part: {kind: 'box', mat: 'dark', size: [0.2, 0.02, 0.01], at: [0, 0.2, 0.14]},
    },
  ],
  ...(live ? {live: live as LivePlace[]} : {}),
});

const state = (value: string, attributes: Record<string, unknown> = {}): HassEntityState => ({
  state: value,
  attributes: attributes as HassAttributes,
});
const onOff: SignalProfile = {onOff: true, values: []};
const number: SignalProfile = {
  onOff: false,
  values: [{key: 'state', what: 'humidity', unit: '%', sample: '55%'}],
};

test('what is wrong with a place is told to the one who draws; a plan with it still draws, without it', () => {
  assert.deepEqual(liveProblems(dryer([digits])), []);
  const wrong = [
    {kind: 'smoke', at: [0, 0, 0]},
    {...digits, size: [0, 1]},
    {...digits, color: 'green'},
    {kind: 'turn', at: [0, 0, 0], axis: 'w', parts: [7]},
    {kind: 'bar', at: [0, 0, 0], size: [1, 1], color: '#ffffff', min: 5},
  ];
  const problems = liveProblems(dryer(wrong));
  for (const words of [
    /live\[0\]: unknown kind "smoke"/,
    /live\[1\]: size/,
    /live\[2\]: color/,
    /axis/,
    /from 0 to 2/,
    /live\[4\]: min and max/,
  ])
    assert.ok(
      problems.some(problem => words.test(problem)),
      String(words),
    );
  const item = dryer([...wrong, digits]);
  assert.deepEqual(checkItem(item), []);
  assert.equal(validateItem(item).errors.length, problems.length);
  assert.deepEqual(livePlaces(item), [digits]);
  assert.equal(isLive(dryer(undefined)), false);
  assert.match(liveProblems(dryer(Array(7).fill(digits)))[0], /at most 6/);
});

test('a number needs digits or a bar; on and off a light, or a part that turns', () => {
  const light = {kind: 'light', at: [0, 0.5, 0.15], size: [0.02, 0.02], color: '#00ff00'};
  assert.equal(canShow(dryer([digits]), number), true);
  assert.equal(canShow(dryer([digits]), onOff), false);
  assert.equal(canShow(dryer([light]), onOff), true);
  assert.equal(canShow(dryer([light]), number), false);
  assert.equal(canShow(dryer([light]), {onOff: true, values: number.values}), true);
  assert.equal(canShow(dryer(undefined), onOff), false);
});

test('a place shows the value it was drawn for, or what another entity gives; a bar fills between its ends', () => {
  const humidifier = liveReading('humidifier.bath', state('on', {current_humidity: 61, humidity: 50}))!;
  assert.equal(placeValue(digits, humidifier)?.text, '61');
  const sensor = liveReading('sensor.bath', state('40', {unit_of_measurement: '%'}))!;
  assert.equal(placeValue(digits, sensor)?.text, '40');
  const bar = {kind: 'bar', at: [0, 0, 0], size: [0.1, 0.01], color: '#ffffff'} as const;
  assert.equal(barShare({...bar, at: [0, 0, 0], size: [0.1, 0.01]}, sensor.values.state), 0.4);
  assert.equal(
    barShare({...bar, at: [0, 0, 0], size: [0.1, 0.01], min: 30, max: 50}, sensor.values.state),
    0.5,
  );
});

test('a place a little off is laid on the surface under it, tilted with it; one past an edge is told of', () => {
  const sunk = settleLivePlaces(dryer([{...digits, at: [0, 0.4, 0.12]}]));
  assert.deepEqual(sunk.problems, []);
  assert.deepEqual((sunk.item.live![0] as LiveDigits).at, [0, 0.4, 0.15]);
  const askew = settleLivePlaces(dryer([{...digits, tilt: [-12, 0, 0]}])).item.live![0] as LiveDigits;
  assert.equal(askew.tilt, undefined);
  const top = settleLivePlaces(dryer([{...digits, at: [0, 0.61, 0], tilt: [-90, 0, 0]}])).item
    .live![0] as LiveDigits;
  assert.deepEqual(
    [top.at, top.tilt],
    [
      [0, 0.6, 0],
      [-90, 0, 0],
    ],
  );
  assert.match(settleLivePlaces(dryer([{...digits, at: [0.19, 0.4, 0.15]}])).problems[0], /past the edge/);
  assert.match(settleLivePlaces(dryer([{...digits, at: [0, 0.4, 2]}])).problems[0], /nothing of the thing/);
});

test('digits on a round tank stand before its foremost point', () => {
  const tank: PartsItem = {
    w: 0.4,
    d: 0.4,
    h: 1,
    materials: {body: {color: '#ffffff'}},
    parts: [{kind: 'cyl', mat: 'body', r: 0.2, h: 1, at: [0, 0, 0], seg: 64}],
    live: [{...digits, at: [0, 0.5, 0.17], size: [0.1, 0.05]}],
  };
  const {item, problems} = settleLivePlaces(tank);
  assert.deepEqual(problems, []);
  assert.ok(Math.abs((item.live![0] as LiveDigits).at[2] - 0.2) < 0.002);
});

/** The look's own meshes, those that show now. */
const shownMeshes = (object: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  object.traverseVisible(child => {
    if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial) found.push(child);
  });
  return found;
};

test('in 3D: digits only while there is a reading, a bar as long as its value, blades that turn', () => {
  const parts = dryer([
    digits,
    {kind: 'bar', at: [0, 0.3, 0.15], size: [0.2, 0.01], color: '#7dffb0', value: 'current_humidity'},
    {kind: 'turn', at: [0, 0.2, 0.14], axis: 'z', parts: [2]},
  ]);
  const item = {id: 'a', model: 'parts', parts, x: 0, y: 0, rot: 0, w: 0.8, d: 0.6, h: 1.2} as Item3d;
  const object = makeObject(item);
  assert.equal(shownMeshes(object).length, 0);
  const power = livePower(parts, 'humidifier.bath', () => state('on', {current_humidity: 25}))!;
  object.userData.setPower(true, power);
  const [, , fill] = shownMeshes(object);
  assert.equal(shownMeshes(object).length, 3);
  assert.equal(fill.scale.x, 0.25);
  // twice as large as it was drawn, and so are its places
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(shownMeshes(object)[0]);
  assert.ok(Math.abs(box.max.x - box.min.x - 0.32) < 0.001);
  const pivots = (): number[] => {
    const turned: number[] = [];
    object.traverse(child => child.rotation.z && turned.push(child.rotation.z));
    return turned;
  };
  assert.equal(pivots().length, 0);
  object.userData.tickPower(0.1);
  assert.equal(pivots().length, 1);
  const off = livePower(parts, 'humidifier.bath', () => state('off', {current_humidity: 25}))!;
  object.userData.setPower(false, off);
  assert.equal(shownMeshes(object).length, 0);
  const sample = samplePower(parts);
  object.userData.setPower(sample.on, sample);
  assert.equal(shownMeshes(object).length, 3);
});

test('a placed thing shows the entity it is linked to, whatever switch powers it', () => {
  const thing = {id: 'f1', model: 'parts', parts: dryer([digits]), displayEntity: 'sensor.bath'};
  const furniture = [thing] as unknown as FurnitureItem[];
  const read = (): HassEntityState => state('48', {unit_of_measurement: '%'});
  const scene = switchScene({furniture}, [], read);
  assert.equal(scene.power.get('f1')?.live?.values.state.text, '48');
  const plain = [{...thing, parts: dryer(undefined)}] as unknown as FurnitureItem[];
  assert.equal(switchScene({furniture: plain}, [], read).power.size, 0);
});
