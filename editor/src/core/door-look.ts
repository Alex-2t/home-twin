// How the home's doors look (D-150): the form of the leaf and the colour of the leaf and of the casing round the doorway. One
// look for the whole home (plan.doors), and a door may have its own (opening.look): the front door is seldom like the doors
// between the rooms. The casing shows round every doorway; the leaf only on a door with a door sensor (door-leaf.ts).
// A glazed door goes with the windows, as a balcony's does, and a garage door is of its own kind: neither takes a look.
import {N} from '../i18n/i18n.ts';
import {deltaE, hexNum, isHex, SNAP_DE} from './color.ts';
import {isGarageDoor} from './garage-door.ts';
import {isSurface, surfaceOwnColor} from './materials.ts';
import {roomById, wallInfo} from './plan.ts';
import type {DoorLook, Opening, Plan} from './types.ts';

/** A leaf's form. */
export type DoorForm = 'panel' | 'flat' | 'insert' | 'loft';

/** The white of a door's paint and of the trim. */
export const DOOR_WHITE = '#f6f4ef';
const LOFT_BLACK = '#26282b';

/** The forms, in the panel's order: the name, and the colour each comes in while none is picked. */
export const DOOR_FORMS: Record<DoorForm, {label: string; colour: string}> = {
  panel: {label: N('Panelled|door'), colour: DOOR_WHITE},
  flat: {label: N('Flat|door'), colour: DOOR_WHITE},
  insert: {label: N('With frosted glass|door'), colour: DOOR_WHITE},
  loft: {label: N('Glass in a thin frame|door'), colour: LOFT_BLACK},
};
export const DEFAULT_DOOR_FORM: DoorForm = 'panel';

/** A colour the panel offers: its name, its paint, or the wood it is. */
export interface DoorColour {
  label: string;
  color?: string;
  tex?: string;
}
export const DOOR_COLOURS: DoorColour[] = [
  {label: N('White'), color: DOOR_WHITE},
  // the woods in the shades the furniture's oak and walnut come in (catalog.ts COLORS)
  {label: N('Oak'), tex: 'oak', color: '#c8a477'},
  {label: N('Walnut'), tex: 'walnut', color: '#7b5a3c'},
  {label: N('Graphite'), color: '#5f6063'},
  {label: N('Black'), color: LOFT_BLACK},
];

/** A look as it is drawn: nothing left to guess. `color` null: the wood's own. */
export interface ShownDoorLook {
  form: DoorForm;
  color: string | null;
  tex: string | null;
}

const isForm = (form: unknown): form is DoorForm =>
  typeof form === 'string' && Object.hasOwn(DOOR_FORMS, form);

/** A look of the plan as it is drawn; what this editor does not know is as if it were not there. */
export function shownLook(look: DoorLook | null | undefined): ShownDoorLook {
  const form = isForm(look?.form) ? look.form : DEFAULT_DOOR_FORM;
  const tex = isSurface(look?.tex) ? look.tex : null;
  const color = isHex(look?.color) ? look.color.toLowerCase() : tex ? null : DOOR_FORMS[form].colour;
  return {form, color, tex};
}

/** A shown look as the plan keeps it: only what is not its form's usual. */
export function keptLook({form, color, tex}: ShownDoorLook): DoorLook {
  const usual = !tex && color === DOOR_FORMS[form].colour;
  return {
    ...(form === DEFAULT_DOOR_FORM ? {} : {form}),
    ...(color === null || usual ? {} : {color}),
    ...(tex ? {tex} : {}),
  };
}

/** Whether a door takes a look: not a window, a glazed door (it goes with the windows) or a garage door. */
export const takesLook = (opening: Pick<Opening, 'kind' | 'glass' | 'garage'>): boolean =>
  opening.kind === 'door' && !opening.glass && !isGarageDoor(opening);

/** Whether a door leads out of the home: no room is on the other side of its wall. */
export function leadsOutside(plan: Pick<Plan, 'rooms' | 'wall'>, opening: Pick<Opening, 'at'>): boolean {
  const room = roomById(plan, opening.at.room);
  return !!room && !wallInfo(plan, room, opening.at.edge % room.polygon.length).interior;
}

/** Forms with glass in them: not for a door out of the home, unless it is picked for that door itself. */
const GLASS_FORMS: ReadonlySet<DoorForm> = new Set(['insert', 'loft']);

/**
 * How a door is drawn: its own look, else the home's. A door out of the home does not take a glass form from the home's
 * doors, only their colour: glass doors inside do not make the front door one. null: the door takes no look.
 */
export function doorLook(
  plan: Pick<Plan, 'rooms' | 'wall' | 'doors'>,
  opening: Pick<Opening, 'kind' | 'glass' | 'garage' | 'look' | 'at'>,
): ShownDoorLook | null {
  if (!takesLook(opening)) return null;
  if (opening.look) return shownLook(opening.look);
  const home = shownLook(plan.doors);
  return GLASS_FORMS.has(home.form) && leadsOutside(plan, opening) ? {...home, form: 'flat'} : home;
}

/** The look with another form; a colour picked stays, else it takes the new form's usual one. */
export const withForm = (look: DoorLook | null | undefined, form: DoorForm): DoorLook => {
  const {color, tex} = keptLook(shownLook(look));
  return keptLook(shownLook({form, color, tex}));
};

/** The look in one of the panel's colours, or any other ('#rrggbb'; one practically a swatch's paint is that swatch). */
export function withColour(look: DoorLook | null | undefined, colour: DoorColour | string): DoorLook {
  const {form} = shownLook(look);
  if (typeof colour !== 'string') return keptLook(shownLook({form, color: colour.color, tex: colour.tex}));
  const near = DOOR_COLOURS.find(
    ({color, tex}) => color && !tex && deltaE(hexNum(color), hexNum(colour)) < SNAP_DE,
  );
  return keptLook(shownLook({form, color: near?.color ?? colour.toLowerCase()}));
}

/** The panel's colour a look is in; undefined: a colour of its own. */
export const colourOf = (look: ShownDoorLook): DoorColour | undefined =>
  DOOR_COLOURS.find(({color, tex}) => (tex ?? null) === look.tex && (color ?? null) === look.color);

/** A look's colour, flat ('#rrggbb'): where a wood's pictures are not drawn. */
export const flatColour = (look: ShownDoorLook): string =>
  look.color ?? (look.tex ? surfaceOwnColor(look.tex) : DOOR_WHITE);
