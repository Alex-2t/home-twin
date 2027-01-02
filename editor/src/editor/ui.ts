// UI bits: an input field on the plan, the hint bar at the top, collapsible sections.
import {t, num} from '../i18n/i18n.ts';
import {icon} from './icons.ts';
import {keyboardInUse, menuKeys, focusMenuStart} from './keyboard.ts';
import type {AskNumberOptions, AskOptions, AskTextOptions, BannerItem, Editor} from './editor-types.ts';
import {lengthHint, shownLength, units} from '../core/units.ts';
// Our own markup always has the ids the code asks for, so the element is typed as present; a missing one fails at its
// first use, as it always did. Code that checks for a missing element (`$('x')?.…`) still works.
export const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
// One element from a piece of our own markup; the caller names the element's type when it needs more than HTMLElement.
export function el<ElementType extends HTMLElement = HTMLElement>(html: string): ElementType {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as ElementType;
}
// The characters esc replaces, and with what.
const HTML_ESCAPES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'};
export const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, c => HTML_ESCAPES[c]);
// The windows a popup of its own (whats-new.ts, stats-ask.ts) waits for: the editor's own (an answer to a report, a
// question), any dialog, and the AI build's screens (ai-build.ts: one .aib while they are open, removed when they close).
const OTHER_WINDOWS = '.keys, [role=dialog], .aib';
// How often a waiting popup looks again whether the other window is still open.
const WINDOW_WAIT_MS = 2000;

/**
 * Whether another window is open over the editor. Only a window on the screen counts: the shell keeps some hidden all the
 * time (the keyboard shortcuts).
 */
function anotherWindowOpen(): boolean {
  const windows = [...document.querySelectorAll<HTMLElement>(OTHER_WINDOWS)];
  return windows.some(other => other.getClientRects().length > 0);
}

/** Opens a popup of its own once no other window is open over the editor. */
export function whenNoOtherWindow(open: () => void): void {
  if (!anotherWindowOpen()) return open();
  const timer = setInterval(() => {
    if (anotherWindowOpen()) return;
    clearInterval(timer);
    open();
  }, WINDOW_WAIT_MS);
}
// A hint (the bar above the plan, a wizard step) is our own words with a little inline markup, and the names it quotes come
// from a plan file or from Home Assistant's floors and areas, where they can be any text. So a hint is never put into the
// page as HTML as it is: it is parsed in an inert template (nothing in it loads or runs there), and new elements are built
// from it with only these tags and a plain class. Any other element gives only its text, so an <img> with an onerror in a
// room's name shows nothing and runs nothing.
const HINT_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'SMALL',
  'KBD',
  'CODE',
  'SPAN',
  'BR',
  'P',
  'UL',
  'OL',
  'LI',
]);
const PLAIN_CLASS = /^[\w -]+$/;
const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
function copyHintNodes(from: Node, into: Node): void {
  for (const node of from.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      into.appendChild(document.createTextNode(node.textContent ?? ''));
      continue;
    }
    // comments and the like are left out
    if (!(node instanceof Element)) continue;
    const allowed = node.namespaceURI === HTML_NAMESPACE && HINT_TAGS.has(node.tagName);
    if (!allowed) {
      copyHintNodes(node, into);
      continue;
    }
    const copy = document.createElement(node.tagName.toLowerCase());
    const className = node.getAttribute('class');
    if (className && PLAIN_CLASS.test(className)) copy.className = className;
    copyHintNodes(node, copy);
    into.appendChild(copy);
  }
}
// Puts a hint's text into target in place of what was there.
export function setHintMarkup(target: Element, hint: string): void {
  const parsed = document.createElement('template');
  parsed.innerHTML = hint;
  const safe = document.createDocumentFragment();
  copyHintNodes(parsed.content, safe);
  target.replaceChildren(safe);
}
// A row of choices that scrolls sideways instead of widening its panel: it takes the room the panel's other lines leave
// (it adds no width of its own), the mouse wheel scrolls it, its edges fade only where more is hidden, and the chosen one
// (`.on`) is in sight when it first shows.
export function scrollRow(items: Node[]): HTMLElement {
  const row = el(`<div class="hscroll"></div>`);
  row.append(...items);
  const showFades = (): void => {
    const hiddenLeft = row.scrollLeft > 1;
    const hiddenRight = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
    row.classList.toggle('more-left', hiddenLeft);
    row.classList.toggle('more-right', hiddenRight);
  };
  let chosenShown = false;
  const showChosen = (): void => {
    if (chosenShown || !row.clientWidth) return;
    chosenShown = true;
    const chosen = row.querySelector<HTMLElement>('.on');
    if (!chosen) return;
    const chosenRight = chosen.offsetLeft + chosen.offsetWidth;
    if (chosenRight > row.clientWidth) row.scrollLeft = chosenRight - row.clientWidth + 24;
  };
  row.onscroll = showFades;
  row.onwheel = e => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft += e.deltaY;
    e.preventDefault();
  };
  new ResizeObserver(() => {
    showChosen();
    showFades();
  }).observe(row);
  return row;
}
// An element of our own markup inside root, typed as present like $ (a missing one fails at its first use); the caller names
// the element's type when it needs more than HTMLElement.
export function find<ElementType extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
): ElementType {
  return root.querySelector(selector) as ElementType;
}

/** The field on the plan stays this far from the plan's sides, CSS pixels. */
const ASK_EDGE = 8;
// An input field right on the plan at point (x, y) relative to the canvas.
// A length (type 'len') is given and handed back in metres, and shown and typed in the editor's units (core/units.ts). Enter on
// it as it was gives the very length it was given, not the rounded one shown; what is no length is told, and stays to be mended.
export function ask(
  x: number,
  y: number,
  label: string,
  value: string | number | undefined,
  options: AskNumberOptions,
): void;
export function ask(
  x: number,
  y: number,
  label: string,
  value: string | number | undefined,
  options?: AskTextOptions,
): void;
export function ask(
  x: number,
  y: number,
  label: string,
  value: string | number | undefined,
  options: AskOptions = {},
): void {
  const {type = 'text', cancel} = options;
  // ok gets a number for 'len' and 'number' and text otherwise: the overloads above keep the two apart.
  const ok = options.ok as ((value: string | number) => void) | undefined;
  const box = $('ask');
  const inp = find<HTMLInputElement>(box, 'input');
  const hint = find(box, '.ask-hint');
  find(box, 'span').textContent = label;
  const length = type === 'len' ? shownLength(typeof value === 'number' ? value : undefined) : null;
  // Keep the example in the same units as the label and parser if HA changes during entry.
  const example = length ? lengthHint() : null;
  inp.type = length ? 'text' : type;
  // feet and inches are typed with letters or marks: a phone's number pad has neither
  const lengthKeys = units() === 'ft' ? 'text' : 'decimal';
  inp.inputMode = length ? lengthKeys : '';
  // a number shows its digits; no value (a room from an older file has no name) leaves the field empty
  const text = value === undefined ? '' : String(value);
  inp.value = length?.text ?? text;
  hint.hidden = true;
  Object.assign(box.style, {top: y + 'px', display: 'flex'});
  // the field is centred on x, and moved as far as it takes to be whole on the plan: a label in feet is a long one
  const keepWhole = (): void => {
    const half = box.offsetWidth / 2 + ASK_EDGE;
    const most = (box.offsetParent?.clientWidth ?? innerWidth) - half;
    box.style.left = Math.max(half, Math.min(most, x)) + 'px';
  };
  // measured in the middle, where nothing squeezes it
  box.style.left = '50%';
  keepWhole();
  inp.focus({preventScroll: true});
  inp.select();
  const done = (v: string | number | null): void => {
    box.style.display = 'none';
    inp.onkeydown = inp.onblur = null;
    v == null ? cancel?.() : ok?.(v);
  };
  inp.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      // what ok() does may put the focus on a button: this Enter must not press it too
      e.preventDefault();
      const raw = inp.value.trim();
      if (length) {
        const metres = length.read(raw);
        if (metres === null && raw) {
          hint.textContent = example;
          hint.hidden = false;
          keepWhole();
          inp.select();
          return;
        }
        done(metres);
        return;
      }
      if (type === 'number') {
        const v = parseFloat(raw.replace(',', '.'));
        done(v > 0 ? v : null);
      } else done(raw || null);
    }
    if (e.key === 'Escape') done(null);
  };
  // The same click that opened the field may still take focus away: for the first 250 ms a blur does not count as cancel.
  const opened = performance.now();
  inp.onblur = () => {
    if (performance.now() - opened < 250) {
      setTimeout(() => inp.focus({preventScroll: true}));
      return;
    }
    done(null);
  };
}
/** A delayed dismissal must leave a newer hint or question on the card. */
export function dismissibleBanner(show: (...args: Parameters<Editor['banner']>) => void): Editor['banner'] {
  let revision = 0;
  return (text, buttons, aim, options) => {
    const shown = ++revision;
    show(text, buttons, aim, options);
    return () => {
      if (text && shown === revision) {
        revision++;
        show();
      }
    };
  };
}

// The bar above the plan: a wizard step or a hint, with buttons.
export function banner(text?: string | null, buttons: BannerItem[] = []): void {
  const b = $('banner');
  if (!text) {
    b.hidden = true;
    b.innerHTML = '';
    return;
  }
  b.hidden = false;
  const message = document.createElement('span');
  setHintMarkup(message, text);
  b.replaceChildren(message);
  for (const it of buttons) {
    if (it instanceof Element) {
      b.appendChild(it);
      continue;
    }
    const [label, fn, primary] = it;
    const x = el(`<button class="${primary === true ? 'primary' : primary || ''}">${esc(label)}</button>`);
    x.onclick = fn;
    b.appendChild(x);
  }
}

// Tooltip on an element: with a mouse — on hover (after 200 ms, without the system delay), with a finger — a tap on the info icon
// (shown until the next touch). One per page, above the element, or below it if there is no room.
let tipEl: HTMLElement | null = null;
let tipT: ReturnType<typeof setTimeout> | number = 0;
function tipShow(target: HTMLElement, content: string | Node): void {
  tipEl ??= el(`<div class="tip glass"></div>`);
  // The one tooltip of the page: made once, never replaced. A window opened over the page (a modal dialog, as the plot's) has
  // it inside: anything outside of the window is under it.
  const tipBox = tipEl;
  const layer = target.closest('dialog[open]') ?? document.body;
  if (tipBox.parentElement !== layer) layer.append(tipBox);
  if (typeof content === 'string') tipBox.textContent = content;
  else tipBox.replaceChildren(content);
  tipBox.classList.toggle('rich', typeof content !== 'string');
  tipBox.classList.add('on');
  const r = target.getBoundingClientRect();
  const w = tipBox.offsetWidth;
  const h = tipBox.offsetHeight;
  const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  tipBox.style.left = x + 'px';
  tipBox.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8) + 'px';
  const chk = (): void => {
    if (!tipBox.classList.contains('on')) return;
    if (!target.isConnected) {
      tipHide();
      return;
    }
    requestAnimationFrame(chk);
  };
  requestAnimationFrame(chk);
} // the panel was re-rendered — the tooltip goes away
export function tipHide(): void {
  clearTimeout(tipT);
  tipEl?.classList.remove('on');
}
/**
 * A click into a field takes all of its text, so that typing replaces it. In a field visited before, the browser puts the caret
 * under the pointer once that click is over, so the text is taken again after it; the next click puts the caret where it is.
 */
export function selectOnFocus(input: HTMLInputElement): void {
  let firstClick = false;
  input.addEventListener('focus', () => {
    firstClick = true;
    input.select();
  });
  input.addEventListener('keydown', () => (firstClick = false));
  input.addEventListener('click', () => {
    if (!firstClick) return;
    firstClick = false;
    setTimeout(() => {
      // a part of the text marked by that very press stays marked
      const isCaret = input.selectionStart === input.selectionEnd;
      if (isCaret && document.activeElement === input) input.select();
    });
  });
}
/** How long a word said by a field stays when nothing else is pressed, milliseconds. */
const SAID_MS = 5000;
/** A word about what was just typed, over its field: until the next press or focus, or a few seconds. */
export function say(field: HTMLElement, text: string): void {
  // after the field has lost the focus, which hides a tooltip
  setTimeout(() => {
    if (!field.isConnected) return;
    tipShow(field, text);
    clearTimeout(tipT);
    tipT = setTimeout(tipHide, SAID_MS);
  });
}
// The texts given to tip(), for showing them on keyboard focus too.
const tipTexts = new WeakMap<HTMLElement, () => string>();
/**
 * With the keyboard, a control's tooltip (its title, or the text given to tip()) shows when it gets the focus: the keys in
 * tooltips (D-022) are for keyboard users most of all, and an icon button says what it is. The mouse sees no change.
 */
export function tipsOnFocus(): void {
  addEventListener('focusin', e => {
    const target = e.target as HTMLElement;
    const text = tipTexts.get(target)?.() || target.dataset?.help || target.getAttribute?.('title');
    if (text && keyboardInUse() && target.matches(':focus-visible')) tipShow(target, text);
    else tipHide();
  });
  addEventListener('focusout', tipHide);
}
/** The tooltip shows this soon after the mouse comes over a picture tooltip's control; at once when one is showing already. */
const PICTURE_TIP_MS = 60;
/**
 * A tooltip that shows more than words (a material's swatch large, with its name): with a mouse only, almost at once, and
 * from one control to the next with no wait, so a row of small swatches can be read by passing over it.
 * words: what the keyboard's focus shows in its place; wait: longer on a control the mouse often only passes over.
 */
export function pictureTip(
  target: HTMLElement,
  content: () => Node,
  {words, wait = PICTURE_TIP_MS}: {words?: () => string; wait?: number} = {},
): void {
  if (words) tipTexts.set(target, words);
  target.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(tipT);
    const showing = !!tipEl?.classList.contains('on');
    tipT = setTimeout(() => tipShow(target, content()), showing ? 0 : wait);
  });
  target.addEventListener('pointerleave', tipHide);
  target.addEventListener('pointerdown', tipHide);
}
/**
 * text: the tooltip, or a function giving it as it is now (a button whose meaning changes, as “Save view” / “View saved”); an
 * empty text shows none (a catalog card's name that is not cut short).
 */
export function tip(target: HTMLElement, text: string | (() => string), info?: HTMLElement | null): void {
  const textNow = typeof text === 'function' ? text : (): string => text;
  tipTexts.set(target, textNow);
  target.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(tipT);
    tipT = setTimeout(() => {
      const shown = textNow();
      if (shown) tipShow(target, shown);
    }, 200);
  });
  target.addEventListener('pointerleave', tipHide);
  target.addEventListener('pointerdown', tipHide);
  if (info)
    info.addEventListener('click', e => {
      e.stopPropagation();
      tipShow(target, textNow());
      setTimeout(() =>
        addEventListener(
          'pointerdown',
          function off() {
            tipHide();
            removeEventListener('pointerdown', off, true);
          },
          true,
        ),
      );
    });
}
/** A setting's row explains itself on hover or focus. Tapping the icon leaves the setting alone. */
export function settingTip(control: HTMLElement, text: string): void {
  const row = control.closest('label') ?? control;
  const info = el(`<i class="setting-help" aria-hidden="true">${icon('help', 15)}</i>`);
  const caption = find(row, 'b, span');
  caption.after(info);
  control.setAttribute('aria-description', text);
  if (control !== row) tipTexts.set(control, () => text);
  // Suppress the default click on a label or summary, including on touch screens.
  info.addEventListener('click', e => e.preventDefault());
  tip(row, text, info);
}

/**
 * A small "?" in markup made as a string (data-help="text"), where tip() cannot be attached: its text on hover with a mouse,
 * on a tap with a finger (until the next touch), and on keyboard focus (tipsOnFocus). One set of listeners for the page,
 * so markup rendered later works too; a tap on it does not reach what it sits in (a menu's button).
 */
export function tipsOnHelp(): void {
  const helpOf = (node: EventTarget | null): HTMLElement | null =>
    node instanceof Element ? node.closest<HTMLElement>('[data-help]') : null;
  addEventListener('pointerover', e => {
    const target = helpOf(e.target);
    if (e.pointerType !== 'mouse' || !target || target.contains(e.relatedTarget as Node | null)) return;
    clearTimeout(tipT);
    tipT = setTimeout(() => tipShow(target, target.dataset.help || ''), 200);
  });
  addEventListener('pointerout', e => {
    const target = helpOf(e.target);
    if (target && !target.contains(e.relatedTarget as Node | null)) tipHide();
  });
  addEventListener(
    'click',
    e => {
      const target = helpOf(e.target);
      if (!target) return;
      e.stopPropagation();
      e.preventDefault();
      tipShow(target, target.dataset.help || '');
    },
    true,
  );
  // a touch anywhere else hides what a tap showed
  addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType !== 'mouse' && !helpOf(e.target)) tipHide();
    },
    true,
  );
}
// Popup menu at a button: items — [icon, label, action, class]. Closes on an outside click and Escape.
// A keyboard user lands on its first item, moves with the arrows, and Escape gives the focus back to the button (keyboard.ts).
let pop: HTMLElement | null = null;
let popAnchor: HTMLElement | null = null;
// Which of the buttons with the popup button's label it was (the room's Walls and Floor palettes share one label), so the
// focus finds the right one again after a pick re-rendered the panel.
let popAnchorIndex = 0;
// What the open popup does when it closes, whatever closes it (popoverAt: the plan stops showing the item pointed at).
let onPopClose: (() => void) | null = null;
export function closePop(): void {
  const hadFocus = !!pop?.contains(document.activeElement);
  pop?.remove();
  pop = null;
  // the focus was in the popup (an item chosen with the keyboard): back to its button, not to the page's start
  if (hadFocus && popAnchor) anchorNow(popAnchor)?.focus({preventScroll: true});
  popAnchor = null;
  const closed = onPopClose;
  onPopClose = null;
  closed?.();
}
// The buttons of the same kind with this button's label, in the page's order.
function sameLabelled(anchor: HTMLElement): HTMLElement[] {
  const label = anchor.getAttribute('aria-label') || anchor.title;
  if (!label) return [];
  const sameKind = document.querySelectorAll<HTMLElement>(anchor.tagName);
  return [...sameKind].filter(other => (other.getAttribute('aria-label') || other.title) === label);
}
// A pick in a popup re-renders the panel its button is on: the same button is then a new element, found by its label and
// its place among the buttons with that label (2026-11-14: a pick on the walls' palette gave the focus to the floor's).
function anchorNow(anchor: HTMLElement): HTMLElement | null {
  if (anchor.isConnected) return anchor;
  const matches = sameLabelled(anchor);
  return matches[popAnchorIndex] || matches[0] || null;
}
// The popup's keys and first focus, for both kinds of popup.
function popKeys(m: HTMLElement, anchor: HTMLElement): void {
  popAnchor = anchor;
  popAnchorIndex = Math.max(0, sameLabelled(anchor).indexOf(anchor));
  menuKeys(m, anchor, closePop);
  focusMenuStart(m);
}
/** A menu item: its icon, its label, what it does, its button's classes and its tooltip. */
export type PopoverItem = [icon: string, label: string, action: () => void, cls?: string, tip?: string];
/** align 'start': the menu's left edge at the button's (it opens over what is right of it, not over the panel the button is
 * on); 'end' (by default): its right edge at the button's, for buttons at the screen's right. */
export function popover(anchor: HTMLElement, items: PopoverItem[], align: 'start' | 'end' = 'end'): void {
  closePop();
  const m = el(`<div class="menu glass pop"></div>`);
  for (const button of menuButtons(items)) m.appendChild(button);
  document.body.appendChild(m);
  pop = m;
  const r = anchor.getBoundingClientRect();
  const left = align === 'start' ? r.left : r.right - m.offsetWidth;
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, left)) + 'px';
  m.style.top = Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 6) + 'px';
  popKeys(m, anchor);
  const off = (e: PointerEvent): void => {
    // A pointer event's target is a node.
    const target = e.target as Node | null;
    if (!m.contains(target) && target !== anchor && !anchor.contains(target)) {
      closePop();
      removeEventListener('pointerdown', off, true);
    }
  };
  setTimeout(() => addEventListener('pointerdown', off, true));
  addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') {
      closePop();
      removeEventListener('keydown', esc);
    }
  });
}
// A popup menu's buttons: an item's click closes the popup, then does what the item does.
function menuButtons(items: PopoverItem[]): HTMLButtonElement[] {
  return items.map(([ic, label, fn, cls, tip]) => {
    const b = el<HTMLButtonElement>(`<button class="${cls || ''}">${icon(ic)}${esc(label)}</button>`);
    if (tip) b.title = tip;
    b.onclick = () => {
      closePop();
      fn();
    };
    return b;
  });
}
/**
 * A menu at a point on the screen instead of under a button (a right-click on the plan): the items as in popover. peek is
 * told which item the pointer or the keyboard is on (its index), and null when on none or when the menu closes, so the plan
 * can show the thing an item is about. opener takes the focus back on Escape.
 */
export function popoverAt(
  opener: HTMLElement,
  at: {x: number; y: number},
  items: PopoverItem[],
  peek: (index: number | null) => void = () => {},
): void {
  closePop();
  const m = el(`<div class="menu glass pop"></div>`);
  const buttons = menuButtons(items);
  buttons.forEach((button, index) => {
    button.onpointerenter = () => peek(index);
    button.onfocus = () => peek(index);
    m.appendChild(button);
  });
  m.onpointerleave = () => peek(null);
  document.body.appendChild(m);
  pop = m;
  onPopClose = () => peek(null);
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, at.x + 2)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, at.y + 2)) + 'px';
  popKeys(m, opener);
  const off = (e: PointerEvent): void => {
    // A pointer event's target is a node.
    const target = e.target as Node | null;
    if (m.isConnected && m.contains(target)) return;
    if (m.isConnected) closePop();
    removeEventListener('pointerdown', off, true);
  };
  setTimeout(() => addEventListener('pointerdown', off, true));
  addEventListener('keydown', function escape(e) {
    if (!m.isConnected) return removeEventListener('keydown', escape);
    if (e.key !== 'Escape') return;
    closePop();
    removeEventListener('keydown', escape);
  });
}
// A popup whose content grows while it is open (a finish with a wider pattern block) moves back inside the screen; it moves
// only when it would stick out (2026-11-14: "Reset" and "Offset" were cut off at the screen's edge until it was reopened).
function keepOnScreen(m: HTMLElement): void {
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    if (!m.isConnected) return observer.disconnect();
    const box = m.getBoundingClientRect();
    if (box.right > innerWidth - 8) m.style.left = Math.max(8, innerWidth - box.width - 8) + 'px';
    if (box.bottom > innerHeight - 8) m.style.top = Math.max(8, innerHeight - box.height - 8) + 'px';
  });
  observer.observe(m);
}
// Popup at a button with any content (all floor coverings): closes on an outside click and Escape. Returns the popup.
export let popClosedAt = 0;
export function panelPop(anchor: HTMLElement, content: Node, cls = ''): HTMLElement {
  closePop();
  const m = el(`<div class="menu glass pop panel ${cls}"></div>`);
  m.appendChild(content);
  document.body.appendChild(m);
  pop = m;
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth;
  const h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left - 8)) + 'px';
  m.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6) + 'px';
  keepOnScreen(m);
  popKeys(m, anchor);
  const off = (e: PointerEvent): void => {
    if (!document.body.contains(m)) {
      removeEventListener('pointerdown', off, true);
      return;
    }
    // A pointer event's target is a node.
    const target = e.target as Node | null;
    if (!m.contains(target) && !anchor.contains(target)) {
      closePop();
      popClosedAt = performance.now();
      removeEventListener('pointerdown', off, true);
    }
  };
  setTimeout(() => addEventListener('pointerdown', off, true));
  addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') {
      closePop();
      removeEventListener('keydown', esc);
    }
  });
  return m;
}
// Collapsible section of the left panel; whether it is open is remembered between sessions.
const SEC = 'home-twin-editor:sections';
/** A section's options: the count beside its title, open the first time, and a button in its title: label, action, tooltip. */
export interface SectionOptions {
  count?: number | string | null;
  open?: boolean;
  action?: [label: string, action: () => void, title?: string];
  /** Open as given, not as the user last left it (a search shows every section it found in). */
  fixed?: boolean;
  /** Its own look besides a section's (the catalog's groups are lighter). */
  className?: string;
}
// Which sections are open, by key: written only here; a value edited by hand is not checked (it never was).
type SectionsOpen = Record<string, boolean | undefined>;
export function section(
  parent: HTMLElement,
  key: string,
  title: string,
  {count, open = true, action, fixed = false, className = ''}: SectionOptions = {},
): HTMLElement {
  const saved = (fixed ? {} : JSON.parse(localStorage.getItem(SEC) || '{}')) as SectionsOpen;
  const d = el<HTMLDetailsElement>(
    `<details class="sec ${esc(className)}"><summary>${icon('right', 14, 'chev')}<span>${esc(title)}</span>${count != null && count !== '' ? `<span class="count">${esc(count)}</span>` : ''}</summary><div class="sec-body"></div></details>`,
  );
  d.open = saved[key] ?? open;
  d.addEventListener('toggle', () => {
    const s = JSON.parse(localStorage.getItem(SEC) || '{}') as SectionsOpen;
    s[key] = d.open;
    localStorage.setItem(SEC, JSON.stringify(s));
  });
  if (action) {
    const b = el(`<button class="act soft" title="${esc(action[2] || '')}">${esc(action[0])}</button>`);
    b.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      action[1]();
    };
    find(d, 'summary').appendChild(b);
  }
  parent.appendChild(d);
  return find(d, '.sec-body');
}
