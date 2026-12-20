import {holidayPanel} from './holidays.ts';
import {schemes, applyScheme, swatchHex} from '../core/interior.ts';
import {weatherCondition} from '../look/weather.ts';
import {icon as weatherIcon} from '../look/icons.ts';
import {islandConditions, isIslandCondition} from '../core/dashboards.ts';
import {dayControls} from './day-preview.ts';
import {dashboardList} from './dashboard-list.ts';
import type {Environment} from '../core/types.ts';
import {N, t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {icon} from './icons.ts';
import {el, esc, find, settingTip, tip} from './ui.ts';

const modes = [
  {
    id: 'standard',
    label: N('Standard view'),
    help: N('See your 3D home on a plain background with its original finishes.'),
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
    help: N('Your home floats above the clouds. The sky, light and weather change around it.'),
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
      <label class="menu-row check"><span>${esc(t('Weather effects'))}</span>
        <input type="checkbox" id="island-weather">
      </label>
      <details class="sky-preview">
        <summary>${icon('down', 15)}<b></b>
          <span class="sky-current"><time></time><span class="sky-condition"></span></span>
        </summary>
        <div class="preview-controls">
          <div class="weather-preview">
            <div class="weather-caption">
              <b>${esc(t('Weather'))}</b>
              <span role="status"></span>
            </div>
            <div role="group" aria-label="${esc(t('Weather'))}" aria-describedby="sky-note">
              <button type="button" data-weather="">${esc(t('Auto'))}</button>
              ${islandConditions
                .map(value => {
                  const {icon, label} = weatherCondition(value);
                  return `<button type="button" data-weather="${value}" aria-label="${esc(label)}">${weatherIcon(icon)}</button>`;
                })
                .join('')}
            </div>
          </div>
          <small id="sky-note">${esc(t('Auto follows your home. Manual choices stay on this dashboard.'))}</small>
        </div>
      </details>
    </div>
    </div>
    </details>
    <details class="env-section" id="interior-section" name="home-twin-finishes">
      <summary>${icon('down', 15)}<b>${esc(t('Interior style'))}</b></summary>
      <div class="scheme-options">
        <small>${esc(t('Applies to all floors and dashboards. Undo restores the previous finishes.'))}</small>
        <div class="scheme-grid"></div>
        <span role="status"></span>
      </div>
    </details>
    <div class="dash-actions"><button id="dash-preview">${icon('eye', 16)}${esc(t('Preview'))}</button>
    <button id="dash-publish" class="primary" hidden></button></div>
  </section>`);
  const interiorSection = find<HTMLDetailsElement>(panel, '#interior-section');
  interiorSection.ontoggle = () => ed.syncEnvironment();
  const grid = find(panel, '.scheme-grid');
  const schemeStatus = find(panel, '.scheme-options [role="status"]');
  for (const scheme of schemes) {
    const button = el('<button type="button"></button>');
    const strip = el('<span aria-hidden="true"></span>');
    for (const color of [scheme.wood, scheme.textile, scheme.accent]) {
      const sample = el('<i></i>');
      sample.style.background = swatchHex(color);
      strip.append(sample);
    }
    button.append(strip, t(scheme.name));
    button.onclick = () => {
      applyScheme(ed.plan, scheme);
      ed.commit();
      schemeStatus.textContent = t('Applied · {0}', t(scheme.name));
    };
    grid.append(button);
  }
  const dashboards = dashboardList(ed, current, apply);
  panel.prepend(dashboards.root);
  const {selected} = dashboards;
  const publish = find<HTMLButtonElement>(panel, '#dash-publish');
  const display = find<HTMLDetailsElement>(panel, '#display-section');
  const details = find(panel, '#island-settings');
  const weather = find<HTMLInputElement>(panel, '#island-weather');
  const sky = find<HTMLDetailsElement>(panel, '.sky-preview');
  const holidays = holidayPanel(
    () => selected() ?? ed.plan,
    () => apply(true),
  );
  sky.before(holidays.root);
  settingTip(
    find(display, 'summary'),
    t(
      'Choose a plain background or a floating island with a changing sky. This only affects the selected dashboard.',
    ),
  );
  settingTip(weather, t('Show the weather from Home Assistant or choose your own. The forecast stays live.'));
  settingTip(
    find(sky, 'summary'),
    t('Drag the slider to keep a time. Set time and weather to Auto separately to follow your home.'),
  );
  settingTip(
    find(interiorSection, 'summary'),
    t('Change the colours and materials on every floor and dashboard. Furniture stays in place.'),
  );
  tip(find(display, '.dash-soon'), t('More display modes are coming.'));
  const heading = find(sky, 'summary b');
  const conditionIcon = find(sky, '.sky-condition');
  const preview = find(sky, '.weather-preview');
  const status = find(preview, '[role=status]');
  const samples = preview.querySelectorAll<HTMLButtonElement>('[data-weather]');
  let lastWeather: string | undefined;
  let lastOverride: string | undefined;
  function showWeather(): void {
    if (!weather.checked) return;
    const override = (selected() ?? ed.plan).islandCondition ?? '';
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
  for (const button of samples) {
    const value = button.dataset.weather;
    tip(button, value ? weatherCondition(value).label : t('Follow the current weather in Home Assistant.'));
    button.onclick = () => {
      const owner = selected() ?? ed.plan;
      const condition = button.dataset.weather;
      if (isIslandCondition(condition)) owner.islandCondition = condition;
      else delete owner.islandCondition;
      ed.history.save(ed.plan);
      showWeather();
      ed.syncEnvironment();
    };
  }
  weather.onchange = () => {
    (selected() ?? ed.plan).islandWeather = weather.checked;
    apply(true);
  };
  const clock = dayControls(
    sky,
    choice => {
      const owner = selected() ?? ed.plan;
      if (choice === undefined) delete owner.islandTime;
      else owner.islandTime = choice;
      ed.history.save(ed.plan);
      ed.syncEnvironment();
    },
    () => ed.syncEnvironment(),
    () => ed.view.redraw(),
  );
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
    schemeStatus.textContent = '';
    const owner = JSON.stringify([ed.plan.id, selected()?.id]);
    if (clockOwner !== owner) {
      sky.open = false;
      clockOwner = owner;
      clock.reset();
    }
    dashboards.sync();
    const value = current();
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-environment]')) {
      button.setAttribute('aria-pressed', String(button.dataset.environment === value));
    }
    details.hidden = value === 'standard';
    weather.checked = (selected() ?? ed.plan).islandWeather !== false;
    holidays.sync();
    heading.textContent = weather.checked ? t('Time and weather') : t('Time of day');
    preview.hidden = conditionIcon.hidden = !weather.checked;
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
  for (const {id, help} of modes) {
    const button = find(panel, '[data-environment="' + id + '"]');
    const description =
      id === 'island' ? t(help) + ' ' + t('Fantasy creatures walk behind the island at night.') : t(help);
    button.setAttribute('aria-description', description);
    tip(button, description);
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') !== 'true') setMode(id);
    };
  }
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
    interiorSection,
    panel,
    selected,
    syncBoard,
    clock,
    showWeather,
    showHolidays: holidays.showActive,
  };
}
