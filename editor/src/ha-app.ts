// The editor in the Home Assistant panel: real HA (editor/ha-live.ts), the plan and its photo stored in HA (the home_twin integration), no demo apartment.
// Loaded from ha-panel.ts after the HA user's language is set.
import './i18n/boot.ts';
import {installIsland} from './editor/island.ts';
import {boot, bootFailed} from './boot.ts';
import {liveHA, hassPlans, hassPhotos, hassPrevious} from './editor/ha-live.ts';
import {browserPhotos, browserPhotosFor, storeyPhotos} from './editor/underlay.ts';
import {t, setFormats} from './i18n/i18n.ts';
import {haRouter, parsePanelAi} from './editor/route.ts';
import {buildOf, reloadPanel, showEditorUpdateNotice, watchBuild} from './frontend-build.ts';
import {aiBuildInPanel} from './editor/ai-from-ha.ts';
import {sameHome} from './core/storeys.ts';
import type {Hass} from './core/types.ts';
import type {Editor} from './editor/editor-types.ts';
import type {PanelRoute, PanelRouter} from './editor/route.ts';

/** The <home-twin-panel> element (ha-panel.ts) as the editor reads it. */
export interface PanelHost {
  readonly hass: Hass | undefined;
  readonly route: PanelRoute | undefined;
}

/** The editor in the panel, as ha-panel.ts drives it: a new route, a new hass. */
export interface PanelApp {
  route: PanelRouter['route'];
  update(h: Hass): void;
}

export async function start(panel: PanelHost): Promise<PanelApp> {
  // the panel starts the editor once HA has given it hass (ha-panel.ts), and HA never takes it back
  const hass = (): Hass => panel.hass!;
  const ha = liveHA(hass());
  let ed: Editor | null = null;
  let asked = false;
  // the plan was changed in another window (or edits that did not reach HA last time clash with it) — take that one or write ours over it;
  // asked before the editor is up (at the start) — shown once it is
  const ask = (): void => {
    if (!ed) {
      asked = true;
      return;
    }
    // it stays until answered: nothing is saved in HA meanwhile, and a hint or another step would take it away for good
    ed.question(t('The plan was changed in another window.'), [
      [
        t('Load from HA'),
        () => {
          plans.discard();
          window.top!.location.reload(); // the panel's iframe has a top window
        },
      ],
      [
        t('Keep mine'),
        () => {
          plans.keepMine();
          ed!.question(null); // asked only once the editor is up
        },
        true,
      ],
    ]);
  };
  // HA serves a newer build of the panel (an update without a restart, D-097): this one keeps working — the integration does not
  // move an open panel — and “Reload” brings the new one. The same when HA's plan is of a newer format than this editor writes
  // (D-121): a newer Home Twin saved it in another window, and this one stops saving.
  const showUpdated = (): void => {
    const words = {text: t('Home Twin was updated'), reload: t('Reload')};
    showEditorUpdateNotice(words, () => reloadPanel(hass()));
  };
  const status = (): void => ed?.syncSave?.();
  const plans = hassPlans(hass, {
    onConflict: ask,
    onStatus: status,
    onOutdated: showUpdated,
    same: sameHome,
  });
  // one photo store per floor of the home (D-145), the one in use switched with the floor shown
  const photos = storeyPhotos(storey =>
    hassPhotos(hass, {local: storey ? browserPhotosFor(storey) : browserPhotos, onStatus: status, storey}),
  );
  // the home kept before a new plan, in HA: what waits to be sent goes first, and after a swap the plan is read again
  const previous = hassPrevious(hass, {
    flush: () => Promise.all([plans.flush(), photos.flush()]),
    reload: async () => {
      plans.discard();
      return (await plans.load(null)).plan ?? null;
    },
  });
  // the page in the panel's path (/home-twin/lights …, D-066): HA sets route on the panel, ha-panel.ts passes it on
  const router = haRouter(panel);
  ed = await boot({
    ha,
    plans,
    photos,
    previous,
    router,
    onApp: installIsland,
    onNewerPlan: showUpdated,
  }).catch(bootFailed);
  // the “Saved” mark at the top: whether HA has everything. While HA is unreachable its frontend holds requests until it is back,
  // so “no connection” comes from hass.connected
  // the shell has it
  document.querySelector('#file-menu .menu-head small')!.textContent = t(
    'The plan is saved in Home Assistant',
  );
  ed.remote = () => {
    const p = plans.state();
    return p === 'conflict' || p === 'outdated'
      ? p
      : panel.hass?.connected === false
        ? 'offline'
        : p !== 'saved'
          ? p
          : photos.state();
  };
  status();
  if (asked) ask();
  // the subscription is made on HA's page's connection, which outlives this iframe: it is ended when the panel closes (below)
  const stopWatchingBuild = watchBuild(hass(), buildOf(import.meta.url), showUpdated, {panel: true});
  loadCardInHaPage();
  // The AI build (D-132): its screens here, its requests through the integration, which holds the account
  // a reload on the AI build's page (/home-twin/ai…) opens it again
  void aiBuildInPanel(ed, hass(), parsePanelAi(panel.route?.path));
  addEventListener('pagehide', () => {
    plans.flush();
    photos.flush();
    ed.history.flush();
    stopWatchingBuild();
  });
  let online = panel.hass?.connected;
  return {
    route: router.route,
    update(h: Hass): void {
      ha.update(h);
      setFormats(h.locale);
      if (h.connected !== online) {
        online = h.connected;
        status();
      }
      const dark = !!h.themes?.darkMode;
      if (dark !== globalThis.HOME_TWIN_DARK) {
        globalThis.HOME_TWIN_DARK = dark;
        ed.applyTheme?.();
      }
    },
  };
}

/**
 * The dashboard card's script in the Home Assistant page that holds this panel (the panel lives in an iframe in it), when that
 * page does not have it yet. HA puts card.js only into the pages it sends after the integration is added: in the page the user
 * added it from, “Add to dashboard” made a dashboard that showed “Configuration error” until a reload. The panel is opened
 * before any dashboard, so the card is defined by the time one is shown.
 */
function loadCardInHaPage(): void {
  const page = window.parent;
  if (page === window) return;
  try {
    if (page.customElements.get('home-twin-card')) return;
    const script = page.document.createElement('script');
    script.type = 'module';
    script.src = new URL('./card.js', import.meta.url).href; // beside panel.js: the same build (serve.py)
    page.document.head.append(script);
  } catch {} // a page of another origin: HA's own card.js is all it can have
}
