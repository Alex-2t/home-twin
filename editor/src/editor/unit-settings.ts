// The setting belongs to the person editing the plan. Changing it redraws the editor and never saves a plan.
import {validate} from '../core/geometry.ts';
import {hostUnits, setHostUnits, setUnits, unitChoice, units} from '../core/units.ts';
import type {UnitChoice, Units} from '../core/units.ts';
import {t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {$, say} from './ui.ts';

/** Screens that stay mounted across mode refreshes also need to redraw their measurements. */
export const UNITS_CHANGED = 'home-twin:units-changed';

/** Bind Settings once and return the handler for changes to HA's unit system. On the site the choice lasts for this page. */
export function installUnitSettings(
  ed: Editor,
  save?: (choice: UnitChoice) => Promise<void>,
): (automatic: Units) => void {
  const group = $('units-seg');
  const buttons = group.querySelectorAll<HTMLButtonElement>('[data-u]');
  const metres = t('{0} m', '').trim();
  const sync = (): void => {
    for (const button of buttons) {
      const on = button.dataset.u === unitChoice();
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
      if (button.dataset.u === 'auto') {
        button.textContent = `${t('Auto')} (${hostUnits() === 'ft' ? 'ft' : metres})`;
        button.title = save ? 'Home Assistant' : t('Match system');
      } else {
        if (button.dataset.u === 'm') button.textContent = metres;
        button.setAttribute('aria-label', `${button.textContent} — ${button.title}`);
      }
    }
  };
  const refresh = (before: Units): void => {
    sync();
    if (before === units()) return;
    ed.syncSettings();
    // A validation message can name the shortest allowed wall or smallest room.
    ed.errors = validate(ed.plan.rooms);
    ed.status();
    ed.mode.refresh?.();
    ed.draw();
    dispatchEvent(new Event(UNITS_CHANGED));
  };
  let pending = Promise.resolve();
  let failed = false;
  for (const button of buttons) {
    const choice = button.dataset.u as UnitChoice; // the three buttons in shell.html
    button.onclick = () => {
      if (choice === unitChoice() && !failed) return;
      const before = units();
      setUnits(choice);
      refresh(before);
      if (!save) return;
      // Keep rapid changes in order even if the first write takes a while.
      failed = false;
      const write = pending
        .then(() => save(choice))
        .catch(() => {
          if (pending !== write) return;
          failed = true;
          say(group, t('Could not save units in Home Assistant. Select the units again to retry.'));
        });
      pending = write;
    };
  }
  sync();
  return automatic => {
    if (hostUnits() === automatic) return;
    const before = units();
    setHostUnits(automatic);
    refresh(before);
  };
}
