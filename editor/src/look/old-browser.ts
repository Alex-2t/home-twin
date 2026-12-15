// A browser too old for Home Twin is told so, in place of the panel, the dashboard card or the editor. They are drawn with
// container queries (Safari 16.0, Chrome 105), which fit their parts to the space they have, and color-mix (Safari 16.2,
// Chrome 111), which makes most of their colours: a Safari without them (an iPad left on iOS 15 on a wall) drew them broken.
// Until 2026-12-15 a Safari older than 16.4 drew nothing at all, not even this note: it could not read the scripts (build.ts).
import {t} from '../i18n/i18n.ts';

/** Does the browser lack what the panel, the card and the editor are drawn with? */
export function browserTooOld(): boolean {
  const containerQueries = CSS.supports('container-type: size');
  const colorMix = CSS.supports('color: color-mix(in srgb, red, blue)');
  return !containerQueries || !colorMix;
}

// Its own colours, none of the panel's (they are made with color-mix): Home Assistant's theme in the card, else light or dark.
const noteStyles = (dark: boolean): string => `
.ht-too-old {
  box-sizing: border-box;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px 16px;
  text-align: center;
  font: 15px/1.45 -apple-system, system-ui, 'Segoe UI', Roboto, sans-serif;
  color: var(--primary-text-color, ${dark ? '#e8e8ea' : '#1f2328'});
  background: var(--ha-card-background, var(--card-background-color, ${dark ? '#1c1c1e' : '#ffffff'}));
}
.ht-too-old b {
  font-size: 17px;
}
.ht-too-old p {
  margin: 0;
  max-width: 420px;
  color: var(--secondary-text-color, ${dark ? '#a4a4aa' : '#59606a'});
}
`;

/** The note, in the language already set; dark: in a dark theme where Home Assistant's own colours are not at hand. */
export function tooOldNote(dark: boolean): HTMLElement {
  const note = document.createElement('div');
  note.className = 'ht-too-old';
  note.setAttribute('role', 'alert');
  const style = document.createElement('style');
  style.textContent = noteStyles(dark);
  const title = document.createElement('b');
  title.textContent = t('This browser is too old for Home Twin');
  const text = document.createElement('p');
  text.textContent = t(
    'It needs Safari 16.2 (iOS 16.2), Chrome 111 or newer. Update this device or use another one.',
  );
  note.append(style, title, text);
  return note;
}
