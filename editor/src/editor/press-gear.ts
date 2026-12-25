// The gear in the bar of what is picked in a step of the editor (a room, a lamp, a device, a linked piece of furniture): what a
// press on it does on the dashboard (D-162). It opens the window that the gears of “Customize panel” open (press-views.ts), with
// the rest of the room at hand; closed, the step is as it was, the same thing picked. Lit: it has a view of its own.
import {t} from '../i18n/i18n.ts';
import {icon} from './icons.ts';
import {el, esc} from './ui.ts';
import type {Editor} from './editor-types.ts';
import type {PressTarget} from './press-views.ts';

export function pressGear(ed: Editor, target: PressTarget): HTMLElement {
  const gear = el(
    `<button class="ib${ed.presses.isSet(target) ? ' set' : ''}" data-press-gear title="${esc(t('What a press on the dashboard does'))}">${icon('gear', 15)}</button>`,
  );
  gear.onclick = () => ed.presses.open(target);
  return gear;
}
