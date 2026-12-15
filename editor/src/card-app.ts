// The dashboard card's 3D and home panel (D-059), loaded by card.js when a card is shown. The language goes first: the other
// modules build some strings when they load, so they are imported only after it is set (as ha-panel.ts does for the panel).
import {setLang, pickLang, setFormats} from './i18n/i18n.ts';
import {browserTooOld, tooOldNote} from './look/old-browser.ts';
import type {CardApp, CardConfig, CardHost} from './card-main.ts';
import type {Hass} from './core/types.ts';

/** The card as its loader (card.ts) drives it. */
export type MountedCard = Pick<CardApp, 'update' | 'config' | 'pause' | 'resume' | 'destroy'>;

export async function mount(card: CardHost, hass: Hass, config: CardConfig): Promise<MountedCard> {
  setLang(pickLang([hass.language]), {page: false});
  setFormats(hass.locale);
  if (browserTooOld()) return tooOldCard(card, hass);
  const {createCard} = await import('./card-main.ts');
  return createCard(card, hass, config);
}

// A browser too old for the card (look/old-browser.ts): the card says so, and nothing more is drawn in it.
function tooOldCard(card: CardHost, hass: Hass): MountedCard {
  const root = card.shadowRoot ?? card.attachShadow({mode: 'open'});
  const box = document.createElement('ha-card');
  box.append(tooOldNote(!!hass.themes?.darkMode));
  root.replaceChildren(box);
  const nothing = (): void => {};
  return {update: nothing, config: nothing, pause: nothing, resume: nothing, destroy: nothing};
}
