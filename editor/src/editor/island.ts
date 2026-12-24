import {islandSky, surfaceWeather} from './island-weather.ts';
import {dashboardOf, environmentOf} from '../core/dashboards.ts';
import {environmentPanel} from './environment.ts';
import type {DayNightMode} from '../core/types.ts';
import {nextMode} from '../core/daynight.ts';
import {holidaysActive, atMinute, solarSky, nextSunTimes, assistantSunLocation} from './solar.ts';
import type {Editor, LookEditor} from './editor-types.ts';
import type {Landscape} from '../core/scene.ts';
import type {PictureControl} from '../core/picture.ts';

const presets = {
  realistic: {fps: 60, herd: 6, foliage: 1, spray: 2800, mist: 42, drops: 1800, sky: 1920, shadows: true},
  light: {fps: 30, herd: 4, foliage: 0.5, spray: 1100, mist: 24, drops: 980, sky: 1280, shadows: false},
  economy: {fps: 20, herd: 2, foliage: 0.25, spray: 400, mist: 12, drops: 510, sky: 800, shadows: false},
};

export function sceneryBudget(
  picture: Pick<PictureControl, 'level' | 'settings' | 'details'> | undefined,
  touch: boolean,
) {
  if (!picture) return presets.realistic;
  const level = picture.level();
  if (level === 'custom') {
    const {sharp, materials} = picture.details();
    return !sharp ? presets.economy : materials ? presets.realistic : presets.light;
  }
  // Limit only scenery on touch screens in Auto. An explicit choice always wins.
  if (touch && level === 'realistic' && picture.settings().choice === 'auto') return presets.light;
  return presets[level];
}

/** Load the scenery only on the first request. A floor change can cancel the request while it loads. */
export function installIsland(ed: Editor): void {
  bindIsland(ed, ed);
  const visibility = () => (document.hidden ? ed.view.pause() : ed.view.resume());
  document.addEventListener('visibilitychange', visibility);
  visibility();
}

export function bindIsland(ed: LookEditor, editor?: Editor, cardId?: () => string | undefined) {
  const dashboard = () => editor?.environment?.selected()?.id ?? cardId?.();
  let layer: Landscape | undefined;
  let pending: Promise<unknown> | undefined;
  const touch = matchMedia('(pointer: coarse)');
  let budget = sceneryBudget(ed.picture, touch.matches);
  const scrubBudget = () => ({...budget, sky: Math.min(budget.sky, 640)});
  let moving = scrubBudget();
  function refresh() {
    budget = sceneryBudget(ed.picture, touch.matches);
    moving = scrubBudget();
    if (island.active) ed.view.redraw();
  }
  // Old preview links opt into the automatic island until the project has an explicit choice.
  const query = new URLSearchParams(location.search);
  const fallback = ed.ha.demo && (query.has('island') || query.has('dream')) ? 'island' : 'standard';
  const current = (id = dashboard()) => environmentOf(ed.plan, id, fallback);
  const controls = editor ? environmentPanel(editor, current) : undefined;
  if (editor) editor.environment = controls;
  let sky = islandSky(solarSky(Date.now(), 'day', null, null));
  const surfaces = surfaceWeather();
  let lastSample = '';
  // A viewer trying the day/night shortcut on an automatic island changes only this view.
  let quickMode: DayNightMode = 'auto';
  const settings = () => dashboardOf(ed.plan, dashboard()) ?? ed.plan;
  let active = false;
  let interior = false;
  const island: NonNullable<Editor['island']> = {
    get ready() {
      return active ? pending : undefined;
    },
    get active() {
      return active;
    },
    get brightness() {
      return sky.light.brightness;
    },
    get enabled() {
      return current() === 'island';
    },
    get quickMode() {
      return settings().islandTime === undefined ? quickMode : null;
    },
    stepTime() {
      if (island.quickMode !== null) quickMode = nextMode(quickMode);
    },
    sunTimes(now) {
      const home = island.enabled && assistantSunLocation(ed);
      return home ? nextSunTimes(now, home) : null;
    },
    syncTime() {
      const clock = editor && !editor.look() && editor.mode.id === 'outside' ? controls?.clock : undefined;
      const realTime = Date.now();
      const zone = ed.ha.homeConfig?.()?.time_zone;
      const home = assistantSunLocation(ed);
      const owner = settings();
      const previewNight = editor?.yardPreview?.night;
      const choice =
        previewNight === undefined ? (clock?.draft ?? owner.islandTime) : previewNight ? 'night' : 'day';
      if (clock || choice !== undefined) quickMode = 'auto';
      const mode = typeof choice === 'string' ? choice : quickMode;
      const schedule = owner.islandHolidays;
      const fixedWeather = owner.islandWeather !== false && owner.islandCondition !== undefined;
      const condition =
        owner.islandWeather === false ? undefined : (owner.islandCondition ?? ed.ha.currentCondition?.());
      const minute = Math.floor(realTime / 60000);
      const surfaceOwner = JSON.stringify([ed.plan.id, dashboard(), owner.islandWeather !== false]);
      const sample = [
        surfaceOwner,
        minute,
        fixedWeather,
        condition,
        schedule?.enabled,
        schedule?.from,
        schedule?.to,
        owner.islandSleigh,
        current(),
        mode,
        !!clock,
        choice,
        zone,
        home?.lat,
        home?.lng,
        home?.north,
      ].join('/');
      if (sample !== lastSample) {
        lastSample = sample;
        const now = typeof choice === 'number' ? atMinute(realTime, choice, zone) : realTime;
        const events = home ? null : (ed.ha.sunEvents?.() ?? ed.ha.weather());
        const festive = holidaysActive(schedule, realTime, zone);
        sky = islandSky(
          solarSky(now, mode, home, events, zone),
          condition,
          schedule ? festive : owner.islandSleigh === true,
          festive,
        );
        sky.ground = surfaces(surfaceOwner, minute, sky.weather, fixedWeather);
        if (clock) {
          controls?.showWeather();
          controls?.showHolidays(festive);
        }
        clock?.show(realTime, choice, sky.night, home, events, zone);
      }
      return sky;
    },
    set(on, inside = false) {
      if (on === active && inside === interior) return;
      interior = inside;
      active = on;
      if (!on) {
        controls?.clock.reset();
        quickMode = 'auto';
        lastSample = '';
        ed.view.setLandscape(null);
      } else if (layer) ed.view.setLandscape(layer, interior);
      else
        pending = import('../../island/builder.js')
          .then(({makeIsland}) => {
            if (!active) return;
            layer ??= makeIsland(
              ed.view,
              () => ed.plan,
              () => sky,
              () => (controls?.clock.dragging ? moving : budget),
            );
            ed.view.setLandscape(layer, interior);
            return layer.ready;
          })
          .catch(error => console.warn('Home Twin island:', error));
      editor?.update();
    },
  };
  ed.island = island;
  ed.picture?.onChange(refresh);
  touch.addEventListener('change', refresh);
  return () => {
    active = false;
    touch.removeEventListener('change', refresh);
  };
}
