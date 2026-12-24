// "Sensor or switch": what in Home Assistant a thing of the user's own shows (custom-model-dialog.ts). Closed, it is one line
// with what is picked and how it reads now; opened, a search and the home's entities under it, those that fit the thing first.
// Only what a model has a place for is offered (core/live-signal.ts): what is on or off, and numbers.
import {t} from '../i18n/i18n.ts';
import {signalProfile} from '../core/live-signal.ts';
import {favView} from '../look/favorites.ts';
import {icon as deviceIcon} from '../look/icons.ts';
import {icon} from './icons.ts';
import {el, esc, find} from './ui.ts';
import {canShow} from '../core/live-places.ts';
import type {HaEntityItem, HassEntityState, PartsItem} from '../core/types.ts';
import type {SignalProfile} from '../core/live-signal.ts';

/** The home's entities, as the picker and the models' windows read them. */
export interface SignalHome {
  entities(): HaEntityItem[];
  entity(id: string): HassEntityState | null | undefined;
  areaName(id: string | null): string | null;
  /** Called at every change of the states; the answer ends it. */
  onState(listener: () => void): () => void;
}

interface SignalPickerOptions {
  home: SignalHome;
  /** The entity picked; '': none. */
  picked: string;
  /** What the thing is, in the user's words: entities named alike come first. */
  thing(): string;
  onPick(entity: string): void;
}

/** The most rows of the list: the rest is found by typing. */
const MOST_ROWS = 60;
/** Two words are alike by their beginnings: "purifier" and "purifiers", and a case's ending in other languages. */
const LEAST_WORD_CHARS = 3;
const STEM_CHARS = 5;
/** Readings about the devices themselves, seldom what one wants to see on a thing. */
const SERVICE_CLASSES = [
  'battery',
  'signal_strength',
  'voltage',
  'current',
  'data_rate',
  'data_size',
  'duration',
];

const plain = (text: string): string => text.toLowerCase();
const stems = (text: string): string[] =>
  plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= LEAST_WORD_CHARS)
    .map(word => word.slice(0, STEM_CHARS));

interface Choice {
  item: HaEntityItem;
  area: string;
  /** What the search looks in. */
  text: string;
  rank: number;
}

const isKnown = (state: HassEntityState): boolean => !['unknown', 'unavailable'].includes(state.state);

/** The entities a model has a place for, those named as the thing first. */
function choicesOf(home: SignalHome, thing: string): Choice[] {
  const wanted = stems(thing);
  const choices: Choice[] = [];
  for (const item of home.entities()) {
    const state = home.entity(item.entity);
    if (!signalProfile(item.entity, state)) continue;
    const area = home.areaName(item.area) ?? '';
    const text = plain([item.name, area, item.entity].join(' '));
    const alike = wanted.filter(stem => stems(text).some(word => word.startsWith(stem))).length;
    const isService = SERVICE_CLASSES.includes(item.cls ?? '');
    const rank = alike * 4 - (isService ? 2 : 0) - (state && isKnown(state) ? 0 : 1);
    choices.push({item, area, text, rank});
  }
  return choices.sort((a, b) => b.rank - a.rank || a.item.name.localeCompare(b.item.name));
}

/** What the home tells of an entity: null where it has no such one, or it gives nothing a model shows. */
export const profileOf = (home: SignalHome, entity: string): SignalProfile | null =>
  entity ? signalProfile(entity, home.entity(entity)) : null;

/** Whether there is anything to pick from. */
export const hasSignals = (home: SignalHome): boolean =>
  home.entities().some(({entity}) => signalProfile(entity, home.entity(entity)));

/** The home's entities a drawn thing can show, by their ids, with their names: a room's own ones first. */
export function signalNames(
  home: Pick<SignalHome, 'entities' | 'entity'>,
  thing: PartsItem | null | undefined,
  area?: string | null,
): Record<string, string> {
  const fitting = home.entities().filter(({entity}) => {
    const profile = signalProfile(entity, home.entity(entity));
    return !!profile && canShow(thing, profile);
  });
  const isHere = (item: HaEntityItem): number => (area && item.area === area ? 0 : 1);
  fitting.sort((a, b) => isHere(a) - isHere(b) || a.name.localeCompare(b.name));
  return Object.fromEntries(fitting.map(({entity, name}) => [entity, `${name} · ${entity}`]));
}

export function signalPicker({home, picked, thing, onPick}: SignalPickerOptions): HTMLElement {
  const field = el(
    `<div class="cm-field cm-signal"><span id="cm-signal-label">${esc(t('Sensor or switch (optional)'))}</span><button type="button" class="cm-signal-now" aria-expanded="false" aria-describedby="cm-signal-label"></button></div>`,
  );
  const now = find<HTMLButtonElement>(field, 'button');
  let current = picked;
  let panel: HTMLElement | null = null;

  const readingOf = (item: HaEntityItem): string => favView(item, home.entity(item.entity)).text;
  const iconOf = (item: HaEntityItem): string =>
    `<i class="ic">${deviceIcon(favView(item, home.entity(item.entity)).icon)}</i>`;

  function drawNow(): void {
    const item = current ? home.entities().find(({entity}) => entity === current) : undefined;
    const said = item
      ? `${iconOf(item)}<b>${esc(item.name)}</b><small>${esc(readingOf(item))}</small>`
      : `${icon('plus', 16)}<span>${esc(t('Pick what the model shows live'))}</span>`;
    now.innerHTML = said + icon('down', 14);
    now.classList.toggle('picked', !!item);
  }

  function close(): void {
    panel?.remove();
    panel = null;
    now.setAttribute('aria-expanded', 'false');
  }

  function pick(entity: string): void {
    current = entity;
    close();
    drawNow();
    now.focus();
    onPick(entity);
  }

  function row(inner: string, entity: string): HTMLElement {
    const isPicked = entity === current;
    const button = el(
      `<button type="button" role="option" aria-selected="${isPicked}" class="${isPicked ? 'on' : ''}">${inner}</button>`,
    );
    button.onclick = () => pick(entity);
    return button;
  }

  function open(): void {
    const choices = choicesOf(home, thing());
    const box = el(
      `<div class="cm-signal-list"><div class="search">${icon('search', 15)}<input type="search" placeholder="${esc(t('Name or room'))}" aria-label="${esc(t('Name or room'))}"></div><div role="listbox" aria-labelledby="cm-signal-label"></div></div>`,
    );
    const input = find<HTMLInputElement>(box, 'input');
    const list = find(box, '[role=listbox]');
    const fill = (): void => {
      const words = plain(input.value).split(/\s+/).filter(Boolean);
      const found = choices.filter(({text}) => words.every(word => text.includes(word)));
      const rows = found.slice(0, MOST_ROWS).map(({item, area}) => {
        const place = area ? `<small>${esc(area)}</small>` : '';
        const inner = `${iconOf(item)}<span><b>${esc(item.name)}</b>${place}</span><small>${esc(readingOf(item))}</small>`;
        return row(inner, item.entity);
      });
      if (current && !words.length) rows.unshift(row(`${icon('x', 16)}<span>${esc(t('None'))}</span>`, ''));
      if (!found.length) rows.push(el(`<p>${esc(t('Nothing found'))}</p>`));
      if (found.length > MOST_ROWS) rows.push(el(`<p>${esc(t('Type a name to see the rest'))}</p>`));
      list.replaceChildren(...rows);
      list.scrollTop = 0;
    };
    input.oninput = fill;
    // Enter takes the first one found; the arrows go through the rows; Escape is the window's (custom-model-dialog.ts)
    box.onkeydown = event => {
      const rows = [...list.querySelectorAll<HTMLElement>('[role=option]')];
      const at = rows.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'Enter' && event.target === input) {
        event.preventDefault();
        if (input.value.trim()) rows[0]?.click();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const next = at + (event.key === 'ArrowDown' ? 1 : -1);
        if (next < 0) input.focus();
        else rows[Math.min(next, rows.length - 1)]?.focus();
      }
    };
    fill();
    panel = box;
    field.append(box);
    now.setAttribute('aria-expanded', 'true');
    input.focus({preventScroll: true});
    box.scrollIntoView({block: 'nearest'});
  }

  now.onclick = () => (panel ? close() : open());
  drawNow();
  return field;
}
