// A reading carried to a wall (modes/sensors.ts): the plan's readings as they would be with it let go. Nothing here changes the
// plan: the same list is shown on the plan and in 3D while the reading is carried, and becomes the plan's when it is let go.
import {WALL} from '../core/geometry.ts';
import type {PlacedSensor} from '../core/sensors.ts';
import type {PlanSensor, Point} from '../core/types.ts';

/** A label drawn narrower than this share of its size is squeezed: its squeeze is kept with its place (PlanSensor.sc). */
const SQUEEZED = 0.999;

/** Where a reading would go: a room, and there a point of its wall or the reading it hangs below. */
export interface Carry {
  sensor: PlanSensor;
  room: string;
  at?: Point;
  under?: string;
}

const millimetres = (value: number): number => +value.toFixed(3);

/** The point of the wall's face a label stands at, as the plan keeps it (PlanSensor.at). */
export const wallPointOf = (spot: Pick<PlacedSensor, 'c' | 'n'>): Point => [
  millimetres(spot.c[0] - spot.n[0] * WALL.inner),
  millimetres(spot.c[1] - spot.n[1] * WALL.inner),
];

/** A reading kept where its label stands, squeezed as it is there. */
export function keptAt(sensor: PlanSensor, spot: Pick<PlacedSensor, 'c' | 'n' | 'scale'>): PlanSensor {
  const kept: PlanSensor = {...sensor, at: wallPointOf(spot)};
  if (spot.scale < SQUEEZED) kept.sc = millimetres(spot.scale);
  else delete kept.sc;
  return kept;
}

/** The reading and those that hang below it, theirs too. */
export function columnOf(sensors: PlanSensor[], id: string): Set<string> {
  const column = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const sensor of sensors) {
      if (!sensor.under || !column.has(sensor.under) || column.has(sensor.id)) continue;
      column.add(sensor.id);
      grew = true;
    }
  }
  return column;
}

/**
 * The readings with those of some rooms that stand in a row on their own kept where they are now: one of them moved, or one
 * more put there, would have the row laid out anew, and the others would jump.
 */
export function keepRow(
  sensors: PlanSensor[],
  rooms: ReadonlySet<string>,
  spots: PlacedSensor[],
  except: ReadonlySet<string>,
): PlanSensor[] {
  return sensors.map(sensor => {
    if (except.has(sensor.id) || !rooms.has(sensor.room) || sensor.at || sensor.under) return sensor;
    const spot = spots.find(each => each.id === sensor.id);
    return spot ? keptAt(sensor, spot) : sensor;
  });
}

/**
 * The plan's readings with the carried one let go: it and its column go to the new room, the others there (and where it came
 * from) stay as they stand now (spots: the labels before it was picked up). A new reading comes last.
 */
export function withCarried(sensors: PlanSensor[], carry: Carry, spots: PlacedSensor[]): PlanSensor[] {
  const column = columnOf(sensors, carry.sensor.id);
  const wasIn = sensors.find(sensor => sensor.id === carry.sensor.id)?.room;
  const rooms = new Set([carry.room, ...(wasIn ? [wasIn] : [])]);
  const moved: PlanSensor = {...carry.sensor, room: carry.room};
  delete moved.at;
  delete moved.under;
  delete moved.sc;
  if (carry.under) moved.under = carry.under;
  else if (carry.at) moved.at = carry.at;
  const others = keepRow(sensors, rooms, spots, column).map(sensor => {
    if (sensor.id === moved.id) return moved;
    return column.has(sensor.id) ? {...sensor, room: carry.room} : sensor;
  });
  return wasIn === undefined ? [...others, moved] : others;
}
