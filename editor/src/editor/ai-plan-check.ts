// The AI build's plan check: the build stops after reading the plan, and the page opens the plan as read on the review's
// screen (ai-review.ts, its plan kind) over the owner's own drawing, the rooms the build left unlinked linked to the Home
// Assistant areas it guessed for them. Here: where the drawing lies under the plan (the build's plan-frame), the guessed
// areas put on (plan-guesses), the rooms whose zone the owner drew did not stay through a reading again (plan-zones-lost),
// and the windows the video did not confirm, marked for the owner to take off (plan-windows-unsure).

import {t} from '../i18n/i18n.ts';
import {setRoomArea} from '../core/layout.ts';
import {area, openingCoords} from '../core/geometry.ts';
import {isStairs} from '../core/catalog.ts';
import type {Plan, Point} from '../core/types.ts';

// A window's marker goes half way up its glass; a window without heights (an older file) is taken as the usual one.
const USUAL_SILL_METRES = 0.85;
const USUAL_HEAD_METRES = 2.1;

/**
 * Where the plan as read lies on the plan photo (the build's plan-frame): the photo's pixels a metre, the photo's y of the
 * plan's y = 0 (the plan's y runs up, the photo's down), and the size of the photo the build read.
 */
export interface PlanFrame {
  pixelsPerMetre: number;
  lowestY: number;
  width: number;
  height: number;
  /**
   * false when the drawing had no sizes and no scale bar (a sketch by hand): the build took its scale from the doors, and
   * the note asks for a room's size. A build before it says nothing: taken as sized.
   */
  sized: boolean;
}

/** The plan-frame the build sent, or null when it is not one. */
export function readPlanFrame(raw: unknown): PlanFrame | null {
  const frame = (raw ?? {}) as Partial<Record<keyof PlanFrame, unknown>>;
  const positive = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;
  if (!positive(frame.pixelsPerMetre) || !positive(frame.width) || !positive(frame.height)) return null;
  if (typeof frame.lowestY !== 'number' || !Number.isFinite(frame.lowestY)) return null;
  return {
    pixelsPerMetre: frame.pixelsPerMetre,
    lowestY: frame.lowestY,
    width: frame.width,
    height: frame.height,
    sized: frame.sized !== false,
  };
}

/**
 * Where the plan photo sits under the plan, as the editor's underlay keeps it (world = a·z + b, z = (u, −v) a pixel of the
 * photo as the editor holds it): the build's frame, for a photo this many pixels wide (the editor keeps it smaller).
 */
export function underlayPlace(frame: PlanFrame, photoWidth: number): {a: Point; b: Point} {
  const metresPerPixel = frame.width / photoWidth / frame.pixelsPerMetre;
  return {a: [metresPerPixel, 0], b: [0, frame.lowestY / frame.pixelsPerMetre]};
}

/** An area the build guessed for a room it left unlinked (plan-guesses): the room, the area's id and its name. */
export interface PlanGuess {
  room: string;
  area: string;
  name: string;
}

/** The plan-guesses the build sent, the well-formed ones; none when it sent no list (a build before them, our site). */
export function readPlanGuesses(raw: unknown): PlanGuess[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (guess): guess is PlanGuess =>
      !!guess &&
      typeof guess.room === 'string' &&
      typeof guess.area === 'string' &&
      typeof guess.name === 'string',
  );
}

/**
 * The names of the rooms whose zone the owner drew did not go back on the plan read again (the build's plan-zones-lost: a
 * room read anew): the page asks for it again. Names only; anything else is none.
 */
export function readZonesLost(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((name): name is string => typeof name === 'string' && name.trim() !== '');
}

/** A window at the plan check the video did not confirm: its id and where its marker goes (its middle, half way up). */
export interface UnsureWindowSpot {
  id: string;
  x: number;
  y: number;
  z: number;
}

/** The windows the build sent as not confirmed by the video (plan-windows-unsure): their ids; anything else is none. */
export function readUnsureWindows(raw: unknown): string[] {
  return readZonesLost(raw);
}

/** Where the marker of each of these windows goes, those still on the plan: the window's middle, half way up its glass. */
export function unsureWindowSpots(plan: Plan, ids: string[]): UnsureWindowSpot[] {
  const spots: UnsureWindowSpot[] = [];
  for (const opening of plan.openings) {
    if (opening.kind !== 'window' || !ids.includes(opening.id)) continue;
    const placed = openingCoords(plan.rooms, opening);
    if (!placed) continue;
    const bottom = opening.bottom ?? USUAL_SILL_METRES;
    const top = opening.top ?? USUAL_HEAD_METRES;
    spots.push({
      id: opening.id,
      x: (placed.a[0] + placed.b[0]) / 2,
      y: (placed.a[1] + placed.b[1]) / 2,
      z: (bottom + top) / 2,
    });
  }
  return spots;
}

/**
 * Where the marker of each staircase read too short goes (the build's plan-stairs-short), those still on the plan: its
 * middle, half way up. Same spots as the windows' markers.
 */
export function shortStairsSpots(plan: Plan, ids: string[]): UnsureWindowSpot[] {
  return plan.furniture
    .filter(item => ids.includes(item.id) && isStairs(item))
    .map(item => ({id: item.id, x: item.x, y: item.y, z: item.h / 2}));
}

/** What the drawing itself lacked, for the plan check's note: its sizes, its windows. */
export interface DrawingGaps {
  /** The drawing had no sizes and no scale bar: the rooms' sizes are guessed. */
  noSizes: boolean;
  /** The plan as read has no window at all. */
  noWindows: boolean;
}

/** What the drawing lacked: no sizes (the build's frame says so), no window on the plan as read. */
export function drawingGaps(plan: Pick<Plan, 'openings'>, frame: Pick<PlanFrame, 'sized'>): DrawingGaps {
  return {
    noSizes: !frame.sized,
    noWindows: !plan.openings.some(opening => opening.kind === 'window'),
  };
}

/**
 * The plan check's note under its lead: a bathroom the plan still lacks (the build read it again for that, and the video or
 * the owner's areas still show one), to pin; a drawing with no sizes or no windows (a sketch by hand, 2026-12-14: its
 * bedrooms came out a third of their size and no window anywhere), to pin; the windows the video did not confirm, marked, to
 * take off where there is none; the areas guessed, to check; the zones that did not stay, to draw again; or none.
 */
export function planCheckNote(
  guesses: PlanGuess[],
  zonesLost: string[],
  missing: string[] = [],
  unsureWindows = 0,
  shortStairs = 0,
  gaps: DrawingGaps = {noSizes: false, noWindows: false},
): string | null {
  const notes: string[] = [];
  if (missing.includes('bathroom'))
    notes.push(t('The plan seems to have no bathroom: put a pin where it is.'));
  if (gaps.noSizes)
    notes.push(t('Your plan has no sizes, so we guessed them: pin a room that is off and write its size.'));
  if (gaps.noWindows) notes.push(t('Your plan shows no windows: pin each wall that has one.'));
  if (unsureWindows > 0)
    notes.push(t('Windows marked ? did not show on the video: tap one that is not there to remove it.'));
  if (shortStairs > 0) notes.push(t('Stairs marked ? may be longer: if so, put a pin on them.'));
  if (guesses.length > 0) notes.push(t('We linked the rooms to your areas as we think: check them.'));
  if (zonesLost.length > 0)
    notes.push(t('Split {0} into two areas again: the room was read anew.', zonesLost.join(', ')));
  return notes.length > 0 ? notes.join(' ') : null;
}

/**
 * The plan with the rooms the build left unlinked linked to the areas it guessed for them, as the rooms step links a room
 * (it takes the area's name): an area once, never one a room has, never a shaft.
 */
export function planWithGuesses(plan: Plan, guesses: PlanGuess[]): Plan {
  const linked = structuredClone(plan);
  const taken = new Set(linked.rooms.map(room => room.area).filter(Boolean));
  for (const guess of guesses) {
    const room = linked.rooms.find(each => each.id === guess.room);
    if (!room || room.solid || room.area || taken.has(guess.area)) continue;
    setRoomArea(linked, room, guess.area, guess.name);
    taken.add(guess.area);
  }
  return linked;
}

// A room this small (a closet, a shaft, a nook) is no room the video is asked to show.
const FILMED_ROOM_SQUARE_METRES = 4;

/**
 * The rooms check's note when the video shows under half of the plan's rooms (2026-12-14: a paying owner's 24 s video showed
 * the kitchen alone, and the build furnished it alone, the other rooms of the plan left empty): how many it shows, before the
 * furniture is made. `framed`: the rooms the video has a frame for, as linked. None when it shows half of them or more.
 */
export function videoCoverageNote(plan: Pick<Plan, 'rooms'>, framed: ReadonlySet<string>): string | null {
  const rooms = plan.rooms.filter(
    room => !room.solid && Math.abs(area(room.polygon)) >= FILMED_ROOM_SQUARE_METRES,
  );
  const filmed = rooms.filter(room => framed.has(room.id)).length;
  if (rooms.length === 0 || filmed * 2 >= rooms.length) return null;
  return t(
    'Your video shows {0} of {1, plural, one {# room} other {# rooms}}: the rest stay empty. To furnish them, film every room and start again.',
    filmed,
    rooms.length,
  );
}
