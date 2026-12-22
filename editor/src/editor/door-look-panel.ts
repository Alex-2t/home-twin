// How a door looks, in the panel of the selected door (D-150, core/door-look.ts): whose look is changed (every door's or this
// one's), the leaf's form as small pictures of a door in the colour chosen, and the colours. An opening with no door in it has
// a casing only, so it offers the colours alone (with a door sensor on it, it has a leaf all the same: door-leaf.ts).
import {t} from '../i18n/i18n.ts';
import {
  DOOR_COLOURS,
  DOOR_FORMS,
  colourOf,
  doorLook,
  flatColour,
  keptLook,
  shownLook,
  takesLook,
  withColour,
  withForm,
} from '../core/door-look.ts';
import type {DoorForm, ShownDoorLook} from '../core/door-look.ts';
import {onSurfaceLoad, surfaceOwnColor, surfaceSwatch} from '../core/materials.ts';
import type {DoorLook, Opening} from '../core/types.ts';
import type {Editor} from './editor-types.ts';
import {el, esc} from './ui.ts';

// The door of the small pictures: 80 × 200 cm, its casing left out.
const PICTURE_WIDTH = 80;
const PICTURE_HEIGHT = 200;

type Box = [x: number, y: number, width: number, height: number];

/** What lies back from a form's face, or is glass in it, in the small picture. */
const PICTURE_PANELS: Record<DoorForm, {panels: Box[]; glass: Box[]}> = {
  panel: {
    panels: [
      [15, 15, 50, 85],
      [15, 118, 50, 62],
    ],
    glass: [],
  },
  flat: {panels: [], glass: []},
  insert: {panels: [[15, 118, 50, 62]], glass: [[15, 15, 50, 85]]},
  loft: {
    panels: [],
    glass: [0, 1, 2, 3].flatMap((row): Box[] => [
      [9, 9 + row * 46.5, 28, 41],
      [43, 9 + row * 46.5, 28, 41],
    ]),
  },
};

const rect = ([x, y, width, height]: Box, style: string): string =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" ${style}/>`;

/** A wood's picture (null until it is decoded). */
const woodPicture = ({tex, color}: ShownDoorLook): string | null =>
  tex ? surfaceSwatch(tex, color ?? surfaceOwnColor(tex)) : null;

/** A wood's picture, or the paint, as a CSS background. */
function background(look: ShownDoorLook): string {
  const picture = woodPicture(look);
  return picture
    ? `background-image:url(${picture});background-size:cover`
    : `background:${flatColour(look)}`;
}

/** A small picture of a door in a form and a colour. */
function doorPicture(form: DoorForm, look: ShownDoorLook): string {
  const {panels, glass} = PICTURE_PANELS[form];
  const drawn = [
    ...panels.map(box => rect(box, 'fill="#000" fill-opacity=".06" stroke="#000" stroke-opacity=".28"')),
    ...glass.map(box => rect(box, 'fill="#dbe8ee" stroke="#000" stroke-opacity=".28"')),
    // the handle: a lever, or the thin frame's upright bar
    form === 'loft'
      ? rect([74, 88, 3, 36], 'fill="#9aa0a6"')
      : rect([64, 106, 11, 4], 'fill="#8d9298" stroke="#fff" stroke-opacity=".5"'),
  ];
  return `<i style="${background(look)}"><svg viewBox="0 0 ${PICTURE_WIDTH} ${PICTURE_HEIGHT}" stroke-width="2">${drawn.join('')}</svg></i>`;
}

/** The part of the selected door's panel that sets its look. */
export interface DoorLookPanel {
  /** Its lines; none for a window, a glazed door and a garage door. `guided`: in the setup, folded until it is opened. */
  lines(opening: Opening, guided: boolean): HTMLElement[];
}

export function doorLookPanel(ed: Editor): DoorLookPanel {
  let unfolded = false;
  // the woods' pictures come as they are decoded: the open panel shows them then
  let waiting = false;
  onSurfaceLoad(() => {
    if (!waiting) return;
    waiting = false;
    requestAnimationFrame(() => ed.sel.opening && ed.mode.refresh?.());
  });
  return {
    lines(opening, guided) {
      if (!takesLook(opening)) return [];
      const lines = lookLines(ed, opening);
      waiting = DOOR_COLOURS.some(colour => colour.tex && !woodPicture(shownLook(colour)));
      if (!guided) return lines;
      const fold = el<HTMLDetailsElement>(
        `<details class="ctx-extra" ${unfolded ? 'open' : ''}><summary>${t('Look of the doors')}</summary></details>`,
      );
      fold.ontoggle = () => {
        unfolded = fold.open;
      };
      fold.append(...lines);
      return [fold];
    },
  };
}

function lookLines(ed: Editor, opening: Opening): HTMLElement[] {
  const own = !!opening.look;
  // the home's look is changed by a door out of the home too, which may be drawn a little apart from it (doorLook)
  const look = own ? shownLook(opening.look) : shownLook(ed.plan.doors);
  const kept = keptLook(look);
  const set = (next: DoorLook): void => {
    if (own) opening.look = next;
    else if (Object.keys(next).length) ed.plan.doors = next;
    else delete ed.plan.doors;
    ed.commit();
  };

  const whose = el(`<div class="line door-look"></div>`);
  const scope = el(
    `<div class="seg"><button class="${own ? '' : 'on'}" aria-pressed="${!own}">${t('All doors')}</button><button class="${own ? 'on' : ''}" aria-pressed="${own}">${t('This door')}</button></div>`,
  );
  const [all, one] = scope.querySelectorAll('button');
  all.onclick = () => {
    if (!own) return;
    delete opening.look;
    ed.commit();
  };
  one.onclick = () => {
    const now = doorLook(ed.plan, opening);
    if (own || !now) return;
    // it starts as it is drawn now, and goes its own way from there
    opening.look = keptLook(now);
    ed.commit();
  };
  whose.append(scope);

  const colours = el(`<div class="door-colours"></div>`);
  const chosen = colourOf(look);
  for (const colour of DOOR_COLOURS) {
    const swatch = el(
      `<button class="sw ${colour === chosen ? 'on' : ''}" title="${esc(t(colour.label))}" style="${background(shownLook(colour))}"></button>`,
    );
    swatch.onclick = () => {
      if (colour !== chosen) set(withColour(kept, colour));
    };
    colours.append(swatch);
  }
  const custom = el(
    `<label class="sw own ${chosen ? '' : 'on'}" title="${t('Custom color')}"${chosen ? '' : ` style="background:${flatColour(look)}"`}><input type="color" value="${flatColour(look)}"></label>`,
  );
  const picker = custom.querySelector('input')!; // in the markup above
  picker.onchange = () => set(withColour(kept, picker.value));
  colours.append(custom);
  whose.append(colours);
  const sensed = ed.plan.devices.some(device => device.opening === opening.id);
  if (opening.leaf === false && !sensed) return [whose];

  const forms = el(`<div class="line door-forms"></div>`);
  for (const form of Object.keys(DOOR_FORMS) as DoorForm[]) {
    const on = form === look.form;
    // each in the colour it would come in
    const shown = shownLook(withForm(kept, form));
    const tile = el(
      `<button class="door-form ${on ? 'on' : ''}" title="${esc(t(DOOR_FORMS[form].label))}" aria-label="${esc(t(DOOR_FORMS[form].label))}" aria-pressed="${on}">${doorPicture(form, shown)}</button>`,
    );
    tile.onclick = () => {
      if (!on) set(withForm(kept, form));
    };
    forms.append(tile);
  }
  // glass doors at home leave a door out of it flat (doorLook): said here, as 3D shows this door in another form than the one lit
  const keptFlat = !own && doorLook(ed.plan, opening)?.form !== look.form;
  if (keptFlat) forms.append(el(`<small>${t('A door to the outside stays flat')}</small>`));
  else if (!sensed) forms.append(el(`<small>${t('Without a door sensor, 3D shows only its frame')}</small>`));
  return [whose, forms];
}
