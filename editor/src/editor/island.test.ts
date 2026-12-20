import {dashboardCopyName, dashboardPath, environmentOf} from '../core/dashboards.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {islandFootprint} from '../../island/framing.ts';
import {addStorey, withStoreyShown} from '../core/storeys.ts';
import {emptyPlan} from '../core/plan.ts';
import {festiveFlights} from '../../island/sleigh.ts';
import {chaletFinishes, islandWalls} from '../../island/finishes.ts';
import {edgePieces, bandsAt} from '../core/pieces.ts';
import {isWallKind, sideWall, bakeFinish} from '../core/surfaces.ts';
import {readPlan} from '../core/plan-file.ts';
import {islandSky} from './island-weather.ts';
import {sceneryBudget} from './island.ts';
import {solarSky, homeLocation, nextSunTimes, clockMinutes, atMinute, dayGradient} from './solar.ts';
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
  const scheduled = (time: number) =>
    solarSky(time, 'auto', null, {sunrise: at(7, 5), sunset: at(16, 40)}, false);
  assert.equal(scheduled(at(7, 4)).night, true);
  assert.equal(scheduled(at(7, 5)).night, false);
  assert.equal(scheduled(at(16, 39)).night, false);
  assert.equal(scheduled(at(16, 40)).dream, true);
  assert.ok(scheduled(at(16, 30)).daylight < scheduled(at(16)).daylight);
  for (const hour of [6, 7, 18, 19]) {
    assert.equal(solarSky(at(hour), 'auto', null, null, false).night, hour < 7 || hour >= 19);
  }
});

test('the day preview runs between two local midnights and follows the sunset on the track', () => {
  const now = new Date(2026, 11, 31, 12, 32, 12, 300).getTime();
  const at = (minute: number) => atMinute(now, minute);
  assert.equal(at(0), +new Date(2026, 11, 31));
  assert.equal(at(1440), +new Date(2027, 0, 1));
  assert.equal(clockMinutes(at(713)), 713);
  const events = {sunrise: at(420), sunset: at(1000)};
  const scene = (minute: number) => solarSky(at(minute), 'auto', null, events, false);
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
    solarSky(Date.UTC(2026, 11, 20, hour), 'auto', {...home, north}, null, false);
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
  assert.equal(
    solarSky(Date.UTC(2026, 11, 20, 10), 'auto', homeLocation(47, -149, 0), null, false).night,
    true,
  );
});

test('weather and the sky agree on sunset, manual overrides and stars still work', () => {
  const home = homeLocation(47.01, 28.86, 0)!;
  const now = Date.UTC(2026, 11, 20, 12);
  const {sunrise, sunset} = nextSunTimes(now, home);
  assert.ok(sunrise && sunset && sunrise > sunset && sunset > now);
  assert.equal(solarSky(sunset - 1, 'auto', home, null, false).night, false);
  assert.equal(solarSky(sunset, 'auto', home, null, false).dream, true);
  assert.equal(solarSky(sunset, 'auto', home, null, true).dream, false);
  assert.equal(solarSky(sunrise, 'auto', home, null, false).night, false);
  assert.equal(solarSky(sunset, 'day', home, null, false).night, false);
  assert.equal(solarSky(now, 'night', home, null, false).dream, true);
});

test('polar seasons do not need daily horizon crossings', () => {
  const home = homeLocation(78, 16, 0);
  assert.equal(solarSky(Date.UTC(2026, 5, 21, 0), 'auto', home, null, false).night, false);
  assert.equal(solarSky(Date.UTC(2026, 11, 21, 12), 'auto', home, null, false).night, true);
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

test('named dashboards keep independent environments and fall back to the original view', () => {
  const hall = {id: 'hall', name: 'Hall', environment: 'island-stars'};
  const file = (dashboards: unknown) => JSON.stringify({rooms: [room], environment: 'standard', dashboards});
  const plan = readPlan(file([hall, {...hall, id: 'study', name: 'Study', environment: 'island'}]));
  assert.equal(environmentOf(plan), 'standard');
  assert.equal(environmentOf(plan, 'hall'), 'island-stars');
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
  const day = solarSky(0, 'day', null, null, false);
  const night = solarSky(0, 'night', null, null, false);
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
