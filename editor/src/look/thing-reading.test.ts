// The large reading over a thing in the 3D (thing-reading.ts): which things have one, what it says, which thing is under the
// mouse, and where the tip goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {LEAST_REACH_PX, readingThings, thingReading, thingsAt, tipPlace} from './thing-reading.ts';
import type {ReadingThing, ScreenBox} from './thing-reading.ts';
import type {Item3d} from '../core/furniture3d.ts';
import type {HassAttributes, HassEntityState, LivePlace, PlanDevice} from '../core/types.ts';

const place = {at: [0, 0, 0] as [number, number, number], color: '#ffffff'};
const digits = (value?: string): LivePlace =>
  ({...place, kind: 'digits', size: [0.1, 0.05], ...(value ? {value} : {})}) as LivePlace;
const light: LivePlace = {...place, kind: 'light', size: [0.01, 0.01]} as LivePlace;

function item(id: string, extra: Partial<Item3d> = {}): Item3d {
  return {id, model: 'purifier', x: 0, y: 0, w: 0.3, d: 0.3, h: 0.6, rot: 0, ...extra};
}
const own = (id: string, entity: string, ...live: LivePlace[]): Item3d =>
  item(id, {
    model: 'parts',
    displayEntity: entity,
    parts: {
      w: 0.3,
      d: 0.3,
      h: 0.6,
      materials: {white: {color: '#ffffff'}},
      parts: [{kind: 'box', mat: 'white', size: [0.3, 0.6, 0.3], at: [0, 0, 0]}],
      live,
    },
  });
const state = (entity: string, value: string, attributes: Partial<HassAttributes> = {}): HassEntityState =>
  ({entity_id: entity, state: value, attributes}) as HassEntityState;

test('a thing of the user’s own, an appliance placed for a device and one behind a switch are linked; a sofa and a curtain are not', () => {
  const devices: PlanDevice[] = [
    {id: 'a', entity: 'climate.bedroom', furn: 'ac'},
    {id: 'b', entity: 'cover.curtains', furn: 'curtains'},
  ];
  const items = [
    own('station', 'sensor.power', digits()),
    item('ac', {model: 'ac'}),
    item('curtains', {model: 'curtains'}),
    item('kettle', {model: 'kettle'}),
    item('sofa', {model: 'sofa'}),
  ];
  const switches = [{entity: 'switch.kettle', furn: 'kettle'}, {entity: 'switch.pump'}];
  const found = readingThings(items, {devices, switches});
  assert.deepEqual(
    found.map(thing => [thing.item.id, thing.entity]),
    [
      ['station', 'sensor.power'],
      ['ac', 'climate.bedroom'],
      ['kettle', 'switch.kettle'],
    ],
  );
});

test('it says the number the thing’s display shows, or whether the thing is on', () => {
  const thing = (made: Item3d): ReadingThing => ({item: made, entity: made.displayEntity!}); // own() sets it
  const power = thing(own('station', 'sensor.power', digits()));
  const watts = {unit_of_measurement: 'W'};
  assert.deepEqual(thingReading(power, state('sensor.power', '1840', watts)), {text: '1.8', unit: 'kW'});
  assert.equal(thingReading(power, state('sensor.power', 'unavailable', watts)), 'silent');
  assert.equal(thingReading(power, null), 'silent');

  const target = thing(own('dry', 'humidifier.dry', digits('humidity')));
  const humidity = {current_humidity: 62, humidity: 50};
  assert.deepEqual(thingReading(target, state('humidifier.dry', 'on', humidity)), {text: '50', unit: '%'});
  // its display is dark, and so it says why
  assert.equal(thingReading(target, state('humidifier.dry', 'off', humidity)), 'off');

  const fan = thing(own('fan', 'switch.fan', light));
  assert.equal(thingReading(fan, state('switch.fan', 'on')), 'on');
  assert.equal(thingReading(fan, state('switch.fan', 'off')), 'off');
});

test('an appliance of the catalog with no number of its own has no tip', () => {
  const kettle: ReadingThing = {item: item('kettle', {model: 'kettle'}), entity: 'switch.kettle'};
  assert.equal(thingReading(kettle, state('switch.kettle', 'on')), null);
  const fan: ReadingThing = {item: item('fan', {model: 'fan'}), entity: 'fan.living'};
  assert.equal(thingReading(fan, state('fan.living', 'on')), null);
  assert.equal(thingReading(fan, null), null);
  assert.deepEqual(thingReading(fan, state('fan.living', 'on', {percentage: 40})), {text: '40', unit: '%'});
});

test('the smaller of two things under the mouse is found first, and a tiny one within a fingertip', () => {
  const cabinet = {id: 'cabinet', box: {left: 0, top: 0, right: 200, bottom: 100}};
  const sensor = {id: 'sensor', box: {left: 98, top: 48, right: 102, bottom: 52}};
  const at = (x: number, y: number): string[] => thingsAt([cabinet, sensor], x, y).map(({id}) => id);
  assert.deepEqual(at(100, 50), ['sensor', 'cabinet']);
  assert.deepEqual(at(100 + LEAST_REACH_PX / 2 - 1, 50), ['sensor', 'cabinet']);
  assert.deepEqual(at(150, 50), ['cabinet']);
  assert.deepEqual(at(300, 50), []);
});

test('the tip stands over its thing, under it at the top of the canvas, and never past the canvas’s edges', () => {
  const tip = {width: 80, height: 50};
  const canvas = {width: 1000, height: 600};
  const box = (left: number, top: number): ScreenBox => ({left, top, right: left + 40, bottom: top + 60});
  assert.deepEqual(tipPlace(box(480, 300), tip, canvas), [460, 240]);
  assert.deepEqual(tipPlace(box(480, 20), tip, canvas), [460, 90]);
  assert.equal(tipPlace(box(0, 300), tip, canvas)[0], 8);
  assert.equal(tipPlace(box(980, 300), tip, canvas)[0], 912);
});
