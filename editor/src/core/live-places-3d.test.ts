import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {makeObject} from './furniture3d.ts';
import {digitsLayout} from './live-digits.ts';
import type {Item3d} from './furniture3d.ts';
import type {LivePlaces, PlacesView} from './live-places-3d.ts';
import type {SwitchPower} from './switches.ts';
import type {LivePlace, PartsItem} from './types.ts';

/** A font whose every character is as wide. */
const CHARACTER_WIDTH = 0.6;
const widthOf = (text: string, size: number): number => text.length * CHARACTER_WIDTH * size;

test('a unit stands beside the digits on a wide display, under them on a square one', () => {
  const co2 = {text: '1180', unit: 'ppm'};
  assert.equal(digitsLayout(co2, [600, 100], widthOf).isUnder, false);
  const square = digitsLayout(co2, [200, 130], widthOf);
  assert.equal(square.isUnder, true);
  assert.ok(square.unitSize < square.size / 2);
});

test('a percent sign and digits with no unit stay on one line', () => {
  assert.equal(digitsLayout({text: '68', unit: '%'}, [100, 100], widthOf).isUnder, false);
  assert.equal(digitsLayout({text: '21.5°', unit: ''}, [100, 100], widthOf).isUnder, false);
});

test('a long unit leaves the digits larger than a short one of its size would', () => {
  const box: [number, number] = [240, 100];
  const long = digitsLayout({text: '9', unit: 'µg/m³'}, box, widthOf);
  assert.ok(long.unitSize < long.size * 0.5);
  const used = widthOf('9', long.size) + (long.isUnder ? 0 : widthOf('µg/m³', long.unitSize));
  assert.ok(used <= box[0]);
});

test('whatever the reading, it stays on the display', () => {
  const readings = [
    {text: '9', unit: 'µg/m³'},
    {text: '1.8', unit: 'kW'},
    {text: '1,8', unit: 'kW'},
    {text: '– –', unit: ''},
    {text: '12345', unit: 'kWh'},
  ];
  const boxes: [number, number][] = [
    [45, 19],
    [28, 28],
    [20, 60],
  ];
  for (const {text, unit} of readings)
    for (const [width, height] of boxes) {
      const {size, unitSize, isUnder} = digitsLayout({text, unit}, [width, height], widthOf);
      const comma = text.includes(',') && !isUnder ? size * 0.16 : 0;
      const tail = Math.max(comma, unit.includes('g') ? unitSize * 0.22 : 0);
      const sides = [widthOf(text, size), widthOf(unit, unitSize)];
      assert.ok((isUnder ? Math.max(...sides) : sides[0] + sides[1]) <= width);
      assert.ok(size * 0.72 + tail + (isUnder ? unitSize * 0.72 : 0) <= height);
    }
});

// ---------- what cannot be made out costs nothing ----------
/** A box whose front has digits 3 cm high, a bar and a light, and a fan's two blades. */
const dryer: PartsItem = {
  w: 0.4,
  d: 0.3,
  h: 0.6,
  materials: {white: {color: '#ffffff'}, grey: {color: '#888888'}},
  parts: [
    {kind: 'box', size: [0.4, 0.6, 0.3], at: [0, 0.3, 0], mat: 'white'},
    {kind: 'box', size: [0.2, 0.02, 0.01], at: [0, 0.2, 0.15], mat: 'grey'},
    {kind: 'box', size: [0.02, 0.2, 0.01], at: [0, 0.2, 0.15], mat: 'grey'},
  ],
  live: [
    {kind: 'digits', at: [0, 0.5, 0.15], size: [0.12, 0.04], color: '#ffffff', sample: '55%'},
    {kind: 'bar', at: [0, 0.4, 0.15], size: [0.12, 0.006], color: '#7dffb0'},
    {kind: 'light', at: [0.15, 0.55, 0.15], size: [0.008, 0.008], color: '#00ff00'},
    {kind: 'turn', at: [0, 0.2, 0.15], axis: 'z', parts: [1, 2]},
  ] satisfies LivePlace[],
};

const humidity = (number: number): SwitchPower => ({
  on: true,
  ok: true,
  icon: 'power',
  live: {isShown: true, values: {state: {number, text: String(number), unit: '%', min: 0, max: 100}}},
});

/** Looked at from its front, so many pixels to a metre; turned: from its back. */
function seen(pixelsPerMetre: number, turned: boolean = false, view: Partial<PlacesView> = {}): PlacesView {
  const toCamera = new THREE.Matrix4().makeRotationY(turned ? Math.PI : 0);
  return {toCamera, pixelsPerMetre, isSeen: true, isClose: pixelsPerMetre > 300, ...view};
}

function placed(): {places: LivePlaces; drawn: () => number; draw: () => void; object: THREE.Group} {
  const {w, d, h} = dryer;
  const item = {id: 'a', model: 'parts', parts: dryer, x: 0, y: 0, rot: 0, w, d, h} as Item3d;
  const object = makeObject(item);
  const live: THREE.Object3D[] = [];
  object.traverse(child => {
    const {material} = child as THREE.Mesh;
    if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.SpriteMaterial)
      live.push(child);
  });
  const shown = (): THREE.Object3D[] => live.filter(child => child.visible);
  const nothing = undefined as never;
  return {
    object,
    places: object.userData.livePlaces as LivePlaces,
    drawn: () => shown().length,
    draw: () =>
      shown().forEach(child => child.onBeforeRender(nothing, nothing, nothing, nothing, nothing, nothing)),
  };
}

test('from across the home only the glow is left, from behind and off the screen nothing at all', () => {
  const {places, drawn} = placed();
  places.set(true, humidity(68));
  // digits, a bar's track and its fill, a light and its glow
  assert.equal(drawn(), 5);
  places.see(seen(400));
  assert.equal(drawn(), 5);
  places.see(seen(60));
  assert.equal(drawn(), 1);
  places.see(seen(400, true));
  assert.equal(drawn(), 1);
  places.see(seen(400, false, {isSeen: false}));
  assert.equal(drawn(), 0);
  // all of it again: the catalog's picture, a photo of the home
  places.see(null);
  assert.equal(drawn(), 5);
});

test('a reading nobody can see asks for no frame, and is there when one comes near', () => {
  const {places} = placed();
  places.set(true, humidity(68));
  places.see(seen(60));
  places.set(true, humidity(70));
  assert.equal(places.takeChange(), false);
  places.see(seen(400));
  places.set(true, humidity(70));
  assert.equal(places.takeChange(), false);
  places.set(true, humidity(71));
  assert.equal(places.takeChange(), true);
  assert.equal(places.takeChange(), false);
  // the light goes out: its glow is seen from afar
  places.see(seen(60));
  places.set(false, {...humidity(71), on: false});
  assert.equal(places.takeChange(), true);
});

test('the digits are painted once, as they are drawn, and never while they cannot be read', t => {
  const words: string[] = [];
  const canvas = {
    width: 300,
    height: 150,
    getContext: () => ({
      canvas,
      clearRect: () => words.push('|'),
      fillText: (text: string) => words.push(text),
      measureText: (text: string) => ({width: text.length * 70}),
    }),
  };
  const page = globalThis as {document?: unknown};
  const before = page.document;
  page.document = {createElement: () => canvas};
  t.after(() => {
    page.document = before;
  });
  const {places, draw} = placed();
  places.see(seen(60));
  for (const number of [66, 67, 68]) {
    places.set(true, humidity(number));
    draw();
  }
  assert.deepEqual(words, []);
  places.see(seen(400));
  draw();
  draw();
  assert.deepEqual(words, ['|', '68', '%']);
  places.set(true, humidity(69));
  places.set(true, humidity(70));
  draw();
  assert.deepEqual(words.slice(3), ['|', '70', '%']);
});

test('the blades turn only while they are on and looked at close, drawn as one mesh', () => {
  const {places, object} = placed();
  let blades = 0;
  object.traverse(child => {
    const {material} = child as THREE.Mesh;
    if (material instanceof THREE.MeshStandardMaterial && material.color.getHexString() === '888888')
      blades += 1;
  });
  assert.equal(blades, 1);
  assert.equal(places.hasTurning(), true);
  assert.equal(places.isTurning(), false);
  places.set(true, humidity(68));
  assert.equal(places.isTurning(), true);
  places.see(seen(60));
  assert.equal(places.isTurning(), false);
  places.see(seen(400));
  assert.equal(places.isTurning(), true);
  places.see(seen(400, false, {isSeen: false}));
  assert.equal(places.isTurning(), false);
});
