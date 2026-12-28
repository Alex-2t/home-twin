// A building is the connected footprint of its walls across the levels of the plot. Keep room ids in
// the file, never polygon indices: their order changes when a room moves or the viewer changes floor.
import pc from 'polygon-clipping';
import {area, centroid, ceilingOf, labelPoint, pointIn, wallFootprint} from './geometry.ts';
import {shownStorey, storeysOf} from './storeys.ts';
import type {BuildingSettings, ClipPolygon, Plan, Point, RoofPlan, Room, StoreyFacts} from './types.ts';

export interface Building {
  key: string;
  main: boolean;
  settings: BuildingSettings;
  footprint: ClipPolygon;
  floors: StoreyFacts[];
  rooms: Map<string, Room[]>;
  roof: RoofPlan | null;
  facade?: string;
  height?: number;
}

type Site = Pick<Plan, 'rooms' | 'wall' | 'storey' | 'storeys' | 'buildings' | 'roof'>;

function inside(point: Point, [outer, ...holes]: ClipPolygon): boolean {
  return pointIn(point, outer) && !holes.some(hole => pointIn(point, hole));
}

export function buildingAt(buildings: Building[], point: Point): Building | undefined {
  return buildings.find(building => inside(point, building.footprint));
}

export function buildingsOf(plan: Site): Building[] {
  const levels = storeysOf(plan);
  const floors = levels.map(facts =>
    facts.id === shownStorey(plan).id ? plan : plan.storeys!.find(s => s.id === facts.id)!,
  );
  const result: Building[] = [];
  try {
    const walls = floors.filter(f => f.rooms.length).map(f => wallFootprint(f.rooms, f.wall?.outer));
    if (!walls.length) return [];
    const footprints = walls.length === 1 ? walls[0] : pc.union(walls[0], ...walls.slice(1));
    const centers = new Map(
      floors.flatMap(floor =>
        floor.rooms.map(room => {
          const middle = centroid(room.polygon);
          return [room, pointIn(middle, room.polygon) ? middle : labelPoint(room.polygon)] as const;
        }),
      ),
    );
    for (const footprint of footprints) {
      const rooms = new Map<string, Room[]>();
      floors.forEach((floor, index) => {
        const own = floor.rooms.filter(room => inside(centers.get(room)!, footprint));
        if (own.length) rooms.set(levels[index].id, own);
      });
      const occupied = levels.filter(floor => rooms.has(floor.id));
      const ground = occupied.find(f => f.level === 0) ?? occupied.at(-1);
      if (!ground) continue;
      const anchor = rooms.get(ground.id)!.find(room => !room.solid) ?? rooms.get(ground.id)![0];
      const saved = plan.buildings?.find(entry =>
        rooms.get(entry.floor)?.some(room => room.id === entry.room),
      );
      const settings = saved ?? {floor: ground.id, room: anchor.id};
      result.push({
        key: JSON.stringify([settings.floor, settings.room]),
        main: !!settings.main,
        settings,
        footprint,
        rooms,
        floors: occupied,
        roof: settings.roof === undefined ? (plan.roof ?? null) : settings.roof,
        facade: settings.facade,
        height: settings.height,
      });
    }
  } catch {
    // An unfinished outline must never block editing the rooms or the other steps.
    return [];
  }
  result.sort(
    (a, b) =>
      Number(b.main) - Number(a.main) || Math.abs(area(b.footprint[0])) - Math.abs(area(a.footprint[0])),
  );
  const main = result[0];
  if (main) {
    main.main = true;
    for (const building of result.slice(1)) {
      building.main = false;
      building.facade ??= main.facade;
      building.height ??= main.height;
    }
  }
  return result;
}

/** A lower floor has to reach the slab above. The exposed top floor can have its own ceiling. */
export function buildingHeight(building: Building, floor: Pick<Plan, 'storey' | 'wall'>): number {
  return building.floors[0].id === shownStorey(floor).id && building.height !== undefined
    ? ceilingOf({wall: {height: building.height}})
    : ceilingOf(floor);
}

export function roomHeights(plan: Site): Map<string, number> | undefined {
  if (!plan.buildings?.some(entry => entry.height !== undefined)) return;
  const heights = new Map<string, number>();
  for (const building of buildingsOf(plan)) {
    const height = buildingHeight(building, plan);
    if (height === ceilingOf(plan)) continue;
    for (const room of building.rooms.get(shownStorey(plan).id) ?? []) heights.set(room.id, height);
  }
  return heights;
}

export function roomCeiling(plan: Site, roomId: string | null | undefined): number {
  return (roomId ? roomHeights(plan)?.get(roomId) : undefined) ?? ceilingOf(plan);
}

export function localWalls(plan: Site, roomId: string | undefined): Pick<Plan, 'wall'> {
  const height = roomCeiling(plan, roomId);
  return height === ceilingOf(plan) ? plan : {wall: {...plan.wall, height}};
}

/** Pick a roof needing the skeleton first, so a flat house never prevents a pitched garage from loading it. */
export function siteRoof(plan: Pick<Plan, 'roof' | 'buildings'>): RoofPlan | null {
  if (!plan.buildings?.length) return plan.roof ?? null;
  const roofs = [plan.roof, ...(plan.buildings ?? []).map(b => b.roof)].filter((r): r is RoofPlan => !!r);
  return roofs.find(r => r.form === 'hip' || r.form === 'gable') ?? roofs[0] ?? null;
}
