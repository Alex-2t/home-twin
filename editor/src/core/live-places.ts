// The live places of an item from parts (PartsItem.live): where a thing of the user's own shows what Home Assistant tells of
// it — digits on its display, a bar, a light, parts that turn. The model that draws the thing only marks them, from these
// four kinds; what each does is ours, so a thing never brings code of its own. The checks and what fits what are here,
// without Three; live-places-3d.ts draws them.
import {STATE_VALUE, liveReading} from './live-signal.ts';
import {smartState, validSignal} from './smart-state.ts';
import type {LiveReading, LiveValue, SignalProfile} from './live-signal.ts';
import type {SwitchPower} from './switches.ts';
import type {HassEntityState, LiveBar, LiveDigits, LivePlace, PartsItem} from './types.ts';

/** The most live places of one thing. */
export const MOST_LIVE_PLACES = 6;
/** A sample is a reading, not a sentence. */
const MOST_SAMPLE_CHARS = 12;
const KINDS = ['digits', 'bar', 'light', 'turn'];
const AXES = ['x', 'y', 'z'];
const HEX = /^#[0-9a-f]{6}$/i;
const VALUE_KEY = /^[a-z_]{1,40}$/;

type Fields = Record<string, unknown>;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isVector = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every(isNumber);

function faceProblems(place: Fields): string[] {
  const problems: string[] = [];
  if (!isVector(place.size, 2) || !place.size.every(side => side > 0))
    problems.push('size must be [w, h], both > 0');
  if (place.tilt != null && !isVector(place.tilt, 3)) problems.push('tilt must be [x, y, z] degrees');
  if (!HEX.test(String(place.color ?? ''))) problems.push('color must be "#rrggbb"');
  if (place.value != null && !VALUE_KEY.test(String(place.value)))
    problems.push('value must be a value’s key');
  return problems;
}

/** What is wrong with one place; partCount: the item's entries of parts. */
function placeProblems(value: unknown, partCount: number): string[] {
  if (typeof value !== 'object' || value === null) return ['not an object'];
  const place = value as Fields;
  if (!KINDS.some(kind => kind === place.kind))
    return [`unknown kind "${String(place.kind)}" (use ${KINDS.join(', ')})`];
  const problems = isVector(place.at, 3) ? [] : ['at must be [x, y, z]'];
  if (place.kind === 'turn') {
    const {parts, axis} = place;
    if (!AXES.some(known => known === axis)) problems.push('axis must be "x", "y" or "z"');
    const isEntry = (index: unknown): boolean =>
      isNumber(index) && Number.isInteger(index) && index >= 0 && index < partCount;
    if (!Array.isArray(parts) || !parts.length || !parts.every(isEntry))
      problems.push(`parts must be entries of "parts", from 0 to ${partCount - 1}`);
    return problems;
  }
  problems.push(...faceProblems(place));
  if (place.kind === 'bar') {
    const {min, max} = place;
    const hasNeither = min == null && max == null;
    if (!hasNeither && !(isNumber(min) && isNumber(max) && max > min))
      problems.push('min and max go together, max above min');
  }
  if (place.kind === 'digits' && place.sample != null)
    if (typeof place.sample !== 'string' || place.sample.length > MOST_SAMPLE_CHARS)
      problems.push(`sample must be a text of at most ${MOST_SAMPLE_CHARS} characters`);
  if (place.kind === 'light' && place.off != null && !HEX.test(String(place.off)))
    problems.push('off must be "#rrggbb"');
  return problems;
}

/** What is wrong with an item's live places, for the one who draws them; empty: nothing. */
export function liveProblems(item: Pick<PartsItem, 'parts'> & {live?: unknown}): string[] {
  const {live, parts} = item;
  if (live == null) return [];
  if (!Array.isArray(live)) return ['live must be a list'];
  const problems = live.flatMap((place, index) =>
    placeProblems(place, parts.length).map(problem => `live[${index}]: ${problem}`),
  );
  if (live.length > MOST_LIVE_PLACES) problems.push(`live: at most ${MOST_LIVE_PLACES} places`);
  return problems;
}

/** The places this editor draws; a wrong one, or one of a newer editor's kind, is left out and the thing is drawn without it. */
export function livePlaces(item: PartsItem | null | undefined): LivePlace[] {
  const live: unknown = item?.live;
  if (!item || !Array.isArray(live)) return [];
  return live
    .filter((place): place is LivePlace => placeProblems(place, item.parts.length).length === 0)
    .slice(0, MOST_LIVE_PLACES);
}

export const isLive = (item: PartsItem | null | undefined): boolean => livePlaces(item).length > 0;

const showsValue = (place: LivePlace): place is LiveDigits | LiveBar =>
  place.kind === 'digits' || place.kind === 'bar';

/** Whether the thing has a place for what the entity gives: a number needs digits or a bar, on and off a light or a turn. */
export function canShow(item: PartsItem | null | undefined, profile: SignalProfile): boolean {
  const places = livePlaces(item);
  const hasNumberPlace = places.some(showsValue);
  if (!profile.values.length) return places.some(place => !showsValue(place));
  return hasNumberPlace || (profile.onOff && places.length > 0);
}

/**
 * The value a place shows: the one it was drawn for, or, linked to another entity since, the entity's own state or its first
 * number; undefined: the entity gives none now.
 */
export function placeValue(place: LiveDigits | LiveBar, reading: LiveReading): LiveValue | undefined {
  const {values} = reading;
  return values[place.value ?? STATE_VALUE] ?? values[STATE_VALUE] ?? Object.values(values)[0];
}

/** How full a bar is, 0 to 1. A value with no range known fills it whole. */
export function barShare(bar: LiveBar, value: LiveValue): number {
  const min = bar.min ?? value.min;
  const max = bar.max ?? value.max;
  if (min === undefined || max === undefined) return value.number > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, (value.number - min) / (max - min)));
}

/** The keys of the values the places show, each once: a model's sample needs one of each. */
export const shownValues = (item: PartsItem | null | undefined): string[] => [
  ...new Set(
    livePlaces(item)
      .filter(showsValue)
      .map(place => place.value ?? STATE_VALUE),
  ),
];

/** What a thing shows of the entity linked to it; null: it has no live places, or nothing is linked. */
export function livePower(
  item: PartsItem | null | undefined,
  entity: string | undefined,
  entityOf: (entity: string) => HassEntityState | null | undefined,
): SwitchPower | null {
  if (!isLive(item) || !validSignal(entity)) return null;
  const state = entityOf(entity);
  const live = liveReading(entity, state);
  return {...smartState(state), ...(live ? {live} : {})};
}
