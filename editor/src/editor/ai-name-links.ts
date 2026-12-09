// The room names the AI build's rooms check offers in place of Home Assistant's areas, for a build outside it (the owner,
// 2026-12-03: the editor's own "Link rooms" step, not a card of names). Each name is linked to a room as an area is: its id
// is NAME_AREA_PREFIX and the name as the page shows it, so the service reads the name from the id. The service links the
// rooms it named from the video to their names before it shows them; the video's stretches go with a name when the owner
// moves it to another room, as they go with an area (architect service, its rooms check).

import {t} from '../i18n/i18n.ts';
import {roomKind} from '../core/overview.ts';
import type {HaArea, Plan} from '../core/types.ts';

/** What begins the id of a room name offered as an area; the service reads the same. */
export const NAME_AREA_PREFIX = 'name:';

/** The names offered besides those the build gave: what a room most often is, as keys of the page's translations. */
const COMMON_ROOM_NAMES = [
  'Bedroom',
  "Kids' room",
  'Living room',
  'Kitchen',
  'Dining room',
  'Bathroom',
  'Toilet',
  'Hallway',
  'Office',
  'Dressing room',
  'Utility room',
  'Balcony',
];

/** Whether an area id is a room name offered in place of an area. */
export function isNameArea(areaId: string | null | undefined): boolean {
  return !!areaId && areaId.startsWith(NAME_AREA_PREFIX);
}

/** A room name as an area. */
function nameArea(name: string): HaArea {
  return {area_id: NAME_AREA_PREFIX + name, name};
}

/**
 * The names offered: each one a room of the plan is linked to (as the build named them from the video), then the common
 * ones none of them is, by their names in the page's language.
 */
export function roomNameChoices(plan: Pick<Plan, 'rooms'>): HaArea[] {
  const choices: HaArea[] = [];
  const has = (name: string): boolean =>
    choices.some(choice => choice.name.toLowerCase() === name.toLowerCase());
  for (const room of plan.rooms) {
    for (const areaId of [room.area, room.zone?.area]) {
      if (areaId && isNameArea(areaId) && !choices.some(choice => choice.area_id === areaId)) {
        choices.push(nameArea(areaId.slice(NAME_AREA_PREFIX.length)));
      }
    }
  }
  for (const key of COMMON_ROOM_NAMES) {
    const name = t(key);
    if (!has(name)) {
      choices.push(nameArea(name));
    }
  }
  return choices;
}

/**
 * The plan with each room the build named linked to its name, when none is linked to one yet (a build asleep at its rooms
 * check from before the service linked them): a room of a kind (roomKind), not a shaft, once a name. Else the plan as it is.
 */
export function withNameLinks(plan: Plan): Plan {
  if (plan.rooms.some(room => isNameArea(room.area))) return plan;
  const linked = structuredClone(plan);
  const taken = new Set<string>();
  for (const room of linked.rooms) {
    const name = room.name?.trim();
    if (room.solid || room.area || !name || roomKind(name) === 'room' || taken.has(name)) continue;
    room.area = NAME_AREA_PREFIX + name;
    taken.add(name);
  }
  return linked;
}

/**
 * The room names linked as areas taken off the editor's plan, when the rooms check closes: they are no areas of any Home
 * Assistant (the build takes them off its own plan too), and a plan saved with them would show "name:…" for an area. Each
 * room keeps its name, a zone's part its division. Whether any was taken off.
 */
export function takeNameLinksOff(plan: Pick<Plan, 'rooms'>): boolean {
  let changed = false;
  for (const room of plan.rooms) {
    if (isNameArea(room.area)) {
      delete room.area;
      changed = true;
    }
    if (room.zone && isNameArea(room.zone.area)) {
      delete room.zone.area;
      changed = true;
    }
  }
  return changed;
}
