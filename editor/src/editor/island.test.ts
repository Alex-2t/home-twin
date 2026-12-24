import {garlands, roofStrand} from '../../island/garlands.ts';
import type {LookEditor} from './editor-types.ts';
import {mendPlan} from '../core/plan-mend.ts';
import {campfire} from '../../island/campfire.ts';
import {dashboardCopyName, dashboardPath, environmentOf} from '../core/dashboards.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {chimneySpot} from '../../island/chimney-spot.ts';
import type {LaidBlock} from '../core/solar-panels.ts';
import {islandFootprint} from '../../island/framing.ts';
import {addStorey, withStoreyShown} from '../core/storeys.ts';
import {emptyPlan} from '../core/plan.ts';
import {festiveFlights} from '../../island/sleigh.ts';
import {chaletFinishes, islandWalls} from '../../island/finishes.ts';
import {edgePieces, bandsAt} from '../core/pieces.ts';
import {isWallKind, sideWall, bakeFinish} from '../core/surfaces.ts';
import {readPlan} from '../core/plan-file.ts';
import {islandSky, surfaceWeather} from './island-weather.ts';
import {bindIsland, sceneryBudget} from './island.ts';
import {
  holidaysActive,
  solarSky,
  homeLocation,
  nextSunTimes,
  clockMinutes,
  atMinute,
  dayGradient,
} from './solar.ts';
import {detailsOf, levelOf, parsePictureSettings} from '../core/quality.ts';
import type {Room} from '../core/types.ts';

const room: Room = {
  id: 'r',
  name: 'Bedroom',
  polygon: [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ],
  floor: 'wood',
  wall: 'paintPink',
  wf: [{k: 'paintNavy'}],
  wp: [[{k: 'brickWhite', z: [0, 1]}]],
};

test('the island stays anchored to all storeys when the roof and upper floors are cut away', () => {
  const {plan, id} = addStorey(
    {...emptyPlan(), rooms: [room]},
    {level: 1, name: 'Upstairs'},
    {
      outline: [
        [2, 1],
        [6, 1],
        [6, 2],
        [2, 2],
      ],
    },
  );
  const upper = withStoreyShown(plan, id);
  const outside = new THREE.Box3(new THREE.Vector3(-1, -3, -4), new THREE.Vector3(7, 5, 1));
  const floor = new THREE.Box3(new THREE.Vector3(0, 0, -3), new THREE.Vector3(4, 3, 0));
  const before = islandFootprint(upper, outside, false);
  const after = islandFootprint(plan, floor, false);
  assert.ok(before.equals(after));
  assert.deepEqual(after.getCenter(new THREE.Vector3()).toArray(), [3, 0, -1.5]);
  assert.equal(islandFootprint(upper, outside, true), outside);
  assert.equal(islandFootprint(emptyPlan(), floor, false), floor);
});

test('island wall finishes reach the renderer without changing the saved wall or its pieces', () => {
  const original = structuredClone(room);
  const preview = islandWalls(room, 2.6);
  assert.equal(preview.floor, room.floor);
  assert.deepEqual(preview.polygon, room.polygon);
  assert.ok(bakeFinish([preview]));
  assert.equal(sideWall(preview, 0).k, 'plasterLime');
  assert.deepEqual(room, original);
  assert.equal(sideWall(room, 0).k, 'paintNavy');
});

test('island paneling follows the room and the ceiling', () => {
  for (const height of [2.1, 2.6, 4.5]) {
    for (const name of ['Bedroom', 'Bathroom']) {
      const preview = islandWalls({...room, name}, height);
      const bands = bandsAt(sideWall(preview, 0), edgePieces(preview, 0, isWallKind), 0.5);
      assert.deepEqual(
        bands.map(b => b.finish.k),
        [name === 'Bathroom' ? 'zellige' : 'panelsWood', 'paintWarm', 'plasterLime', 'paintWarm'],
      );
      assert.equal(bands.at(-1)?.bottom, height - 0.13);
    }
  }
});

test('roof trim switches back to the exact shared editor material and keeps the chosen covering', () => {
  const roof = new THREE.Group();
  const original = new THREE.MeshStandardMaterial();
  const boards = new THREE.Mesh(new THREE.BoxGeometry(), original);
  boards.name = 'boards';
  const covering = boards.clone();
  covering.name = 'roofing';
  roof.add(boards, covering);
  const restore = chaletFinishes().dressRoof(roof);
  assert.notEqual(boards.material, original);
  assert.equal(covering.material, original);
  restore();
  assert.equal(boards.material, original);
});

test('Auto limits island detail on a touch screen and follows a further drop by the picture control', () => {
  const settings = parsePictureSettings(null, null);
  const picture = {
    level: () => levelOf(settings, false),
    settings: () => settings,
    details: () => detailsOf(settings, false),
  };
  const full = sceneryBudget(picture, false);
  const light = sceneryBudget(picture, true);
  settings.autoLevel = 'economy';
  const economy = sceneryBudget(picture, true);
  assert.equal(economy, sceneryBudget(picture, false));
  assert.deepEqual(
    [full, light, economy].map(p => [p.fps, p.herd]),
    [
      [60, 6],
      [30, 4],
      [20, 2],
    ],
  );
  for (const key of ['foliage', 'mist', 'drops', 'spray', 'sky'] as const) {
    assert.ok(full[key] > light[key] && light[key] > economy[key]);
  }
  assert.ok(full.shadows && !economy.shadows);
  settings.choice = 'realistic';
  assert.equal(sceneryBudget(picture, true), full);
  settings.choice = 'custom';
  settings.custom.materials = false;
  assert.equal(sceneryBudget(picture, false), light);
  settings.custom.sharp = false;
  assert.equal(sceneryBudget(picture, false), economy);
});

test('the clock keeps the profile schedule or falls back to local 07:00 to 19:00', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 11, 20, hour, minute).getTime();
  const scheduled = (time: number) => solarSky(time, 'auto', null, {sunrise: at(7, 5), sunset: at(16, 40)});
  assert.equal(scheduled(at(7, 4)).night, true);
  assert.equal(scheduled(at(7, 5)).night, false);
  assert.equal(scheduled(at(16, 39)).night, false);
  assert.equal(scheduled(at(16, 40)).dream, true);
  assert.ok(scheduled(at(16, 30)).daylight < scheduled(at(16)).daylight);
  for (const hour of [6, 7, 18, 19]) {
    assert.equal(solarSky(at(hour), 'auto', null, null).night, hour < 7 || hour >= 19);
  }
});

test('the day preview runs between two local midnights and follows the sunset on the track', () => {
  const now = new Date(2026, 11, 31, 12, 32, 12, 300).getTime();
  const at = (minute: number) => atMinute(now, minute);
  assert.equal(at(0), +new Date(2026, 11, 31));
  assert.equal(at(1440), +new Date(2027, 0, 1));
  assert.equal(clockMinutes(at(713)), 713);
  const events = {sunrise: at(420), sunset: at(1000)};
  const scene = (minute: number) => solarSky(at(minute), 'auto', null, events);
  assert.equal(scene(0).dream, true);
  assert.equal(scene(720).night, false);
  assert.equal(scene(999).dream, false);
  assert.equal(scene(1000).dream, true);
  assert.equal(scene(1440).night, true);
  assert.notDeepEqual(scene(480).light.direction, scene(900).light.direction);
  assert.notEqual(dayGradient(now, null, events), dayGradient(now, null, null));
});

test('the solar preview uses the selected location and a constant track for polar night', () => {
  const now = Date.UTC(2026, 11, 21, 12);
  const pole = homeLocation(89, 0, 0)!;
  const track = dayGradient(now, pole, null);
  const colors = new Set(track.match(/#[a-f0-9]{6}/g));
  assert.equal(colors.size, 1);
  assert.notEqual(track, dayGradient(now, homeLocation(47, 28, 0), null));
  assert.equal(track, dayGradient(now, pole, {sunrise: 0, sunset: 1}));
});

test('winter sun rises in the southeast, climbs and casts shadows the other way by evening', () => {
  const home = homeLocation(47.01, 28.86, 0)!;
  const at = (hour: number, north = 0) =>
    solarSky(Date.UTC(2026, 11, 20, hour), 'auto', {...home, north}, null);
  const [morning, noon, evening] = [at(6), at(10), at(14)];
  const [east, up, south] = morning.light.direction;
  assert.ok(east > 0 && south > 0 && up > 0);
  assert.ok(evening.light.direction[0] < 0);
  assert.ok(morning.dawn > 0 && evening.dawn === 0);
  assert.ok(noon.light.direction[1] > up && noon.daylight > morning.daylight);
  assert.ok(noon.light.direct > evening.light.direct && noon.light.brightness > morning.light.brightness);
  const rotated = at(6, 90).light.direction;
  assert.ok(Math.abs(rotated[0] + south) < 1e-6 && Math.abs(rotated[2] - east) < 1e-6);
  assert.equal(rotated[1], up);
  assert.equal(at(19).dream, true);
  assert.notDeepEqual(at(19).light.direction, at(20).light.direction);
  assert.equal(solarSky(Date.UTC(2026, 11, 20, 10), 'auto', homeLocation(47, -149, 0), null).night, true);
});

test('island creatures follow sunset and manual day and night overrides', () => {
  const home = homeLocation(47.01, 28.86, 0)!;
  const now = Date.UTC(2026, 11, 20, 12);
  const {sunrise, sunset} = nextSunTimes(now, home);
  assert.ok(sunrise && sunset && sunrise > sunset && sunset > now);
  assert.equal(solarSky(sunset - 1, 'auto', home, null).night, false);
  assert.equal(solarSky(sunset, 'auto', home, null).dream, true);
  assert.equal(solarSky(sunrise, 'auto', home, null).night, false);
  assert.equal(solarSky(sunset, 'day', home, null).dream, false);
  assert.equal(solarSky(now, 'night', home, null).dream, true);
});

test('polar seasons do not need daily horizon crossings', () => {
  const home = homeLocation(78, 16, 0);
  assert.equal(solarSky(Date.UTC(2026, 5, 21, 0), 'auto', home, null).night, false);
  assert.equal(solarSky(Date.UTC(2026, 11, 21, 12), 'auto', home, null).night, true);
});

test('only rounded, valid geographic coordinates are retained', () => {
  assert.deepEqual(homeLocation(-34.56789, 0, 360), {lat: -34.57, lng: 0, north: 0});
  for (const invalid of [
    homeLocation(91, 0, 0),
    homeLocation(0, -181, 0),
    homeLocation(0, 0, 361),
    homeLocation(NaN, 0, 0),
  ])
    assert.equal(invalid, null);
});

test('the environment belongs to the project and is optional in older plans', () => {
  const file = (environment?: string) => JSON.stringify({rooms: [room], environment});
  assert.equal(readPlan(file()).environment, undefined);
  for (const choice of ['standard', 'island', 'island-stars'])
    assert.equal(readPlan(file(choice)).environment, choice);
  assert.throws(() => readPlan(file('unknown')), /Invalid plan file/);
});

test('old stars-only islands use the same night scene without rewriting the saved plan', () => {
  const plan = readPlan(JSON.stringify({rooms: [room], environment: 'island-stars'}));
  assert.equal(environmentOf(plan), 'island');
  assert.equal(plan.environment, 'island-stars');
});

test('named dashboards keep independent environments and fall back to the original view', () => {
  const hall = {id: 'hall', name: 'Hall', environment: 'island-stars'};
  const file = (dashboards: unknown) => JSON.stringify({rooms: [room], environment: 'standard', dashboards});
  const plan = readPlan(file([hall, {...hall, id: 'study', name: 'Study', environment: 'island'}]));
  assert.equal(environmentOf(plan), 'standard');
  assert.equal(environmentOf(plan, 'hall'), 'island');
  assert.equal(environmentOf(plan, 'missing'), 'standard');
  plan.dashboards?.reverse();
  assert.equal(environmentOf(plan, 'study'), 'island');
  assert.equal(dashboardPath(), 'home-twin-3d');
  assert.equal(dashboardPath('hall'), 'home-twin-3d-hall');
  for (const invalid of [
    [hall, hall],
    [{...hall, id: '../test'}],
    [{...hall, name: ' '}],
    [{...hall, environment: 'unknown'}],
    [{...hall, islandWeather: 'false'}],
    [{...hall, islandSleigh: 1}],
    {},
  ])
    assert.throws(() => readPlan(file(invalid)), /Invalid plan file/);
});

test('dashboard copies get an available name even at the input length limit', () => {
  const taken = new Set(['Hall (2)', 'Hall (3)']);
  assert.equal(
    dashboardCopyName('Hall', 64, name => taken.has(name)),
    'Hall (4)',
  );
  const base = 'A'.repeat(59);
  assert.equal(
    dashboardCopyName(base + '🏡', 64, () => false),
    base + ' (2)',
  );
});

test('HA timeline uses the calendar at home when the viewer is on another date or across a DST change', () => {
  const now = Date.UTC(2026, 11, 31, 21, 30);
  const zone = 'Asia/Kathmandu';
  assert.equal(clockMinutes(now, zone), 3 * 60 + 15);
  assert.equal(atMinute(now, 0, zone), Date.UTC(2026, 11, 31, 18, 15));
  assert.equal(atMinute(now, 1440, zone), Date.UTC(2027, 0, 1, 18, 15));
  const march = Date.UTC(2026, 2, 8, 17);
  const shortDay = (hour: number) => atMinute(march, hour * 60, 'America/New_York');
  assert.equal(shortDay(12), Date.UTC(2026, 2, 8, 16));
  assert.equal(shortDay(24) - shortDay(0), 23 * 3600000);
  assert.equal(clockMinutes(now, 'Unsupported/Clock'), clockMinutes(now));
});
test('a plan carries only its orientation and accepts older files without it', () => {
  const file = (north?: number) => JSON.stringify({rooms: [room], north});
  assert.equal(readPlan(file()).north, undefined);
  assert.equal(readPlan(file(250)).north, 250);
  for (const invalid of [-1, 360]) assert.throws(() => readPlan(file(invalid)), /Invalid plan file/);
});

test('weather changes light and precipitation independently of the sun, moon and creatures', () => {
  const day = solarSky(0, 'day', null, null);
  const night = solarSky(0, 'night', null, null);
  const clear = islandSky(day, 'sunny');
  const rain = islandSky(day, 'rainy');
  const snow = islandSky(day, 'snowy');
  const fog = islandSky(day, 'fog');
  assert.ok(rain.weather.precipitation > 0);
  assert.equal(rain.weather.snow, 0);
  assert.ok(islandSky(day, 'pouring').weather.precipitation > rain.weather.precipitation);
  assert.ok(snow.weather.precipitation > 0);
  assert.equal(snow.weather.snow, 1);
  const mixed = islandSky(day, 'snowy-rainy').weather.snow;
  assert.ok(mixed > 0 && mixed < 1);
  assert.ok(fog.weather.fog > 0);
  assert.equal(fog.weather.precipitation, 0);
  assert.equal(fog.visibility, 0);
  assert.ok(clear.light.direct > rain.light.direct);
  assert.deepEqual(clear.light.direction, rain.light.direction);
  assert.equal(islandSky(night, 'sunny').night, true);
  assert.equal(islandSky(night, 'snowy').dream, true);
  assert.equal(islandSky(day, 'clear-night').night, false);
  for (const condition of ['unknown', 'unavailable', undefined]) {
    const fallback = islandSky(day, condition);
    assert.equal(fallback.weather.precipitation, 0);
    assert.equal(fallback.weather.cover, 0);
    assert.deepEqual(fallback.light, day.light);
  }
});

test('weather effects are a boolean per dashboard, optional in older plans', () => {
  const file = (islandWeather?: unknown) =>
    JSON.stringify({
      rooms: [room],
      islandWeather,
      dashboards: [{id: 'study', name: 'Study', environment: 'island', islandWeather: true}],
    });
  const plan = readPlan(file(false));
  assert.equal(plan.islandWeather, false);
  assert.equal(plan.dashboards?.[0]?.islandWeather, true);
  assert.equal(readPlan(file()).islandWeather, undefined);
  assert.throws(() => readPlan(file('off')), /Invalid plan file/);
});

test('sleigh flights are opt-in and independent of the main dashboard', () => {
  const file = (islandSleigh?: unknown) =>
    JSON.stringify({
      rooms: [room],
      islandSleigh,
      dashboards: [{id: 'winter', name: 'Winter', environment: 'island-stars', islandSleigh: true}],
    });
  const plan = readPlan(file());
  assert.equal(plan.islandSleigh, undefined);
  assert.equal(plan.dashboards?.[0]?.islandSleigh, true);
  assert.equal(readPlan(file(true)).islandSleigh, true);
  assert.throws(() => readPlan(file('on')), /Invalid plan file/);
});

test('sleigh uses the scenery clock, alternating short flights with long pauses', () => {
  const sky = new THREE.Group();
  const draw = festiveFlights(sky);
  const tick = (time: number, on = true) => draw(time, on, 1.6, false, true, 0);
  tick(0);
  tick(40, false);
  assert.equal(sky.children.length, 0);
  tick(41);
  const team = sky.children[0];
  assert.ok(team.visible && team.position.x > 1.6);
  tick(47);
  assert.ok(team.position.x < 1.6 && team.position.x > 0);
  assert.equal(team.children.length, 2);
  for (const mesh of team.children) {
    assert.ok(mesh instanceof THREE.InstancedMesh);
    assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  }
  tick(54);
  assert.ok(!team.visible);
  tick(171);
  assert.ok(team.visible && team.position.x < 0);
  assert.equal(sky.children.length, 1);
  tick(172, false);
  assert.ok(!team.visible);
  tick(174);
  assert.ok(team.visible && team.position.x > 1.6);
  tick(0);
  assert.ok(!team.visible);
});

test('calendar seasons follow the hemisphere and roof weather stays local to the island', () => {
  const when = Date.UTC(2026, 11, 20, 12);
  const sky = (lat: number) => solarSky(when, 'day', {lat, lng: 0, north: 0}, null, 'UTC');
  assert.equal(sky(50).season, 0);
  assert.equal(sky(-40).season, 2);
  const finishes = chaletFinishes();
  const roof = new THREE.Group();
  const original = new THREE.MeshStandardMaterial({color: 0x7b2921});
  const tile = new THREE.Mesh(new THREE.BoxGeometry(), original);
  tile.name = 'roofing';
  roof.add(tile);
  const restore = finishes.dressRoof(roof);
  finishes.weather({precipitation: 1, snow: 1});
  assert.notEqual(tile.material, original);
  assert.ok(tile.material.color.r > original.color.r);
  finishes.weather({precipitation: 1, snow: 0});
  assert.ok(tile.material.roughness < original.roughness);
  restore();
  assert.equal(tile.material, original);
});

test('surface weather persists only for live readings within the same dashboard', () => {
  const surfaces = surfaceWeather();
  const rain = {precipitation: 1, snow: 0};
  const snow = {precipitation: 1, snow: 1};
  const clear = {precipitation: 0, snow: 0};
  surfaces('one', 0, rain, false);
  assert.deepEqual(surfaces('one', 1, clear, true), clear);
  assert.deepEqual(surfaces('one', 2, snow, true), snow);
  const wet = surfaces('one', 5, clear, false);
  assert.ok(wet.precipitation > 0 && wet.precipitation < 1 && wet.snow === 0);
  assert.deepEqual(surfaces('one', 15, clear, false), clear);
  surfaces('one', 20, snow, false);
  assert.equal(surfaces('one', 65, clear, false).snow, 0.5);
  assert.deepEqual(surfaces('two', 66, clear, false), clear);
});

test('the lookout fire follows daylight, rain, motion and the economy budget', () => {
  const effects = new THREE.Group();
  const draw = campfire(effects, new THREE.Texture());
  const group = effects.children[0];
  draw(0, 1, 0, false);
  assert.equal(group.visible, false);
  draw(0, 0, 0, false);
  assert.equal(group.visible, true);
  const flames = group.children[0];
  assert.ok(flames instanceof THREE.InstancedMesh);
  const withSparks = flames.count;
  const still = flames.instanceMatrix.array.slice();
  draw(0, 0, 0, false);
  assert.deepEqual(flames.instanceMatrix.array, still);
  draw(2, 0, 0, true);
  assert.ok(flames.count > 0 && flames.count < withSparks);
  assert.notDeepEqual(flames.instanceMatrix.array, still);
  assert.ok(flames.instanceMatrix.array.every(Number.isFinite));
  draw(3, 0, 1, false);
  assert.equal(group.visible, false);
});

test('the holiday calendar follows midnight at home, repeats and includes both ends', () => {
  const schedule = {enabled: true, from: '12-01', to: '01-07'};
  const at = (time: string) => holidaysActive(schedule, Date.parse(time), 'Europe/Chisinau');
  assert.equal(at('2026-11-30T21:59Z'), false);
  assert.equal(at('2026-11-30T22:00Z'), true);
  assert.equal(at('2027-01-07T21:59Z'), true);
  assert.equal(at('2027-01-07T22:00Z'), false);
  assert.equal(at('2027-12-31T23:58Z'), true);
  schedule.enabled = false;
  assert.equal(at('2027-12-31T23:58Z'), false);
  const leap = {enabled: true, from: '02-29', to: '02-29'};
  assert.ok(holidaysActive(leap, Date.UTC(2028, 1, 29), 'UTC'));
  assert.ok(!holidaysActive(leap, Date.UTC(2028, 2, 1), 'UTC'));
  assert.ok(!holidaysActive(undefined, Date.UTC(2028, 2, 1), 'UTC'));
});

test('dashboard sky settings survive a file round trip and damaged settings fall back independently', () => {
  const schedule = {enabled: true, from: '12-01', to: '01-07'};
  const winter = {
    id: 'hall',
    name: 'Hall',
    environment: 'island',
    islandCondition: 'snowy',
    islandTime: 0,
    islandHolidays: schedule,
  };
  const file = (settings: object, view: object) =>
    JSON.stringify({...emptyPlan(), rooms: [room], ...settings, dashboards: [{...winter, ...view}]});
  for (const islandTime of ['day', 'night', 0, 733, 1440]) {
    const loaded = readPlan(file({islandCondition: 'rainy', islandTime}, {}));
    assert.equal(loaded.islandTime, islandTime);
    assert.equal(loaded.islandCondition, 'rainy');
    assert.deepEqual(loaded.dashboards?.[0], winter);
  }
  for (const bad of [
    {islandTime: -1},
    {islandTime: 1.5},
    {islandTime: 1441},
    {islandTime: 'late'},
    {islandCondition: 'undefined'},
    {islandCondition: 42},
    {islandHolidays: {...schedule, from: '02-30'}},
    {islandHolidays: {...schedule, to: '2027-01-07'}},
    {islandHolidays: {...schedule, enabled: 'true'}},
  ]) {
    assert.throws(() => readPlan(file({}, bad)), /Invalid plan file/);
    assert.throws(() => readPlan(file(bad, {})), /Invalid plan file/);
    const plan = JSON.parse(file(bad, bad));
    mendPlan(plan);
    assert.equal(plan.dashboards[0].id, 'hall');
    const key = Object.keys(bad)[0];
    assert.equal(plan[key], undefined);
    assert.equal(plan.dashboards[0][key], undefined);
  }
});

test('garlands track pitched roof lines and share one shader without real lights', () => {
  const yard = new THREE.Group();
  const effects = new THREE.Group();
  const lights = garlands(yard, effects, [[2, 1, 3, 6]]);
  const slope = roofStrand({a: [0, 2, 3], b: [4, 2, 6], out: [0, -1]});
  lights.fit([slope]);
  lights.draw(false, 0, 1, false, 40);
  assert.equal(yard.children.length, 0);
  lights.draw(true, 0, 1, false, 40);
  const home = effects.children[0];
  const bulbs = home.children[1];
  assert.ok(bulbs instanceof THREE.Points);
  const p = bulbs.geometry.getAttribute('position');
  assert.ok(Math.abs(p.getY(p.count - 1) - p.getY(0) - 3) < 1e-5);
  assert.ok(p.getZ(0) > -2);
  assert.equal(yard.children[0].children.length, 2);
  assert.equal(home.children.length, 2);
  lights.draw(true, 1, 0, true, 40);
  assert.equal(home.visible, false);
  assert.equal(yard.children[0].visible, true);
  assert.equal(bulbs.material.uniforms.time.value, 1);
  lights.fit([slope]);
  assert.equal(effects.children.length, 0);
  lights.draw(true, 2, 0, false, 40);
  assert.equal(effects.children.length, 1);
  lights.draw(false, 3, 0, false, 40);
  assert.equal(effects.children[0].visible, false);
  assert.equal(yard.children[0].visible, false);
});

test('card skies follow the selected dashboard, home clock and live condition independently', context => {
  const now = Date.UTC(2026, 11, 20, 12);
  context.mock.method(Date, 'now', () => now);
  // Bind the card without ever mounting its WebGL scene.
  const globals = {location: globalThis.location, matchMedia: globalThis.matchMedia};
  Object.assign(globalThis, {location: {search: ''}, matchMedia: () => new EventTarget()});
  context.after(() => {
    Object.assign(globalThis, globals);
  });
  let id: string | undefined;
  let weather = 'rainy';
  const ed = {
    plan: {
      ...emptyPlan(),
      environment: 'island',
      islandTime: 0,
      islandCondition: 'snowy',
      islandHolidays: {enabled: true, from: '12-01', to: '01-07'},
      dashboards: [{id: 'desk', name: 'Desk', environment: 'island-stars'}],
    },
    ha: {
      homeConfig: () => ({time_zone: 'UTC'}),
      entity: () => null,
      weather: () => null,
      currentCondition: () => weather,
    },
    dayMode: () => 'night',
  } as unknown as LookEditor;
  const cleanup = bindIsland(ed, undefined, () => id);
  context.after(cleanup);
  const island = ed.island!;
  const sky = () => island.syncTime() as ReturnType<typeof islandSky>;
  assert.equal(sky().night, true);
  assert.equal(sky().dream, true);
  assert.equal(sky().weather.snow, 1);
  assert.ok(sky().garlands && sky().sleigh);
  island.stepTime();
  assert.equal(island.quickMode, null);
  id = 'desk';
  assert.ok(island.enabled);
  assert.equal(sky().dream, false);
  assert.equal(sky().night, false);
  assert.equal(sky().weather.snow, 0);
  assert.ok(sky().weather.precipitation > 0 && !sky().garlands);
  weather = 'fog';
  assert.equal(sky().weather.fog, 1);
  ed.plan.dashboards![0].islandTime = 'night';
  assert.equal(sky().night, true);
  assert.equal(sky().dream, true);
  assert.equal(sky().weather.fog, 1);
  id = undefined;
  delete ed.plan.islandTime;
  assert.equal(sky().night, false);
  assert.equal(sky().weather.snow, 1);
  delete ed.plan.islandCondition;
  assert.equal(sky().weather.fog, 1);
  assert.equal(sky().ground.snow, 0);
});

test('the island’s chimney stands clear of the solar panels, and where it always did without them', () => {
  // two slopes of 10 × 4 m on the plan meeting in a ridge
  const corners = [
    [0, 3, 0],
    [10, 3, 0],
    [10, 6, -4],
    [0, 6, -4],
    [10, 3, -8],
    [0, 3, -8],
  ];
  const faces = [0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5];
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  roof.setIndex(faces);
  const panelsAt = (y: number, up: 1 | -1, length: number): Pick<LaidBlock, 'panels'> => ({
    panels: [{middle: [5, y, 4.5], along: [1, 0, 0], up: [0, up * 0.8, 0.6], width: 9.6, length}],
  });
  const bare = chimneySpot(roof, []);
  assert.ok(bare);
  const besidePanels = chimneySpot(roof, [panelsAt(2, 1, 4.6)]);
  assert.ok(besidePanels && besidePanels.z < -4.3, 'on the other slope');
  const lowOnBoth = chimneySpot(roof, [panelsAt(1.3, 1, 2), panelsAt(6.7, -1, 2)]);
  assert.ok(lowOnBoth && lowOnBoth.y > 4.5, 'over the panels, near the ridge');
  assert.equal(chimneySpot(roof, [panelsAt(4, 1, 40)]), null, 'no room at all: no chimney');
});
