import type {Building} from '../core/buildings.ts';
import {t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {icon} from './icons.ts';
import {keyboardInUse} from './keyboard.ts';
import {el, esc, find, tip} from './ui.ts';

export function buildingName(building: Building): string {
  const {name, floor, room} = building.settings;
  const anchor = building.rooms.get(floor)?.find(r => r.id === room);
  return name || (building.main ? t('Main house') : anchor?.name || t('Building'));
}

// The header shows the buildings when there is room next to the steps. Otherwise they
// share the floor panel, which the phone opens from a single button in the header.
export function buildingPicker(ed: Editor, stack: HTMLElement): (level: string) => void {
  const label = esc(t('Buildings'));
  const header = el(
    `<nav id="building-tabs" class="fl glass building-picker" aria-label="${label}" hidden></nav>`,
  );
  const rows = el(`<nav class="building-picker" aria-label="${label}" hidden></nav>`);
  const toggle = el<HTMLButtonElement>(
    `<button type="button" class="fl glass building-toggle" aria-controls="storeys" aria-expanded="false" hidden>
       <span><b></b><small></small></span>${icon('down', 14)}</button>`,
  );
  const name = find(toggle, 'b');
  const floor = find(toggle, 'small');
  stack.prepend(rows);
  stack.before(header, toggle);
  const phone = matchMedia('(max-width: 760px)');
  const expand = (open: boolean): void => {
    stack.classList.toggle('expanded', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open && keyboardInUse()) {
      const selected = rows.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      (selected ?? rows.querySelector('button'))?.focus();
    }
  };
  toggle.onclick = () => expand(!stack.classList.contains('expanded'));
  phone.addEventListener('change', () => expand(false));
  const dismiss = (event: Event): void => {
    if (!stack.classList.contains('expanded')) return;
    const target = event.target as Node;
    if (!stack.contains(target) && !toggle.contains(target)) expand(false);
  };
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('focusin', dismiss);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && stack.classList.contains('expanded')) {
      event.stopPropagation();
      expand(false);
      toggle.focus();
    }
  });
  stack.addEventListener('click', event => {
    if (!stack.classList.contains('expanded') || !(event.target as Element).closest('button')) return;
    expand(false);
    if (
      keyboardInUse() &&
      (document.activeElement === document.body || stack.contains(document.activeElement))
    )
      toggle.focus();
  });

  // Pressing the selected building again clears the filter. Keep this local to the
  // picker: clicking the same roof in 3D can reopen its settings.
  function choose(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    ed.setBuilding(button.value === ed.buildings.active?.key ? undefined : button.value);
    if (phone.matches && ed.mode.id === 'outside' && ed.sideOpen()) ed.toggleSide();
  }
  header.onclick = rows.onclick = choose;

  let last = '';
  return (level: string): void => {
    const {multiple, active, all} = ed.buildings;
    if (rows.hidden === multiple) {
      toggle.hidden = !multiple;
      header.hidden = !multiple;
      rows.hidden = !multiple;
      stack.classList.toggle('with-buildings', multiple);
      document.body.classList.toggle('has-buildings', multiple);
      expand(false);
      if (!multiple) {
        rows.replaceChildren();
        header.replaceChildren();
        last = '';
      }
      ed.insets3d?.();
    }
    if (!multiple) return;
    const choices = all.map(building => ({
      key: building.key,
      title: buildingName(building),
      glyph: building.main ? 'house' : 'outbuilding',
      count: t('{0, plural, one {# floor} other {# floors}}', building.floors.length),
    }));
    const signature = JSON.stringify(choices);
    const changed = signature !== last;
    if (changed) {
      last = signature;
      for (const nav of [header, rows]) {
        nav.replaceChildren();
        for (const choice of choices) {
          const count = nav === rows ? `<small>${esc(choice.count)}</small>` : '';
          const button = el<HTMLButtonElement>(
            `<button type="button">${icon(choice.glyph, 16)}<span>${esc(choice.title)}</span>${count}</button>`,
          );
          button.value = choice.key;
          tip(button, () =>
            button.value === ed.buildings.active?.key
              ? t('Show all buildings')
              : nav === header
                ? choice.count
                : '',
          );
          nav.append(button);
        }
      }
    }
    const title = active ? buildingName(active) : t('Buildings');
    if (name.textContent !== title) name.textContent = title;
    if (floor.textContent !== level) floor.textContent = level;
    for (const nav of [header, rows]) {
      for (const button of nav.querySelectorAll('button')) {
        const pressed = button.value === active?.key;
        if (button.getAttribute('aria-pressed') === String(pressed)) continue;
        button.setAttribute('aria-pressed', String(pressed));
        if (pressed) button.setAttribute('aria-description', t('Show all buildings'));
        else button.removeAttribute('aria-description');
      }
    }
    if (changed) ed.placeFloats?.();
  };
}
