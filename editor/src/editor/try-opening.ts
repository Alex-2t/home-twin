// "See it open": the button of a door's or a window's panel that shows it open in the 3D, and shut again (app.ts tryOpening).
import {t} from '../i18n/i18n.ts';
import {el} from './ui.ts';
import {icon} from './icons.ts';
import type {Editor} from './editor-types.ts';

export function tryButton(ed: Editor, openingId: string): HTMLElement {
  const isOpen = ed.openingIsOpen(openingId);
  const button = el(
    `<button class="soft" title="${t('Shows how it moves in 3D; Home Assistant and the plan stay as they are')}">${icon('eye', 15)}${isOpen ? t('See it closed') : t('See it open')}</button>`,
  );
  button.onclick = () => ed.tryOpening(openingId, !isOpen);
  return button;
}
