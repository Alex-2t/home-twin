// How doors look (D-150): the home's look and a door's own, what the plan keeps of one, and the leaf built in each form.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {DOOR_LEAF} from './door-leaf.ts';
import {doorLeaves} from './door-leaf3d.ts';
import {
  DOOR_COLOURS,
  DOOR_FORMS,
  DOOR_WHITE,
  colourOf,
  doorLook,
  keptLook,
  shownLook,
  withColour,
  withForm,
} from './door-look.ts';
import type {DoorForm} from './door-look.ts';
import {isSurface} from './materials.ts';
import {planWalls, wallsKey} from './plan-scene.ts';
import {migrate} from './plan.ts';
import type {Opening, PlacedOpening, Plan} from './types.ts';

const FORMS = Object.keys(DOOR_FORMS) as DoorForm[];
const colourNamed = (label: string) => DOOR_COLOURS.find(colour => colour.label === label)!;

// two rooms side by side: a door between them, a front door in the outer wall, a balcony door, a garage door and a window
const opening = (id: string, edge: number, s0: number, extra: Partial<Opening> = {}): Opening => ({
  id,
  kind: 'door',
  at: {room: 'a', edge, s0, s1: s0 + 0.8, d: 0},
  bottom: 0,
  top: 2.1,
  ...extra,
});
const home = (extra: Partial<Plan> = {}): Plan =>
  migrate({
    rooms: [
      {
        id: 'a',
        name: 'Hall',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
      },
      {
        id: 'b',
        name: 'Study',
        polygon: [
          [4.1, 0],
          [8, 0],
          [8, 4],
          [4.1, 4],
        ],
      },
    ],
    openings: [
      opening('inner', 1, 1),
      opening('front', 0, 1),
      opening('balcony', 2, 1, {glass: true}),
      opening('garage', 3, 0.5, {garage: true}),
      opening('window', 2, 2.5, {kind: 'window', bottom: 0.85}),
    ],
    ...extra,
  });
const lookOf = (plan: Plan, id: string) =>
  doorLook(
    plan,
    plan.openings.find(each => each.id === id)!,
  );

test('with nothing set a door is as it always was: white and panelled; a window, a glazed and a garage door take no look', () => {
  const plan = home();
  assert.deepEqual(lookOf(plan, 'inner'), {form: 'panel', color: DOOR_WHITE, tex: null});
  for (const id of ['balcony', 'garage', 'window']) assert.equal(lookOf(plan, id), null, id);
});

test("the home's look is every door's; a door's own look is only its own, an empty one too", () => {
  const plan = home({doors: {form: 'flat', tex: 'oak', color: '#c8a477'}});
  assert.deepEqual(lookOf(plan, 'inner'), {form: 'flat', color: '#c8a477', tex: 'oak'});
  assert.deepEqual(lookOf(plan, 'front'), lookOf(plan, 'inner'));
  plan.openings.find(each => each.id === 'front')!.look = {};
  assert.deepEqual(lookOf(plan, 'front'), shownLook(null), 'white, whatever the home has');
  assert.equal(lookOf(plan, 'inner')!.tex, 'oak');
});

test("glass doors inside do not make the front door one, unless it is picked for it; it takes the home's colour", () => {
  for (const form of ['insert', 'loft'] as const) {
    const plan = home({doors: {form}});
    assert.equal(lookOf(plan, 'inner')!.form, form);
    assert.equal(lookOf(plan, 'front')!.form, 'flat', form);
    assert.equal(lookOf(plan, 'front')!.color, lookOf(plan, 'inner')!.color, form);
    plan.openings.find(each => each.id === 'front')!.look = {form};
    assert.equal(lookOf(plan, 'front')!.form, form);
  }
});

test('what this editor does not know in a look is as if it were not there', () => {
  assert.deepEqual(shownLook({form: 'barn', color: 'red', tex: 'mahogany'}), shownLook(null));
  assert.deepEqual(shownLook({form: 'constructor', tex: 'toString'}), shownLook(null));
  assert.deepEqual(
    shownLook({tex: 'oak'}),
    {form: 'panel', color: null, tex: 'oak'},
    "the wood's own colour",
  );
});

test('the plan keeps only what is not usual, and reads it back the same', () => {
  assert.deepEqual(keptLook(shownLook(null)), {});
  for (const form of FORMS)
    for (const colour of DOOR_COLOURS) {
      const kept = withColour({form}, colour);
      assert.deepEqual(keptLook(shownLook(kept)), kept, `${form}, ${colour.label}`);
      assert.equal(colourOf(shownLook(kept)), colour, `${form}, ${colour.label}`);
    }
  for (const {tex} of DOOR_COLOURS) assert.ok(!tex || isSurface(tex), tex);
});

test('another form keeps a colour picked and takes its own usual one otherwise', () => {
  assert.deepEqual(withForm(undefined, 'loft'), {form: 'loft'});
  assert.equal(shownLook(withForm({}, 'loft')).color, colourNamed('Black').color);
  assert.equal(shownLook(withForm({form: 'loft'}, 'panel')).color, DOOR_WHITE);
  const oak = withColour({}, colourNamed('Oak'));
  assert.deepEqual(withForm(oak, 'loft'), {...oak, form: 'loft'});
  // a white picked for the thin frame is a choice there; on a panelled door it is the usual one
  const white = withColour({form: 'loft'}, colourNamed('White'));
  assert.deepEqual(white, {form: 'loft', color: DOOR_WHITE});
  assert.deepEqual(withForm(white, 'panel'), {});
});

test("any colour can be picked; one practically a swatch's is that swatch", () => {
  assert.deepEqual(withColour({}, '#7A9E87'), {color: '#7a9e87'});
  assert.equal(colourOf(shownLook({color: '#7a9e87'})), undefined);
  assert.deepEqual(withColour({}, '#f5f4ee'), {}, 'white');
  // a paint like a wood's shade is paint
  assert.deepEqual(withColour({}, colourNamed('Oak').color!), {color: colourNamed('Oak').color});
});

test('the walls know how each door looks, and are built again when it changes', () => {
  const plan = home({doors: {tex: 'oak'}});
  const {ops, looks} = planWalls(plan);
  assert.deepEqual(
    ops.map(({id}, i) => [id, looks[i]?.tex ?? null]),
    [
      ['inner', 'oak'],
      ['front', 'oak'],
      ['balcony', null],
      ['garage', null],
      ['window', null],
    ],
  );
  const before = wallsKey(plan);
  plan.doors = {tex: 'walnut'};
  assert.notEqual(wallsKey(plan), before);
  const homeChanged = wallsKey(plan);
  plan.openings[0].look = {};
  assert.notEqual(wallsKey(plan), homeChanged);
});

test('a leaf in any form fills its doorway, its handles aside, and stays there as its rails are turned for the grain', () => {
  const plan = home();
  const glass = new THREE.MeshStandardMaterial();
  for (const form of FORMS)
    for (const width of [0.6, 0.8, 1.1]) {
      const [placed] = planWalls(plan).ops;
      const door: PlacedOpening = {...placed, a: [4, 1], b: [4, 1 + width]};
      const model = new THREE.Group();
      const leaves = doorLeaves(() => 0);
      leaves.rebuild({
        rooms: plan.rooms,
        openings: [door],
        home: model,
        facadeOf: () => undefined,
        lookOf: () => shownLook({form, tex: 'oak'}),
        faceOf: () => 0.05,
        isClear: () => true,
        stillPane: () => undefined,
        glass,
      });
      leaves.setStates([{opening: door.id, open: false}], true);
      const box = new THREE.Box3().setFromObject(model);
      const what = `${form}, ${width} m`;
      const near = (actual: number, expected: number): void =>
        assert.ok(Math.abs(actual - expected) < 0.002, `${what}: ${actual} is not ${expected}`);
      // the plan's y is three's −z
      near(box.min.z, -(1 + width) + DOOR_LEAF.sideGap);
      near(box.max.z, -1 - DOOR_LEAF.sideGap);
      near(box.min.y, DOOR_LEAF.footGap);
      near(box.max.y, 2.1 - DOOR_LEAF.headGap);
      assert.ok(box.max.x - box.min.x < DOOR_LEAF.thickness + 0.13, `${what}: its handles stand out too far`);
    }
});
