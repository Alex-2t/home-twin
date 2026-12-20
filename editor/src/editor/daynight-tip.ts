// The tip on hover over the day / night button (D-068): what the current mode does and what a click turns on, and “Don't show again”. It stays while the pointer is over the
// button or the tip, so its button can be pressed; once dismissed it does not show again, in the editor or the card (core/daynight.ts).
// btn — the button; box — a positioned element the tip goes into (its coordinates and edges); side — above, below or right of the button.
// The look of .dn-tip is in each stylesheet (styles.css, look/card.css). While the tip is wanted the button has no title (no double tooltip):
// 'dn-tip-off' on the button (and 'daynight-tip-off' on window, core/daynight.ts) tells the owners to put the title back.
import {t} from '../i18n/i18n.ts';
import {tipWanted, tipOff, readMode} from '../core/daynight.ts';
import type {DayNightMode} from '../core/types.ts';

// the current mode, then what a click turns on (the order is core/daynight.ts MODES: auto → day → night → auto)
const TEXT: Record<DayNightMode, () => string> = {
  auto: () => t('Auto: night after sunset, day after sunrise.') + ' ' + t('Click for always day.'),
  day: () => t('Always day, at any hour.') + ' ' + t('Click for always night.'),
  night: () => t('Always night, at any hour.') + ' ' + t('Click for auto, by the sun.'),
};

export function dayNightTip(
  btn: HTMLElement | null | undefined,
  box: Element | null | undefined,
  side: 'above' | 'below' | 'right' = 'above',
  mode: () => DayNightMode = readMode,
): void {
  if (!btn || !box || btn.dataset.dnTip) return;
  // Checked above; open() below is a function declaration, which does not keep the check.
  const button = btn;
  const holder = box;
  btn.dataset.dnTip = '1';
  let tip: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | number = 0;
  const close = (): void => {
    clearTimeout(timer);
    tip?.remove();
    tip = null;
  };
  const later = (): void => {
    clearTimeout(timer);
    timer = setTimeout(close, 220);
  };
  // A mouse only, as the editor's tooltips (ui.ts tip), and never where a finger is the pointer (as card.css hides its
  // tooltips there): a finger's tap sends the browser's own mouseenter too, and the button drawn anew under the finger a
  // mouse's pointerenter, and on a tablet or a phone the tip then stayed over the buttons beside it (2026-12-15).
  const fingerScreen = matchMedia('(hover: none)').matches;
  btn.addEventListener('pointerenter', e => {
    if (fingerScreen || e.pointerType !== 'mouse') return;
    clearTimeout(timer);
    if (!tip && tipWanted()) timer = setTimeout(open, 380);
  });
  btn.addEventListener('pointerleave', later);
  btn.addEventListener('click', close);
  function open(): void {
    if (!button.isConnected) return;
    tip = document.createElement('div');
    tip.className = 'dn-tip';
    tip.setAttribute('role', 'tooltip');
    tip.innerHTML = '<p></p><button type="button"></button>';
    // The markup just set has both. (The card's bundle has no ui.ts, so no find here.)
    tip.querySelector('p')!.textContent = TEXT[mode()]();
    const off = tip.querySelector('button')!;
    off.textContent = t("Don't show again");
    off.onclick = e => {
      e.stopPropagation();
      tipOff();
      close();
      button.dispatchEvent(new Event('dn-tip-off'));
    };
    tip.onmouseenter = () => clearTimeout(timer);
    tip.onmouseleave = later;
    tip.onpointerdown = e => e.stopPropagation();
    holder.append(tip);
    const B = holder.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const g = 8;
    let x: number;
    let y: number;
    if (side === 'right') {
      x = b.right - B.left + g;
      y = b.top - B.top + b.height / 2 - h / 2;
    } else {
      x = b.left - B.left + b.width / 2 - w / 2;
      y = side === 'below' ? b.bottom - B.top + g : b.top - B.top - h - g;
      if (side === 'above' && y < 6) y = b.bottom - B.top + g;
    }
    tip.style.left = Math.max(6, Math.min(B.width - w - 6, x)) + 'px';
    tip.style.top = Math.max(6, Math.min(B.height - h - 6, y)) + 'px';
  }
}
