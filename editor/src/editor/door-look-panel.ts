// How a door looks, in the panel of the selected door (D-150, core/door-look.ts): the leaf's form as small pictures of a door
// in the colour chosen, and the colours. An opening with no door in it has a casing only, so it offers the colours alone (with
// a door sensor on it, it has a leaf all the same: door-leaf.ts).
import {t} from '../i18n/i18n.ts';
import {
  DOOR_COLOURS,
  DOOR_FORMS,
  colourOf,
  flatColour,
  keptLook,
  shownLook,
  takesLook,
  withColour,
  withForm,
} from '../core/door-look.ts';
import type {DoorColour, DoorForm, ShownDoorLook} from '../core/door-look.ts';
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
  strip: {panels: [], glass: [[34, 24, 12, 152]]},
  insert: {panels: [[15, 118, 50, 62]], glass: [[15, 15, 50, 85]]},
  frosted: {panels: [], glass: [[12, 12, 56, 166]]},
  window: {
    panels: [
      [13, 66, 22, 116],
      [45, 66, 22, 116],
    ],
    glass: [
      [13, 14, 16, 36],
      [32, 14, 16, 36],
      [51, 14, 16, 36],
    ],
  },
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
  /** Its line; none for a window, a glazed door and a garage door. `guided`: in the setup, folded until it is opened. */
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
      const line = lookLine(ed, opening);
      waiting = DOOR_COLOURS.some(colour => colour.tex && !woodPicture(shownLook(colour)));
      if (!guided) return [line];
      const fold = el<HTMLDetailsElement>(
        `<details class="ctx-extra" ${unfolded ? 'open' : ''}><summary>${t('Look of the door')}</summary></details>`,
      );
      fold.ontoggle = () => {
        unfolded = fold.open;
      };
      fold.append(line);
      return [fold];
    },
  };
}

function lookLine(ed: Editor, opening: Opening): HTMLElement {
  const look = shownLook(opening.look);
  const kept = keptLook(look);
  const set = (next: DoorLook): void => {
    if (Object.keys(next).length) opening.look = next;
    else delete opening.look;
    ed.commit();
  };
  const line = el(`<div class="line door-look"></div>`);
  const sensed = ed.plan.devices.some(device => device.opening === opening.id);
  if (opening.leaf !== false || sensed) line.append(formTiles(look, form => set(withForm(kept, form))));

  line.append(colourSwatches(look, colour => set(withColour(kept, colour))));
  if (opening.leaf !== false && !sensed)
    line.append(el(`<small>${t('Without a door sensor, 3D shows only its frame')}</small>`));
  return line;
}

/** The forms, each as a small door in the colour it would come in. */
function formTiles(look: ShownDoorLook, pick: (form: DoorForm) => void): HTMLElement {
  const forms = el(`<div class="door-forms"></div>`);
  for (const form of Object.keys(DOOR_FORMS) as DoorForm[]) {
    const on = form === look.form;
    const label = esc(t(DOOR_FORMS[form].label));
    const shown = shownLook(withForm(keptLook(look), form));
    const tile = el(
      `<button class="door-form ${on ? 'on' : ''}" title="${label}" aria-label="${label}" aria-pressed="${on}">${doorPicture(form, shown)}</button>`,
    );
    tile.onclick = () => {
      if (!on) pick(form);
    };
    forms.append(tile);
  }
  return forms;
}

/** The colours, and any other from the system's picker. */
function colourSwatches(look: ShownDoorLook, pick: (colour: DoorColour | string) => void): HTMLElement {
  const colours = el(`<div class="door-colours"></div>`);
  const chosen = colourOf(look);
  for (const colour of DOOR_COLOURS) {
    const swatch = el(
      `<button class="sw ${colour === chosen ? 'on' : ''}" title="${esc(t(colour.label))}" style="${background(shownLook(colour))}"></button>`,
    );
    swatch.onclick = () => {
      if (colour !== chosen) pick(colour);
    };
    colours.append(swatch);
  }
  const custom = el(
    `<label class="sw own ${chosen ? '' : 'on'}" title="${t('Custom color')}"${chosen ? '' : ` style="background:${flatColour(look)}"`}><input type="color" value="${flatColour(look)}"></label>`,
  );
  const picker = custom.querySelector('input')!; // in the markup above
  picker.onchange = () => pick(picker.value);
  colours.append(custom);
  return colours;
}
