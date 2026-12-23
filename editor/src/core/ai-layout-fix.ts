// A proposed layout may depend on moving furniture and changing openings together.
// Rebase the whole change on the owner's plan, or leave it all for a new review.
import {openingCoords, validate} from './geometry.ts';
import {allFurnitureProblems} from './layout.ts';
import {zoneParts} from './plan.ts';
import type {Opening, Plan, Room} from './types.ts';

function fields(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map(key => [key, item[key]]),
        )
      : item,
  );
}
const same = (a: unknown, b: unknown): boolean => fields(a) === fields(b);

function merge<T extends {id: string}>(
  local: T[],
  base: T[],
  fixed: T[],
  compatible?: (mine: T, before: T, after: T) => boolean,
): T[] | null {
  const result = new Map(local.map(item => [item.id, item]));
  const previous = new Map(base.map(item => [item.id, item]));
  const proposed = new Map(fixed.map(item => [item.id, item]));
  if (result.size !== local.length || previous.size !== base.length || proposed.size !== fixed.length)
    return null;
  for (const id of new Set([...previous.keys(), ...proposed.keys()])) {
    const mine = result.get(id),
      before = previous.get(id),
      after = proposed.get(id);
    if (same(before, after) || same(mine, after)) continue;
    if (same(mine, before)) {
      if (after) result.set(id, after);
      else result.delete(id);
      continue;
    }
    if (!mine || !after || !before || (compatible && !compatible(mine, before, after))) return null;
    const merged = {...mine};
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
      if (same(before[key], after[key])) continue;
      if (!same(mine[key], before[key]) && !same(mine[key], after[key])) return null;
      if (key in after) merged[key] = after[key];
      else delete merged[key];
    }
    result.set(id, merged);
  }
  return [...result.values()];
}

export function layoutPlan(local: Plan, base: Plan, fixed: Plan): Plan | null {
  const edges = (room: Room) => [room.polygon, room.wt, room.wf, room.wp, room.rail, room.zone];
  const rooms = merge(
    local.rooms,
    base.rooms,
    fixed.rooms,
    (mine, before, after) =>
      same(edges(mine), edges(before)) ||
      same(edges(mine), edges(after)) ||
      same(edges(before), edges(after)),
  );
  if (!rooms || !rooms.length || validate(rooms).length || rooms.some(r => r.zone && !zoneParts(r)))
    return null;
  // Reindexing an edge after a merge can leave the actual window exactly where
  // the owner placed it. Compare in metres before treating this as a conflict.
  const placed = (list: Room[], o: Opening) => openingCoords(list, o);
  const normalized = local.openings.map(o => {
    const next = fixed.openings.find(other => other.id === o.id);
    if (!next || same(o.at, next.at)) return o;
    const a = placed(local.rooms, o),
      b = placed(rooms, next);
    if (a && b && Math.hypot(a.a[0] - b.a[0], a.a[1] - b.a[1], a.b[0] - b.b[0], a.b[1] - b.b[1]) < 0.00001)
      return {...o, at: next.at};
    return o;
  });
  const openings = merge(normalized, base.openings, fixed.openings);
  const furniture = merge(local.furniture, base.furniture, fixed.furniture);
  if (!openings || !furniture || openings.some(o => !placed(rooms, o))) return null;
  const kept = (id?: string) => !id || furniture.some(f => f.id === id);
  if (
    local.devices.some(
      d =>
        !kept(d.furn) ||
        ('floorRoom' in d && d.floorRoom && !rooms.some(r => r.id === d.floorRoom)) ||
        (d.opening && !openings.some(o => o.id === d.opening)),
    ) ||
    local.switches?.some(s => !kept(s.furn))
  )
    return null;
  const roomFor = (id: string) => {
    const original = local.rooms.find(r => r.id === id);
    return (
      rooms.find(r => r.id === id)?.id ??
      (original?.area && rooms.find(r => r.zone?.area === original.area)?.id)
    );
  };
  if ([...local.lights, ...local.sensors].some(item => item.room && !roomFor(item.room))) return null;
  const lights = local.lights.map(l => (l.room ? {...l, room: roomFor(l.room)} : l));
  const sensors = local.sensors.map(s => ({...s, room: roomFor(s.room) ?? s.room}));
  const plan = {...local, rooms, openings, furniture, lights, sensors};
  // What already stood in the way is the owner's to move, and what stands so in the AI's version was seen in the comparison:
  // only something newly in the way stops the fix. Each problem is compared by itself: a console in a doorway overlapped a
  // sofa too, and a fix that moved the door was refused, for the overlap was now the first thing wrong with it.
  const already = allFurnitureProblems(local);
  const shown = allFurnitureProblems(fixed);
  for (const [id, problems] of allFurnitureProblems(plan))
    for (const about of problems) if (!already.get(id)?.has(about) && !shown.get(id)?.has(about)) return null;
  return plan;
}
