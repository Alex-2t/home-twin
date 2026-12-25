import test from 'node:test';
import assert from 'node:assert/strict';
import {cardSpot, entityOfThing, tallestCard} from './thing-card.ts';
import type {ThingsOfHome} from './thing-card.ts';

const home = {
  plan: {
    furniture: [{id: 'ac'}, {id: 'curtain'}, {id: 'tv'}, {id: 'sofa'}, {id: 'dock'}],
    devices: [
      {id: '1', entity: 'climate.living', furn: 'ac'},
      {id: '2', entity: 'cover.living', furn: 'curtain'},
      {id: '3', entity: 'binary_sensor.garage', opening: 'gate'},
      {id: '4', entity: 'cover.garage', opening: 'gate'},
      {id: '5', entity: 'binary_sensor.front', opening: 'front'},
    ],
    switches: [
      {entity: 'switch.tv', furn: 'tv'},
      {entity: 'switch.gone', furn: 'removed'},
    ],
  },
  vacuums: [{id: 'vacuum.robot', f: {id: 'dock'}}],
} as unknown as ThingsOfHome;

const item = (id: string): string | null => entityOfThing({item: id, opening: null}, home);

test('a thing is the device placed on it, the robot of its dock, or the switch that powers it', () => {
  assert.equal(item('ac'), 'climate.living');
  assert.equal(item('curtain'), 'cover.living');
  assert.equal(item('dock'), 'vacuum.robot');
  assert.equal(item('tv'), 'switch.tv');
  assert.equal(item('sofa'), null);
  assert.equal(entityOfThing({item: null, opening: null}, home), null);
});

test('a garage door is its opener, not the sensor on it; a door with only a sensor has nothing to press', () => {
  assert.equal(entityOfThing({item: null, opening: 'gate'}, home), 'cover.garage');
  assert.equal(entityOfThing({item: null, opening: 'front'}, home), null);
});

const view = {left: 0, top: 0, width: 1000, height: 700};
const card = {width: 300, height: 120};

test('a card stands over its thing, and under one near the ceiling', () => {
  assert.deepEqual(cardSpot([500, 400], card, view), [350, 262]);
  assert.deepEqual(cardSpot([500, 60], card, view), [350, 78]);
});

test('at the edge of the view the card is still whole; with the thing out of the view it goes', () => {
  assert.deepEqual(cardSpot([10, 400], card, view), [12, 262]);
  assert.deepEqual(cardSpot([990, 400], card, view), [688, 262]);
  assert.equal(cardSpot([1010, 400], card, view), null);
  assert.equal(cardSpot([500, -5], card, view), null);
});

test('the tallest card stands whole in the view, wherever its thing is', () => {
  const tall = {width: 300, height: tallestCard(view)};
  for (const y of [5, 350, 695]) {
    const [, top] = cardSpot([500, y], tall, view)!;
    assert.ok(top >= view.top && top + tall.height <= view.top + view.height, `the thing at ${y}`);
  }
});
