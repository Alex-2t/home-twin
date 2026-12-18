// The AI build's start screen (ai-build.ts): the account's builds offered on a browser that follows none.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  activeBuild,
  buildWinsOverPlan,
  buildIdentity,
  buildStartedAt,
  buildMovedOn,
  buildTouchedAt,
  framesAfterLinks,
  lineKey,
  offeredBuilds,
} from './ai-build.ts';
import {isServiceAway, ServiceAway, serviceAwayStatus} from './ai-build.ts';
import {emptyPlan} from '../core/plan.ts';
import type {Plan, Room} from '../core/types.ts';

test('a build is dated by its id; one named otherwise has no date', () => {
  const at = Date.UTC(2026, 10, 14, 9, 30);
  assert.equal(buildStartedAt(`home-${at.toString(36)}`), at);
  assert.equal(buildStartedAt('my-flat'), null);
  assert.equal(buildStartedAt(undefined), null);
});

test('offered: unfinished builds newest first, a finished one only if this browser never showed it', () => {
  const older = `home-${Date.UTC(2026, 10, 10).toString(36)}`;
  const newer = `home-${Date.UTC(2026, 10, 13).toString(36)}`;
  const finishedSeen = `home-${Date.UTC(2026, 10, 12).toString(36)}`;
  const finishedNew = `home-${Date.UTC(2026, 10, 11).toString(36)}`;
  const builds = [
    {id: 'named-by-hand', finished: false},
    {id: older, finished: false},
    {id: finishedSeen, finished: true},
    {id: newer, finished: false},
    {id: finishedNew, finished: true},
  ];
  const offered = offeredBuilds(builds, new Set([finishedSeen]));
  assert.deepEqual(
    offered.map(build => build.id),
    [newer, finishedNew, older, 'named-by-hand'],
  );
  assert.deepEqual(offeredBuilds([], new Set()), []);
});

test('offered: a build stopped on a plan of several floors only until this browser showed it, as a finished one', () => {
  const stoppedSeen = `home-${Date.UTC(2026, 10, 12).toString(36)}`;
  const stoppedNew = `home-${Date.UTC(2026, 10, 11).toString(36)}`;
  const floors = {count: 2, labels: ['Ground Floor', 'First Floor']};
  const builds = [
    {id: stoppedSeen, finished: false, severalFloors: floors},
    {id: stoppedNew, finished: false, severalFloors: floors},
  ];
  const offered = offeredBuilds(builds, new Set([stoppedSeen]));
  assert.deepEqual(
    offered.map(build => build.id),
    [stoppedNew],
  );
});

test('offered: a sheet split into a build for each floor is not, its floors are', () => {
  const sheet = `home-${Date.UTC(2026, 11, 12).toString(36)}`;
  const floors = {count: 2, labels: ['Ground Floor', 'First Floor']};
  const floorBuilds = [
    {id: `${sheet}-f1`, label: 'Ground Floor'},
    {id: `${sheet}-f2`, label: 'First Floor'},
  ];
  const builds = [
    {id: sheet, finished: false, severalFloors: floors, floorBuilds},
    {id: `${sheet}-f1`, finished: false},
    {id: `${sheet}-f2`, finished: false},
  ];
  const offered = offeredBuilds(builds, new Set());
  assert.deepEqual(offered.map(build => build.id).sort(), [`${sheet}-f1`, `${sheet}-f2`]);
});

test('a build on the start screen is told apart by when it was started and how many rooms it has', () => {
  const today = new Date();
  today.setHours(15, 42, 0, 0);
  const id = `home-${today.getTime().toString(36)}`;
  const identity = buildIdentity({id, rooms: [{}, {}, {}]});
  assert.match(identity, / · 3 rooms$/);
  assert.ok(!identity.startsWith('Yesterday'), identity);
  assert.equal(buildIdentity({id: 'not-a-time', rooms: [{}]}), '1 room');
  assert.equal(buildIdentity({id: 'not-a-time', rooms: []}), '');
});

test('the start screen shows one build at work on your home: the newest not finished; the rest are in the history', () => {
  const builds = [
    {id: 'home-c', finished: true},
    {id: 'home-b', finished: false},
    {id: 'home-a', finished: false},
  ];
  assert.equal(activeBuild(builds)?.id, 'home-b');
  assert.equal(activeBuild([{id: 'home-c', finished: true}]), null);
  assert.equal(activeBuild([]), null);
});

test('a hidden build line comes back once the build moves on: its key is the build and its state', () => {
  const building = {id: 'home-x', steps: [], rooms: [], has: {}, alive: true};
  const ready = {...building, waiting: 'final'};
  const waiting = {...building, paused: 'balance' as const};
  assert.equal(lineKey(building), 'home-x:running');
  assert.equal(lineKey(ready), 'home-x:ready');
  assert.equal(lineKey(waiting), 'home-x:waiting');
});

test('a build counts as touched when it was started, or opened since: the start screen shows it only if that is after your plan', () => {
  const started = Date.UTC(2026, 10, 16, 15, 0);
  const id = `home-${started.toString(36)}`;
  assert.equal(buildTouchedAt(id, {}), started);
  assert.equal(buildTouchedAt(id, {[id]: started + 5000}), started + 5000);
  assert.equal(buildTouchedAt('not-a-time', {}), 0);
});

// The owner left in the middle of the review: in Home Assistant the review had taken the build's home as the plan, later than
// the build was touched, and "Continue" opened the editor instead of the pins (2026-11-21).
test('a build waiting for the review wins over its own home taken as the plan, not over a plan changed by hand', () => {
  const prints = {rooms: {r1: 'a'}, walls: 'w'} as never;
  const source = {build: 'home-1', round: 0, prints};
  const inReview = {id: 'home-1', waiting: 'final', finished: false};
  const later = {touchedAt: 1, planAt: 2};
  assert.equal(buildWinsOverPlan({status: inReview, ...later, source, prints}), true);
  const changed = {rooms: {r1: 'b'}, walls: 'w'} as never;
  assert.equal(
    buildWinsOverPlan({status: inReview, ...later, source, prints: changed}),
    false,
    'edited by hand',
  );
  const otherHome = {...source, build: 'home-2'};
  assert.equal(
    buildWinsOverPlan({status: inReview, ...later, source: otherHome, prints}),
    false,
    'another build',
  );
  const done = {...inReview, finished: true};
  assert.equal(buildWinsOverPlan({status: done, ...later, source, prints}), false, 'the review finished');
  const building = {id: 'home-1', waiting: null, finished: false};
  assert.equal(
    buildWinsOverPlan({status: building, touchedAt: 3, planAt: 2, source: null, prints}),
    true,
    'touched last',
  );
});

test("the rooms check: a room's frame goes with its Home Assistant area when the owner links the rooms anew", () => {
  const room = (id: string, area?: string) => ({id, polygon: [], ...(area ? {area} : {})}) as unknown as Room;
  const linked = {
    rooms: [room('left', 'kitchen'), room('middle', 'bedroom'), room('hall', 'hall'), room('store')],
  };
  // As shown: each room its own frame.
  const same = framesAfterLinks(linked, linked);
  assert.deepEqual(
    [...same.entries()],
    [
      ['left', 'left'],
      ['middle', 'middle'],
      ['hall', 'hall'],
      ['store', 'store'],
    ],
  );
  // The kitchen moved to the middle room, the bedroom to the left one: the two frames swap.
  const swapped = framesAfterLinks(linked, {
    rooms: [room('left', 'bedroom'), room('middle', 'kitchen'), room('hall', 'hall'), room('store')],
  });
  assert.deepEqual(
    [swapped.get('left'), swapped.get('middle'), swapped.get('hall')],
    ['middle', 'left', 'hall'],
  );
  // The kitchen alone moved to the middle room (its bedroom then has no area): the middle room's own frame goes to the room
  // that gave its away, as the build moves the stretches.
  const moved = framesAfterLinks(linked, {
    rooms: [room('left'), room('middle', 'kitchen'), room('hall', 'hall'), room('store')],
  });
  assert.deepEqual([moved.get('left'), moved.get('middle')], ['middle', 'left']);
  // A room joined into another is gone, and so is its frame.
  const joined = framesAfterLinks(linked, {rooms: [room('left', 'kitchen'), room('middle', 'bedroom')]});
  assert.deepEqual([...joined.keys()], ['left', 'middle']);
});

test('an answer refused because the build went on is told from one that did not get through', () => {
  assert.equal(buildMovedOn(new Error('the build is not waiting for an answer')), true);
  assert.equal(buildMovedOn(new Error('the build waits at “rooms”, not “plan”')), true);
  assert.equal(buildMovedOn(new Error('Failed to fetch')), false);
  assert.equal(buildMovedOn(new Error('a correction of the plan needs words or pins')), false);
});

test('our server away is told apart from a refusal: the page keeps asking instead of "The build stopped"', () => {
  // Cloudflare answering for a server that is down or restarting (530: the tunnel is down), and Home Assistant's proxy
  assert.equal(serviceAwayStatus(530, undefined), true);
  assert.equal(serviceAwayStatus(502, undefined), true);
  assert.equal(serviceAwayStatus(504, undefined), true);
  assert.equal(serviceAwayStatus(502, 'SERVICE_UNREACHABLE'), true);
  // our server's own answers: a refusal or an error of ours is said as it is
  assert.equal(serviceAwayStatus(500, 'BUILD_FAILED'), false);
  assert.equal(serviceAwayStatus(409, 'the build is running'), false);
  assert.equal(serviceAwayStatus(404, undefined), false);
  assert.equal(isServiceAway(new ServiceAway()), true);
  assert.equal(
    isServiceAway(new TypeError('x is undefined')),
    false,
    'a bug of ours is not taken for the server away',
  );
});
