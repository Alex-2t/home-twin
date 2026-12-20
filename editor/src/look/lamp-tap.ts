// A lamp switched by a tap on it in the 3D (a wish from a user's home, Facebook, 2026-12-15): a tap near a lamp's fitting
// turns it on or off, as its tile does. Only in a room opened: in the whole home's view a tap opens the room under it
// (model-tap.ts), and a room's ceiling lamp hangs right where the room is tapped to open it. Inside the room opened a tap on
// the room itself did nothing, so there the lamps take the taps.

import type {PlanLight, Point} from '../core/types.ts';

/** A spot on the page, in its pixels (a pointer's clientX and clientY). */
export type ScreenSpot = [number, number];

/** A lamp's fitting as the screen shows it: its points, and its line's or strip's pieces by their two ends. */
export interface LampOnScreen {
  id: string;
  points: ScreenSpot[];
  segments: [ScreenSpot, ScreenSpot][];
}

/** A spot of the plan at a height in metres, on the page; null: behind the camera. */
export type ToScreen = (point: Point, height: number) => ScreenSpot | null;

// How far from a lamp's fitting a tap still reaches it: half a fingertip.
export const LAMP_REACH_PX = 22;

/** The lamps of a room a tap can switch, each with where its fitting is on the page: placed lamps that have a height. */
export function lampsOnScreen(
  lights: readonly PlanLight[],
  room: string,
  toScreen: ToScreen,
): LampOnScreen[] {
  const lamps: LampOnScreen[] = [];
  for (const light of lights) {
    if (!tappable(light, room)) continue;
    // tappable() checked the height
    const height = light.h!;
    const points = (light.points ?? [])
      .map(point => toScreen(point, height))
      .filter((spot): spot is ScreenSpot => spot !== null);
    const segments: [ScreenSpot, ScreenSpot][] = [];
    for (const [from, to] of light.segments ?? []) {
      const start = toScreen(from, height);
      const end = toScreen(to, height);
      if (start && end) segments.push([start, end]);
    }
    if (points.length || segments.length) lamps.push({id: light.id, points, segments});
  }
  return lamps;
}

/** The lamp whose fitting is nearest a spot of the page, within `reach` pixels of it; null: none that near. */
export function lampUnder(
  lamps: readonly LampOnScreen[],
  spot: ScreenSpot,
  reach = LAMP_REACH_PX,
): string | null {
  let nearest: string | null = null;
  let nearestDistance = reach;
  for (const lamp of lamps) {
    const distance = distanceToLamp(lamp, spot);
    if (distance > nearestDistance) continue;
    nearest = lamp.id;
    nearestDistance = distance;
  }
  return nearest;
}

/**
 * Where a lamp's tip is shown: over the spot of its fitting nearest the pointer (a strip's tip by the finger that tapped it,
 * not at its far middle); null: nothing of it on the screen.
 */
export function lampTipSpot(lamp: LampOnScreen, pointer: ScreenSpot): ScreenSpot | null {
  let nearest: ScreenSpot | null = null;
  let nearestDistance = Infinity;
  const spots = [...lamp.points, ...lamp.segments.map(([start, end]) => nearestOnPiece(start, end, pointer))];
  for (const spot of spots) {
    const distance = Math.hypot(spot[0] - pointer[0], spot[1] - pointer[1]);
    if (distance >= nearestDistance) continue;
    nearest = spot;
    nearestDistance = distance;
  }
  return nearest;
}

/**
 * A lamp a tap can switch, in this room: placed on the plan, with a height to draw it at. A lamp that is part of another
 * fixture is drawn as that fixture, which takes the tap; one skipped is not on the plan.
 */
function tappable(light: PlanLight, room: string): boolean {
  if (light.room !== room) return false;
  if (!light.placed || light.with || light.skip) return false;
  return light.h != null && Number.isFinite(light.h);
}

/** How far a spot is from a lamp's nearest point or piece, in pixels. */
function distanceToLamp(lamp: LampOnScreen, spot: ScreenSpot): number {
  const toPoints = lamp.points.map(point => Math.hypot(point[0] - spot[0], point[1] - spot[1]));
  const toPieces = lamp.segments.map(([start, end]) => {
    const nearest = nearestOnPiece(start, end, spot);
    return Math.hypot(spot[0] - nearest[0], spot[1] - nearest[1]);
  });
  return Math.min(Infinity, ...toPoints, ...toPieces);
}

/** The spot of a straight piece between two spots nearest a given one. */
function nearestOnPiece(start: ScreenSpot, end: ScreenSpot, spot: ScreenSpot): ScreenSpot {
  const alongX = end[0] - start[0];
  const alongY = end[1] - start[1];
  const lengthSquared = alongX * alongX + alongY * alongY;
  if (lengthSquared === 0) return start;
  const share = ((spot[0] - start[0]) * alongX + (spot[1] - start[1]) * alongY) / lengthSquared;
  const clamped = Math.min(1, Math.max(0, share));
  return [start[0] + clamped * alongX, start[1] + clamped * alongY];
}
