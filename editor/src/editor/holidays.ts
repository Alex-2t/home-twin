import {daysInMonth} from '../core/dashboards.ts';
import type {Dashboard, IslandHolidays} from '../core/types.ts';
import {locale, t} from '../i18n/i18n.ts';
import {el, esc, find, settingTip} from './ui.ts';

type Owner = Pick<Dashboard, 'islandHolidays' | 'islandSleigh'>;
const defaults: IslandHolidays = {enabled: false, from: '12-01', to: '01-07'};

function monthDay(label: string, change: (value: string) => void) {
  const row = el(`<div role="group" aria-label="${esc(label)}">
    <span>${esc(label)}</span>
    <select aria-label="${esc(t('Day|calendar'))}"></select>
    <select aria-label="${esc(t('Month'))}"></select>
  </div>`);
  const day = find<HTMLSelectElement>(row, 'select');
  const month = find<HTMLSelectElement>(row, 'select:last-child');
  const digits = (n: number): string => String(n).padStart(2, '0');
  const formatter = new Intl.DateTimeFormat(locale(), {month: 'long', day: 'numeric'});
  for (let i = 1; i <= 12; i++) {
    const part = formatter.formatToParts(new Date(2000, i - 1, 1)).find(p => p.type === 'month');
    month.add(new Option(part?.value ?? digits(i), digits(i)));
  }

  function set(value: string): void {
    const [m, d] = value.split('-');
    month.value = m;
    const end = daysInMonth(Number(m));
    if (day.options.length !== end) {
      day.replaceChildren();
      for (let i = 1; i <= end; i++) day.add(new Option(String(i), digits(i)));
    }
    day.value = digits(Math.min(end, Number(d)));
  }
  month.onchange = day.onchange = () => {
    set(month.value + '-' + day.value);
    change(month.value + '-' + day.value);
  };
  return {row, set};
}

export function holidayPanel(owner: () => Owner, save: () => void) {
  const root = el(`<div>
    <label class="menu-row check" hidden><span>${esc(t('Santa’s sleigh'))}</span>
      <input type="checkbox" id="island-sleigh" checked>
    </label>
    <label class="menu-row check"><span>${esc(t('New Year mode'))}</span>
      <span class="holiday-status" role="status"></span>
      <input type="checkbox" id="island-holidays" aria-controls="holiday-dates">
    </label>
    <div id="holiday-dates" hidden>
      <small>${esc(t('Every year, the string lights and Santa’s sleigh appear on these dates, including the last day.'))}</small>
    </div>
  </div>`);
  const legacy = find<HTMLInputElement>(root, '#island-sleigh');
  const toggle = find<HTMLInputElement>(root, '#island-holidays');
  settingTip(
    toggle,
    t('Every year, the string lights and Santa’s sleigh appear on these dates, including the last day.'),
  );
  settingTip(legacy, t('Santa flies over the island about every two minutes.'));
  const dates = find(root, '#holiday-dates');
  const status = find(root, '.holiday-status');
  function showActive(active: boolean): void {
    const text = active ? t('Active now') : t('Scheduled');
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle('active', active);
  }
  function update(patch: Partial<IslandHolidays>): void {
    const target = owner();
    target.islandHolidays = {...(target.islandHolidays ?? defaults), ...patch};
    delete target.islandSleigh;
    save();
  }
  const from = monthDay(t('From|date'), value => update({from: value}));
  const to = monthDay(t('Through|date'), value => update({to: value}));
  dates.prepend(from.row, to.row);
  toggle.onchange = () => update({enabled: toggle.checked});
  legacy.onchange = () => {
    delete owner().islandSleigh;
    save();
  };
  function sync(): void {
    const target = owner();
    // Keep the old year-round sleigh until its owner switches it off or chooses a schedule.
    legacy.closest('label')!.hidden = !!target.islandHolidays || !target.islandSleigh;
    legacy.checked = !!target.islandSleigh;
    const schedule = target.islandHolidays ?? defaults;
    toggle.checked = schedule.enabled;
    status.hidden = dates.hidden = !schedule.enabled;
    from.set(schedule.from);
    to.set(schedule.to);
  }
  return {root, sync, showActive};
}
