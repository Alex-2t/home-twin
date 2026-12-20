import {weatherCondition} from '../look/weather.ts';
import {icon as weatherIcon} from '../look/icons.ts';
import {dayPreview} from './day-preview.ts';
import {dashboardList} from './dashboard-list.ts';
import type {Environment} from '../core/types.ts';
import {N, t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {icon} from './icons.ts';
import {el, esc, find} from './ui.ts';

// Keep the mode picker independent of its controls. Night scenes belong to
// the island and are not additional dashboard modes.
const modes = [
  {
    id: 'standard',
    label: N('Standard view'),
    picture: `
    <path fill="#a7bec8" d="M11 36 63 15 109 33 109 40 57 62 11 43Z"/>
    <path fill="#efcf9e" d="M11 36 63 15 109 33 57 55Z"/>
    <path fill="#99bda9" d="m42 24 21-9 46 18-21 10Z"/>
    <path fill="#a4c9db" d="M11 36 42 24 62 32 31 44Z"/>
    <path stroke="#64768a" stroke-width="4" fill="none" d="M12 36V22L63 2l45 18v14M42 24V11l20 8v13"/>
    <path stroke="#fff" stroke-width="3" fill="none" d="M12 36 63 16l45 17-51 22Z M42 24l20 8 16-7 M62 32 31 44 M62 32l25 11"/>
    <path fill="#fff" d="m45 46 18-7 10 4-18 7Z"/>`,
  },
  {
    id: 'island',
    label: N('Sky island'),
    picture: `
    <circle fill="#ffefbb" cx="93" cy="14" r="10"/>
    <path fill="#705244" d="M14 33 45 28 102 31 85 50 73 49 57 65 38 51 27 50Z"/>
    <path fill="#9d7555" d="m26 38 20 3 11 24-17-16Z M74 40l28-9-17 19Z"/>
    <ellipse fill="#7caf68" cx="58" cy="32" rx="44" ry="11"/>
    <path fill="#d7965a" d="M41 20h32v14H41Z"/><path fill="#ffe2a6" d="M41 20 53 9 64 20v14H41Z"/>
    <path fill="#664140" d="M36 21 51 6h17l13 15H63L52 11l-10 10Z M49 24h7v10h-7Z"/>
    <path fill="#287769" d="M20 32 29 10l9 22Z M75 33 84 11l9 22Z M86 35l7-16 8 16Z"/>
    <path fill="#96e4ec" d="M40 40q5-5 12 0l-5 23-1-17-5 14Z"/>`,
  },
] as const;

export function environmentPanel(ed: Editor, current: (id?: string) => Environment) {
  const panel = el(`<section class="environment-settings">
    <details class="env-section" id="display-section" open>
    <summary>${icon('down', 15)}<b>${esc(t('Display mode'))}</b><span></span></summary>
    <div class="display-content">
    <div class="dash-modes" role="group" aria-label="${esc(t('Display mode'))}">${modes
      .map(
        mode => `
      <button data-environment="${mode.id}"><svg aria-hidden="true" viewBox="0 0 120 68">${mode.picture}</svg>
        <span>${esc(t(mode.label))}</span>${icon('check', 14)}</button>`,
      )
      .join('')}
      <button class="dash-soon" disabled lang="en">
        <svg aria-hidden="true" viewBox="0 0 120 68">
          <path fill="currentColor" opacity=".09" d="M14 46a11 11 0 0 1 13-11 19 19 0 0 1 36-3 15 15 0 0 1 25 8 9 9 0 1 1 3 17H25A11 11 0 0 1 14 46"/>
          <path fill="currentColor" opacity=".72" d="M57 8Q60 28 78 31Q60 34 57 54Q54 34 36 31Q54 28 57 8M83 3Q84 13 93 14Q84 15 83 25Q82 15 73 14Q82 13 83 3M32 38Q33 46 40 47Q33 48 32 56Q31 48 24 47Q31 46 32 38"/>
        </svg>
        <span>Coming Soon</span>
      </button>
    </div>
    <div id="island-settings" hidden>
      <label class="menu-row check"><span>${esc(t('Night creatures'))}</span>
        <input type="checkbox" id="night-creatures">
      </label>
      <label class="menu-row check"><span>${esc(t('Weather effects'))}</span>
        <input type="checkbox" id="island-weather">
      </label>
      <label class="menu-row check"><span>${esc(t('Santa’s sleigh'))}</span>
        <input type="checkbox" id="island-sleigh">
      </label>
      <details class="sky-preview">
        <summary>${icon('down', 15)}<b></b>
          <span class="sky-current"><time></time><span class="sky-condition"></span></span>
          <span id="preview-note">${esc(t('Preview only'))}</span>
        </summary>
        <div class="preview-controls">
          <div class="weather-preview">
            <div class="weather-caption">
              <b>${esc(t('Weather'))}</b>
              <span role="status"></span>
            </div>
            <div role="group" aria-label="${esc(t('Preview weather'))}" aria-describedby="preview-note">
              <button type="button" data-weather="">${esc(t('Now'))}</button>
              ${['sunny', 'cloudy', 'rainy', 'snowy', 'fog']
                .map(value => {
                  const {icon, label} = weatherCondition(value);
                  return `<button type="button" data-weather="${value}" title="${esc(label)}" aria-label="${esc(label)}">${weatherIcon(icon)}</button>`;
                })
                .join('')}
            </div>
          </div>
        </div>
      </details>
    </div>
    </div>
    </details>
    <div class="dash-actions"><button id="dash-preview">${icon('eye', 16)}${esc(t('Preview'))}</button>
    <button id="dash-publish" class="primary" hidden></button></div>
  </section>`);
  const dashboards = dashboardList(ed, current, apply);
  panel.prepend(dashboards.root);
  const {selected} = dashboards;
  const publish = find<HTMLButtonElement>(panel, '#dash-publish');
  const display = find<HTMLDetailsElement>(panel, '#display-section');
  const creatures = find<HTMLInputElement>(panel, '#night-creatures');
  const details = find(panel, '#island-settings');
  const weather = find<HTMLInputElement>(panel, '#island-weather');
  const sleigh = find<HTMLInputElement>(panel, '#island-sleigh');
  const sky = find<HTMLDetailsElement>(panel, '.sky-preview');
  const heading = find(sky, 'summary b');
  const conditionIcon = find(sky, '.sky-condition');
  const preview = find(sky, '.weather-preview');
  const status = find(preview, '[role=status]');
  const samples = preview.querySelectorAll<HTMLButtonElement>('[data-weather]');
  let override = '';
  let lastWeather: string | undefined;
  let lastOverride: string | undefined;
  function showWeather() {
    if (!weather.checked) return;
    const value = override || ed.ha.currentCondition?.() || '';
    if (value === lastWeather && override === lastOverride) return;
    lastWeather = value;
    lastOverride = override;
    const condition = weatherCondition(value);
    const caption = condition.icon === 'unknown' ? t('No data yet') : condition.label;
    status.textContent = caption;
    conditionIcon.innerHTML = condition.icon === 'unknown' ? '' : weatherIcon(condition.icon);
    conditionIcon.title = caption;
    for (const button of samples)
      button.setAttribute('aria-pressed', String(button.dataset.weather === override));
  }
  function resetPreview() {
    sky.open = false;
    override = '';
    clock.reset();
    showWeather();
  }
  for (const button of samples)
    button.onclick = () => {
      override = button.dataset.weather ?? '';
      showWeather();
      ed.syncEnvironment();
    };
  sleigh.onchange = () => {
    const owner = selected() ?? ed.plan;
    if (sleigh.checked) owner.islandSleigh = true;
    else delete owner.islandSleigh;
    apply(true);
  };
  weather.onchange = () => {
    (selected() ?? ed.plan).islandWeather = weather.checked;
    override = '';
    apply(true);
  };
  const clock = dayPreview(
    sky,
    () => ed.syncEnvironment(),
    () => ed.view.redraw(),
  );
  sky.ontoggle = () => {
    if (!sky.open && (override || clock.previewing)) {
      resetPreview();
      ed.syncEnvironment();
    }
  };
  display.ontoggle = () => {
    if (!display.open) sky.open = false;
  };
  function syncBoard() {
    const exists = ed.ha.board?.exists(selected()?.id);
    publish.hidden = !ed.ha.board;
    publish.textContent = exists ? t('Open dashboard') : t('Add to dashboard');
    dashboards.syncBoard();
  }
  let clockOwner = '';
  function sync() {
    const owner = JSON.stringify([ed.plan.id, selected()?.id]);
    if (clockOwner !== owner) {
      sky.open = false;
      override = '';
      clockOwner = owner;
      clock.reset();
    }
    dashboards.sync();
    const value = current();
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-environment]')) {
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.environment === (value === 'island-stars' ? 'island' : value)),
      );
    }
    creatures.checked = value === 'island';
    details.hidden = value === 'standard';
    weather.checked = (selected() ?? ed.plan).islandWeather !== false;
    sleigh.checked = (selected() ?? ed.plan).islandSleigh === true;
    heading.textContent = weather.checked ? t('Time and weather') : t('Time of day');
    preview.hidden = conditionIcon.hidden = !weather.checked;
    if (details.hidden || !weather.checked) override = '';
    if (!details.hidden) showWeather();
    find(display, 'summary span').textContent = value === 'standard' ? t('Standard view') : t('Sky island');
    syncBoard();
  }
  function apply(save: boolean) {
    if (save) ed.history.save(ed.plan);
    dashboards.close();
    sync();
    ed.syncEnvironment();
    ed.flows?.syncBoard();
  }
  function setMode(value: Environment) {
    const dashboard = selected();
    if (dashboard) dashboard.environment = value;
    else ed.plan.environment = value;
    apply(true);
  }
  for (const {id} of modes) {
    const button = find(panel, '[data-environment="' + id + '"]');
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') !== 'true') setMode(id);
    };
  }
  creatures.onchange = () => setMode(creatures.checked ? 'island' : 'island-stars');
  find(panel, '#dash-preview').onclick = () => ed.setLook(true);
  publish.onclick = async () => {
    publish.disabled = true;
    try {
      await ed.flows?.addBoard();
    } finally {
      publish.disabled = false;
      syncBoard();
    }
  };
  return {
    sync,
    panel,
    selected,
    syncBoard,
    clock,
    resetPreview,
    showWeather,
    get weatherPreview() {
      return override;
    },
  };
}
