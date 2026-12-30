import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {floorLayers, groupReadings, defaultComfort, validComfort} from './room-map.ts';
import {wallBounce} from './room-tint.ts';
import {aoUniforms, withAO} from './surfaces.ts';
import {installRoomLightMask} from './card/room-light-mask.ts';
import {fitsReading, placeReadings} from './marker-layout.ts';
import type {HaSensor, Room, SensorContext} from './types.ts';

const meter = (entity: string, unit: string, area = 'kitchen'): HaSensor => ({
  name: entity,
  entity,
  unit,
  area,
  cls: 'temperature',
  device: null,
});
const sensors: SensorContext = {areas: [], sensors: [], state: () => null};
test('climate maps compare each reading with its nearest limit and show differences in the house unit', () => {
  const ctx = {...sensors, sensors: [meter('cold', '°C'), meter('warm', '°F')]};
  const room = (id: string, temperature: number, humidity: number, co2: number) => {
    const sensor = (v: number) => ({entity: id, v, lvl: 0, text: ''});
    return {id, sens: {t: sensor(temperature), h: sensor(humidity), co2: sensor(co2)}};
  };
  const cold = room('cold', 19.3, 39, 0);
  const warm = room('warm', 78.6, 62, 1240);
  const layers = floorLayers([cold, warm], ctx);
  const temperature = layers.get('t')!;
  const humidity = layers.get('h')!;
  const air = layers.get('co2')!;
  assert.deepEqual(temperature.rooms.get('cold')?.deviation, {direction: 'below', amount: '0.7°C'});
  assert.deepEqual(temperature.rooms.get('warm')?.deviation, {direction: 'above', amount: '1.89°C'});
  assert.deepEqual(humidity.rooms.get('cold')?.deviation, {direction: 'below', amount: '1%'});
  assert.deepEqual(humidity.rooms.get('warm')?.deviation, {direction: 'above', amount: '2%'});
  assert.equal(air.rooms.get('cold')?.deviation, undefined);
  assert.deepEqual(air.rooms.get('warm')?.deviation, {direction: 'above', amount: '240 ppm'});
  const limits = {...defaultComfort, low: 19.3, dry: 39, wet: 62, co2: 1240};
  const adjusted = floorLayers([cold, room('warm', 75.2, 62, 1240)], ctx, limits);
  for (const metric of ['t', 'h', 'co2'] as const)
    for (const reading of adjusted.get(metric)!.rooms.values()) assert.equal(reading.deviation, undefined);
  // An upstairs floor containing only a Fahrenheit sensor still follows the whole demo home.
  assert.equal(floorLayers([warm], ctx).get('t')?.rooms.get('warm')?.label, '25.89°C');
  const allF = floorLayers([warm], {...sensors, sensors: [meter('warm', '°F')]}).get('t')!;
  assert.equal(allF.average, '78.6°F');
  assert.equal(allF.rooms.get('warm')?.deviation?.amount, '3.4°F');
  assert.equal(allF.fromHome, false);
  const near = floorLayers([room('cold', 19.98, 60.2, 1000)], ctx);
  assert.equal(near.get('t')?.rooms.get('cold')?.label, '19.98°C');
  assert.equal(near.get('h')?.rooms.get('cold')?.label, '60.2%');
  assert.equal(near.get('h')?.rooms.get('cold')?.deviation?.amount, '0.2%');
  assert.equal(near.get('co2')?.rooms.get('cold')?.deviation, undefined);
});

test('the climate map reaches furniture even without lamps and shares the wall texture without double lighting', () => {
  const scene = new THREE.Scene();
  const shading = aoUniforms();
  const furniture = new THREE.MeshStandardMaterial();
  const wall = withAO(new THREE.MeshStandardMaterial(), shading, true);
  for (const material of [wall, furniture]) scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  installRoomLightMask(scene, [], scene, false, null, null, shading);
  for (const material of [wall, furniture]) {
    const shader = {...THREE.ShaderLib.standard, uniforms: {}} as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    assert.equal(shader.uniforms.htClimate, shading.htClimate);
    assert.equal(shader.uniforms.htAoB, shading.htAoB);
    assert.equal(shader.uniforms.htAoBox, shading.htAoBox);
    assert.match(shader.fragmentShader, /#include <colorspace_fragment>[\s\S]*htClimate > 0/);
    assert.equal(shader.fragmentShader.match(/uniform sampler2D [^;]*htAoB;/g)?.length, 1);
  }
});
test('each wall face takes the light on its side, preserving shadow and floor data on updates', () => {
  const shading = aoUniforms();
  const pixels = new Uint8Array(4 * 3 * 4).fill(91);
  shading.htAoB.value = new THREE.DataTexture(pixels, 4, 3);
  shading.htAoBox.value.set(-2, -1, 1 / 4, 1 / 3);
  const rooms: Room[] = [
    {
      id: 'hall',
      polygon: [
        [-2, -1],
        [1, -1],
        [1, 2],
        [0, 2],
        [0, 0],
        [-1, 0],
        [-1, 2],
        [-2, 2],
      ],
    },
    {
      id: 'bath',
      polygon: [
        [-1, 0],
        [0, 0],
        [0, 2],
        [-1, 2],
      ],
    },
  ];
  const light = (x: number, y: number): number => {
    const at = 4 * (y * 4 + x);
    assert.equal(pixels[at], 91);
    assert.equal(pixels[at + 1], 91);
    return pixels[at + 2] * 256 + pixels[at + 3];
  };
  wallBounce(
    shading,
    rooms,
    new Map([
      ['bath', {color: '#0000ff', ceiling: 2.1}],
      ['hall', {color: '#ff0000', ceiling: 4.5}],
    ]),
  );
  assert.equal(light(0, 1), 0xf00f);
  assert.equal(light(1, 1), 0x00f0);
  assert.equal(light(2, 1), 0xf00f);
  assert.equal(light(3, 1), 0);
  const version = shading.htAoB.value.version;
  wallBounce(shading, rooms, new Map([['bath', {color: '#00ff00', ceiling: 2.6}]]));
  assert.ok(shading.htAoB.value.version > version);
  assert.equal(light(0, 1), 0);
  assert.equal(light(1, 1), 0x0f03);
  wallBounce(shading, rooms, null);
});

test('comfort settings reject malformed, inverted and impossible ranges', () => {
  assert.ok(validComfort(defaultComfort));
  for (const bad of [null, {}, '23']) assert.equal(validComfort(bad), false);
  for (const patch of [{low: 24}, {dry: -1}, {wet: 101}, {co2: NaN}, {high: Infinity}, {dry: 60}, {co2: 0}]) {
    assert.equal(validComfort({...defaultComfort, ...patch}), false);
  }
});

test('filtering keeps the floor mean, excludes missing readings and reopens the list when all return to normal', () => {
  const reading = (v: number) => ({entity: 'temperature', v, lvl: 0, text: ''});
  const items = [21.3, 20.8, 22.8, 24.7, 19.8, 20.4, 19.3, NaN].map((value, i) => ({
    id: String(i),
    sens: {t: reading(value)},
  }));
  const ctx = {...sensors, sensors: [meter('temperature', '°C')]};
  const data = floorLayers(items, ctx).get('t')!;
  assert.equal(data.average, '21.3°C');
  const result = groupReadings(items, data, true);
  assert.equal(result.filtered, true);
  assert.equal(result.missing.length, 1);
  assert.deepEqual(
    result.outside.map(x => x.reading.value),
    [24.7, 19.8, 19.3],
  );
  const normal = floorLayers(items, ctx, {...defaultComfort, low: 19.3, high: 24.7}).get('t')!;
  const all = groupReadings(items, normal, true);
  assert.equal(all.filtered, false);
  assert.equal(all.allNormal, true);
  assert.equal(all.inside.length, 7);
  assert.ok(all.inside.every(x => x.reading.color === '#999999'));
  const empty = floorLayers(items, ctx).get('co2')!;
  assert.equal(empty.average, '—');
  assert.equal(groupReadings(items, empty, true).allNormal, false);
  const co2 = [720, 1240, Infinity].map((v, i) => ({id: String(i), sens: {co2: reading(v)}}));
  assert.equal(floorLayers(co2, ctx).get('co2')!.average, '980 ppm');
});

test('labels stay in a roomy polygon and point back from a free spot around notches or controls', () => {
  const label = {x: 90, y: 90, width: 72, height: 36};
  assert.equal(
    fitsReading(
      label,
      [
        [0, 0],
        [180, 0],
        [180, 180],
        [0, 180],
      ],
      4,
    ),
    true,
  );
  assert.equal(
    fitsReading(label, [
      [0, 0],
      [180, 0],
      [180, 180],
      [95, 180],
      [95, 90],
      [85, 90],
      [85, 180],
      [0, 180],
    ]),
    false,
  );
  assert.equal(
    fitsReading(label, [
      [70, 0],
      [110, 0],
      [110, 180],
      [70, 180],
    ]),
    false,
  );
  const [inside] = placeReadings([label], [180, 180], []);
  assert.equal(inside?.slot, 0);
  const [beside] = placeReadings(
    [{...label, leader: true}],
    [180, 180],
    [{x: 90, y: 36, width: 180, height: 72}],
  );
  assert.ok(beside && beside.y > label.y + label.height / 2);
});

test('a compact plan fits seven full Fahrenheit readings clear of the toolbar and each other', () => {
  const pins = [
    [90, 193, 49],
    [160, 207, 49],
    [80, 133, 60],
    [111, 122, 49],
    [116, 151, 60],
    [158, 148, 49],
    [190, 155, 60],
  ].map(([x, y, width], index) => ({x, y, width, height: 44, leader: index !== 0}));
  const spots = placeReadings(pins, [294, 259], [{x: 147, y: 58, width: 294, height: 116}]);
  for (const [i, spot] of spots.entries()) {
    assert.ok(spot && spot.y - spot.height / 2 >= 116);
    for (const other of spots.slice(0, i)) {
      assert.ok(
        other &&
          (Math.abs(spot.x - other.x) >= (spot.width + other.width) / 2 ||
            Math.abs(spot.y - other.y) >= (spot.height + other.height) / 2),
      );
    }
  }
});
