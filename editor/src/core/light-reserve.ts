import {formFor, lineForm} from './fixtures.ts';
import type {LightForm, Storey} from './types.ts';

// a cone per spot, up to CONE_MAX; a fixture with more — one wide cone in the middle (each source costs every pixel: a wall tablet with the card)
export const CONE: Partial<Record<LightForm, {power: number; angle: number}>> = {
  pendant: {power: 72, angle: 0.8},
  spots: {power: 60, angle: 0.62},
};
export const CONE_MAX = 2;

export const MIN_LIT_SEGMENT = 0.3;

// Only one floor has live fixtures at a time. Estimate its largest possible
// pool per type without constructing any meshes for hidden storeys.
export function floorLightReserve(
  floors: (Pick<Storey, 'lights' | 'openings'> & Partial<Pick<Storey, 'furniture'>>)[],
) {
  const lamps = {PointLight: 0, RectAreaLight: 0, SpotLight: 0};
  let windows = 0;
  for (const floor of floors) {
    let points = 0,
      areas = 0,
      spots = 0;
    windows = Math.max(windows, floor.openings.filter(o => o.kind === 'window').length);
    for (const lamp of floor.lights) {
      if (!lamp.placed) continue;
      const own = (lamp.with && floor.lights.find(l => l.id === lamp.with && l.placed)) || lamp;
      if (!own.room || !Number.isFinite(own.h)) continue;
      const form = formFor(own);
      if (lineForm(form)) {
        const segments = own.segments ?? [];
        const long = segments.filter(
          ([[ax, ay], [bx, by]]) => Math.hypot(bx - ax, by - ay) >= MIN_LIT_SEGMENT,
        );
        if (segments.length) areas += Math.max(1, long.length);
      } else if (CONE[form]) {
        const n = own.points?.length ?? 0;
        spots += n > CONE_MAX ? 1 : n;
      } else points++;
    }
    for (const item of floor.furniture ?? []) {
      if (item.model === 'lampPost') points++;
      if (item.model === 'festoon') points += 2;
      if (item.model === 'treeSpot') spots++;
      if (item.model === 'wallLantern') spots += 2;
    }
    lamps.PointLight = Math.max(lamps.PointLight, points);
    lamps.RectAreaLight = Math.max(lamps.RectAreaLight, areas);
    lamps.SpotLight = Math.max(lamps.SpotLight, spots);
  }
  return {lamps, windows};
}
