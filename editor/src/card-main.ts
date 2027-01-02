import {siteRoof, roomHeights} from './core/buildings.ts';
import {yardLevel, gatePosition, yardItems} from './core/yard.ts';
// The dashboard card (D-059): the plan from HA in 3D with the home panel — the editor's “Preview” (editor/look.ts, D-047) without
// the editor. The plan comes from home_twin/plan/subscribe and follows every write; states, commands, history and statistics — the
// HA layer (editor/ha-live.ts). What goes into the 3D is what the editor sends there too (core/plan-scene.ts). Out of sight —
// scrolled away, another page, a dashboard HA keeps in memory — the 3D stops drawing (scene.ts: pause).
// Night follows the sun (sun.sun) until the “Day / night” button is pressed. Settings the panel writes into the plan (scenes,
// “Customize panel”) are saved by administrators only; for others those buttons are hidden.
// Compact (card.js decides: an ordinary dashboard while the Home Twin dashboard exists) — the 3D as a still live picture, the room strip
// and “Now”; a tap on the model, a room or ⤢ opens the whole home there, a room (its chip, or the room tapped on the model) —
// with ?room=, which the whole card opens.
import {facadeGeometry, facadeItems} from './core/facade.ts';
import {gardenGeometry} from './core/garden-lights.ts';
import {firstFrame} from './editor/view-switch.ts';
import {cardShell, sizeCard} from './card-loading.ts';
import {integrationNotReady, subscribeWhenReady} from './card-subscribe.ts';
import {
  cardFloor,
  floorNamed,
  hasStoreys,
  shownStorey,
  storeyRooms,
  storeysOf,
  withStoreyShown,
} from './core/storeys.ts';
import {bindIsland} from './editor/island.ts';
import {solarReader} from './editor/solar-output.ts';
import {parked, parkedFloors} from './core/vehicle.ts';
import {solarReadings} from './editor/solar-water.ts';
import {createView} from './core/scene.ts';
import {dashboardPath} from './core/dashboards.ts';
import {roofIn3d, roofKey, roofShapes, solarIn3d, solarKey} from './core/roof.ts';
import type {RoofShape} from './core/roof-shape.ts';
import {loadSkeleton, onSkeletonsCome, skeletonFor, skeletonsPending} from './core/roof-skeleton.ts';
import {haUnits, setHostUnits, setUnits} from './core/units.ts';
import {migrate} from './core/plan.ts';
import {syncRuns} from './core/runs.ts';
import {syncFurnStrips} from './core/fixtures.ts';
import {liveScene} from './core/devices.ts';
import {switchScene} from './core/switches.ts';
import {roomsWithSomeoneNow} from './core/presence.ts';
import {ceilingOf, validate} from './core/geometry.ts';
import {
  tryPlanWalls,
  wallsKey,
  planFurniture,
  planSpots,
  roomReadings,
  drawableRooms,
  lowerStoreys,
  lowerStoreysKey,
  litRoomsBelow,
  openingsBelow,
} from './core/plan-scene.ts';
import type {WallsInput, WholeHomeLayout} from './core/plan-scene.ts';
import {loadKenney} from './core/furniture3d.ts';
import {MODELS} from './gen/models.gen.js';
import {SURFACE_PICTURES} from './gen/surfaces.gen.js';
import {registerSurfaces} from './core/materials.ts';
import {registerSoftPieces} from './core/soft.ts';
import {SOFT_PIECES} from './gen/soft.gen.js';
import {controlPicture, startPicture} from './core/picture.ts';
import type {AutoStep} from './core/picture.ts';
import {liveHA, readUnitChoice} from './editor/ha-live.ts';
import {autoStepText} from './editor/picture-panel.ts';
import {haBacklights, haPlanLights, mergePlanLights} from './editor/ha.ts';
import {createLook} from './editor/look.ts';
import {NOT_ADMIN_CSS} from './look/roles.ts';
import {stopTapThrough} from './look/tap-through.ts';
import {t} from './i18n/i18n.ts';
import {readMode, saveMode, nextMode, isNight, onModeChange} from './core/daynight.ts';
import type {SceneView, SkyLight} from './core/scene.ts';
import {sensorContext, type RoomView} from './core/sensors.ts';
import type {Hass, HassMessage, Plan, PlanInput} from './core/types.ts';
import type {LookEditor} from './editor/editor-types.ts';

/**
 * The card's settings in the dashboard's YAML: compact: false — never compact; height — px (a number) or any CSS length;
 * floor — the floor a home of several opens on (its name, or its Home Assistant floor), the entrance floor without it.
 */
export interface CardConfig {
  compact?: boolean;
  height?: number | string;
  floor?: string;
  /** A named view from Environment. Absent on the original dashboard. */
  dashboard?: string;
}

/** The <home-twin-card> element (card.ts) as the card's 3D and panel use it. */
export interface CardHost extends HTMLElement {
  /** Compact: the 3D, the room strip and “Now” (card.ts decides). */
  readonly compact: boolean;
}

/** The mounted card (createCard), as card.ts drives it. */
export interface CardApp {
  view: SceneView;
  update(hass: Hass): void;
  config(config: CardConfig | null | undefined): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}

/**
 * A plan from home_twin/plan/subscribe: the plan in HA (none yet: null) and its revision. previous: the plan has no room (started
 * over, a new one being drawn), so this is the home kept before it, shown meanwhile.
 */
interface PlanMessage {
  plan: PlanInput | null;
  rev: number;
  previous?: boolean;
}

/** hass.connection.subscribeMessage for home_twin/plan/subscribe, whose messages are PlanMessage. */
type SubscribePlan = (
  onMessage: (message: PlanMessage) => void,
  subscribe: HassMessage,
) => Promise<() => void>;

/** What a drawn part of the scene was last drawn from (JSON): the home view, the lights, the walls, the room mask. */
type DrawnKeys = Partial<
  Record<
    | 'view'
    | 'lights'
    | 'walls'
    | 'mask'
    | 'below'
    | 'carsAway'
    | 'belowLit'
    | 'belowOpenings'
    | 'roof'
    | 'solar'
    | 'presence'
    | 'devices',
    string
  >
>;

let models: Promise<void> | null = null; // furniture models: loaded once per page for every card
const esc = (s: unknown): string => {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(s ?? '').replace(/[&<>"']/g, c => entities[c]);
};
const CSS = `.view{position:absolute;inset:0}
.empty{position:absolute;inset:0;z-index:6;display:grid;place-content:center;justify-items:center;gap:6px;padding:24px;text-align:center;color:var(--secondary-text-color);background:var(--card-background-color,#1c1c1c)}
.empty[hidden]{display:none}.empty b{font-size:16px;font-weight:600;color:var(--primary-text-color)}
.empty button{margin-top:8px;padding:8px 16px;border:0;border-radius:18px;font:inherit;font-weight:500;cursor:pointer;color:var(--text-primary-color,#fff);background:var(--primary-color,#03a9f4)}
.open{position:absolute;top:10px;right:10px;z-index:7;width:36px;height:36px;padding:0;border:0;border-radius:12px;display:none;place-items:center;cursor:pointer;
  color:var(--primary-text-color);background:color-mix(in srgb,var(--card-background-color,#1c1c1c) 72%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.open:hover{background:var(--card-background-color,#1c1c1c)}:host([compact]) .open{display:grid}
.pic-note{position:absolute;left:50%;bottom:14px;z-index:8;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100% - 28px);
  padding:8px 8px 8px 14px;border-radius:14px;font-size:13px;color:var(--primary-text-color);background:var(--card-background-color,#1c1c1c);box-shadow:0 4px 16px rgba(0,0,0,.25)}
.pic-note[hidden]{display:none}.pic-note button{flex:none;padding:6px 12px;border:0;border-radius:10px;font:inherit;font-weight:500;cursor:pointer;
  color:var(--primary-color,#03a9f4);background:color-mix(in srgb,var(--primary-color,#03a9f4) 14%,transparent)}`;
const EXPAND =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
// inside the panel (look.ts): it is as tall as the card, not as the browser window; settings buttons — administrators only (look/roles.ts)
const IN_CARD = ':host(.embedded) .shell{height:100%;min-height:0}';
// compact: the model fills the card, “Now” lies over its top, the room strip — over its bottom, nothing else of the panel (no notifications)
const COMPACT = `:host(.compact) .main{padding:0!important}:host(.compact) .workspace{display:block!important;position:relative;height:100%}
:host(.compact) .map-card{position:absolute!important;inset:0;height:auto!important;border:0;border-radius:0}
:host(.compact) .sidebar{position:absolute!important;left:12px;right:58px;top:12px;bottom:auto!important;width:auto!important;padding:0!important;background:none!important;
  border:0!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;overflow:visible!important;pointer-events:none}
:host(.compact) .sidebar>:not(.now-panel),:host(.compact) .now-panel .section-head{display:none!important}:host(.compact) .now-chips{pointer-events:auto}
:host(.compact) .room-strip{display:grid!important;padding:28px 10px 10px!important}
:host(.compact) .view-controls,:host(.compact) .workspace::before,:host(.compact) .workspace::after{display:none!important}
:host(.compact) .panel-glass,:host(.compact) .notifications,:host(.compact) .note-gear,:host(.compact) .note-settings{display:none!important}`;

// How long the note that Auto made the picture lighter stays over the card (ms).
const PICTURE_NOTE_MS = 12000;

export async function createCard(card: CardHost, hass0: Hass, config0: CardConfig): Promise<CardApp> {
  setHostUnits(haUnits(hass0));
  let hass = hass0;
  let config = config0;
  let loading = cardShell(card, hass.language);
  const box = loading.box;
  const root = card.shadowRoot!;
  box.insertAdjacentHTML(
    'beforeend',
    `<style>${CSS}</style><div class="view"></div><div class="empty" hidden></div>
    <button class="open" type="button" title="${esc(t('Open|verb'))}" aria-label="${esc(t('Open|verb'))}">${EXPAND}</button>
    <div class="pic-note" role="status" hidden><span></span><button type="button"></button></div>`,
  );
  const emptyEl = root.querySelector<HTMLElement>('.empty')!;
  const viewEl = root.querySelector<HTMLElement>('.view')!;
  const ha = liveHA(hass);
  registerSurfaces(SURFACE_PICTURES);
  registerSoftPieces(SOFT_PIECES);
  // the 3D picture's settings of this browser (core/picture.ts): the same as the editor's here
  const pictureStart = startPicture();
  models ??= loadKenney(MODELS);
  const [choice] = await Promise.all([readUnitChoice(hass), models]);
  setUnits(choice);
  const view = createView(viewEl, {smoothing: pictureStart.details.smoothing});
  // Auto stepped down: a short note over the card with Undo, gone by itself after a while
  const pictureNote = root.querySelector<HTMLElement>('.pic-note')!; // in the markup above
  let pictureNoteTimer = 0;
  const notePictureStep = (step: AutoStep): void => {
    pictureNote.querySelector('span')!.textContent = autoStepText(step);
    const undo = pictureNote.querySelector('button')!;
    undo.textContent = t('Undo');
    undo.onclick = () => {
      picture.undoAutoStep(step);
      pictureNote.hidden = true;
    };
    pictureNote.hidden = false;
    clearTimeout(pictureNoteTimer);
    pictureNoteTimer = window.setTimeout(() => {
      pictureNote.hidden = true;
    }, PICTURE_NOTE_MS);
  };
  // a change of materials draws the home again (its floors and furniture are built anew)
  const picture = controlPicture(
    view,
    pictureStart,
    () => {
      keys.walls = '';
      sync();
    },
    notePictureStep,
  );
  const dark = (): boolean => !!hass.themes?.darkMode;
  const sunDown = (): boolean => hass.states['sun.sun']?.state === 'below_horizon';
  // day / night (D-068): auto — by the sun (night after sunset, day after sunrise), or always day, always night; the mode is shared with the
  // editor (core/daynight.ts), the button steps through them
  let dayMode = readMode();
  let night = isNight(dayMode, sunDown());
  let themeDark = dark();
  let previousLight: SkyLight | undefined;
  const showNight = (): boolean => {
    const sky = ed.island?.enabled ? ed.island.syncTime() : undefined;
    const n = sky?.night ?? isNight(dayMode, sunDown());
    if (n === night && previousLight === sky?.light) return false;
    night = n;
    previousLight = sky?.light;
    view.setNight(n, previousLight);
    return true;
  };
  view.setTheme(themeDark);
  view.setNight(night);

  // Preview's room screen: the room the view was flown to, its readings on a wall seen from there (sensors.ts RoomView)
  let roomView: RoomView | null = null;
  let batching = false;
  // what look.ts expects from the editor
  const ed: LookEditor = {
    plan: migrate({}),
    ha,
    view,
    areaName: id => ha.areas().find(a => a.area_id === id)?.name || id,
    sensorCtx: () => sensorContext(ha),
    history: {save: p => save(p)},
    mayEditPlan: () => !!hass.user?.is_admin,
    openEditor,
    setRoomView: view => {
      if (roomView === view) return;
      roomView = view;
      if (!batching) live();
    },
    roomReadings: (room, cam) => roomReadings(ed.plan, ed.sensorCtx(), room, view.homeCam?.(), cam),
    night: () => night,
    dayMode: () => dayMode,
    toggleNight: () => {
      if (ed.island?.enabled) ed.island.stepTime();
      else {
        dayMode = nextMode(dayMode);
        saveMode(dayMode);
      }
      showNight();
    },
    themeName: () => (themeDark ? 'dark' : 'light'),
    picture,
    // what is lit on the solar panels and the panel's chip: asked for again once Home Assistant answers
    solarOutput: solarReader({
      ha,
      plan: () => ed.plan,
      changed: () => {
        if (!received || destroyed) return;
        showSolar();
        look.refresh();
      },
    }),
  };
  function openEditor(): void {
    history.pushState(null, '', '/home-twin');
    window.dispatchEvent(new CustomEvent('location-changed'));
  }
  const disposeIsland = bindIsland(ed, undefined, () => config.dashboard);
  const look = createLook(ed, box);
  stopTapThrough(box);
  const lookRoot = box.querySelector('#look')?.shadowRoot;
  const adminCss = document.createElement('style');
  lookRoot?.append(adminCss);
  const roles = (): void => {
    adminCss.textContent = IN_CARD + COMPACT + (hass.user?.is_admin ? '' : NOT_ADMIN_CSS);
  };
  roles();

  // the model fits into what the panel leaves free; compact — above the room strip
  const fit = (): void => {
    if (compact) {
      const s = lookRoot?.querySelector<HTMLElement>('.room-strip');
      view.setInsets(0, 0, s?.offsetHeight ? s.offsetHeight - 28 : 0);
      return;
    }
    const i = look.insets();
    view.setInsets(0, i.right, i.bottom);
  };
  // the floating floor switch came or went: the model fits beside it again
  ed.insets3d = fit;

  // ---------- compact, and the way to the whole home ----------
  let compact = false;
  const go = (room?: string): void => {
    history.pushState(
      null,
      '',
      `/${dashboardPath(config.dashboard)}/home` + (room ? '?room=' + encodeURIComponent(room) : ''),
    );
    window.dispatchEvent(new CustomEvent('location-changed'));
  };
  function setCompact(c: boolean): void {
    if (c === compact) return;
    compact = c;
    card.toggleAttribute('compact', c);
    box.querySelector('#look')?.classList.toggle('compact', c);
    view.inside.leave(false);
    view.controls.enabled = !c;
    view.renderer.domElement.style.touchAction = c ? 'pan-y' : 'none'; // a still picture: the page scrolls over it
    if (c) {
      look.close();
      look.open();
    }
    requestAnimationFrame(fit);
  }
  root.querySelector('.open')!.addEventListener('click', () => go()); // in the markup above
  // a tap (not a drag) on the model — the whole home, at the room tapped if there is one; a room chip — at its room
  let down: {x: number; y: number; at: number} | null = null;
  viewEl.addEventListener('pointerdown', e => {
    down = {x: e.clientX, y: e.clientY, at: performance.now()};
  });
  viewEl.addEventListener('pointerup', e => {
    const d = down;
    down = null;
    if (compact && d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8 && performance.now() - d.at < 600)
      go(look.roomAt(e.clientX, e.clientY) ?? undefined);
  });
  lookRoot?.addEventListener(
    'click',
    e => {
      if (!compact) return;
      // the path also holds the shadow root, the document and the window, which have no dataset
      const chip = e
        .composedPath()
        .find((n): n is HTMLElement => (n as HTMLElement).dataset?.action === 'room');
      if (chip) {
        e.stopImmediatePropagation();
        e.preventDefault();
        go(chip.dataset.room);
      }
    },
    true,
  );
  // opened from a compact card with ?room= — that room's screen, and the address is cleaned
  function deepLink(): void {
    if (compact || !framed || !card.isConnected) return;
    const q = new URLSearchParams(location.search);
    const r = q.get('room');
    if (!r) return;
    q.delete('room');
    const rest = q.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : ''));
    look.room(r);
  }
  window.addEventListener('location-changed', deepLink);

  // ---------- the plan ----------
  let keys: DrawnKeys = {};
  let furnishedBelow = false;
  let rev: number | null = null;
  let mine: number | null = null;
  // the home kept before is shown (the plan has no room yet): the card's settings are not written into the plan
  let showingPrevious = false;
  let framed = false;
  // as the editor loads it: HA lamps reconciled with the plan's (editor/app.ts: setPlan)
  // The floor the card shows of a home of several (D-145): its owner's pick, kept as the plan comes again.
  let shownFloor: string | null = null;
  // A single tap can lift the roof, unstack the floors and change the
  // selected storey. Do not build the two intermediate houses.
  let pendingView = false;
  function refreshView() {
    if (batching) {
      pendingView = true;
      return;
    }
    view.reframe();
    setPlan(ed.plan);
  }
  ed.batchView = change => {
    batching = true;
    try {
      change();
    } finally {
      batching = false;
      if (pendingView) {
        pendingView = false;
        refreshView();
      }
    }
  };
  ed.showStorey = id => {
    shownFloor = id;
    // another floor is seen whole, from its own fit
    refreshView();
  };
  // The whole home at once, its floors side by side (look.ts "Side by side"), as in the editor's Preview (the walks of 12.12:
  // the card had no such choice). On: the top floor shown, every floor under it laid beside it; off: the floor shown before.
  // Given these, the panel shows one floor switch, as Preview does (look.ts: the corner's buttons were a second one).
  let wholeHome = false;
  let wholeFrom: string | null = null;
  let wholeLayout: WholeHomeLayout = 'apart';
  ed.wholeHome = () => wholeHome && hasStoreys(ed.plan);
  ed.wholeLayout = () => wholeLayout;
  ed.setWholeLayout = layout => {
    if (layout === wholeLayout) return;
    wholeLayout = layout;
    refreshView();
  };
  ed.setWholeHome = (on, floor) => {
    if (on === wholeHome) return;
    if (on && !hasStoreys(ed.plan)) return;
    const floors = storeysOf(ed.plan);
    if (on) {
      wholeFrom = shownStorey(ed.plan).id;
      // the top floor with rooms: one added and not drawn yet would show an empty home
      shownFloor = (floors.find(floor => storeyRooms(ed.plan, floor.id).length > 0) ?? floors[0]).id;
    } else {
      const target = floor ?? wholeFrom;
      if (target && floors.some(f => f.id === target)) shownFloor = target;
    }
    wholeHome = on;
    refreshView();
  };
  // The home from outside, its facades whole and its roof on, as the editor's Preview shows it (editor/app.ts): look.ts offers
  // it where the home is a house with a roof. A home of several floors stands whole for it, as built (look.ts).
  let outsideLook = false;
  ed.outsideLook = () => outsideLook;
  ed.setOutsideLook = on => {
    if (on === outsideLook) return;
    outsideLook = on;
    if (ed.island?.enabled) ed.island.set(true, !on);
    view.setOutsideView(
      on && (!ed.island?.active || !!siteRoof(ed.plan) || !!ed.plan.yard || !!ed.plan.facadeLights?.length),
    );
    // zoomed in, its roof lifts off: a closer look is a look inside
    view.setRoofLid(on);
    refreshView();
    // fitted once the roof is built (the plan draws on the next frame): the home with its roof, or the floor again
    if (!ed.island?.active) requestAnimationFrame(() => requestAnimationFrame(() => view.home()));
  };
  let islandEnabled = false;
  function setPlan(p: PlanInput | null): void {
    const read = migrate(p || {});
    // the viewer's pick, else the floor the card is set to, else the entrance floor (or the nearest one with rooms): never the
    // floor the editor happened to be on
    ed.plan = withStoreyShown(read, shownFloor ?? floorNamed(read, config.floor) ?? cardFloor(read));
    ed.plan.lights = mergePlanLights(
      ed.plan.lights,
      haPlanLights(ha),
      ha.switches?.() || [],
      haBacklights(ha),
    );
    keys = {};
    showNight();
    // Apply a project change once. Live updates must preserve the viewer's room or floor.
    const enabled = !!ed.island?.enabled;
    if (enabled !== islandEnabled) {
      islandEnabled = enabled;
      if (enabled) {
        if (!outsideLook && !config.floor)
          return ed.batchView?.(() => {
            if (hasStoreys(ed.plan)) ed.setWholeHome?.(true);
            ed.setOutsideLook?.(true);
          });
        ed.island?.set(true, !outsideLook);
      } else if (ed.island?.active) {
        ed.island.set(false);
        if (outsideLook) {
          wholeHome = false;
          wholeFrom = shownFloor = null;
          return ed.setOutsideLook?.(false);
        }
      }
    }
    const showRoof = outsideLook && (!!siteRoof(ed.plan) || !!ed.plan.yard || !!ed.plan.facadeLights?.length);
    if (ed.island?.active && view.outsideViewOn() !== showRoof) {
      view.setOutsideView(showRoof);
      view.reframe();
    }
    if (!framed) view.reframe();
    sync();
    look.refresh();
    fit();
    deepLink();
  }
  function sync(): void {
    const plan = ed.plan;
    syncRuns(plan);
    syncFurnStrips(plan);
    // a room drawn wrong is left out of the walls, the rest of the home is drawn (drawableRooms)
    const rooms = validate(plan.rooms).length ? drawableRooms(plan.rooms) : plan.rooms;
    const ok = rooms.length > 0;
    empty(!ok);
    if (ok) framed = true;
    const vk = JSON.stringify(plan.view || null);
    if (vk !== keys.view) {
      keys.view = vk;
      view.setHome?.(plan.view);
    }
    const mounted = visibleFacades();
    live(mounted);
    const placed = plan.lights.filter(l => l.placed);
    const ceiling = ceilingOf(plan);
    const lk = JSON.stringify([
      placed,
      facadeGeometry(mounted),
      gardenGeometry(plan),
      plan.rooms,
      ceiling,
      plan.buildings,
    ]);
    if (lk !== keys.lights) {
      keys.lights = lk;
      view.setLights(
        placed,
        plan.rooms,
        ceiling,
        ed.island?.active ? plan.storeys : undefined,
        roomHeights(plan),
      );
    }
    // the floors under the one shown (D-145), before its walls: they fit the whole house
    const whole = ed.wholeHome?.() ? (ed.island?.active && outsideLook ? 'stacked' : wholeLayout) : null;
    const below = parkedFloors(plan, id => ha.entity(id));
    keys.carsAway = carsAwayKey(below);
    const bk = lowerStoreysKey(below, whole);
    if (bk !== keys.below) {
      keys.below = bk;
      keys.belowLit = '';
      keys.belowOpenings = '';
      const floors = lowerStoreys(below, whole);
      furnishedBelow = floors.some(floor => floor.whole);
      view.setBelow(floors);
      keys.walls = '';
    }
    if (furnishedBelow) liveBelow();
    const wk = wallsKey(plan);
    if (wk !== keys.walls) {
      keys.walls = wk;
      if (ok) buildWalls({...plan, rooms});
      else view.set(null);
    }
    if (keys.mask !== lk) {
      keys.mask = lk;
      view.applyMask(plan.rooms.filter(r => !r.solid));
    }
    syncRoof(plan);
  }
  // The roof, built while the home is seen from outside (editor/app.ts syncRoof): its skeleton's module (core/roof-skeleton.ts,
  // beside this file) is fetched the first time, so a card of a home with no roof never loads it. A new outline's skeleton is
  // worked out in the background: the roof shown stays until it comes, then it is built again. A home made a flat in the
  // editor since is seen inside again.
  let roofShown: RoofShape[] = [];
  /** The solar panels on the roof shown: laid again when they or the roof under them changed. */
  function syncSolar(plan: Plan): void {
    const key = roofShown.length ? solarKey(plan) : 'none';
    if (key === keys.solar) return;
    keys.solar = key;
    view.setSolar(solarIn3d(roofShown, plan));
  }
  function syncRoof(plan: Plan): void {
    if (outsideLook && !ed.island?.active && !siteRoof(plan) && !plan.yard && !plan.facadeLights?.length) {
      ed.setOutsideLook?.(false);
      return;
    }
    const wanted = view.outsideViewOn();
    const roof = siteRoof(plan);
    const key = wanted && roof ? roofKey(plan, roof) : 'none';
    if (key === keys.roof) {
      syncSolar(plan);
      return;
    }
    if (!wanted || !roof) {
      keys.roof = key;
      view.setRoof(null);
      roofShown = [];
      keys.solar = 'none';
      return;
    }
    // a flat or a shed roof needs no skeleton (skeletonFor)
    const skeletonOf = skeletonFor(roof);
    if (!skeletonOf) {
      // not come (offline): asked for again with the next change of the plan
      loadSkeleton().then(
        () => sync(),
        () => {},
      );
      return;
    }
    const shapes = roofShapes(plan, roof, skeletonOf);
    if (skeletonsPending()) {
      onSkeletonsCome(sync);
      return;
    }
    keys.roof = key;
    view.setRoof(roofIn3d(shapes, roof));
    roofShown = shapes;
    keys.solar = '';
    syncSolar(plan);
  }
  // The walls, as the editor builds them (editor/app.ts): if they fail to build, the card keeps the ones it has (tryPlanWalls
  // says why in the console), instead of stopping everything after them (the lights' room mask).
  function buildWalls(drawn: WallsInput): void {
    const walls = tryPlanWalls(drawn);
    if (walls) view.set(walls.g, drawn.rooms, walls.ops, null, walls.looks);
    else keys.walls = '';
  }
  // the whole home: what Home Assistant's states change on the floors under the top one, as in the editor's Preview: which rooms
  // have a lamp on, which windows and doors are open
  function liveBelow(): void {
    const openings = openingsBelow(ed.plan, ha);
    const openingsKey = JSON.stringify(openings);
    if (openingsKey !== keys.belowOpenings) {
      keys.belowOpenings = openingsKey;
      view.setBelowOpenings(openings);
    }
    const lit = litRoomsBelow(ed.plan, lamp => {
      const state = lamp.entity ? ha.entity?.(lamp.entity) : null;
      return state ? state.state === 'on' : lamp.on !== false;
    });
    const lk = JSON.stringify(lit);
    if (lk === keys.belowLit) return;
    keys.belowLit = lk;
    view.setBelowLit?.(lit);
  }
  function showSolar(): void {
    view.setSolarReadings(solarReadings(ed.solarOutput.read(), ha, ed.plan.roof?.solar));
  }
  // what changes with HA states: curtains and doors open, air conditioners blow, readings on the walls
  function visibleFacades(): ReturnType<typeof facadeItems> {
    return view.outsideViewOn() ? facadeItems(ed.plan, id => ha.entity(id), true) : [];
  }
  function live(mounted = visibleFacades()): void {
    const plan = ed.plan;
    const l = liveScene(plan, ha);
    // the switches (D-147): an appliance on or off, a switch of nothing the catalog has as its icon
    const switchesNow = switchScene(
      plan,
      ha.switches?.() ?? [],
      entity => ha.entity?.(entity),
      ha.pm25Sensor,
    );
    const yard = view.outsideViewOn() ? plan.yard : undefined;
    const plants = yard ? yardItems(plan, id => ha.entity(id)) : [];
    view.setYard?.(
      yard,
      yard ? yardLevel(plan) : 0,
      yard?.gates.map(g => gatePosition(g, id => ha.entity(id))) ?? [],
    );
    const spots = planSpots(plan, ed.sensorCtx(), {cam: view.homeCam?.(), roomView});
    // A meter elsewhere can report several times per second. Skip all seven
    // setters when the island would draw exactly the same devices. A plan
    // update always resets keys, including changes to static furniture.
    const devices = ed.island?.active
      ? JSON.stringify([
          l,
          [...l.open],
          [...l.heading],
          switchesNow.marks,
          [...switchesNow.power],
          mounted,
          plants,
          spots,
        ])
      : undefined;
    if (devices === undefined || devices !== keys.devices) {
      keys.devices = devices;
      view.setFurniture(
        [...planFurniture(plan, {...l, power: switchesNow.power}), ...mounted, ...plants].filter(parked),
      );
      view.setSensors(spots);
      view.setClimate?.(l.climate);
      view.setSwitchMarks?.(switchesNow.marks);
      view.setContacts?.(l.contacts);
      view.setGarageDoors?.(l.garages);
      view.setDoors?.(l.doors);
      view.setWindows?.(l.windows);
      view.setVacuums?.(l.vacuums);
    }
    // someone in a room (presence.ts): its floor glows; set only when the rooms change, as each change draws the frames anew
    const present = roomsWithSomeoneNow(plan.rooms, ha);
    const presentKey = JSON.stringify([present, switchesNow.heated]);
    if (presentKey !== keys.presence) {
      keys.presence = presentKey;
      view.setPresence?.(present, switchesNow.heated);
    }
    showSolar();
  }
  // no home yet: say so, and administrators get a way to the editor
  function empty(on: boolean): void {
    emptyEl.hidden = !on;
    if (!on) return;
    const admin = !!hass.user?.is_admin;
    emptyEl.innerHTML =
      `<b>${esc(t('Your home is not drawn yet'))}</b><span>${esc(admin ? t('Draw it in the Home Twin editor — it shows up here.') : t('An administrator can draw it in Home Twin.'))}</span>` +
      (admin ? `<button type="button">${esc(t('Open the editor'))}</button>` : '');
    emptyEl.querySelector('button')?.addEventListener('click', openEditor);
  }
  // the panel's own settings (scenes, layout) — into the plan in HA; our own write comes back through the subscription — not reloaded
  let saveT: ReturnType<typeof setTimeout> | number = 0;
  function save(p: Plan): void {
    if (!hass.user?.is_admin || showingPrevious) return;
    clearTimeout(saveT);
    saveT = setTimeout(
      () =>
        hass.callWS({type: 'home_twin/plan/save', plan: p, rev}).then(
          r => {
            // home_twin/plan/save answers with the plan's new revision
            rev = mine = (r as {rev: number}).rev;
          },
          e => console.warn('Home Twin card:', e),
        ),
      700,
    );
  }
  // HA hands a card a hass with its connection; home_twin/plan/subscribe sends a PlanMessage. dashboard: while the plan has no
  // room, the home kept before it comes instead, so a dashboard never goes empty; an integration not restarted since the
  // update does not know it yet, and is asked again without it. Right after Home Assistant starts, the integration may not
  // be set up yet: the card waits for it under its loading cover (card-subscribe.ts).
  const connection = hass.connection!;
  const subscribePlan: SubscribePlan = (onMessage, message) =>
    (connection.subscribeMessage as SubscribePlan).call(connection, onMessage, message);
  let received = false;
  let destroyed = false;
  let opening = 0;
  function openPlan(plan: PlanInput | null) {
    const token = ++opening;
    try {
      if (!emptyEl.hidden && plan) loading = cardShell(card, hass.language);
      setPlan(plan);
      if (!box.hasAttribute('data-loading')) return;
      if (!emptyEl.hidden) return loading.ready();
      // A subscription may deliver a newer plan while the island is loading.
      void firstFrame(ed).then(() => {
        if (!destroyed && token === opening) loading.ready();
      });
    } catch (error) {
      console.error('Home Twin plan:', error);
      if (box.hasAttribute('data-loading')) loading.fail();
    }
  }
  const onPlan = (m: PlanMessage): void => {
    if (destroyed) return;
    const previous = !!m.previous;
    if (received && m.rev === mine && m.rev === rev && previous === showingPrevious) return;
    received = true;
    rev = m.rev;
    showingPrevious = previous;
    openPlan(m.plan);
  };
  function subscribeOnce(): Promise<() => void> {
    return subscribePlan(onPlan, {type: 'home_twin/plan/subscribe', dashboard: true}).catch(error => {
      if (integrationNotReady(error)) throw error;
      return subscribePlan(onPlan, {type: 'home_twin/plan/subscribe'});
    });
  }
  const unsubPlan = subscribeWhenReady(subscribeOnce, {stopped: () => destroyed}).catch(error => {
    console.error('Home Twin subscription:', error);
    if (!destroyed && !received) loading.fail();
    return () => {};
  });

  // Apply only the latest device states when a hidden card becomes visible again.
  let pendingState = false;
  function carsAwayKey(below: Plan): string {
    if (below === ed.plan) return '';
    return JSON.stringify(
      below.storeys?.map(f => f.furniture.filter(item => item.vehicle).map(item => item.id)),
    );
  }
  function updateState() {
    if (!received || !visible()) {
      pendingState = true;
      return;
    }
    pendingState = false;
    if (keys.carsAway !== carsAwayKey(parkedFloors(ed.plan, id => ha.entity(id)))) sync();
    else live();
    if (furnishedBelow) liveBelow();
    if (showNight()) look.refresh();
  }
  ha.onState(updateState);
  const stopMode = onModeChange(m => {
    dayMode = m;
    showNight();
    look.refresh();
  });
  ha.onChange(() => {
    live();
    look.refresh();
  });
  look.open();
  setCompact(!!card.compact);

  const ro = new ResizeObserver(() => {
    fit();
    requestAnimationFrame(fit);
  });
  ro.observe(box);
  // drawing only while it can be seen
  let shown = true;
  let attached = true;
  const visible = () => shown && attached && !document.hidden;
  const sun = () => {
    if (visible() && ed.island?.enabled && showNight()) look.refresh();
  };
  const run = (): void => {
    if (!visible()) return view.pause();
    if (pendingState) updateState();
    else sun();
    view.resume();
  };
  const solarTimer = window.setInterval(sun, 60000);
  // Inside the home Esc goes a step back, as in Preview, wherever on the page the focus is: the walking keys work so too. It
  // closes the 3D picture's menu anywhere. A field and a dialog of Home Assistant keep it for themselves.
  const onEscape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || compact || !visible()) return;
    const isTakenBy = (node: EventTarget): boolean =>
      node instanceof Element &&
      (node.matches('input:not([type=range]), textarea, select') || node.localName.includes('dialog'));
    if (e.composedPath().some(isTakenBy)) return;
    look.escOnCard();
  };
  window.addEventListener('keydown', onEscape);
  document.addEventListener('visibilitychange', run);
  run();
  const io = new IntersectionObserver(es => {
    shown = es.at(-1)!.isIntersecting; // the observer always hands at least one entry
    run();
  });
  io.observe(box);
  sizeCard(card, config);

  return {
    view,
    update(h) {
      const was = hass;
      hass = h;
      if (h.config !== was.config) setHostUnits(haUnits(h));
      ha.update(h);
      setCompact(!!card.compact);
      if (dark() !== themeDark) {
        themeDark = dark();
        view.setTheme(themeDark);
        look.refresh();
      }
      if (h.user !== was.user) {
        roles();
        if (emptyEl.hidden === false) empty(true);
      }
    },
    config(c) {
      const floorBefore = config.floor;
      const before = config.dashboard;
      config = c || {};
      // the card set to another floor shows it at once
      if (received && (config.floor !== floorBefore || config.dashboard !== before)) {
        shownFloor = null;
        view.reframe();
        loading = cardShell(card, hass.language);
        openPlan(ed.plan);
      }
      sizeCard(card, config);
      setCompact(!!card.compact);
    },
    pause() {
      attached = false;
      run();
    },
    resume() {
      attached = true;
      run();
      setCompact(!!card.compact);
      fit();
      deepLink();
    },
    // gone for good (card.js: removed and not back within a minute — HA never says so itself): let everything go
    destroy() {
      destroyed = true;
      clearTimeout(saveT);
      clearInterval(solarTimer);
      document.removeEventListener('visibilitychange', run);
      stopMode();
      disposeIsland();
      window.removeEventListener('location-changed', deepLink);
      window.removeEventListener('keydown', onEscape);
      io.disconnect();
      ro.disconnect();
      look.close();
      ed.solarOutput.close();
      ha.close();
      view.dispose();
      unsubPlan.then(u => u()).catch(() => {});
      root.innerHTML = '';
    },
  };
}
