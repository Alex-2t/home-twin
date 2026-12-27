// The ten typical homes (demo/homes.ts, D-030) through the editor's own code: what a person would meet opening each of them.
// Rooms, openings and walls are built as the editor builds them; the furniture is in the catalog and nothing reports “overlaps”,
// “blocks a door” or “goes into a wall” where the layout is a normal one; after the wizard's steps (rooms get their HA areas,
// “Auto-place” lights, the suggested sensors, devices) every light, sensor and device has its place, and auto-placement adds no conflicts;
// “Auto-place” also runs on all the home's lights from scratch.
// One home: node --test --test-name-pattern=studio src/core/homes.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {HOMES} from '../../demo/homes.ts';
import {migrate} from './plan.ts';
import {readPlan} from './plan-file.ts';
import {facadeItems} from './facade.ts';
import {insideOutline, thingFits, yardItems} from './yard.ts';
import {validate, openingCoords, pointIn} from './geometry.ts';
import {byId, colorsOf} from './catalog.ts';
import {isHex} from './color.ts';
import {furnitureConflicts, setRoomArea} from './layout.ts';
import {autoPlace as autoLights} from './light-place.ts';
import {recommend, orphans, isClimate, fitsAuto, roomOfArea} from './sensors.ts';
import {suggestedModel} from './climate-models.ts';
import {autoPlace as autoDevices, deviceKind, PLACEABLE, recOf, isAppliance} from './devices.ts';
import {planWalls, planSpots} from './plan-scene.ts';
import {mockHA, haPlanLights, mergePlanLights} from '../editor/ha.ts';
import type {
  DemoHaData,
  DemoHaLayer,
  Opening,
  OpeningInput,
  Outline,
  Plan,
  PlanInput,
  Point,
  Room,
  SensorContext,
} from './types.ts';

// (The demo's data and HA's switches are handed to ha.ts as its own parameters take them: the Parameters<…> casts below.
// The ! below: every home has openings, and what a check found is there.)

const near = (p: Point, poly: Outline, d = 0.02): boolean =>
  pointIn(p, poly) ||
  poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= d;
  });
const conflicts = (plan: Plan): string[] =>
  [...furnitureConflicts(plan)].map(([id, why]) => {
    const f = plan.furniture.find(f => f.id === id);
    return `${id} ${f?.name || f?.model}: ${why}`;
  });

/**
 * A house's floors as plans of their own (D-145): the plan's own lists, then each other floor's lists with the plan's shared
 * parts (its walls, scenes), as the editor shows that floor. A home of one floor: itself.
 */
function floorsOf(home: PlanInput): {name: string; plan: PlanInput}[] {
  const shared: PlanInput = {...home};
  delete shared.storeys;
  delete shared.storey;
  const floors = [{name: home.storey?.name ?? 'ground floor', plan: shared}];
  for (const storey of home.storeys ?? []) {
    const {id, name, level, haFloor, ...lists} = storey;
    void [id, level, haFloor];
    floors.push({name, plan: {...shared, ...lists}});
  }
  return floors;
}

/** The area of every room on every floor of the home (a demo room's id is its area): a sensor's area is a room somewhere. */
const homeAreas = (home: PlanInput): Set<string> =>
  new Set(floorsOf(home).flatMap(floor => (floor.plan.rooms ?? []).map(room => room.id)));

for (const h of HOMES)
  test(h.title, async t => {
    const {HA, DEMO: home}: {HA: DemoHaData; DEMO: PlanInput} = await h.load();
    if (home.yard)
      await t.test('the plot, its models and the lights on the house survive opening the file', () => {
        const plan = readPlan(JSON.stringify(home));
        const yard = plan.yard;
        assert.ok(yard && plan.roof);
        for (const room of plan.rooms) assert.ok(insideOutline(room.polygon, yard.boundary), room.id);
        const ha = mockHA(HA);
        const items = yardItems(plan, id => ha.entity(id));
        assert.equal(items.length, yard.plants.length);
        for (const item of yard.plants) {
          assert.ok(thingFits(item, yard.boundary), item.id);
          assert.ok(!plan.rooms.some(room => pointIn(item.point, room.polygon)), item.id);
          if (item.entity) assert.ok(ha.entity(item.entity), item.entity);
        }
        const lights = facadeItems(plan, id => ha.entity(id));
        assert.equal(lights.length, home.facadeLights?.length ?? 0);
        for (const light of lights) assert.ok(light.power?.on, light.id);
      });
    const floors = floorsOf(home);
    // a home of one floor is checked as it always was; a house of several, floor by floor
    if (floors.length === 1) return checkFloor(t, HA, floors[0].plan, homeAreas(home));
    for (const floor of floors)
      await t.test(floor.name, floorTest => checkFloor(floorTest, HA, floor.plan, homeAreas(home)));
  });

/** What a person would meet on one floor of a home (the top of the file). */
async function checkFloor(
  t: test.TestContext,
  HA: DemoHaData,
  DEMO: PlanInput,
  areasOfHome: Set<string>,
): Promise<void> {
  const given = structuredClone(DEMO);
  const plan = migrate(structuredClone(DEMO));
  const ha: DemoHaLayer = mockHA(structuredClone(HA));
  const rooms = new Map(plan.rooms.map(r => [r.id, r]));

  await t.test('rooms', () => {
    assert.deepEqual(
      validate(plan.rooms).map(e => `${e.room}: ${e.text}`),
      [],
    );
    assert.deepEqual(
      plan.rooms.filter((r, i) => plan.rooms.findIndex(x => x.id === r.id) !== i).map(r => r.id),
      [],
      'room ids repeat',
    );
  });

  await t.test('openings and walls', () => {
    // an opening that finds no wall is dropped on load; one whose wall is too short for it is not drawn
    const key = (o: Opening | OpeningInput): string => JSON.stringify([o.a, o.b]);
    const lost = given
      .openings!.filter(o => !plan.openings.some(p => key(p) === key(o)))
      .map(o => `${o.kind} ${JSON.stringify(o.a)}–${JSON.stringify(o.b)}: no wall`);
    const hidden = plan.openings
      .filter(o => !openingCoords(plan.rooms, o))
      .map(o => `${o.kind} ${o.id}: does not fit its wall`);
    assert.deepEqual([...lost, ...hidden], []);
    const w = planWalls(plan);
    assert.equal(w.hidden, 0);
    assert.ok(w.g.footprint, 'no walls built');
  });

  await t.test('furniture', () => {
    const bad = [];
    for (const f of plan.furniture) {
      const c = byId(f.model);
      if (!c) {
        bad.push(`${f.id}: no model “${f.model}” in the catalog`);
        continue;
      }
      if (c.min && c.max)
        (['w', 'd', 'h'] as const).forEach((k, i) => {
          if (f[k] < c.min[i] - 1e-6 || f[k] > c.max[i] + 1e-6)
            bad.push(`${f.id} ${f.model}: ${k}=${f[k]} outside ${c.min[i]}…${c.max[i]}`);
        });
      for (const k of ['color', 'color2'] as const)
        if (f[k] && !isHex(f[k]) && !colorsOf(c).includes(f[k]))
          bad.push(`${f.id} ${f.model}: no color “${f[k]}”`); // or a custom #rrggbb
      if (f.color2 && !c.color2) bad.push(`${f.id} ${f.model}: no second color`);
      if (f.v && c.vars && !c.vars.some(v => v[0] === f.v))
        bad.push(`${f.id} ${f.model}: no variant “${f.v}”`);
    }
    const ids = plan.furniture.map(f => f.id);
    bad.push(...ids.filter((id, i) => ids.indexOf(id) !== i).map(id => `${id}: repeated id`));
    assert.deepEqual([...bad, ...conflicts(plan)], []);
  });

  // the wizard: rooms get their HA areas (here the area id is the room id; the other part of a room, its zone, has its own in the plan),
  // then lights, sensors and devices are placed. on(a) — the room of area a
  for (const r of plan.rooms) if (HA.areas[r.id]) setRoomArea(plan, r, r.id, HA.areas[r.id]);
  const on = (a: string | null | undefined): Room | null => roomOfArea(plan, a);
  plan.lights = mergePlanLights(plan.lights, haPlanLights(ha), ha.switches());

  await t.test('lights', () => {
    const bad = [];
    // an area that is not a room on the plan (“Outside”) is fine: its lights wait for a room (wizard-state.ts: lampWaits); a typo is not
    for (const a of new Set(HA.lights.map(l => l.area).filter((a): a is string => Boolean(a))))
      if (!HA.areas[a]) bad.push(`area “${a}” has lights but is not in HA.areas`);
    for (const L of plan.lights.filter(L => L.placed)) {
      const r = rooms.get(L.room ?? ''); // a light without a room finds none
      if (!r) {
        bad.push(`${L.id}: no room “${L.room}”`);
        continue;
      }
      const pts = [...(L.points || []), ...(L.segments || []).flat()];
      if (!pts.length) bad.push(`${L.id}: placed with no points`);
      for (const p of pts)
        if (!near(p, r.polygon)) bad.push(`${L.id}: ${JSON.stringify(p)} is outside “${r.name}”`);
    }
    const todo = plan.lights.filter(L => !L.placed && on(L.area)).map(L => L.id);
    autoLights(plan);
    bad.push(
      ...todo
        .filter(id => !plan.lights.find(L => L.id === id)!.placed)
        .map(id => `${id}: “Auto-place” left it out`),
    );
    assert.deepEqual(bad, []);
  });

  // the same home from scratch: every HA light un-placed, “Auto-place” finds each one a spot in its room with no new conflicts.
  // A home may place all its lights by hand for the look (the examples, D-064); this keeps auto-placement checked on every home.
  await t.test('lights from scratch', () => {
    const p = migrate(structuredClone(DEMO));
    for (const r of p.rooms) if (HA.areas[r.id]) setRoomArea(p, r, r.id, HA.areas[r.id]);
    p.lights = mergePlanLights([], haPlanLights(ha), ha.switches()).map(L => ({
      ...L,
      placed: false,
      points: [],
      segments: [],
    }));
    const before = new Set(furnitureConflicts(p).keys());
    const bad = [];
    autoLights(p);
    for (const L of p.lights) {
      const r = p.rooms.find(r => r.id === L.room);
      if (!roomOfArea(p, L.area)) continue;
      if (!L.placed || !r) {
        bad.push(`${L.id}: “Auto-place” left it out`);
        continue;
      }
      for (const q of [...(L.points || []), ...(L.segments || []).flat()])
        if (!near(q, r.polygon)) bad.push(`${L.id}: ${JSON.stringify(q)} is outside “${r.name}”`);
    }
    bad.push(
      ...conflicts(p)
        .filter(s => !before.has(s.split(' ')[0]))
        .map(s => 'after auto-placement ' + s),
    );
    assert.deepEqual(bad, []);
  });

  const ctx: SensorContext = {sensors: ha.sensors(), areas: ha.areas(), state: e => ha.state(e)};
  await t.test('sensors', () => {
    plan.sensors = recommend(plan, ctx).map((x, i) => ({id: 's' + i, ...x}));
    const bad = [];
    // every room whose area has room-air sensors gets them on its wall; a sensor with no room is asked about (orphans), not lost
    for (const s of ctx.sensors.filter(s => isClimate(s) && fitsAuto(s) && on(s.area)))
      if (!plan.sensors.some(S => S.room === on(s.area)!.id))
        bad.push(`“${on(s.area)!.name}” has ${s.entity}, nothing suggested`);
    const spots = planSpots(plan, ctx, {cam: [0.53, -0.85]});
    for (const S of plan.sensors)
      if (!spots.some(sp => sp.id === S.id))
        bad.push(`${S.entity}: no wall for it in “${rooms.get(S.room)?.name}”`);
    // a sensor whose area is a room on another floor of the house is that floor's (D-145)
    const lost = orphans(plan, ctx)
      .filter(s => s.area && !areasOfHome.has(s.area))
      .map(s => `${s.entity}: area “${s.area}” has no room`);
    assert.deepEqual([...new Set(bad), ...lost], []);
  });

  await t.test('devices', () => {
    const devs = ha.devices();
    const ent = (e: string) => ha.entity(e);
    const before = new Set(furnitureConflicts(plan).keys());
    autoDevices(plan, devs, ent);
    const bad = devs
      .filter(
        d =>
          PLACEABLE.has(deviceKind(d, ent(d.entity))) &&
          // Climate appliances with no matching furniture wait for manual placement.
          (!isAppliance(d, deviceKind(d, ent(d.entity))) || suggestedModel(d) === 'floorHeat') &&
          on(d.area) &&
          !recOf(plan, d.entity),
      )
      .map(d => `${d.entity}: not placed`);
    const made = conflicts(plan)
      .filter(s => !before.has(s.split(' ')[0]))
      .map(s => 'after auto-placement ' + s);
    assert.deepEqual([...bad, ...made], []);
  });
}
