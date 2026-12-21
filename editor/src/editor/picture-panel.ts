// The 3D picture's popover (core/quality.ts, core/picture.ts): Auto or one of the levels, and under "More" the details one by
// one. Kept in this browser: a wall tablet and the computer each have their own. Opened by the editor's picture button (here)
// and by the picture button of Preview and the dashboard card (look.ts): its content has its own classes (pic-*), styled in
// styles.css for the editor and in look/card.css for the panel's shadow root. Also the editor's note when Auto has stepped down.
import {t} from '../i18n/i18n.ts';
import {reloadEditor} from '../frontend-build.ts';
import {el, esc, panelPop} from './ui.ts';
import {icon} from './icons.ts';
import type {AutoStep, PictureControl} from '../core/picture.ts';
import type {PictureDetails, QualityChoice, QualityLevel} from '../core/quality.ts';
import type {BannerButton, Editor} from './editor-types.ts';

/** A level's name, as the button and the popover show it. */
export function levelName(level: QualityLevel | 'custom'): string {
  if (level === 'realistic') return t('Realistic');
  if (level === 'light') return t('Light|picture');
  if (level === 'economy') return t('Economy|picture');
  return t('Custom|picture');
}

/** What a choice gives, in a few words under its name. */
function choiceNote(choice: QualityChoice, control: PictureControl): string {
  if (choice === 'auto') {
    // under Auto: the level it draws with now, once it has stepped down
    const level = control.settings().choice === 'auto' ? control.level() : 'realistic';
    if (level !== 'realistic') return t('Now: {0}', levelName(level));
    return t('Lighter by itself on a slow device');
  }
  if (choice === 'realistic') return t('Real materials, sunlight, soft shade');
  if (choice === 'light') return t('Flat colours, lamps light the rooms');
  if (choice === 'economy') return t('For a weak tablet: lamps only glow');
  return t('Your own settings below');
}

function detailLabel(key: keyof PictureDetails): string {
  if (key === 'materials') return t('Real materials and shade');
  if (key === 'lampLight') return t('Lamps light the rooms');
  if (key === 'smoothing') return t('Smooth edges');
  return t('Sharp picture');
}

// the notes that have waited their moment once the home was shown
const noteWaited = new WeakSet<AutoStep>();

const CHOICES: QualityChoice[] = ['auto', 'realistic', 'light', 'economy'];
const DETAILS: Array<keyof PictureDetails> = ['materials', 'lampLight', 'smoothing', 'sharp'];

/** The popover's content for the picture as it is now; a pick changes the picture and the popover is drawn again. */
export function pictureContent(control: PictureControl, moreOpen: {value: boolean}): HTMLElement {
  const box = el(`<div class="pic"></div>`);
  box.appendChild(el(`<div class="pic-head">${esc(t('3D picture'))}</div>`));
  const chosen = control.settings().choice;
  const choices = chosen === 'custom' ? [...CHOICES, 'custom' as const] : CHOICES;
  const list = el(`<div class="pic-levels" role="radiogroup" aria-label="${esc(t('3D picture'))}"></div>`);
  for (const choice of choices) {
    const name = choice === 'auto' ? t('Auto') : levelName(choice);
    const on = choice === chosen;
    const button = el<HTMLButtonElement>(
      `<button type="button" role="radio" aria-checked="${on}" class="pic-level${on ? ' on' : ''}">
        <span class="pic-dot"></span><span class="pic-text"><b>${esc(name)}</b><small>${esc(choiceNote(choice, control))}</small></span>
      </button>`,
    );
    button.onclick = () => {
      if (choice !== 'custom') control.choose(choice);
    };
    list.appendChild(button);
  }
  box.appendChild(list);
  if (control.softwareRendering) {
    box.appendChild(
      el(
        `<p class="pic-warn">${esc(t('No graphics card in this browser: turn on hardware acceleration in its settings.'))}</p>`,
      ),
    );
  }
  const more = el<HTMLDetailsElement>(
    `<details class="pic-more"><summary>${esc(t('More'))}</summary></details>`,
  );
  more.open = moreOpen.value;
  more.ontoggle = () => {
    moreOpen.value = more.open;
  };
  const details = control.details();
  for (const key of DETAILS) {
    const row = el(
      `<label class="pic-check"><span>${esc(detailLabel(key))}</span><input type="checkbox"${details[key] ? ' checked' : ''}></label>`,
    );
    const input = row.querySelector('input')!; // in the markup just above
    input.onchange = () => control.setDetail(key, input.checked);
    more.appendChild(row);
  }
  if (control.needsReload()) {
    const reload = el(
      `<div class="pic-reload"><span>${esc(t('Smooth edges change after a reload'))}</span><button type="button" class="pic-reload-btn">${esc(t('Reload'))}</button></div>`,
    );
    reload.querySelector('button')!.onclick = reloadEditor; // in the markup just above
    more.appendChild(reload);
  }
  box.appendChild(more);
  return box;
}

/** The 3D view's picture button: its label is the level drawn now, a click opens the popover. */
export function setUpPictureButton(button: HTMLElement, control: PictureControl): void {
  const moreOpen = {value: control.settings().choice === 'custom'};
  let open: HTMLElement | null = null;
  const label = (): void => {
    const level = control.level();
    const name = levelName(level);
    const title = t('3D picture: quality and speed');
    button.innerHTML = icon('image') + `<span>${esc(name)}</span>`;
    button.classList.toggle('on', level === 'realistic');
    button.title = title;
    button.setAttribute('aria-label', `${title}: ${name}`);
  };
  const show = (): void => {
    open = panelPop(button, pictureContent(control, moreOpen), 'pic-pop');
  };
  button.onclick = e => {
    e.stopPropagation();
    if (open?.isConnected) {
      open.remove();
      open = null;
      return;
    }
    show();
  };
  control.onChange(() => {
    label();
    // the popover follows the picture: drawn again in place, with the focus where it was
    if (!open?.isConnected) return;
    const focusedIndex = [...open.querySelectorAll('button,input,summary')].indexOf(
      document.activeElement as Element,
    );
    open.replaceChildren(pictureContent(control, moreOpen));
    const again = open.querySelectorAll<HTMLElement>('button,input,summary')[focusedIndex];
    again?.focus({preventScroll: true});
  });
  label();
}

// How often to look whether the home is on screen for the note (ms), and how long it stays there first.
const HOME_SHOWN_POLL_MS = 500;
const NOTE_AFTER_HOME_MS = 1200;

/** Whether a home is on screen: the editor started, the loading cover and the start screen gone. */
function homeShown(): boolean {
  const cover = document.getElementById('loading');
  const start = document.getElementById('start');
  return document.body.dataset.ready === 'true' && !!cover?.hidden && !!start?.hidden;
}

/** What the note of Auto's step says (the editor's and the card's). */
export function autoStepText(step: AutoStep): string {
  if (step.reason === 'software') return t('No graphics card in this browser: the 3D picture is simplified.');
  if (step.reason === 'lost') return t('The 3D stopped: reload the page, the picture will be lighter.');
  return t('The 3D was slow here: the picture is now lighter.');
}

/**
 * Auto stepped down: a short note with Undo (the level before becomes the user's own, Auto leaves it alone). A browser without
 * a graphics card is known as the page starts: its note waits until a home is on screen (the start screen and the opening
 * of a home would replace it at once, unseen).
 */
export function noteAutoStep(ed: Editor, control: PictureControl, step: AutoStep): void {
  if (!homeShown()) {
    setTimeout(() => noteAutoStep(ed, control, step), HOME_SHOWN_POLL_MS);
    return;
  }
  if (step.reason === 'software' && !noteWaited.has(step)) {
    noteWaited.add(step);
    setTimeout(() => noteAutoStep(ed, control, step), NOTE_AFTER_HOME_MS);
    return;
  }
  const text = autoStepText(step);
  const buttons: BannerButton[] = [
    [
      t('Undo'),
      () => {
        control.undoAutoStep(step);
        ed.banner();
      },
    ],
    [t('Got it'), () => ed.banner(), true],
  ];
  // shown in Preview too, where the home is mostly looked at
  ed.banner(text, buttons, null, {look: true});
}
