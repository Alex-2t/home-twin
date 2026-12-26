// One's own view for a press (press-view.ts, D-162): kept with its room, turned to the way asked, the first three free.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan, rotatePlan, scalePlan} from './plan.ts';
import {mendPlan} from './plan-mend.ts';
import {readPlan} from './plan-file.ts';
import {applyFix, fixOffer, untouchedChoice} from './ai-fix.ts';
import {addStorey, storeysOf, withStoreyShown} from './storeys.ts';
import {
  devicePress,
  flightTurn,
  mayCustomize,
  savedPresses,
  setPress,
  viewFromRoom,
  viewOnPlan,
} from './press-view.ts';
import type {HomeView, Outline, Plan, Point, PressView, Room} from './types.ts';

const VIEW: HomeView = {t: [3, 1.1, -2], theta: 0.5, phi: 1, fit: [3, 2]};
const LAMP = 'light.kitchen';

const room = (id: string, polygon: Outline): Room => ({id, name: id, polygon});
/** An L-shaped room: the middle of its frame is not where its floor's middle is. */
const L_SHAPED: Outline = [
  [1, 1],
  [6, 1],
  [6, 2],
  [3, 2],
  [3, 5],
  [1, 5],
];
const SQUARE: Outline = [
  [10, 0],
  [14, 0],
  [14, 4],
  [10, 4],
];
const home = (): Plan => ({...emptyPlan(), rooms: [room('kitchen', L_SHAPED), room('hall', SQUARE)]});
const press = (view: HomeView, more: Partial<PressView> = {}): PressView => ({view, ...more});

const near = (actual: readonly number[], expected: readonly number[], what: string): void =>
  actual.forEach((value, i) =>
    assert.ok(Math.abs(value - expected[i]) < 0.002, `${what}: ${actual} is not ${expected}`),
  );

/** The plan's point the view looks at (the 3D's z is the plan's y turned round). */
const lookedAt = (view: HomeView): Point => [view.t[0], -view.t[2]];

test('a view is kept from its room and comes back as it was; it goes along when the room is moved', () => {
  const [kitchen] = home().rooms;
  const kept = viewFromRoom(VIEW, kitchen);
  near(viewOnPlan(kept, kitchen).t, VIEW.t, 'back as it was');
  const moved: Room = {...kitchen, polygon: kitchen.polygon.map(([x, y]) => [x + 2, y - 1])};
  near(lookedAt(viewOnPlan(kept, moved)), [5, 1], 'two to the right, one down');
});

test('a corner added on a straight wall does not move the view', () => {
  const [kitchen] = home().rooms;
  const kept = viewFromRoom(VIEW, kitchen);
  const [first, ...rest] = kitchen.polygon;
  const withCorner: Room = {...kitchen, polygon: [first, [4, 1], ...rest]};
  near(viewOnPlan(kept, withCorner).t, VIEW.t, 'as it was');
});

test('the plan turned by any angle turns the views of rooms and devices with it', () => {
  for (const angle of [Math.PI / 2, 0.7, -2.1]) {
    const plan = home();
    const [kitchen] = plan.rooms;
    setPress(kitchen, null, press(viewFromRoom(VIEW, kitchen), {turn: 'left', pace: 'slow'}));
    setPress(kitchen, LAMP, press(viewFromRoom(VIEW, kitchen)));
    rotatePlan(plan, [8, 3], angle);
    const [turned] = plan.rooms;
    const [x, y] = lookedAt(VIEW);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const expected = [8 + (x - 8) * cos - (y - 3) * sin, 3 + (x - 8) * sin + (y - 3) * cos];
    for (const saved of [turned.press, turned.devicePress?.[LAMP]]) {
      const view = viewOnPlan(saved!.view!, turned);
      near(lookedAt(view), expected, `turned by ${angle}`);
      near([view.theta], [VIEW.theta + angle], 'the camera goes round with the home');
    }
    assert.equal(turned.press?.turn, 'left');
    assert.equal(turned.press?.pace, 'slow');
  }
});

test('the plan scaled: the view takes in as much of the room as before', () => {
  const plan = home();
  const [kitchen] = plan.rooms;
  setPress(kitchen, null, press(viewFromRoom(VIEW, kitchen)));
  scalePlan(plan, [0, 0], 2);
  const view = viewOnPlan(plan.rooms[0].press!.view!, plan.rooms[0]);
  near(lookedAt(view), [6, 4], 'the same spot of the room');
  near(view.fit, [6, 4], 'twice as wide');
});

test('the home turns the way asked, and not all the way round when it already stands so', () => {
  near([flightTurn(3)], [3], 'the shortest');
  near([flightTurn(4)], [4 - 2 * Math.PI], 'the shortest is the other way');
  near([flightTurn(1, 'left')], [1], 'left is counterclockwise');
  near([flightTurn(-1, 'left')], [2 * Math.PI - 1], 'left, the long way');
  near([flightTurn(1, 'right')], [1 - 2 * Math.PI], 'right, the long way');
  near([flightTurn(-0.1, 'left')], [-0.1], 'already there');
});

test('rooms and devices share three free views, separate from the home view', () => {
  const plan = home();
  plan.view = VIEW;
  const [kitchen, hall] = plan.rooms;
  const fan = 'fan.hall';
  const fourth = {room: 'kitchen', device: null};
  assert.ok(mayCustomize(plan, {room: 'kitchen', device: LAMP}));
  setPress(kitchen, LAMP, press(VIEW));
  assert.ok(mayCustomize(plan, {room: 'hall', device: null}));
  setPress(hall, null, press(VIEW));
  assert.ok(mayCustomize(plan, {room: 'hall', device: fan}));
  setPress(hall, fan, press(VIEW));
  assert.equal(savedPresses(plan).length, 3);
  assert.ok(!mayCustomize(plan, fourth), "the lamp's room is another press");
  assert.ok(
    !mayCustomize(plan, {room: 'hall', device: 'switch.tv'}),
    'a fourth device or room needs a package',
  );
  assert.ok(mayCustomize(plan, {room: 'hall', device: LAMP}), 'the same lamp, even in another room');
  assert.ok(mayCustomize(plan, {room: 'hall', device: null}), 'edit the second view');
  assert.ok(mayCustomize(plan, {room: 'hall', device: fan}), 'edit the third view');
  setPress(hall, null, null);
  assert.ok(mayCustomize(plan, fourth), 'reset frees a place');
  setPress(kitchen, null, press(VIEW));
  assert.ok(!mayCustomize(plan, {room: 'hall', device: null}), 'three again');
  setPress(hall, null, press(VIEW));
  assert.ok(
    mayCustomize(plan, {room: 'hall', device: 'switch.tv'}),
    'four saved views mean a package was there',
  );
  setPress(kitchen, LAMP, null);
  setPress(kitchen, null, null);
  setPress(hall, fan, null);
  setPress(hall, null, null);
  assert.deepEqual(savedPresses(plan), []);
  assert.ok(!('devicePress' in kitchen) && !('press' in hall), 'nothing is left in the plan');
});

test('views are found on every floor, and rooms of the same id on two floors are two presses', () => {
  const below = home();
  setPress(below.rooms[0], null, press(VIEW));
  setPress(below.rooms[1], null, press(VIEW));
  const {plan: added, id: upper} = addStorey(
    below,
    {name: 'Upper', level: 1},
    {first: {name: 'Ground', level: 0}},
  );
  const ground = storeysOf(added).find(({id}) => id !== upper)!.id;
  const plan = {...withStoreyShown(added, upper), rooms: [room('kitchen', SQUARE)]};
  assert.ok(mayCustomize(plan, {room: 'kitchen', device: LAMP}, upper));
  setPress(plan.rooms[0], LAMP, press(VIEW));
  assert.ok(
    !mayCustomize(plan, {room: 'kitchen', device: null}, upper),
    "the upper floor's kitchen is another room",
  );
  assert.ok(mayCustomize(plan, {room: 'kitchen', device: null}, ground));
  for (const shown of [upper, ground]) {
    const seen = withStoreyShown(plan, shown);
    assert.equal(devicePress(seen, LAMP)?.floor, upper);
    const places = savedPresses(seen).map(({floor, room: of, device}) => [floor, of, device].join(' '));
    assert.deepEqual(
      places.sort(),
      [`${ground} kitchen `, `${ground} hall `, `${upper} kitchen ${LAMP}`].sort(),
    );
  }
});

test('a plan file keeps the views; a broken one is refused, and mended by dropping it alone', () => {
  const plan = home();
  const [kitchen, hall] = plan.rooms;
  setPress(kitchen, null, press(VIEW, {turn: 'right', pace: 'cut'}));
  setPress(kitchen, LAMP, press(VIEW));
  assert.deepEqual(readPlan(JSON.stringify(plan)).rooms, plan.rooms);
  Object.assign(hall, {press: {view: {t: [1, 2]}}, devicePress: {[LAMP]: {view: null, pace: 'warp'}}});
  assert.throws(() => readPlan(JSON.stringify(plan)));
  mendPlan(plan);
  assert.ok(!('press' in hall) && !('devicePress' in hall));
  assert.ok(kitchen.press && kitchen.devicePress);
});

test("a fix with AI leaves the user's views and the room's own dashboard layout", () => {
  const base = home();
  const local = home();
  local.rooms[0].panel = {cards: [{id: 'lights'}], removed: []};
  setPress(local.rooms[0], null, press(VIEW));
  const fixed = home();
  fixed.rooms[0].floor = 'oak';
  const offer = fixOffer(local, base, fixed);
  assert.deepEqual(
    offer.rooms.map(({changedByUser}) => changedByUser),
    [false],
    'they are no change of the room',
  );
  const [taken] = applyFix(local, fixed, untouchedChoice(offer)).rooms;
  assert.equal(taken.floor, 'oak');
  assert.deepEqual(taken.press, press(VIEW));
  assert.deepEqual(taken.panel, local.rooms[0].panel);
});
