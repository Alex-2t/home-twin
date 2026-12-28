// One selection for the editor. The plan and its history always contain the whole site.
import {buildingAt, buildingHeight, buildingsOf, type Building} from '../core/buildings.ts';
import {ceilingOf, STOREY_SLAB} from '../core/geometry.ts';
import {shownStorey, storeyAsPlan, storeysOf} from '../core/storeys.ts';
import type {Plan, PlanLight, Point, StoreyFacts} from '../core/types.ts';

export class BuildingScope {
  all: Building[] = [];
  active?: Building;
  neighbours: Building[] = [];
  private snapshot = '';
  private plan?: Plan;
  private rooms = new Set<string>();
  private areas = new Set<string>();
  private lastFloor = new Map<string, string>();

  get multiple(): boolean {
    return this.all.length > 1;
  }

  // Walls can be temporarily disconnected while drawing a flat. Its rooms are still one home.
  sync(plan: Plan): void {
    const flat = plan.dwelling === 'flat' && !plan.buildings?.length;
    const snapshot = JSON.stringify([
      flat,
      plan.rooms,
      plan.wall,
      plan.roof,
      plan.buildings,
      plan.storey,
      plan.storeys?.map(s => [s.id, s.level, s.name, s.rooms, s.wall]),
    ]);
    if (this.plan === plan && snapshot === this.snapshot) return;
    this.plan = plan;
    this.snapshot = snapshot;
    this.all = buildingsOf(plan);
    if (flat && this.all.length > 1) this.all = [];
    this.choose(this.active?.key);
  }

  choose(key?: string): void {
    this.active = this.multiple ? this.all.find(building => building.key === key) : undefined;
    this.rooms.clear();
    this.areas.clear();
    this.neighbours = [];
    if (!this.active || !this.plan) return;
    const floor = shownStorey(this.plan).id;
    this.neighbours = this.all.filter(building => building !== this.active && building.rooms.has(floor));
    for (const room of this.active.rooms.get(floor) ?? []) {
      this.rooms.add(room.id);
      if (room.area) this.areas.add(room.area);
      if (room.zone?.area) this.areas.add(room.zone.area);
    }
  }

  // The same outlines are used for shading and hit testing. A garage on another floor must
  // not turn an empty patch of the upper floor into a button.
  neighbourAt(point: Point): Building | undefined {
    return buildingAt(this.neighbours, point);
  }

  remember(floor: string): void {
    if (this.multiple && (!this.active || this.active.rooms.has(floor)))
      this.lastFloor.set(this.active?.key ?? '', floor);
  }

  // A garage can share a plot with a taller house. Only offer levels the user can switch between.
  floorChoices(plan: Plan): StoreyFacts[] {
    const floors = this.active?.floors ?? storeysOf(plan);
    return floors.length > 1 ? floors : [];
  }

  // Going outside shows the highest floor of the site, even when the garage has only a ground floor.
  interiorFloor(plan: Plan): StoreyFacts {
    const floors = this.active?.floors ?? storeysOf(plan);
    const wanted = this.lastFloor.get(this.active?.key ?? '');
    return floors.find(floor => floor.id === wanted) ?? floors.find(floor => floor.level === 0) ?? floors[0];
  }

  room(id?: string | null): boolean {
    return !this.active || (!!id && this.rooms.has(id));
  }

  area(id?: string | null): boolean {
    return !this.active || (!!id && this.areas.has(id));
  }

  // A placement on the plan takes priority over the area last reported by Home Assistant.
  light(light: PlanLight, floor?: string): boolean {
    if (!this.active) return true;
    if (floor && this.plan && floor !== shownStorey(this.plan).id) {
      const rooms = this.active.rooms.get(floor) ?? [];
      return rooms.some(room =>
        light.room
          ? room.id === light.room
          : !!light.area && (room.area === light.area || room.zone?.area === light.area),
      );
    }
    return light.room ? this.room(light.room) : this.area(light.area);
  }

  point(point: Point | null, area?: string | null): boolean {
    if (!this.active) return true;
    const owner = point && buildingAt(this.all, point);
    return owner ? owner === this.active : this.area(area);
  }
}

// The 3D origin is on the displayed floor, not necessarily at ground level.
export function buildingBounds(plan: Plan, building: Building): [number, number] {
  let base = 0;
  let bottom = 0;
  let top = 0;
  for (const floor of storeysOf(plan)) {
    const level = storeyAsPlan(plan, floor.id);
    if (floor.level < shownStorey(plan).level) base -= ceilingOf(level) + STOREY_SLAB;
    if (floor.id === building.floors[0].id) top = base + buildingHeight(building, level);
    if (floor.id === building.floors.at(-1)?.id) bottom = base;
  }
  return [bottom, top];
}
