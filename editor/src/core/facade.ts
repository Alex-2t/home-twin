import {area, openingCoords, ceilingOf, STOREY_SLAB, WALL} from './geometry.ts';
import {buildingsOf, buildingHeight} from './buildings.ts';
import {wallAt} from './plan.ts';
import {shownStorey, storeysOf, storeyAsPlan} from './storeys.ts';
import {outdoorRoom} from './roof.ts';
import {FACADES, clamp, headAngles, facadeSignal, motionSignal, validFacadeLights} from './facade-spec.ts';
import {gardenPower, lightEntity} from './garden-lights.ts';
import type {Item3d} from './furniture3d.ts';
import type {FacadeLight, Plan, Point, HassEntityState} from './types.ts';
import type {SwitchPower} from './switches.ts';

type ReadEntity = (id: string) => HassEntityState | null | undefined;
export type MountedLight = Item3d & {facade: FacadeLight};

export function isMountedLight(item: Item3d): item is MountedLight {
  return (
    item.model === 'facadeLamp' &&
    !!item.facade &&
    Object.hasOwn(FACADES, item.facade.kind) &&
    validFacadeLights([item.facade])
  );
}

interface Floor {
  plan: Plan;
  id: string;
  bottom: number;
  heights: Map<string, number>;
}
type Target = {p: Point; height: number};

function floors(plan: Plan): Floor[] {
  const shown = shownStorey(plan);
  const result: Floor[] = [];
  const buildings = plan.buildings?.some(b => b.height) ? buildingsOf(plan) : [];
  let bottom = 0;
  for (const floor of storeysOf(plan)) {
    if (floor.level > shown.level) continue;
    const own = storeyAsPlan(plan, floor.id);
    if (floor.level < shown.level) bottom -= ceilingOf(own) + STOREY_SLAB;
    const heights = new Map<string, number>();
    for (const building of buildings) {
      const height = buildingHeight(building, own);
      for (const room of building.rooms.get(floor.id) ?? []) heights.set(room.id, height);
    }
    result.push({plan: own, id: floor.id, bottom, heights});
  }
  return result;
}

function output(light: FacadeLight, read: ReadEntity): SwitchPower {
  const state = facadeSignal(light.entity) ? read(light.entity) : null;
  const own = gardenPower({
    state: 'on',
    attributes: {color_temp_kelvin: clamp(light.kelvin ?? 3000, 1800, 7000)},
  });
  if (light.tint) own.lightColor = light.tint;
  own.level = clamp(light.brightness ?? 100, 1, 100) / 100;
  const power = light.entity ? gardenPower(state) : own;
  const attributes = state?.attributes;
  if (!lightEntity(light.entity) || (!attributes?.rgb_color && !attributes?.color_temp_kelvin))
    power.lightColor = own.lightColor;
  if (power.on && attributes?.brightness == null) power.level = own.level;
  if (light.kind === 'pir' && motionSignal(light.motion)) power.motion = read(light.motion)?.state === 'on';
  return power;
}

// Reject windows and doorways even when an opening is attached from the other side of a terrace.
function mount(floor: Floor, light: FacadeLight): MountedLight | null {
  if (!Object.hasOwn(FACADES, light.kind)) return null;
  const spec = FACADES[light.kind];
  const plan = floor.plan;
  const room = plan.rooms.find(r => r.id === light.room);
  if (!room || light.edge >= room.polygon.length || room.solid || !area(room.polygon)) return null;
  const wall = wallAt(plan, room, light.edge, light.at);
  if (wall.open || wall.rail || (wall.neighbor && (!outdoorRoom(wall.neighbor) || outdoorRoom(room))))
    return null;
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  const along = length * light.at;
  const [from, to] = wall.seg;
  const edgeClearance = Math.min(along - from, to - along) - 0.012;
  const w =
    light.kind === 'eaves' ? Math.min(edgeClearance * 2, clamp(light.span ?? spec.w, 0.25, 12)) : spec.w;
  if (w < 0.04 || w > edgeClearance * 2 + 1e-6) return null;
  const height = clamp(
    light.height,
    spec.h / 2 + 0.01,
    (floor.heights.get(room.id) ?? ceilingOf(plan)) - spec.h / 2 - 0.01,
  );
  for (const opening of plan.openings) {
    if (opening.at.room !== room.id && opening.at.room !== wall.neighbor?.id) continue;
    if (
      (opening.top ?? 2.1) < height - spec.h / 2 ||
      (opening.bottom ?? (opening.kind === 'door' ? 0 : 0.85)) > height + spec.h / 2
    )
      continue;
    const placed = openingCoords(plan.rooms, opening);
    if (!placed) continue;
    const [s0, s1] = [placed.a, placed.b].map(
      ([x, y]) => (x - wall.a[0]) * wall.u[0] + (y - wall.a[1]) * wall.u[1],
    );
    if (
      Math.abs(s0 - s1) < 0.01 ||
      [placed.a, placed.b].some(
        ([x, y]) => Math.abs((x - wall.a[0]) * wall.n[0] + (y - wall.a[1]) * wall.n[1]) > wall.t + 0.01,
      )
    )
      continue;
    if (Math.min(s0, s1) < along + w / 2 + 0.03 && Math.max(s0, s1) > along - w / 2 - 0.03) return null;
  }
  const offset = wall.t - WALL.inner + 0.003;
  const x = wall.a[0] + along * wall.u[0] + offset * wall.n[0];
  const y = wall.a[1] + along * wall.u[1] + offset * wall.n[1];
  if (!Number.isFinite(x + y)) return null;
  return {
    model: 'facadeLamp',
    id: 'facade:' + light.id,
    facade: light,
    x,
    y,
    w,
    d: spec.d,
    h: spec.h,
    z: floor.bottom + height - spec.h / 2,
    rot: (Math.atan2(wall.n[0], -wall.n[1]) * 180) / Math.PI,
    color: light.body ?? '#30363b',
    displayEntity: light.entity,
  };
}

export function facadeItems(plan: Plan, read: ReadEntity = () => null, lower = false): MountedLight[] {
  if (!plan.facadeLights?.length) return [];
  const available = floors(plan);
  return plan.facadeLights.flatMap(light => {
    const floor = available.find(f => f.id === light.floor && (lower || f.bottom === 0));
    const item = floor && mount(floor, light);
    return item ? [{...item, power: output(light, read)}] : [];
  });
}

function occupied(floor: Floor, light: FacadeLight, item: MountedLight, others: FacadeLight[]): boolean {
  return others.some(other => {
    if (
      other.id === light.id ||
      other.floor !== light.floor ||
      other.room !== light.room ||
      other.edge !== light.edge
    )
      return false;
    const neighbor = mount(floor, other);
    return (
      neighbor &&
      Math.hypot(item.x - neighbor.x, item.y - neighbor.y) < (item.w + neighbor.w) / 2 &&
      Math.abs((item.z ?? 0) + item.h / 2 - (neighbor.z ?? 0) - neighbor.h / 2) < (item.h + neighbor.h) / 2
    );
  });
}

export function fitsFacade(plan: Plan, light: FacadeLight): boolean {
  const floor = floors(plan).find(f => f.id === light.floor);
  if (!floor) return false;
  const item = mount(floor, light);
  return !!item && !occupied(floor, light, item, plan.facadeLights ?? []);
}

export function placement(plan: Plan, hit: Target, kind: string, old?: FacadeLight): FacadeLight | null {
  const spec = FACADES[kind];
  if (!spec) return null;
  let best: FacadeLight | null = null;
  let nearest = 0.075;
  for (const floor of floors(plan))
    for (const room of floor.plan.rooms) {
      const ceiling = floor.heights.get(room.id) ?? ceilingOf(floor.plan);
      if (hit.height < floor.bottom - 0.01 || hit.height > floor.bottom + ceiling + 0.01) continue;
      const points = room.polygon;
      for (let edge = 0; edge < points.length; edge++) {
        const a = points[edge];
        const b = points[(edge + 1) % points.length];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const at = ((hit.p[0] - a[0]) * dx + (hit.p[1] - a[1]) * dy) / (length * length);
        if (at <= 0 || at >= 1 || Math.abs((hit.p[0] - a[0]) * dy - (hit.p[1] - a[1]) * dx) > length * 1.2)
          continue;
        const height =
          kind === 'wash' && !old
            ? 0.11
            : kind === 'eaves' && !old
              ? ceiling - 0.075
              : hit.height - floor.bottom;
        const light: FacadeLight = {
          ...old,
          id: old?.id ?? 'preview',
          kind,
          floor: floor.id,
          room: room.id,
          edge,
          at,
          height: clamp(height, spec.h / 2 + 0.01, ceiling - spec.h / 2 - 0.01),
        };
        if (kind === 'eaves' && !old) light.span = Math.min(spec.w, Math.min(at, 1 - at) * length * 2 - 0.03);
        const item = mount(floor, light);
        if (!item) continue;
        const distance = Math.hypot(item.x - hit.p[0], item.y - hit.p[1]);
        if (distance >= nearest) continue;
        if (occupied(floor, light, item, plan.facadeLights ?? [])) continue;
        nearest = distance;
        best = light;
      }
    }
  return best;
}

export function headCenter(kind: string, second: boolean): [number, number, number] {
  const spec = FACADES[kind];
  return [kind === 'twin' ? (second ? 0.13 : -0.13) : 0, kind === 'pir' ? 0.065 : 0, spec.d * 0.61];
}

// Work in the same local axes as the bracket and optical source. Aiming behind the wall is not allowed.
export function aimAt(item: MountedLight, hit: Target, second: boolean): Partial<FacadeLight> | null {
  const angle = (item.rot * Math.PI) / 180;
  const [cx, cy, cz] = headCenter(item.facade.kind, second);
  const dx = hit.p[0] - item.x;
  const dz = item.y - hit.p[1];
  const right = dx * Math.cos(angle) - dz * Math.sin(angle) - cx;
  const forward = dx * Math.sin(angle) + dz * Math.cos(angle) - cz;
  if (forward <= 0) return null;
  const up = hit.height - ((item.z ?? 0) + item.h / 2 + cy);
  const yaw = Math.round((Math.atan2(right, forward) * 180) / Math.PI);
  const tilt = Math.round((Math.atan2(up, Math.hypot(right, forward)) * 180) / Math.PI);
  const angles = headAngles({...item.facade, yaw, tilt});
  return second ? {yaw2: angles.yaw, tilt2: angles.tilt} : angles;
}

// Restrict the light to the outside half of the wall, including its finish. The longest adjustable throw is 20 m.
// Behind the wall's face, metres: the fitting's plate and the face itself are lit too.
const BEHIND_FACE = 0.025;

/** The outer side of the wall a light is on, for the mask that keeps its light out of the rooms (OutsideLights.side). */
export function outerSide(item: Pick<MountedLight, 'x' | 'y' | 'rot'>): [number, number, number] {
  const radians = (item.rot * Math.PI) / 180;
  const outX = Math.sin(radians);
  const outZ = Math.cos(radians);
  return [outX, outZ, item.x * outX - item.y * outZ - BEHIND_FACE];
}

export function facadeGeometry(items: MountedLight[]): unknown[] {
  return items.map(({x, y, z, rot, w, facade}) => [x, y, z, rot, w, facade]);
}
