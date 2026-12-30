import {siteRoof} from '../core/buildings.ts';
// Preview (D-047, D-049): the home as it will be seen on the HA card (D-015). The panel is the home card from 3d_floor,
// one to one (the owner asked to take the panel logic entirely from the neighboring project: the same colors and animations):
// its styles (look/card.css), icons (look/icons.ts), rules (look/overview.ts, ac-control.ts, history.ts) and markup —
// in Shadow DOM over our 3D, like the card itself: a glass panel on the right, a room strip at the bottom, view buttons on the left.
// The dark theme is Minimalist dark, as on the home card; the light one uses the card's own default colors.
// Navigation is as in 3d_floor: home overview → click a room (its chip, its row, or the room itself in the 3D) — the room screen
// in the panel (sensors with charts, the air conditioner remote, curtains, lights, “More in the room”), the camera flies to it,
// an outline on the floor; “Back” — the previous shot.
// Hovering a room in the overview — a glow from the floor (room-glow.ts); a chip covering several rooms — a flash.
// Data — core/overview.ts and the HA layer. Lights work like everything else: a lamp's state is its HA entity (light.* or a switch.* relay),
// commands go through ed.ha.call, 3D repeats what HA says (syncLights). A lamp without an HA entity — the old way, the plan's L.on.
// Weather — from the HA layer (look/weather.ts); the “Home / Away / Night” scenes and “Customize” — look/scenes.ts, settings in the plan.
// “Security” — the camera, water valve and leak sensors from HA (look/security.ts, look/camera.ts); none at all — no section.
// “Cleaning” — robot vacuums from HA (look/vacuum.ts): a row and the main button in the overview, a device screen with “Return to dock”.
// “Statistics” — climate, energy and connectivity from what HA keeps on its own (look/stats.ts, stats-view.ts): tiles in the overview, a section
// screen with a period, numbers above rooms on the model. No lights or appliances: HA keeps no statistics for on / off.
// “Customize panel” — like the Android quick settings shade: “Add to panel” slides out next to the panel, cards and HA entities
// are dragged there and back; “Favorites” — tiles of any entities (look/layout.ts, look/favorites.ts); the layout is in the plan.
// The gear is by the overview title and in the room row (instead of “⌂”): each room has its own part order and its own “Favorites”.
// Not yet: TV.
//   open() / close(); esc() — one step back; insets() — {right, bottom}: what covers the 3D; room(id) — a room's screen
import {
  floorPlace,
  hasStoreys,
  shownStorey,
  storeyLights,
  storeyRooms,
  storeysOf,
  withStoreyShown,
} from '../core/storeys.ts';
import {HOME_SLOT, pressViews} from './press-views.ts';
import type {PressGroup, PressScope, PressTarget, PressThing} from './press-views.ts';
import {lendView} from './view-loan.ts';
import type {ViewLoan} from './view-loan.ts';
import {switchWithFeedback} from './view-switch.ts';
import CARD_CSS from '../look/card.css';
import {
  dashboardLights,
  gardenEntity,
  gardenRoom,
  gardenPower,
  gardenControls,
  gardenSetting,
  GARDEN_WARM,
} from '../core/garden-lights.ts';
import {facadeItems} from '../core/facade.ts';
import {icon} from '../look/icons.ts';
import {pictureContent} from './picture-panel.ts';
import {buttonsThatFit, tileButtons} from '../look/tile-buttons.ts';
import {t, N, getLang, locale, num as fmtNum, clock} from '../i18n/i18n.ts';
import {deviceViews, inHomeTemperature, overview} from '../core/overview.ts';
import {thermostatState, climateCommand} from '../core/thermostat.ts';
import {acView, coverView, vacuumSpots} from '../core/devices.ts';
import {wattsText} from '../core/switches.ts';
import {metricOf, isClimate, fitsAuto} from '../core/sensors.ts';
import {
  activeChips,
  climateTile,
  lightTile,
  lampDim,
  roomLine,
  dayLine,
  homeRange,
  MODE_NAMES,
} from '../look/overview.ts';
import {
  airSetting,
  fanOptions,
  humidityModes,
  humidityStatus,
  humidityView,
  validHumidity,
} from '../core/climate-models.ts';
import {acStatus, AIR_COLOR, climateColor, dialValue, paintDial, renderAC} from '../look/ac-control.ts';
import type {PickHit} from '../core/scene.ts';
import type {DialRange} from '../look/ac-control.ts';
import {sparkline, METRICS, metricColor} from '../look/history.ts';
import {weatherNow, forecastSlots, degrees} from '../look/weather.ts';
import {SCENES, sceneDevices, scenePlan, sceneDraft, executeScene} from '../look/scenes.ts';
import {LAMP_SET_EVENT, type LampSet} from './link.ts';
import {floorGlyph} from './floor-glyph.ts';
import {
  allCameras,
  securityDevices,
  securityAlerts,
  leakView,
  waterView,
  valveCommand,
} from '../look/security.ts';
import {openCameraWall, openDoorbellWindow} from '../look/cameras.ts';
import type {CameraWindows, DoorbellWindow} from '../look/cameras.ts';
import {doorbellCamera, doorbellsOf, newRings} from '../look/doorbell.ts';
import type {Doorbell} from '../look/doorbell.ts';
import {drawDemoFeed, openCameraPreview} from '../look/camera.ts';
import {vacuumDevices, vacuumStatus, vacuumButton, vacuumHomeEnabled, vacuumCommand} from '../look/vacuum.ts';
import {devicePress, savedPresses, viewOnPlan} from '../core/press-view.ts';
import {roomOfArea} from '../core/sensors.ts';
import type {PlacedSensor} from '../core/sensors.ts';
import {SECTIONS as STATS, availableSections, loadSection, sectionMap, energySources} from '../look/stats.ts';
import {energyTileMarkup, sectionTilesMarkup, statsViewMarkup, statsTip} from '../look/stats-view.ts';
import {centroid, labelPoint, pointIn} from '../core/geometry.ts';
import {MAP_MAN, floorOnMap, mapPath, mapSquare, pointOnMap, shareOnMap} from '../look/home-map.ts';
import type {MapSquare} from '../look/home-map.ts';
import type {ShownFloor} from '../core/inside-view.ts';
import {
  BUILTIN,
  ROOM_BUILTIN,
  isFav,
  resolveLayout,
  climateViews,
  layoutToSave,
  roomButtons,
  hasRoomOrder,
  reorderShown,
  saveRoomOrder,
  addable,
  newFav,
  move,
  placeCard,
  placeEntity,
  removeEntity,
  entityCard,
  addEntity,
} from '../look/layout.ts';
import {FAV_DOMAINS, favView, favCommand} from '../look/favorites.ts';
import {tipWanted} from '../core/daynight.ts';
import {presenceSensors, roomsPresence} from '../core/presence.ts';
import type {RoomPresence} from '../core/presence.ts';
import {noteAge} from '../look/notes.ts';
import {dayNightTip} from './daynight-tip.ts';
import {createNotes, NOTES_MARKUP, NOTE_SETTINGS_MARKUP, NOTE_EASE_STYLE} from './look-notes.ts';
import {alertCatalog, linkCatalog} from '../look/home-events.ts';
import {pressHold} from '../look/press-hold.ts';
import {roomReorder, scrollingAncestor} from '../look/room-reorder.ts';
import {deviceWait} from '../look/device-wait.ts';
import type {DeviceAwaited} from '../look/device-wait.ts';
import {targetWait} from '../look/target-wait.ts';
import type {TargetAttribute} from '../look/target-wait.ts';
import {modelTaps} from '../look/model-tap.ts';
import {lampTipSpot, lampUnder, lampsOnScreen} from '../look/lamp-tap.ts';
import type {LampOnScreen, ScreenSpot} from '../look/lamp-tap.ts';
import {sceneMarkers} from './scene-markers.ts';
import {vehiclePanel} from './vehicle-panel.ts';
import {statusPanel} from './status-panel.ts';
import {readingTips} from './reading-tip.ts';
import {floorToStepOnto, littleMan, roomsToStepInto} from '../look/little-man.ts';
import {leftIn, roundOrder, worthALook} from '../look/home-round.ts';
import type {RoundRoom} from '../look/home-round.ts';
import {cardSpot, entityOfThing, tallestCard} from '../look/thing-card.ts';
import type {Box} from '../look/thing-card.ts';
import {roomMap} from './room-map.ts';
import type {MapTemperature} from '../core/room-map.ts';
import {roomAt} from './ai-pins.ts';
import {powerReading} from './solar-output.ts';
import type {SolarUse} from '../core/solar-kinds.ts';
import type {EventItem, EventState} from '../look/home-events.ts';
import type {
  HaEnergyPrefs,
  HaEntityItem,
  HaSensor,
  HassEntityState,
  HomeView,
  LightForm,
  OverviewRoom,
  ClimateCardView,
  HaDevice,
  HaLayer,
  PanelCard,
  Plan,
  PlanLight,
  Point,
  Outline,
  PressView,
  Room,
  RoomAc,
  RoomClimate,
  RoomContact,
  RoomCover,
  RoomKind,
  RoomSwitch,
  SceneSetting,
  Vector,
} from '../core/types.ts';
import type {Chip, ClimateTile, LightTile, RoomReadings} from '../look/overview.ts';
import type {SceneChoice, SceneDevice, SceneStep} from '../look/scenes.ts';
import type {SecurityCamera, SecurityDevices, SecurityRoom} from '../look/security.ts';
import type {VacuumAction, VacuumDevice} from '../look/vacuum.ts';
import type {BuiltinCard, FavCard} from '../look/layout.ts';
import type {EnergyStats, HealthEntity, SectionData, SectionId, StatsSources} from '../look/stats.ts';
import type {Charts} from '../look/stats-view.ts';
import {find} from './ui.ts';
import type {LookEditor, LookPanel} from './editor-types.ts';

// ---------- what Preview makes of the card's rules (look/*.ts) ----------

/** A lamp of a room as the card shows it: its kind for the power button, and its state from HA (or the plan). */
interface LookLamp {
  id: string;
  name: string;
  kind: string;
  form: LightForm;
  /** The form's option (a strip under a cabinet or along the floor, a floor or a table lamp): picks its icon. */
  opt: string | undefined;
  on: boolean;
  status: string;
  /** A lamp with a dimmer: its brightness 1–100 % (off: the one it comes back to); null: only on or off. */
  dim: number | null;
  /** A command sent to the lamp and not yet seen done (device-wait.ts); null: none. */
  wait: DeviceAwaited | null;
}

/** An air conditioner or a heater of a room as the card shows it; a: what devices.ts says of it. */
interface LookClimate {
  id: string;
  name: string;
  label: string;
  heater: boolean;
  /** Drawn as a thermostat on the wall. */
  thermostat: boolean;
  view: ClimateTile;
  canPower: boolean;
  mode: string | undefined;
  a: RoomAc;
}

/** A room of the card: the overview room with its short name, its sensors, lamps, lights tile, climate devices and covers. */
type LookRoom = Omit<OverviewRoom, 'climate' | 'lamps'> & {
  short: string;
  sens: RoomClimate;
  lamps: LookLamp[];
  light: LightTile | null;
  climate: LookClimate[];
  covers: RoomCover[];
};

/** What the card shows: its rooms, and their climate numbers by room id. */
interface LookModel {
  rooms: LookRoom[];
  climate: Record<string, RoomReadings>;
}

/** A scene's draft in “Customize”: per device key, its action ('keep': no change). */
type SceneDraft = Record<string, SceneChoice>;

/** The scenes' own settings (plan.scenes), read by a scene's id. */
type SceneSettings = Partial<Record<string, Record<string, SceneSetting>>>;

/** “Customize panel” open: the draft cards, what is empty now, the search in the shade, the room (null: the overview), its built-ins. */
interface LayoutDraft {
  /** “Room order as on the plan” was chosen: the rooms' own order is dropped on “Done”. */
  resetRoomOrder: boolean;
  cards: PanelCard[];
  empty: Set<string>;
  q: string;
  room: string | null;
  builtin: BuiltinCard[];
  /** The view chosen for a climate device, by its entity id. */
  views: Record<string, ClimateCardView>;
}

/** Where a dragged card or tile would land: the shade (remove), a “Favorites” card at index, or among the cards at index. */
type DropTarget =
  {zone: 'tray'} | {zone: 'fav'; id: string | undefined; index: number} | {zone: 'cards'; index: number};

/** A card or a tile being dragged in “Customize panel”. */
interface DragState {
  el: HTMLElement;
  kind: string;
  id: string;
  from: string | null;
  pid: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  touch: boolean;
  started: boolean;
  timer?: ReturnType<typeof setTimeout>;
  raf?: number;
  ghost?: HTMLElement;
  dx?: number;
  dy?: number;
  shell?: DOMRect;
  target?: DropTarget | null;
}

/** An entity a “Favorites” tile shows: from HA's list, or only its id (then its name is the id and it has no area). */
type FavItem = Omit<HaEntityItem, 'area'> & {area?: string | null};

/** “Statistics”: data by “section:period:sources”, what loads, what is open, the charts, the markup shown, the room pins. */
interface StatsState {
  data: Map<string, {at: number; data: SectionData | null}>;
  loading: Set<string>;
  section: SectionId;
  period: string;
  room: string | null;
  charts: Charts;
  shown: SectionData | null;
  html: string;
  tile: string;
  pinHtml: string;
  prefs: HaEnergyPrefs | null | undefined;
  prefsAt: number;
  src: StatsSources | null;
  raf: number;
  pins: Map<string, {poly: Outline; at: Point}>;
}

// the characters escape replaces, and with what
const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => HTML_ESCAPES[c]);
// card icons: rooms by kind (core/overview.ts: roomKind), lamps by shape, other sensors by class
const ROOM_IC: Record<RoomKind, string> = {
  bed: 'bed',
  kids: 'sofa',
  kitchen: 'kitchen',
  bath: 'bath',
  living: 'sofa',
  hall: 'door',
  balcony: 'window',
  office: 'device',
  dining: 'kitchen',
  dressing: 'layers',
  storage: 'home',
  utility: 'droplet',
  boiler: 'flame',
  garage: 'home',
  room: 'home',
};
// A room tile's round buttons (look/card.css .ltile-lamp) and the gap between them, CSS pixels.
const TILE_BUTTON_PX = 28;
const TILE_GAP_PX = 5;
// How long a scene that had nothing to do says so under its buttons: two short sentences to read, longer than "Completed".
const SCENE_NOTHING_TO_DO_MS = 12000;
// A lamp's icon on its room tile: by its form, and for a strip and a standing lamp by where it is.
function lampIcon(form: LightForm, opt: string | undefined): string {
  if (form === 'strip')
    return opt === 'under' ? 'strip-under' : opt === 'floor' || opt === 'plinth' ? 'strip-floor' : 'strip';
  if (form === 'lamp') return opt === 'table' ? 'lamp-table' : 'lamp-floor';
  if (form === 'line') return 'cove';
  if (form === 'pendant') return 'lamp-pendant';
  if (form === 'spots') return 'lamp-spots';
  if (form === 'wall') return 'lamp-wall';
  return 'lamp-ceiling';
}
const KIND: Partial<Record<LightForm, string>> = {
  ceiling: 'ceiling',
  pendant: 'ceiling',
  spots: 'ceiling',
  line: 'ceiling',
}; // the room's main light — for the power button
const READ_IC: Record<string, string> = {
  temperature: 'thermometer',
  humidity: 'droplet',
  carbon_dioxide: 'eye',
  pm25: 'wind',
  power: 'bolt',
  energy: 'bolt',
  illuminance: 'sun',
  battery: 'device',
}; // power, energy: a bolt — the ⏻ “power” icon read as a switch
// Readings a person does not look at in a room (a valve's current, a plug's voltage and power): folded in “More in the room”.
// Home Assistant marks only some of them diagnostic; many devices give them without a category.
const TECHNICAL_CLASSES = new Set([
  'current',
  'voltage',
  'power',
  'power_factor',
  'apparent_power',
  'reactive_power',
  'frequency',
  'energy',
  'signal_strength',
]);
// The Minimalist dark theme (minimalist-desktop, dark) — how the card looks at home (3d_floor/web/index.html)
const DARK: Record<string, string> = {
  '--primary-background-color': '#121212',
  '--secondary-background-color': '#121212',
  '--card-background-color': '#1d1d1d',
  '--primary-text-color': '#dddddd',
  '--secondary-text-color': '#9b9b9b',
  '--divider-color': 'rgba(221,221,221,.12)',
  '--primary-color': '#89b3f8',
  '--color-red': '241,139,130',
  '--color-green': '128,201,148',
  '--color-yellow': '252,214,99',
  '--color-blue': '137,179,248',
  '--color-purple': '102,31,255',
  '--color-grey': '187,187,187',
  '--color-pink': '233,30,99',
  '--color-theme': '221,221,221',
  '--border-radius': '20px',
};
// over our 3D: the shell and the model area are transparent; only the panel, the room strip, the view buttons and the camera window are clickable
// (it is outside the panel: without pointer-events the close button and backdrop did not respond — clicks went into the 3D). The panel has a 17px bottom inset:
// the scenes' “Save / Cancel” sit right at the edge, with no line below them
const OWN = `:host{position:absolute;inset:0;z-index:5;display:block;pointer-events:none}
.shell{background:transparent!important}.map-card{background:transparent!important;border-color:transparent!important}.canvas-wrap,.room-strip{pointer-events:none}
.sidebar,.room-strip>*,.view-controls{pointer-events:auto}
@container twin (aspect-ratio<=1/1) or (width<540px){
.shell.island-view .main:not(.model-expanded){--island-map:clamp(265px,min(105cqw,52cqh),620px);background:linear-gradient(transparent calc(var(--island-map) - 18px),var(--paper) calc(var(--island-map) + 26px))}
.shell.island-view .main:not(.model-expanded) .map-card{height:var(--island-map)}
}
.notifications{pointer-events:none}.notification-card,.note-gear,.note-settings{pointer-events:auto}.notification.leaving .notification-card{pointer-events:none}
.notifications.raised{pointer-events:auto;touch-action:pan-y}
@container twin (width<600px) or (height<500px){.notifications,.note-gear,.note-settings{display:none}}
.scene-editor-actions{bottom:-17px}
.scene-editor-actions .all-off{color:var(--ink);background:var(--fill-hi);font-size:12px;font-weight:500;transition:background .15s}
.scene-editor-actions .all-off:hover{background:color-mix(in srgb,var(--ink) 19%,var(--card))}
.scene-editor-actions .all-off.primary{color:#fff;background:var(--primary)}
.scene-editor-actions .all-off.primary:hover{background:color-mix(in srgb,var(--primary) 86%,#000)}
.camera-dialog{pointer-events:auto}
.vacuum-cards{display:grid;gap:8px}.vacuum-card.cleaning .tile-chip{background:color-mix(in srgb,var(--green) 22%,transparent);color:var(--green)}
:host{--rc0:#2a78d6;--rc1:#eb6834;--rc2:#1baf7a;--rc3:#eda100;--rc4:#e87ba4;--rc5:#008300;--rc6:#7c5cd6;--rc7:#1192b5;--rc8:#9a6a3a;--rc9:#5d6b7e}
:host(.on-dark){--rc0:#3987e5;--rc1:#d95926;--rc2:#199e70;--rc3:#c98500;--rc4:#d55181;--rc5:#008300;--rc6:#8f73e6;--rc7:#2aa3c4;--rc8:#b07c48;--rc9:#7d8ba0}
[data-section="energy"]{--section:color-mix(in srgb,rgb(var(--color-green,62,118,88)) 55%,rgb(var(--color-blue,36,99,204)))}
.stats-tile{--tile-accent:var(--section)}
.card-off{display:none!important}
.overview-h{display:flex;align-items:center;gap:6px;min-width:0}.overview-h h2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.floor-row{display:flex;gap:6px;align-items:stretch;margin:12px 0 2px}.floor-row[hidden]{display:none!important}
.view-wait{position:absolute;inset:0 var(--panel-w,0px) 0 0;z-index:8;display:grid;place-items:center;pointer-events:auto;cursor:progress;background:rgba(10,16,27,.22)}.view-wait[hidden]{display:none}
.view-wait>span{display:flex;align-items:center;gap:12px;max-width:90%;padding:14px 18px;border-radius:16px;color:var(--ink);background:var(--card);box-shadow:0 8px 28px rgba(0,0,0,.25)}.view-wait b{font-size:14px;font-weight:600;overflow-wrap:anywhere}.view-wait .loader{flex:none;width:26px;height:26px;border-width:3px;border-color:color-mix(in srgb,var(--ink) 16%,transparent);border-top-color:var(--ink);will-change:transform}
.floor-float{position:absolute;z-index:6;margin:0;right:calc(var(--panel-w,0px) + 14px);top:max(86px,calc(50% - 110px));flex-direction:column;align-items:stretch;padding:5px;gap:5px;border-radius:16px;border:1px solid var(--line);background:color-mix(in srgb,var(--card) 82%,transparent);backdrop-filter:blur(18px) saturate(1.2);-webkit-backdrop-filter:blur(18px) saturate(1.2);box-shadow:0 8px 28px rgba(0,0,0,.3);pointer-events:auto}
.floor-float .floor-switch{flex-direction:column;gap:3px;background:transparent;padding:0;overflow:visible}
.floor-float .floor-tab{display:flex;align-items:center;gap:7px;text-align:left;padding:9px 13px;border-radius:11px;font-size:13.5px}
.floor-float .floor-tab.on{background:var(--ink);color:var(--card);box-shadow:0 2px 8px rgba(0,0,0,.3)}
.floor-float .whole-layout{justify-content:center;gap:4px;padding:5px 0 0;border-top:1px solid var(--line);border-radius:0;background:transparent}
.floor-float .layout-tab{display:flex;align-items:center;justify-content:center;height:32px;width:auto;flex:1;gap:7px;padding:0 12px;font-size:13px;font-weight:500}.floor-float .layout-tab.on{background:var(--ink);color:var(--card);box-shadow:0 2px 8px rgba(0,0,0,.3)}
.layout-tab span{display:none}.floor-float .layout-tab span{display:inline}
.floor-tab .floor-glyph{display:none;flex:none}.floor-float .floor-tab .floor-glyph{display:block;opacity:.9}.floor-tab span{flex:1}.floor-float .floor-lit{margin-left:2px}.floor-row:not(.floor-float) .floor-tab{position:relative}.floor-row:not(.floor-float) .floor-lit{position:absolute;top:4px;right:4px;width:5px;height:5px;box-shadow:none}
@container twin (height<600px) or (aspect-ratio<=1/1) or (width<540px){.floor-float{display:none!important}}
@container twin (height>=600px) and (aspect-ratio>1/1) and (width>=540px){.sidebar .overview-heading .floor-row{display:none!important}}
.floor-switch{flex:1;min-width:0;display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--fill);overflow-x:auto;scrollbar-width:none}.floor-switch::-webkit-scrollbar{display:none}
.whole-layout{flex:none;display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--fill)}
.layout-tab{all:unset;display:grid;place-items:center;width:28px;border-radius:8px;color:var(--muted);cursor:pointer;transition:background .15s,color .15s}
.layout-tab svg{width:17px;height:17px}.layout-tab:hover{color:var(--ink)}
.layout-tab.on{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.25)}
.layout-tab:focus-visible{outline:2px solid var(--accent,#7c5cd6);outline-offset:1px}
.floor-tab{all:unset;flex:1 0 auto;text-align:center;padding:6px 9px;border-radius:8px;font-size:13px;font-weight:500;color:var(--muted);cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
.floor-tab:hover{color:var(--ink)}.floor-tab.on{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.25);cursor:default}
.floor-tab:focus-visible{outline:2px solid var(--accent,#7c5cd6);outline-offset:1px}
.layout-open{width:30px;height:30px;margin:-4px 0;display:grid;place-items:center;flex-shrink:0;border-radius:9px;background:transparent;color:var(--muted);transition:background .15s,color .15s}
.layout-open:hover{background:var(--fill);color:var(--ink)}.layout-open svg{width:17px;height:17px}
.layout-editor{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;flex-shrink:0}.layout-editor[hidden]{display:none}
@container twin (aspect-ratio<=1/1) or (width<540px){
.panel-navigation.customizing .panel-path{justify-self:center;max-width:100%;padding:8px 14px;background:var(--card);border-radius:18px;font-size:15px}
}
.room-strip[inert] .room-chip{cursor:default}
.room-order-said{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.layout-hint{font-size:11px;color:var(--muted);line-height:1.5;margin:0 2px 12px}
.edit-cards{display:flex;flex-direction:column;gap:6px;min-height:56px}
.edit-card{display:flex;align-items:center;gap:8px;padding:7px 4px 7px 2px;border:1px solid var(--line);border-radius:12px;background:var(--card);cursor:grab;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.edit-card.fav{flex-direction:column;align-items:stretch;gap:6px}.edit-card-head{display:flex;align-items:center;gap:8px}
.layout-grip{width:24px;height:34px;display:grid;place-items:center;background:transparent;color:var(--muted);cursor:grab;border-radius:6px;flex-shrink:0}.layout-grip svg{width:15px;height:15px}
.layout-text{flex:1;min-width:0}.layout-text strong{display:block;font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.layout-text small{display:block;margin-top:2px;font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tray-card .layout-text small{white-space:normal;line-height:1.35}
.edit-x{width:26px;height:26px;display:grid;place-items:center;border-radius:8px;background:transparent;color:var(--muted);flex-shrink:0}.edit-x:hover{background:var(--fill-hi);color:var(--ink)}.edit-x svg{width:14px;height:14px}
.edit-title{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:12px;font-weight:500;color:var(--ink);padding:5px 6px;border-radius:7px;cursor:text}.edit-title:hover,.edit-title:focus{background:var(--fill);outline:none}
.edit-tiles,.tray-tiles{display:flex;flex-wrap:wrap;gap:6px}.edit-card .edit-tiles{min-height:38px;margin:0 2px 0 32px;padding:4px;border-radius:10px;border:1px dashed transparent;transition:background .15s,border-color .15s}
.edit-card:has(>.edit-views){flex-wrap:wrap}.edit-views{flex:0 0 100%;box-sizing:border-box;padding:0 6px 2px 34px}
.edit-view{display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid var(--line);padding:5px 0;font-size:12px}.edit-view>span{min-width:0;overflow-wrap:anywhere}
.edit-view-options{display:flex;flex-shrink:0;gap:2px;padding:2px;border-radius:9px;background:var(--fill)}.edit-view-options button{display:grid;place-items:center;width:40px;height:30px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--muted)}.edit-view-options button[aria-pressed='true']{background:var(--primary);color:#fff}.edit-view-options svg{width:18px;height:18px}
.edit-tiles.drop-on{background:color-mix(in srgb,var(--green) 12%,transparent);border-color:color-mix(in srgb,var(--green) 55%,transparent)}
.edit-tiles-empty{font-size:11px;color:var(--muted);padding:6px 4px}.edit-empty{font-size:12px;color:var(--muted);text-align:center;padding:18px 8px;border:1px dashed var(--line);border-radius:12px;margin:0}
.edit-tile{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-height:30px;padding:3px 3px 3px 8px;border-radius:10px;background:var(--card);border:1px solid var(--line);font-size:12px;color:var(--ink);cursor:grab;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.edit-tile[hidden]{display:none}.edit-tile>svg{width:15px;height:15px;color:var(--muted)}.edit-tile>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.edit-tile .edit-x{width:22px;height:22px}
.layout-tray .edit-tile{background:var(--card)}.edit-card .edit-tile{background:var(--fill)}
/* The window of a gear (press-views.ts). The home in its middle is the 3D itself, moved into its slot (view-loan.ts); what is said
   over the home stands above it. Over a step of the editor (.alone) the panel shows nothing else. */
:host(.pressing){z-index:45}:host(.alone) .shell>:not(.press-shade,.press-window){display:none}
.press-shade{position:absolute;inset:0;z-index:20;padding:0;border-radius:0;background:#0009;pointer-events:auto;cursor:default}
.press-window{position:absolute;inset:0;z-index:21;margin:auto;width:min(1080px,calc(100% - 48px));height:min(720px,calc(100% - 48px));display:grid;grid-template:auto minmax(0,1fr) auto/212px minmax(0,1fr);border-radius:20px;overflow:hidden;color:var(--ink);background:var(--card);pointer-events:auto;box-shadow:0 0 0 1px var(--line),0 24px 80px #0008}
.press-shade[hidden],.press-window[hidden]{display:none}
.press-window header{grid-column:1/-1;display:flex;align-items:center;gap:10px;min-width:0;padding:10px 12px;border-bottom:1px solid var(--line)}.press-window header strong{flex:0 1 auto;min-width:0;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.press-window header .edit-x{width:34px;height:34px;margin-left:auto}.press-window header .edit-x svg{width:16px;height:16px}
.press-tabs{display:flex;gap:2px;min-width:0;margin-left:10px;overflow-x:auto;scrollbar-width:none}.press-tabs button{display:flex;align-items:center;gap:7px;flex-shrink:0;min-height:34px;padding:4px 12px;border-radius:10px;background:transparent;color:var(--muted);font-size:12px;font-weight:500}.press-tabs button:hover{color:var(--ink)}.press-tabs button[aria-selected='true']{background:var(--fill-hi);color:var(--ink)}.press-tabs svg{width:15px;height:15px}
.press-things{grid-row:2/4;display:flex;flex-direction:column;gap:2px;padding:8px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;border-right:1px solid var(--line)}
.press-things button{display:flex;align-items:center;gap:9px;flex-shrink:0;min-height:36px;padding:6px 10px;border-radius:10px;background:transparent;color:var(--ink);font-size:12px;line-height:1.25;text-align:left}.press-things button:hover{background:var(--fill)}.press-things button[aria-pressed='true']{background:color-mix(in srgb,var(--green) 22%,transparent)}.press-things button span{flex:1;min-width:0;overflow-wrap:anywhere}.press-things button svg{width:16px;height:16px;flex-shrink:0;color:var(--muted)}
.press-dot{width:7px;height:7px;flex-shrink:0;border-radius:50%;background:var(--green)}.press-group{margin:10px 10px 4px;font-size:11px;color:var(--muted)}.press-group:first-child{margin-top:4px}
.press-home{position:relative;display:flex;flex-direction:column;align-items:center;padding:12px;pointer-events:none}.press-home>slot{pointer-events:auto}.press-home>:not(slot){z-index:1}.press-hint{max-width:100%;margin:0;padding:7px 13px;border-radius:12px;background:color-mix(in srgb,var(--card) 90%,transparent);font-size:12px;line-height:1.4;text-align:center}
.press-lead{margin:auto;max-width:min(100%,340px);overflow:auto;overscroll-behavior:contain;padding:18px 20px;border-radius:16px;pointer-events:auto;background:var(--card);box-shadow:0 14px 44px #0006;font-size:13px;line-height:1.5;text-align:center;color:var(--muted)}.press-lead b{display:block;margin-bottom:4px;font-size:14px;color:var(--ink)}.press-lead p{margin:0}.press-lead .press-promise{margin-top:6px;color:var(--ink)}.press-lead .press-buttons{justify-content:center;margin-top:14px}
.press-lead .press-free{flex-direction:column;gap:4px;margin:10px 0}.press-lead .press-free .all-off{justify-content:flex-start;text-align:left;white-space:normal;overflow-wrap:anywhere}.press-free svg{flex-shrink:0}
.press-window footer{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 14px;padding:10px 12px;border-top:1px solid var(--line)}.press-window footer[inert]>*{opacity:.5}.press-window footer[inert] .all-off:disabled{opacity:1}
.press-way{display:flex;gap:8px}.press-way[data-none]{visibility:hidden}.press-menu{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:10px;color:var(--muted)}.press-menu select{min-width:118px;min-height:32px;padding:4px 24px 4px 9px;border:1px solid var(--line);border-radius:9px;appearance:none;-webkit-appearance:none;background:var(--fill) url("data:image/svg+xml,%3Csvg xmlns='http:%2F%2Fwww.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%23888' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2.5 4.5 3.5 3.5 3.5-3.5'/%3E%3C/svg%3E") no-repeat right 8px center/11px;color:var(--ink);font:inherit;font-size:12px;text-overflow:ellipsis}
.press-buttons{display:flex;gap:8px}.press-window footer .press-buttons{margin-left:auto}.press-buttons .all-off{white-space:nowrap;min-height:40px;margin:0;padding:6px 18px;border-radius:12px;color:var(--ink);background:var(--fill-hi);font-size:13px;font-weight:500}.press-buttons .all-off.primary{color:#fff;background:var(--primary)}.press-buttons .all-off.primary:hover{background:color-mix(in srgb,var(--primary) 86%,#000)}.press-buttons .all-off.plain{background:transparent;color:var(--muted)}.press-buttons .all-off.plain:hover{background:var(--fill);color:var(--ink)}.press-buttons .all-off:disabled{opacity:.5}
.press-window :is(button,select):focus-visible{outline:2px solid var(--green);outline-offset:-2px}.edit-x.set{color:var(--green)}
@container twin (height<650px){.press-home:has(.press-lead)+footer{display:none}}
@container twin (height<560px){
.press-window{width:100%;height:100%;border-radius:0;grid-template-columns:168px minmax(0,1fr)}.press-window header{padding:5px 10px}
.press-window footer{flex-wrap:nowrap;align-items:center;gap:8px;padding:6px 8px}.press-window .press-menu>span{position:absolute;clip-path:inset(50%)}.press-window .press-menu select{min-width:0;max-width:112px}.press-window .press-buttons .all-off{padding:6px 12px}
}
@container twin (width<760px){
.press-window{width:100%;height:100%;border-radius:0;grid-template:auto auto minmax(0,1fr) auto/minmax(0,1fr)}
.press-window header{flex-wrap:wrap;padding:8px 10px}.press-tabs{order:1;flex:1 0 100%;margin-left:0}
.press-things{grid-row:2;flex-direction:row;align-items:center;gap:6px;padding:8px 10px;scroll-padding-inline:10px;overflow:auto hidden;border-right:0;border-bottom:1px solid var(--line);scrollbar-width:none}.press-things button{min-height:38px;max-width:200px;background:var(--fill)}.press-group{flex-shrink:0;margin:0 0 0 6px}.press-group:first-child{margin:0}
.press-window footer{flex-flow:column;align-items:stretch;gap:9px}.press-way[data-none]{display:none}.press-menu{flex:1}.press-menu select{width:100%;min-width:0;min-height:38px}.press-window footer .press-buttons{margin-left:0}.press-window footer .all-off{flex:1;min-height:44px;padding:6px 10px}.press-window footer .plain svg{display:none}
}
.layout-tray{position:absolute;inset:var(--tray-top,8px) 8px 8px;z-index:7;pointer-events:auto;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:16px 14px 18px;border-radius:18px;
  background:color-mix(in srgb,var(--paper) 80%,transparent);backdrop-filter:blur(26px) saturate(1.25);-webkit-backdrop-filter:blur(26px) saturate(1.25);
  border:1px solid color-mix(in srgb,var(--ink) 12%,transparent);box-shadow:0 14px 40px #00000040;animation:tray-in .28s cubic-bezier(.2,.8,.2,1);transition:outline-color .15s}
.layout-tray[hidden]{display:none}.layout-tray.drop-remove{outline:2px dashed rgb(var(--color-red,196,52,40));outline-offset:-7px}
@container twin (aspect-ratio>1/1) and (width>=540px){.layout-tray{inset:var(--tray-top,14px) auto 14px auto;right:calc(var(--panel-w) + 14px);width:min(340px,calc(100% - var(--panel-w) - 28px))}}
@keyframes tray-in{from{opacity:0;transform:translateX(18px)}}
@media (prefers-reduced-motion:reduce){.layout-tray,.view-wait .loader{animation:none}}
.tray-head strong{display:block;font-size:15px;font-weight:600;letter-spacing:-.2px}.tray-head small{display:block;margin-top:3px;font-size:11px;color:var(--muted)}
.layout-tray .section-label{margin:18px 2px 8px}.tray-cards{display:flex;flex-direction:column;gap:6px}
.tray-card{display:flex;align-items:center;gap:10px;padding:7px 4px 7px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line);cursor:grab;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.tray-group[hidden]{display:none}.tray-group-name{font-size:11px;color:var(--muted);margin:12px 2px 6px}
.layout-tray .fav-search{display:block;width:100%;margin:0 0 4px;padding:9px 10px;border:1px solid var(--line);border-radius:9px;background:var(--card);font:inherit;font-size:12px;color:var(--ink)}
.dragging{opacity:.35}.drag-ghost{position:absolute;z-index:50;pointer-events:none;margin:0;box-shadow:0 16px 36px #00000052;transform:rotate(1.2deg) scale(1.02);opacity:.96}
.drop-slot{display:block;flex-shrink:0;border-radius:2px;background:var(--green)}.drop-slot.slot-card{height:3px;margin:-1.5px 6px}.drop-slot.slot-tile{width:3px;height:28px;align-self:center}
.room-part>:first-child{margin-top:0}.room-part>:last-child{margin-bottom:0}.room-part+.room-part{margin-top:24px}
.fav-panel .tile,.room-fav .tile{--tile-accent:var(--green)}.fav-panel .tile.light,.room-fav .tile.light{--tile-accent:rgb(var(--color-yellow,168,98,0))}
.fav-panel .tile.unavailable,.room-fav .tile.unavailable{opacity:.55}`; // there may be several robots — each gets its own row
// statistics room colors — the 3d_floor card palette (--room-*, checked for color blindness) in plan room order, plus four
// The whole home under the floor switch: its floors side by side (plan-scene.ts WholeHomeLayout `apart`), two slabs beside
// each other. The whole home stacked looked the same as its top floor from above (the owner, 2026-12-12: "two identical
// buttons"), so the switch offers the floors and this alone.
const SIDE_BY_SIDE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="7" width="8" height="10" rx="1.5"/><rect x="13.5" y="7" width="8" height="10" rx="1.5"/></svg>';

const OVERVIEW = [
  '.overview-heading',
  '.now-panel',
  '.scenes-panel',
  '.rooms-overview',
  '.home-controls',
  '.watch-panel',
  '.stats-panel',
];
// Navigation — as in 3d_floor/navigation.js: a room replaces its neighbour, “Back” returns to the overview with the previous camera shot.
/** Where the panel is: the overview, a room's screen, a device's (a robot vacuum), or the statistics. */
type NavLevel = 'overview' | 'room' | 'device' | 'stats';

/** A screen of the panel: its level, and the room or the device it shows. */
interface NavView {
  level: NavLevel;
  room?: string;
  kind?: string;
  id?: string;
}

/** A step back: the screen, and the camera shot it had. */
interface NavStep {
  view: NavView;
  island?: boolean;
  camera: HomeView | undefined;
}

class Navigation {
  // set by the constructor; only declared here, so the class gets no fields of its own
  declare current: NavView;
  declare history: NavStep[];
  constructor() {
    this.current = {level: 'overview'};
    this.history = [];
  }
  room(id: string, camera: HomeView | undefined, island: boolean): void {
    if (this.current.level === 'overview') this.history = [{view: this.current, camera, island}];
    else this.history = this.history.slice(0, 1);
    this.current = {level: 'room', room: id};
  }
  // a device screen (robot vacuum) — same as a room: “Back” returns to the overview with the previous shot
  device(kind: string, id: string, camera: HomeView | undefined): void {
    if (this.current.level === 'overview') this.history = [{view: this.current, camera}];
    else this.history = this.history.slice(0, 1);
    this.current = {level: 'device', kind, id};
  }
  stats(camera: HomeView | undefined): void {
    if (this.current.level === 'overview') this.history = [{view: this.current, camera}];
    else this.history = this.history.slice(0, 1);
    this.current = {level: 'stats'};
  }
  back(): NavStep | undefined {
    const e = this.history.pop();
    this.current = e?.view || {level: 'overview'};
    return e;
  }
  home(): void {
    this.current = {level: 'overview'};
    this.history = [];
  }
}

/** What the page showed when the window of a gear was opened, to be shown again once it is closed. */
interface PressFrom {
  /** null: the whole home, or the home from outside. */
  floor: string | null;
  show: () => void;
  /** The home view it had, as text; that of the floor shown. */
  homeView: string;
  /** The camera where it was, at once. */
  putViewBack: () => void;
  /** The 3D in the window, its picture on the page. */
  home: ViewLoan;
  /** The window was closed: the page is on its way back to what it was. */
  isLeaving: boolean;
  /** The page is as it was before the window. */
  closed: () => void;
}

export function createLook(ed: LookEditor, host0: HTMLElement): LookPanel {
  const host = document.createElement('div');
  host.id = 'look';
  host.className = 'embedded dashboard-cards';
  host.hidden = true;
  host0.append(host);
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = `<style>${CARD_CSS}\n${OWN}</style>
    <div class="shell night" data-level="overview" style="${NOTE_EASE_STYLE}"><main class="main"><div class="workspace">
      <section class="map-card" aria-label="${escape(t('Interactive 3D model of the home'))}"><div class="canvas-wrap"><div class="pins"></div><div class="lamp-tip" aria-hidden="true" hidden></div><div class="reading-tip" aria-hidden="true" hidden><b></b><small></small></div><div class="man-dragged" aria-hidden="true" hidden>${icon('man')}</div>${NOTES_MARKUP()}</div>
        <div class="view-controls"></div><div class="inside-bar" hidden><p class="inside-hint" hidden></p><button class="inside-btn" data-action="inside"></button></div><div class="view-wait" role="status" hidden><span><i class="loader"></i><b></b></span></div><div class="floor-row floor-float" hidden></div><div class="round-bar" role="group" aria-label="${escape(t('A round of the home'))}" hidden></div><section class="home-map" hidden><div class="map-plan" role="img" aria-label="${escape(t('Plan of the floor'))}" title="${escape(t('Tap the plan to walk there'))}"><div class="map-floor"></div><i class="map-mark" hidden></i><div class="map-man">${MAP_MAN}</div></div><button class="map-fold" data-action="map-fold"></button></section><div class="thing-card" role="group" hidden></div><section class="pic-settings" aria-label="${escape(t('3D picture'))}" hidden></section><nav class="room-strip" aria-label="${escape(t('Rooms|spaces'))}"></nav><p class="room-order-said" role="status" aria-live="polite"></p>
        <div class="walk-stick" role="group" aria-label="${escape(t('Walking joystick'))}">
          <svg viewBox="0 0 100 100" aria-hidden="true"><path d="m45 14 5-5 5 5M86 45l5 5-5 5M55 86l-5 5-5-5M14 55l-5-5 5-5"/></svg>
          <i></i>
        </div>
        <aside class="layout-tray" aria-label="${escape(t('Add to panel'))}" hidden></aside></section>
      <div class="panel-glass" aria-hidden="true"></div>
      <aside class="sidebar" aria-label="${escape(t('Home controls'))}">
        <div class="panel-navigation" hidden><button class="nav-round" data-action="back" aria-label="${escape(t('Back'))}">${icon('arrow')}</button><span class="panel-path"></span>
          <button class="nav-round" data-nav-end data-action="home" aria-label="${escape(t('Home overview'))}">${icon('home')}</button></div>
        <section class="overview-heading"><div class="overview-title"><div class="overview-name"><div class="overview-h"><h2>${escape(t('Whole home'))}</h2>
              <button class="layout-open" data-action="layout-edit" title="${escape(t('Customize panel'))}" aria-label="${escape(t('Customize panel'))}">${icon('gear')}</button></div><p class="home-line" hidden></p></div>
            <div class="weather-now" hidden><span class="weather-icon"></span><span class="weather-text"><b class="weather-temp"></b><small class="weather-label"></small></span></div></div>
          <div class="floor-row" hidden></div>
          <div class="forecast" role="list" aria-label="${escape(t('Weather forecast'))}" hidden></div></section>
        <section class="now-panel" aria-label="${escape(t('Now'))}"><div class="section-head"><span>${escape(t('Now'))}</span>
          <button class="section-action round-start" data-action="round" title="${escape(t('Walk through the rooms where a light is on, or a window or a door is open'))}" hidden>${icon('man')}${escape(t('Walk round'))}</button>
          <button class="section-action" data-action="all-off" hidden>${icon('power')}${escape(t('Turn lights off'))}</button></div><div class="now-chips"></div></section>
        <section class="scenes-panel" aria-label="${escape(t('Scenes'))}"><div class="section-head"><span>${escape(t('Scenes'))}</span>
          <button class="section-action" data-action="scene-edit">${icon('sliders')}${escape(t('Customize'))}</button></div>
          <div class="scene-choices">${SCENES.map(s => `<button data-action="scene-run" data-id="${s.id}">${icon(s.icon)}<span>${escape(t(s.name))}</span></button>`).join('')}</div>
          <p class="scene-result" role="status" aria-live="polite"></p></section>
        <section class="rooms-overview" aria-label="${escape(t('Rooms'))}"><div class="section-head"><span>${escape(t('Rooms'))}</span></div><div class="room-list"></div></section>
        <section class="home-controls" aria-label="${escape(t('Lights & climate'))}"><div class="section-head"><span>${escape(t('Lights & climate'))}</span></div><div class="room-tiles"></div></section>
        <section class="watch-panel is-empty" aria-label="${escape(t('Security'))}"><div class="section-head"><span>${escape(t('Security'))}</span></div><div class="watch-grid"></div></section>
        <section class="vacuum-panel live compact is-empty" aria-label="${escape(t('Cleaning|section'))}"><div class="section-head"><span>${escape(t('Cleaning|section'))}</span></div><div class="vacuum-cards"></div></section>
        <section class="stats-panel is-empty" aria-label="${escape(t('Statistics'))}"><div class="section-head"><span>${escape(t('Statistics'))}</span></div><div class="stats-tile-host"></div></section>
        <section class="room-panel" aria-live="polite" hidden></section><section class="stats-view" aria-label="${escape(t('Statistics'))}" hidden></section><section class="scene-editor" hidden></section>
        <section class="layout-editor" aria-label="${escape(t('Panel layout'))}" hidden></section>
      </aside></div></main><button class="press-shade" data-action="press-outside" tabindex="-1" aria-hidden="true" hidden></button><section class="press-window" aria-label="${escape(t('View on a press'))}" hidden></section>${NOTE_SETTINGS_MARKUP()}</div>`;
  // our own markup inside the panel, typed as present like ui.ts $ (a missing one fails at its first use; a check still works)
  const $ = <ElementType extends Element = HTMLElement>(s: string): ElementType =>
    root.querySelector(s) as ElementType;
  const $$ = <ElementType extends Element = HTMLElement>(s: string): ElementType[] => [
    ...root.querySelectorAll<ElementType>(s),
  ];
  // the shadow root passes on its elements' events: each listener gets the event its type has on an element
  const onRoot = <Type extends keyof HTMLElementEventMap>(
    type: Type,
    listener: (e: HTMLElementEventMap[Type]) => void,
    options?: AddEventListenerOptions,
  ): void => root.addEventListener(type, listener as EventListener, options);
  // The 3D picture's popover (picture-panel.ts), from the view's buttons: the picture of this browser, as the editor's button sets it.
  let pictureOpen = false;
  let pictureFollowed = false;
  const pictureMore = {value: false};
  function showPicture(open: boolean): void {
    const control = ed.picture;
    if (!control) return;
    // a pick changes the picture: the open popover follows it (the control is the editor's or the card's, made after the panel)
    if (!pictureFollowed) {
      pictureFollowed = true;
      control.onChange(() => {
        if (pictureOpen) showPicture(true);
      });
    }
    pictureOpen = open;
    const panel = $('.pic-settings');
    panel.hidden = !open;
    if (open) panel.replaceChildren(pictureContent(control, pictureMore));
    $('.view-controls [data-action=picture]')?.setAttribute('aria-expanded', String(open));
  }
  // A tap on a room in the 3D opens it, as its chip does; in a room opened, a tap on one of its lamps switches it (look/model-tap.ts,
  // look/lamp-tap.ts, tapModel). A press on the model is seen before the popovers over it close on it (the 3D picture's just
  // below, the notifications' on the document): one that closes a popover is no tap.
  const taps = modelTaps(tapModel);
  const stick = $('.walk-stick');
  ed.view.inside.bindStick(stick, $('.walk-stick i'));
  stick.addEventListener('lostpointercapture', e => taps.cancel(e));
  const onModel = (e: PointerEvent): boolean => e.composedPath()[0] === ed.view.renderer?.domElement;
  addEventListener(
    'pointerdown',
    e => {
      if (!on) return;
      // While one thumb walks, the other looks around. Lifting either must not walk to a spot or switch a light.
      if (e.composedPath()[0] === stick) return taps.down(e, true);
      if (!onModel(e)) return;
      const closing = pictureOpen || notes.floating();
      taps.down(e, closing);
    },
    true,
  );
  addEventListener('pointerup', e => taps.up(e), true);
  addEventListener('pointercancel', e => taps.cancel(e), true);
  // the reading of a thing under the mouse or tapped, large over it
  const placeMarkers = sceneMarkers(ed, $('.canvas-wrap'), coveredRight);
  const statuses = statusPanel(ed, $('.canvas-wrap'));
  const layers = roomMap(ed, $('.canvas-wrap'), $('.sidebar'), render, coveredRight);
  const vehicles = vehiclePanel(
    ed,
    $('.canvas-wrap'),
    () => on && !editing && !lay && !dnd && !presses.isOpen() && !host.classList.contains('compact'),
  );
  const readings = readingTips(ed, {tip: () => $('.reading-tip'), isAsked: takesTips, coveredRight});
  // A mouse over a lamp of the room opened: the hand, and the lamp's name and state beside it (a finger sees it after its tap).
  addEventListener(
    'pointermove',
    e => {
      clearTimeout(thingHover);
      if (e.pointerType !== 'mouse' || e.buttons) return;
      if (insideShown && onModel(e)) {
        thingHover = setTimeout(() => hoverInside(e.clientX, e.clientY), HOVER_REST_MS);
        return;
      }
      const isOver = on && onModel(e);
      const over = isOver ? tappableLampAt(e.clientX, e.clientY) : null;
      hoverLamp(over, [e.clientX, e.clientY]);
      if (over) readings.clear();
      else readings.hover(isOver ? [e.clientX, e.clientY] : null);
    },
    true,
  );
  // the mouse left the window: nothing is under it
  addEventListener('pointerout', e => {
    if (e.relatedTarget) return;
    hoverLamp(null);
    readings.hover(null);
  });
  // a press anywhere else closes it, on the 3D too (outside this panel's shadow root)
  addEventListener(
    'pointerdown',
    e => {
      if (!pictureOpen) return;
      const inside = e
        .composedPath()
        .some(
          node =>
            node instanceof HTMLElement &&
            (node.classList.contains('pic-settings') || node.dataset.action === 'picture'),
        );
      if (!inside) showPicture(false);
    },
    true,
  );
  const nav = new Navigation();
  let on = false;
  let unsub: (() => void) | null = null;
  let chips: Chip[] = [];
  let flashT: ReturnType<typeof setTimeout> | 0 = 0;
  let wxT: ReturnType<typeof setInterval> | 0 = 0;
  // “Customize”: which scene is open, drafts per scene; a scene is running
  let editing: string | null = null;
  let drafts: Record<string, SceneDraft> = {};
  let busy = false;
  let resultT: ReturnType<typeof setTimeout> | 0 = 0;
  // “Customize panel”: draft {cards, empty — currently empty, q — search in the shade}; what is being dragged
  let lay: LayoutDraft | null = null;
  let dnd: DragState | null = null;
  // the remote's dial being dragged: its node and air conditioner, the pointer, the range, the setpoint HA has and the one under the pointer
  let dial: {
    node: SVGSVGElement;
    id: string;
    pid: number;
    range: DialRange;
    from: number;
    value: number;
  } | null = null;
  // a dimmable lamp's tile under the pointer: its node and lamp, the pointer and where it went down, whether it has moved into
  // a drag yet, the brightness under it, and the last one sent with when
  let dimming: {
    node: HTMLElement;
    id: string;
    pid: number;
    x: number;
    moved: boolean;
    level: number;
    sent: number;
    at: number;
  } | null = null;
  // a drag ends in a click on the tile, which is not a tap: clicks on it are ignored until then
  let dimClickUntil = 0;
  // A press on one of the panel's controls holds its redraws until it is over: a button redrawn under the pointer gets no click
  // (press-hold.ts). Capture: the hold knows of a press before the control's own handlers run.
  const press = pressHold(() => render());
  onRoot(
    'pointerdown',
    e => {
      const control = (e.target as Element).closest?.('button, [data-action], input, select');
      if (control) press.down(e.pointerId);
    },
    {capture: true},
  );
  onRoot('pointerup', e => press.up(e.pointerId, false), {capture: true});
  onRoot('pointercancel', e => press.up(e.pointerId, true), {capture: true});
  onRoot('click', () => press.click(), {capture: true});
  // The rooms are reordered where they are shown (room-reorder.ts): the strip's buttons and the “Rooms” card's rows, by those
  // who may change the plan.
  const mayReorderRooms = (): boolean => !lay && !editing && (ed.mayEditPlan?.() ?? true);
  const reorder = roomReorder(root, {
    lanes: [
      {
        list: () => root.querySelector<HTMLElement>('.room-strip'),
        item: '.room-chip[data-room]',
        axis: 'x',
        scroller: () => root.querySelector<HTMLElement>('.room-strip'),
      },
      {
        list: () => root.querySelector<HTMLElement>('.room-list'),
        item: '.room-row[data-room]',
        axis: 'y',
        // the panel's side on a wide screen, the page (Home Assistant's view) on a phone
        scroller: () => {
          const list = root.querySelector<HTMLElement>('.room-list');
          return list ? scrollingAncestor(list, 'y') : null;
        },
      },
    ],
    allowed: mayReorderRooms,
    commit: saveShownRoomOrder,
    announce: (room, place, count) => {
      const name = room.dataset.name || '';
      $('.room-order-said').textContent = t('{0}: place {1} of {2}', name, place, count);
    },
  });
  // A lamp's command until Home Assistant shows the lamp as asked: a slow one says “Turning on…”, a silent one “No response”.
  const waits = deviceWait(() => render());
  // Targets set by − and + or the dial, shown and counted from before Home Assistant answers (target-wait.ts)
  const targets = targetWait(() => render());
  /** A climate device's state, with the target just asked for in place of Home Assistant's. */
  const stateNow = (entity: string): HassEntityState | null =>
    targets.over(entity, ed.ha?.entity?.(entity) ?? null);
  function askTarget(entity: string, attribute: TargetAttribute, value: number, step: number): void {
    const send = (target: number): void => {
      const domain = entity.split('.')[0];
      if (domain === 'climate') sendClimate(entity, attribute, target);
      else call(domain, 'set_' + attribute, {entity_id: entity, [attribute]: target});
    };
    targets.ask(entity, {attribute, value, step, send});
  }
  // “Security”: devices; the valve asks {entity, action}; commands in flight
  let sec: SecurityDevices = {camera: null, water: [], leaks: []};
  // every camera, the overview's first (look/cameras.ts: a tap on the tile shows them all when there are several)
  let cams: SecurityCamera[] = [];
  let vac: VacuumDevice[] = [];
  let ask: {entity: string; action: string} | null = null;
  let askT: ReturnType<typeof setTimeout> | 0 = 0;
  let camT: ReturnType<typeof setInterval> | 0 = 0;
  const pend = new Set<string>();
  // “Statistics”: data by “section:period:sources” ({at, data}; data null — failed to load), what is open, charts for tooltips
  const st: StatsState = {
    data: new Map(),
    loading: new Set(),
    section: 'climate',
    period: 'month',
    room: null,
    charts: {},
    shown: null,
    html: '',
    tile: '',
    pinHtml: '',
    prefs: undefined,
    prefsAt: 0,
    src: null,
    raf: 0,
    pins: new Map(),
  };
  const cur = (): string | null => nav.current.room || null;

  // ---------- notifications (look-notes.ts): the devices whose changes the stack tells of ----------
  const notes = createNotes({
    root,
    ha: () => ed.ha,
    catalog: () => noteCatalog(model()),
    read: noteRead,
  });
  function noteCatalog(M: LookModel): EventItem[] {
    const items: EventItem[] = [];
    const planLamps = new Map(lightsNow().map(light => [light.id, light]));
    const seen = new Set<string>();
    // a lamp of several parts, or a device seen twice, is one item
    const push = (item: EventItem): void => {
      if (seen.has(item.key)) return;
      seen.add(item.key);
      items.push(item);
    };
    const roomName = (id: string | null | undefined): string | null =>
      M.rooms.find(r => r.id === id)?.name || null;
    for (const room of M.rooms) {
      for (const lamp of room.lamps) {
        const planLamp = planLamps.get(lamp.id);
        // a lamp HA answers for has its entity; one of the plan alone (the demo without HA) is read from the plan
        const entity = haLamp(planLamp) ? planLamp!.entity! : null;
        const key = entity || 'lamp:' + lamp.id;
        const icon = lampIcon(lamp.form, lamp.opt);
        push({key, entity, kind: 'light', name: lamp.name, room: room.name, icon});
      }
      for (const cover of room.covers) {
        const icon = cover.blind ? 'blind' : 'curtain';
        push({
          key: cover.entity,
          entity: cover.entity,
          kind: 'cover',
          name: cover.name,
          room: room.name,
          icon,
        });
      }
      for (const climate of room.climate) {
        const icon = climate.heater ? 'flame' : 'wind';
        push({
          key: climate.id,
          entity: climate.id,
          kind: 'climate',
          name: climate.name,
          room: room.name,
          icon,
        });
      }
      const co2 = room.sens.co2?.entity;
      if (co2) push({key: co2, entity: co2, kind: 'co2', name: room.name, room: room.name, icon: 'wind'});
    }
    const security = secOf(M);
    for (const valve of security.water) {
      if (!valve.entity || valve.status === 'unbound') continue;
      const room = roomName(valve.room);
      push({
        key: valve.entity,
        entity: valve.entity,
        kind: 'water',
        name: valve.name,
        room,
        icon: 'droplet',
        source: room || valve.name,
      });
    }
    for (const robot of vacOf(M)) {
      push({
        key: robot.entity,
        entity: robot.entity,
        kind: 'vacuum',
        name: robot.name,
        room: robot.roomName,
        icon: 'vacuum',
      });
    }
    const roomOfAreaName = (area: string | null): string | null => {
      const room = area ? roomOfArea(ed.plan, area) : null;
      return room ? roomName(room.id) : null;
    };
    for (const alert of alertCatalog(ed.ha?.entities?.() || [], roomOfAreaName, ed.areaName)) push(alert);
    const deviceIds = new Map<string, string>();
    for (const device of ed.ha?.devices?.() || []) {
      if (device.device) deviceIds.set(device.entity, device.device);
    }
    for (const link of linkCatalog(items, entity => deviceIds.get(entity) || null)) push(link);
    return items;
  }
  function noteRead(item: EventItem): EventState | null {
    if (item.entity) return ed.ha?.entity?.(item.entity) || null;
    const lampId = item.key.slice('lamp:'.length);
    const planLamp = lampById(lampId);
    if (!planLamp) return null;
    return {state: planLamp.on !== false ? 'on' : 'off'};
  }

  // ---------- data: our plan and the HA layer → what the 3d_floor rules expect ----------
  // The whole home at once (Editor.wholeHome): every floor's plan, the top one first; else the floor shown alone. A room of
  // the whole home is named by its floor too (`floor|room`: two floors may have a room of the same id), and opening it shows
  // its floor (selectRoom).
  // `home`: every floor whichever is shown, as the scenes want it (they are the whole home's, plan.scenes).
  const floorPlans = (home = false): {id: string | null; plan: Plan}[] =>
    (home ? hasStoreys(ed.plan) : ed.wholeHome?.())
      ? storeysOf(ed.plan).map(floor => ({id: floor.id, plan: withStoreyShown(ed.plan, floor.id)}))
      : [{id: null, plan: ed.plan}];
  function fixturesOf(plan: Plan): Plan {
    return plan.facadeLights?.length ? {...plan, furniture: [...plan.furniture, ...facadeItems(plan)]} : plan;
  }
  // every lamp of the rooms the panel shows: the whole home's, or the floor's
  const lightsNow = (): PlanLight[] => floorPlans().flatMap(floor => dashboardLights(fixturesOf(floor.plan)));
  // a lamp by its id: of the rooms the panel shows, else of another floor (a scene's)
  const lampById = (id: string): PlanLight | undefined =>
    lightsNow().find(lamp => lamp.id === id) ??
    floorPlans(true)
      .flatMap(floor => dashboardLights(fixturesOf(floor.plan)))
      .find(lamp => lamp.id === id);
  function model(home = false): LookModel {
    // Home Assistant's layer as it is, but for the targets just asked for
    const ha: HaLayer | null = ed.ha ? Object.create(ed.ha, {entity: {value: stateNow}}) : null;
    const planLamps = new Map<string, PlanLight>();
    const R = floorPlans(home).flatMap(floor => {
      const lights = dashboardLights(fixturesOf(floor.plan));
      for (const lamp of lights) planLamps.set(lamp.id, lamp);
      return overview({...floor.plan, lights}, ed.sensorCtx(), ed.areaName, ha).map(r =>
        floor.id ? {...r, id: `${floor.id}|${r.id}`} : r,
      );
    });
    const climate: Record<string, RoomReadings> = {};
    for (const r of R) {
      const c = r.climate;
      climate[r.id] = {
        temperature: c.t ? Math.round(c.t.v * 10) / 10 : null,
        humidity: c.h ? Math.round(c.h.v) : null,
        co2: c.co2 ? Math.round(c.co2.v) : null,
      };
    }
    const rooms = R.map((r): LookRoom => {
      const lamps = r.lamps.map((l): LookLamp => ({
        id: l.id,
        name: l.name,
        kind: KIND[l.form] || l.form,
        form: l.form,
        opt: planLamps.get(l.id)?.opt,
        ...lampState(l.id, planLamps.get(l.id)),
      }));
      const climate = r.dev.acs.map((a): LookClimate => {
        const heater = a.kind === 'heat';
        const furn = ed.plan.devices.find(record => record.entity === a.entity)?.furn;
        const thermostat =
          !!furn && ed.plan.furniture.some(item => item.id === furn && item.model === 'thermostat');
        const controls = thermostatState(stateNow(a.entity));
        const s = {...controls, range: controls.low != null};
        return {
          id: a.entity,
          name: a.title,
          label: heater || thermostat ? a.title : N('Air conditioner'),
          heater,
          thermostat,
          view: climateTile(s, {action: heater || thermostat, heater}),
          canPower: controls.canPower,
          mode: a.mode,
          a,
        };
      });
      return {
        ...r,
        short: r.name,
        sens: r.climate,
        lamps,
        light: lamps.length ? lightTile(lamps) : null,
        climate,
        covers: r.dev.covers,
      };
    }); // sens — room sensors, climate — air conditioners and the boiler (as in 3d_floor)
    return {rooms, climate};
  }
  const hist = (e: string | undefined): number[] => (e && ed.ha?.history ? ed.ha.history(e) : []);
  // a lamp in HA: has an entity — its state; none — the plan's L.on
  const haLamp = (L: PlanLight | undefined): HassEntityState | null =>
    (L?.entity && ed.ha?.entity?.(L.entity)) || null;
  // the last brightness each dimmable entity reported: HA leaves it out while the lamp is off
  const lastDim = new Map<string, number>();
  function lampState(
    id: string,
    L: PlanLight | undefined = lampById(id),
  ): {
    on: boolean;
    status: string;
    dim: number | null;
    wait: DeviceAwaited | null;
  } {
    const x = haLamp(L);
    if (id.startsWith('garden:') && !gardenPower(x).ok)
      return {on: false, status: 'unavailable', dim: null, wait: null};
    if (!x) return {on: L?.on !== false, status: 'available', dim: null, wait: null};
    const entity = L!.entity!; // haLamp found the lamp's entity
    const dim = lampDim(x, lastDim.get(entity));
    if (dim !== null) lastDim.set(entity, dim);
    const on = x.state === 'on';
    const available = !['unavailable', 'unknown'].includes(x.state);
    return {
      on,
      status: available ? 'available' : 'unavailable',
      dim,
      wait: waits.of(entity, available ? on : null),
    };
  }
  // 3D follows HA: a lamp (and its part of the fixture) is lit if its entity is on, and a dimmed one is that much darker.
  // shown — what is already shown, so the scene is not churned
  const shown = new Map<string, boolean>();
  const shownDim = new Map<string, number>();
  // a lamp's dimmer in 3D, only when it changes: each call to the view draws a frame and its shadows again
  function showDim(id: string, pct: number): void {
    if ((shownDim.get(id) ?? 100) === pct) return;
    shownDim.set(id, pct);
    ed.view.setLightDim?.(id, pct / 100);
  }
  function syncLights(): void {
    for (const L of ed.plan.lights) {
      const x = haLamp(L);
      if (!x || (x.state !== 'on' && x.state !== 'off')) continue;
      showDim(L.id, lampDim(x, lastDim.get(L.entity!)) ?? 100); // haLamp found the lamp's entity
      const v = x.state === 'on';
      if (shown.get(L.id) === v && (L.on !== false) === v) continue;
      L.on = v;
      ed.view.setLightOn(L.id, v);
      shown.set(L.id, v);
    }
  }
  // turn a lamp on or off: in HA — light / switch turn_on / turn_off, the new state arrives via onState; without an entity — in the plan
  function lampCmd(L: PlanLight, v: boolean): Promise<boolean | undefined> {
    const x = haLamp(L);
    if (L.id.startsWith('garden:') && !gardenPower(x).ok) return Promise.resolve(false);
    // a lamp HA answers for has its entity
    if (x) {
      const entity = L.entity!;
      waits.sent(entity, v);
      return Promise.resolve(
        call(entity.split('.')[0], v ? 'turn_on' : 'turn_off', {entity_id: entity}),
      ).then(done => {
        if (done === false) waits.refused(entity);
        return done;
      });
    }
    L.on = v;
    ed.view.setLightOn(L.id, v);
    // a window linked to this one (link.ts) switches it too
    dispatchEvent(new CustomEvent<LampSet>(LAMP_SET_EVENT, {detail: {id: L.id, on: v}}));
    return Promise.resolve(true);
  }

  // ---------- overview — markup as in 3d_floor/card.js ----------
  function heading(M: LookModel): void {
    const line = $('.home-line');
    // the rooms whose reading is the home's: not a terrace, not a sauna (inHomeTemperature)
    const homeClimate = Object.fromEntries(
      M.rooms.filter(room => inHomeTemperature(room.name)).map(room => [room.id, M.climate[room.id]]),
    );
    const parts = [dayLine(), homeRange(homeClimate)].filter(Boolean);
    line.innerHTML = parts.map(p => `<span>${escape(p)}</span>`).join(' · ');
    line.hidden = !parts.length;
  }
  /** The power the solar panels make, for their chip; null: none now, or not known. */
  function solarNow(): string | null {
    const said = powerReading(ed.solarOutput.read());
    return said?.isOn ? `${said.value} ${said.unit}` : null;
  }
  function nowChips(M: LookModel): void {
    const outside = outsideLamps();
    chips = activeChips({
      lights: [
        ...M.rooms.flatMap(r => r.lamps.map(l => ({id: l.id, room: r.id, on: l.on}))),
        ...outside.map(l => ({id: l.id, room: '', on: true})),
      ],
      acs: M.rooms.flatMap(r =>
        r.climate
          .filter(d => !d.heater)
          .map(d => ({
            id: d.id,
            room: r.id,
            on: d.view.state === 'on',
            mode: d.mode,
            thermostat: d.thermostat,
          })),
      ),
      // an available cover has its position
      covers: M.rooms.flatMap(r => r.covers.map(c => ({id: c.entity, room: r.id, open: c.ok && c.pos! > 1}))),
      open: M.rooms.flatMap(r =>
        r.dev.contacts
          .filter(c => c.open)
          .map(c => ({id: c.entity, room: r.id, name: c.name, icon: c.cls === 'window' ? 'window' : 'door'})),
      ),
      ...securityAlerts(sec),
      vacuum: vac.map(v => ({id: v.entity, room: v.room, cleaning: v.activity === 'cleaning'})),
      solar: solarNow(),
      rooms: M.rooms,
      climate: M.climate,
    });
    $('.now-chips').innerHTML = chips.length
      ? chips
          .map(
            c => `<button class="now-chip ${c.kind}${c.tone ? ' mode-' + c.tone : ''}" data-action="now-chip" data-key="${escape(c.key)}" data-highlight="${escape(c.rooms.join(' '))}"
      aria-label="${escape(c.label)}${c.count ? ': ' + c.count : ''}">${icon(c.icon)}<span>${escape(c.label)}</span>${c.count ? `<i>${c.count}</i>` : ''}</button>`,
          )
          .join('')
      : `<p class="now-empty">${icon('check')}<span>${escape(t('Everything is off'))}</span></p>`;
    $('[data-action="all-off"]').hidden = !outside.length && !M.rooms.some(r => r.lamps.some(l => l.on));
    $('.round-start').hidden = !roundOffered(M);
  }
  function rows(M: LookModel): void {
    const presence = presenceShown();
    const reorderable = M.rooms.length > 1 && mayReorderRooms();
    $('.room-list').innerHTML = M.rooms
      .map(r => {
        const lit = r.lamps.filter(l => l.on).length;
        const parts = roomLine(M.climate[r.id], {lit, lights: r.lamps.length});
        const on: Array<{kind: string; icon: string; label: string}> = [];
        if (presence.get(r.id)?.here)
          on.push({kind: 'presence', icon: 'person', label: t('someone in the room')});
        if (lit)
          on.push({
            kind: 'light',
            icon: 'bulb',
            label: r.lamps.length > 1 ? t('light {0} of {1}', lit, r.lamps.length) : t('light'),
          });
        for (const d of r.climate.filter(d => d.view.state === 'on'))
          on.push({
            kind: `climate mode-${d.view.tone}`,
            // a running device's tile has its icon (look/overview.ts climateTile)
            icon: d.view.icon!,
            label: d.heater
              ? d.name.toLowerCase()
              : // a missing mode reads no name
                t('air conditioner: {0}', t(MODE_NAMES[d.mode as string] || N('On')).toLowerCase()),
          });
        const temp = M.climate[r.id].temperature != null ? M.climate[r.id].temperature + '°' : '';
        const path = sparkline(hist(r.sens.t?.entity), {
          width: 44,
          height: 18,
          pad: 3,
          span: METRICS.temperature.span,
        });
        return `<button class="room-row${lit ? ' lit' : ''}" data-action="room" data-room="${escape(r.id)}" data-name="${escape(r.name)}" data-highlight="${escape(r.id)}"${reorderable ? ' aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"' : ''}>
        ${reorderable ? reorderGrip('y') : ''}<span class="room-row-name"><span>${escape(r.short)}</span><small class="room-row-sub">${parts.map(p => `<span${p.tone ? ` class="tone-${p.tone}"` : ''}>${escape(p.text)}</span>`).join(' · ')}</small></span>
        <span class="room-badges">${on.map(b => `<span class="room-badge ${b.kind}" title="${escape(b.label[0].toUpperCase() + b.label.slice(1))}">${icon(b.icon)}</span>`).join('')}</span>
        <svg class="room-spark" viewBox="0 0 44 18" preserveAspectRatio="none" aria-hidden="true" focusable="false"${path ? '' : ' hidden'}><path d="${path?.line || ''}"/></svg><span class="room-temp">${escape(temp)}</span>${icon('arrow')}</button>`;
      })
      .join('');
  }
  // How many round buttons a room tile's row holds (tiles); five until the row is laid out.
  let tileRoom = 5;
  function tileMarkup(tile: LookRoom): string {
    const running = tile.climate.filter(d => d.view.state === 'on');
    const lit = tile.light?.state === 'on';
    const warm = running.length > 0;
    const dead =
      (!tile.light || tile.light.state === 'unavailable') &&
      tile.climate.every(d => d.view.state === 'unavailable');
    const first = tile.climate[0];
    // a lamp awaited speaks for the room: “No response” before “Turning on…”
    const lampWaits = tile.light
      ? tile.lamps.map(lamp => lamp.wait).filter(wait => wait && wait.stage !== 'sent')
      : [];
    const roomWait = lampWaits.find(wait => wait!.stage === 'silent') || lampWaits[0] || null;
    const roomWaitText = lampWaitText(roomWait);
    const sub = roomWaitText
      ? roomWaitText
      : tile.light
        ? tile.light.status
        : first
          ? `${t(first.label)}: ${first.view.status.toLowerCase()}`
          : '';
    // As many of the room's devices as fit, each its own button; when they do not, the lamps go together into the room's one
    // bulb (off turns off what is on, in a dark room on turns on the main light, like the power button in 3d_floor), then
    // the curtains into one, then a last "+N" opens the room (look/tile-buttons.ts; the owner, 2026-11-22). Each lamp and
    // section is on the room screen too.
    const lightsButton = tile.light
      ? `<button class="ltile-lamp${lit ? ' on' : ''}${roomWait ? ' ' + waitClass(roomWait) : ''}" data-action="ltile-power" data-room="${escape(tile.id)}" aria-pressed="${lit}"
        aria-label="${escape(tile.short)}: ${lit ? t('turn lights off') : t('turn lights on')}" data-tip="${lit ? t('Turn lights off') : t('Turn lights on')}" ${tile.light.power ? '' : 'disabled'}${waitAttributes(roomWait)}>${icon('bulb')}</button>`
      : '';
    const lampButton = (lamp: LookLamp): string => {
      const gone = lamp.status === 'unavailable';
      const on = lamp.on && !gone;
      const waiting = waitClass(lamp.wait);
      const waitText = lampWaitText(lamp.wait);
      return `<button class="ltile-lamp${on ? ' on' : ''}${waiting ? ' ' + waiting : ''}" data-action="ltile-lamp" data-id="${escape(lamp.id)}" aria-pressed="${on}"
        aria-label="${escape(lamp.name)} — ${escape(tile.short)}${waitText ? `, ${escape(waitText)}` : ''}" data-tip="${escape(lamp.name)}${waitText ? ` · ${escape(waitText)}` : ''}" ${gone ? 'disabled' : ''}${waitAttributes(lamp.wait)}>${icon(lampIcon(lamp.form, lamp.opt))}</button>`;
    };
    const live = tile.covers.filter(c => c.ok);
    const open = live.some(c => c.pos! > 1); // an available cover has its position
    const coversButton = tile.covers.length
      ? `<button class="ltile-lamp cover${open ? ' on' : ''}" data-action="covers-toggle" data-room="${escape(tile.id)}" aria-pressed="${open}"
        aria-label="${escape(tile.short)}: ${open ? t('Close curtains') : t('Open curtains')}" data-tip="${open ? t('Close curtains') : t('Open curtains')}" ${live.length ? '' : 'disabled'}>${icon(tile.covers.every(c => c.blind) ? 'blind' : 'curtain')}</button>`
      : '';
    const coverButton = (cover: RoomCover): string => {
      const opened = cover.ok && cover.pos! > 1;
      return `<button class="ltile-lamp cover${opened ? ' on' : ''}" data-action="cover-toggle" data-id="${escape(cover.entity)}" aria-pressed="${opened}"
        aria-label="${escape(cover.name)}: ${opened ? t('Close curtains') : t('Open curtains')}" data-tip="${escape(cover.name)}" ${cover.ok ? '' : 'disabled'}>${icon(cover.blind ? 'blind' : 'curtain')}</button>`;
    };
    // air conditioner and boiler — the same round buttons, but at the edge; when running — the mode icon and color
    const power = (d: LookClimate): string => {
      const o = d.view.state === 'on';
      // a running device's tile has its icon (look/overview.ts climateTile)
      return `<button class="ltile-lamp ac${o ? ' on mode-' + d.view.tone : ''}${d.heater ? ' heater' : ''}" data-action="ctile-power" data-id="${escape(d.id)}" aria-pressed="${o}"
        aria-label="${escape(d.name)}: ${o ? t('turn off') : t('turn on')}" data-tip="${escape(d.name)}" ${d.canPower ? '' : 'disabled'}>${icon(o ? d.view.icon! : d.heater ? 'flame' : 'wind')}</button>`;
    };
    const more = (count: number): string =>
      `<button class="ltile-lamp more" data-action="room" data-room="${escape(tile.id)}" aria-label="${escape(tile.short)}: ${t('open room')}" data-tip="${escape(t('{0} more', count))}">+${count}</button>`;
    const buttons = tileButtons(
      {lamps: tile.light ? tile.lamps : [], covers: tile.covers, climate: tile.climate},
      tileRoom,
    );
    const leftSide = buttons
      .map(button =>
        button.kind === 'lamp'
          ? lampButton(button.lamp)
          : button.kind === 'lights'
            ? lightsButton
            : button.kind === 'cover'
              ? coverButton(button.cover)
              : button.kind === 'covers'
                ? coversButton
                : '',
      )
      .join('');
    const rightSide = buttons
      .map(button =>
        button.kind === 'climate' ? power(button.device) : button.kind === 'more' ? more(button.count) : '',
      )
      .join('');
    const step = (d: LookClimate, dir: number, label: string, text: string): string =>
      `<button class="ctile-step" data-action="ctile-step" data-id="${escape(d.id)}" data-step="${dir}" aria-label="${escape(d.name)}: ${label}" data-tip="${label[0].toUpperCase() + label.slice(1)}">${text}</button>`;
    const row = (
      d: LookClimate,
    ): string => `<div class="ctile-bottom rtile-climate mode-${d.view.tone}"><button class="rtile-mode" data-action="room" data-room="${escape(tile.id)}" aria-label="${escape(d.name)}: ${t('remote')}">
        <span class="ctile-target">${escape(d.view.target || '—')}</span><small>${escape(d.view.status)}</small></button>
        ${d.view.adjustable ? `<span class="ctile-steps">${step(d, -1, t('cooler'), '−')}${step(d, 1, t('warmer'), '+')}</span>` : ''}</div>`;
    return `<div class="ctile room${lit ? ' lit' : ''}${warm ? ` ac-on mode-${running[0].view.tone}` : ''}${dead ? ' unavailable' : ''}" data-highlight="${escape(tile.id)}">
      <div class="ctile-top"><button class="ctile-head" data-action="room" data-room="${escape(tile.id)}" aria-label="${escape(tile.short)}: ${t('open room')}">
          <span class="ctile-chip">${icon(ROOM_IC[tile.kind] || 'home')}</span><span class="ctile-text"><strong>${escape(tile.short)}</strong><small${roomWait ? ` class="wait-text${roomWait.stage === 'silent' ? ' silent' : ''}" style="${waitAge(roomWait)}"` : ''}>${escape(sub)}</small></span></button>
</div>
      <div class="ctile-bottom"><span class="ltile-lamps">${leftSide}</span>${rightSide ? `<span class="rtile-devices">${rightSide}</span>` : ''}</div>
      ${running.map(row).join('')}
    </div>`;
  }
  // The overview also reaches fixtures outside any named room. Keep the panel in place while HA reports changes.
  const gardenPanel = document.createElement('details');
  gardenPanel.className = 'garden-lights';
  const lastWhite = new Map<string, number>();
  const lastColor = new Map<string, string>();
  function gardenBindings(room?: string): Map<string, string> {
    const names = new Map<string, string>();
    for (const {plan} of floorPlans()) {
      for (const item of fixturesOf(plan).furniture) {
        const entity = gardenEntity(item);
        if (!entity || names.has(entity) || (room && gardenRoom(item, plan.rooms)?.id !== room)) continue;
        const state = ed.ha?.entity?.(entity);
        names.set(
          entity,
          item.name ||
            state?.attributes?.friendly_name ||
            plan.lights.find(l => l.entity === entity)?.name ||
            entity,
        );
      }
    }
    return names;
  }
  function gardenPanelAt(parent: HTMLElement | null, room?: string): void {
    const bindings = parent && gardenBindings(room);
    if (!parent || !bindings?.size) {
      gardenPanel.remove();
      return;
    }
    if (!room) parent.classList.remove('is-empty');
    if (gardenPanel.parentElement !== parent) parent.append(gardenPanel);
    const rows = [...bindings].map(([entity, name]) => {
      const state = ed.ha?.entity?.(entity);
      const power = gardenPower(state);
      const controls = gardenControls(state);
      const id = escape(entity);
      const level = lampDim(state, lastDim.get(entity));
      if (level !== null) lastDim.set(entity, level);
      const kelvin = state?.attributes?.color_temp_kelvin;
      if (kelvin && Number.isFinite(kelvin)) lastWhite.set(entity, kelvin);
      if (power.on && power.lightColor) lastColor.set(entity, power.lightColor);
      const white = Math.min(controls.max, Math.max(controls.min, lastWhite.get(entity) ?? 3000));
      const color = lastColor.get(entity) ?? GARDEN_WARM;
      const range = (
        setting: string,
        label: string,
        min: number,
        max: number,
        value: number,
        unit: string,
      ): string =>
        `<label><span>${escape(label)}</span><output>${value}${unit}</output><input type="range" data-garden="${setting}" data-unit="${unit}" data-id="${id}" min="${min}" max="${max}" value="${value}"></label>`;
      const dim = controls.brightness ? range('brightness', t('Brightness'), 1, 100, level ?? 100, '%') : '';
      const temperature = controls.temperature
        ? range('temperature', t('Color temperature'), controls.min, controls.max, white, ' K')
        : '';
      const picker = controls.color
        ? `<label><span>${escape(t('Color'))}</span><input type="color" data-garden="color" data-id="${id}" value="${color}"></label>`
        : '';
      const movement = ed.plan.facadeLights?.some(
        light =>
          light.kind === 'pir' &&
          light.entity === entity &&
          light.motion &&
          ed.ha?.entity?.(light.motion)?.state === 'on',
      );
      const status = power.ok ? (power.on ? t('On') : t('Off')) : t('Unavailable');
      const motion = movement ? `<small>${escape(t('Motion'))}</small>` : '';
      return `<fieldset ${power.ok ? '' : 'disabled'} aria-label="${escape(name)}"><button data-action="garden-power" data-id="${id}" aria-pressed="${power.on}">${icon('power')}<strong>${escape(name)}</strong><span>${escape(status)}</span></button>${motion}${power.ok ? dim + temperature + picker : ''}</fieldset>`;
    });
    const html = `<summary>${escape(t('Garden lights'))}</summary>${rows.join('')}`;
    if (gardenPanel.dataset.html !== html) {
      gardenPanel.dataset.html = html;
      gardenPanel.innerHTML = html;
    }
  }
  function toggleGarden(entity: string): void {
    const state = gardenPower(ed.ha?.entity?.(entity));
    if (!state.ok || !gardenBindings().has(entity)) return;
    const lamp = lightsNow().find(light => light.entity === entity && light.placed);
    if (lamp) {
      lampCmd(lamp, !state.on);
      render();
    }
  }
  function outsideLamps(): PlanLight[] {
    return lightsNow().filter(
      light => light.id.startsWith('garden:') && !light.room && haLamp(light)?.state === 'on',
    );
  }
  function tiles(M: LookModel): void {
    const L = M.rooms.filter(r => r.lamps.length || r.climate.length || r.covers.length);
    $('.home-controls').classList.toggle('is-empty', !L.length);
    $('.room-tiles').innerHTML = L.map(tileMarkup).join('');
    // How many buttons a tile's row holds, from the row as laid out (the tiles are one width); drawn again when that changed.
    const row = $('.room-tiles').querySelector<HTMLElement>('.ctile-bottom');
    if (!row || !row.clientWidth) return;
    // (the lights and the climate stand apart by a gap 1 px wider than the buttons': card.css .ctile-bottom)
    const fits = buttonsThatFit(row.clientWidth - 1, TILE_BUTTON_PX, TILE_GAP_PX);
    if (fits === tileRoom) return;
    tileRoom = fits;
    $('.room-tiles').innerHTML = L.map(tileMarkup).join('');
  }

  // ---------- “Security” — as in 3d_floor/card.js (watchMarkup, updateLeaks, updateWatch, waterPress, refreshCamera) ----------
  // devices come from the HA layer by kind; a sensor's room comes from its area
  function secOf(M: LookModel): SecurityDevices {
    return securityDevices(ed.ha, a => {
      const r = roomOfArea(ed.plan, a);
      return r ? M.rooms.find(x => x.id === r.id) || null : null;
    });
  }
  function camsOf(M: LookModel): SecurityCamera[] {
    return allCameras(ed.ha, (area): SecurityRoom | null => {
      const room = roomOfArea(ed.plan, area);
      return room ? M.rooms.find(found => found.id === room.id) || null : null;
    });
  }
  // The cameras' screen and the doorbell's window (look/cameras.ts): a camera's still as Home Assistant has it now, and its
  // own window with the live stream.
  const cameraWindows: CameraWindows = {
    frameOf: entity => {
      const state = ed.ha?.entity?.(entity);
      if (!state || ['unavailable', 'unknown'].includes(state.state)) return null;
      const picture = state.attributes?.entity_picture;
      if (typeof picture !== 'string' || !picture) return null;
      return ed.ha?.url?.(picture) || picture;
    },
    openCamera: entity => ed.ha?.moreInfo?.(entity),
  };
  // ---------- the doorbell (look/doorbell.ts): a ring heard while the dashboard is open shows the door's camera ----------
  // when each doorbell last rang, as last heard; cleared as the dashboard opens
  const doorbellsHeard = new Map<string, string | null>();
  let doorbellShown: {entity: string; opened: DoorbellWindow} | null = null;
  function listenForDoorbells(): void {
    if (ed.ha?.demo) return;
    const doorbells = doorbellsOf(ed.ha?.entities?.() ?? []);
    if (!doorbells.length) return;
    const rang = newRings(doorbells, entity => ed.ha?.entity?.(entity) ?? null, doorbellsHeard, Date.now());
    for (const doorbell of rang) showDoorbell(doorbell);
  }
  function showDoorbell(doorbell: Doorbell): void {
    const now = Date.now();
    const stillOpen = !!root.querySelector('.doorbell-dialog');
    if (stillOpen && doorbellShown?.entity === doorbell.entity) {
      doorbellShown.opened.rangAgain(now);
      return;
    }
    const camera = doorbellCamera(doorbell, camsOf(model()), area => roomOfArea(ed.plan, area)?.id ?? null);
    const opened = openDoorbellWindow(root, {name: doorbell.name, at: now}, camera, cameraWindows);
    doorbellShown = {entity: doorbell.entity, opened};
  }
  // tiles are rebuilt only when the set changes: otherwise the camera frame would flicker with every home event
  function watch(): void {
    const grid = $('.watch-grid');
    const one = sec.water.length === 1;
    const hl = (r: string | null | undefined): string => (r ? ` data-highlight="${escape(r)}"` : '');
    const off = vac.filter(v => v.status !== 'available'); // an unavailable robot shows here as a small tile; it has no row in “Cleaning”
    const several = !ed.ha?.demo && cams.length > 1;
    const key = JSON.stringify([
      sec.camera && [sec.camera.entity, sec.camera.name, sec.camera.room],
      several && cams.length,
      sec.water.map(w => [w.entity, w.name, w.room]),
      sec.leaks.length > 0,
      off.map(v => [v.entity, v.name]),
    ]);
    if (grid.dataset.key !== key) {
      grid.dataset.key = key;
      const c = sec.camera;
      grid.innerHTML =
        (c
          ? `<button class="cam-tile loading" data-action="cam-open" data-id="${escape(c.entity)}"${hl(c.room)} aria-label="${escape(several ? t('Cameras') : `${c.name}: ${t('open camera')}`)}">
          ${ed.ha?.demo ? '<canvas width="960" height="540" aria-hidden="true"></canvas>' : '<img alt="" decoding="async">'}
          <span class="cam-badge"><i></i>${escape(c.name)}</span>${several ? `<span class="cam-count">${escape(t('{0, plural, one {# camera} other {# cameras}}', cams.length))}</span>` : ''}<time class="cam-time"></time><span class="cam-empty">${escape(t('No image'))}</span></button>`
          : '') +
        sec.water
          .map(
            w => `<button class="mini-tile water-tile" data-action="water" data-id="${escape(w.entity)}"${hl(w.room)}><span class="mini-chip">${icon('droplet')}</span>
          <span class="mini-text"><strong>${escape(one ? t('Water') : w.name)}</strong><small class="water-status"></small></span></button>`,
          )
          .join('') +
        (sec.leaks.length
          ? `<div class="mini-tile leak-tile" role="group"><span class="mini-chip">${icon('leak')}</span>
          <span class="mini-text"><strong>${escape(t('Leaks'))}</strong><small class="leak-status"></small></span><span class="leak-pills"></span></div>`
          : '') +
        off
          .map(
            v =>
              `<div class="mini-tile vacuum-mini"${hl(v.room)}><span class="mini-chip">${icon('vacuum')}</span><span class="mini-text"><strong>${escape(v.name)}</strong><small>${escape(t('Unavailable'))}</small></span></div>`,
          )
          .join('');
      camera();
    }
    // valve: on the second tap; while asking — a red frame
    for (const w of sec.water) {
      const tile = grid.querySelector<HTMLButtonElement>(`.water-tile[data-id="${CSS.escape(w.entity)}"]`);
      if (!tile) continue;
      const asking = ask?.entity === w.entity;
      const v = waterView({...w, pending: pend.has(w.entity), confirm: asking});
      tile.className = `mini-tile water-tile ${v.state}${asking ? ' confirm' : ''}${tile.classList.contains('flash') ? ' flash' : ''}`;
      const st = find(tile, '.water-status');
      if (st.textContent !== v.text) st.textContent = v.text;
      tile.disabled = !v.action;
      tile.setAttribute('aria-label', `${w.name}: ${v.text}`);
    }
    // leaks: a summary and a button per sensor — a dot in its state color and the room
    const tile = grid.querySelector<HTMLElement>('.leak-tile');
    const view = leakView(sec.leaks);
    if (tile && view) {
      const k = JSON.stringify(view);
      if (tile.dataset.key !== k) {
        tile.dataset.key = k;
        tile.className = `mini-tile leak-tile ${view.state}`;
        tile.dataset.highlight = [...new Set(view.items.map(i => i.room).filter(Boolean))].join(' ');
        tile.setAttribute('aria-label', `${t('Leaks')}: ${view.text}`);
        find(tile, '.leak-status').textContent = view.text;
        find(tile, '.leak-pills').innerHTML = view.items
          .map(
            i => `<button class="leak-pill ${i.state}" data-action="leak" data-id="${escape(i.entity)}"${hl(i.room)}
        aria-label="${escape(i.tip)}" data-tip="${escape(i.tip)}"><i></i>${escape(i.label)}</button>`,
          )
          .join('');
      }
    }
    // the camera spans as many rows as there are tiles next to it
    const small = grid.querySelectorAll<HTMLElement>('.mini-tile').length;
    grid.querySelector<HTMLElement>('.cam-tile')?.style.setProperty('--rows', String(Math.max(1, small)));
    grid.classList.toggle('stacked', small > 1);
    $('.watch-panel').classList.toggle('is-empty', !sec.camera && !small);
  }
  // the frame in the tile: in the demo — a synthetic hallway every 2 s, in HA — entity_picture every 10 s; only while the tile is visible
  function camera(): void {
    const tile = root.querySelector<HTMLElement>('.cam-tile');
    const c = sec.camera;
    if (!tile || !c || document.hidden || !tile.getClientRects().length) return;
    const time = find(tile, '.cam-time');
    const stamp = (): string => clock(new Date(), {second: '2-digit'});
    if (ed.ha?.demo) {
      // the demo tile's own canvas has no other context, so it gives its 2D one
      drawDemoFeed(find<HTMLCanvasElement>(tile, 'canvas').getContext('2d')!);
      time.textContent = stamp();
      tile.classList.remove('loading', 'empty');
      return;
    }
    if (!c.picture) {
      tile.classList.remove('loading');
      tile.classList.add('empty');
      return;
    }
    // the new frame loads off to the side: swapping src on the fly would flash an empty tile
    const url =
      (ed.ha.url?.(c.picture) || c.picture) + (c.picture.includes('?') ? '&' : '?') + '_=' + Date.now();
    const next = new Image();
    next.onload = () => {
      const img = tile.querySelector('img');
      if (img) img.src = next.src;
      time.textContent = stamp();
      tile.classList.remove('loading', 'empty');
    };
    next.onerror = () => {
      tile.classList.remove('loading');
      tile.classList.add('empty');
    };
    next.src = url;
  }
  function waterPress(id: string): void {
    const w = sec.water.find(x => x.entity === id);
    if (!w) return;
    const v = waterView({...w, pending: pend.has(id)});
    if (!v.action) return;
    clearTimeout(askT);
    if (ask?.entity !== id || ask.action !== v.action) {
      ask = {entity: id, action: v.action};
      askT = setTimeout(() => {
        ask = null;
        render();
      }, 4000);
      render();
      return;
    }
    ask = null;
    pend.add(id);
    render();
    Promise.resolve(call(...valveCommand(w, v.action), {entity_id: id})).finally(() => {
      pend.delete(id);
      render();
    });
  }
  // the entity card in HA; in the demo there is nothing to open — the model flashes the room
  function flash(rooms: string[]): void {
    clearTimeout(flashT);
    ed.view.setGlow?.(rooms, {pulse: true});
    flashT = setTimeout(() => {
      flashT = 0;
      ed.view.setGlow?.([]);
    }, 2200);
  }

  // ---------- “Cleaning” — as in 3d_floor/card.js (vacuum-panel, updateVacuum, vacuumCommand) ----------
  function vacOf(M: LookModel): VacuumDevice[] {
    return vacuumDevices(ed.ha, a => {
      const r = roomOfArea(ed.plan, a);
      return r ? M.rooms.find(x => x.id === r.id) || null : null;
    });
  }
  // overview — rows of available robots (compact: the main button); device screen — one robot, with “Return to dock”
  function vacuums(): void {
    const panel = $('.vacuum-panel');
    const id = nav.current.level === 'device' ? nav.current.id : null;
    const list = id ? vac.filter(v => v.entity === id) : vac.filter(v => v.status === 'available');
    panel.classList.toggle('compact', !id);
    panel.classList.toggle('is-empty', !list.length);
    $('.vacuum-cards').innerHTML = list.map(v => vacuumCard(v, !id)).join('');
  }
  // opens: a tap on its name opens its own screen
  function vacuumCard(v: VacuumDevice, opens: boolean): string {
    const main = vacuumButton(v);
    const busy = pend.has(v.entity);
    const hl = v.room ? ` data-highlight="${escape(v.room)}"` : '';
    return `<div class="vacuum-card${v.activity === 'cleaning' ? ' cleaning' : ''}"><button class="vacuum-open" data-action="vacuum-open" data-id="${escape(v.entity)}"${hl} ${opens && v.status === 'available' ? '' : 'disabled'}>
          <span class="tile-chip">${icon('vacuum')}</span><span class="tile-text"><strong>${escape(v.name)}</strong><small class="vacuum-status" role="status">${escape(vacuumStatus(v, busy))}</small></span></button>
        <div class="vacuum-actions"><button class="vacuum-btn" data-action="vacuum-start" data-id="${escape(v.entity)}" data-command="${main.action}" ${main.disabled || busy ? 'disabled' : ''}>${escape(main.label)}</button>
          <button class="vacuum-btn" data-action="vacuum-home" data-id="${escape(v.entity)}" ${!vacuumHomeEnabled(v) || busy ? 'disabled' : ''}>${escape(t('Return to dock'))}</button></div></div>`;
  }
  function openVacuum(id: string): void {
    const v = vac.find(x => x.entity === id);
    if (!v) return;
    editing = null;
    drafts = {};
    nav.device('vacuum', id, ed.view.getView?.());
    ed.view.setGlow?.([]);
    const r = v.room && ed.plan.rooms.find(x => x.id === v.room);
    ed.view.setOutline?.(r ? r.id : null);
    if (!flyToDevice(id) && r) flyToRoom(r);
    render();
    $('.sidebar').scrollTop = 0;
  }
  function vacuumPress(id: string, action: VacuumAction): void {
    const v = vac.find(x => x.entity === id);
    const c = v && vacuumCommand(v, action);
    if (!c || pend.has(id)) return;
    pend.add(id);
    render();
    Promise.resolve(call(c[0], c[1], {entity_id: id})).finally(() => {
      pend.delete(id);
      render();
    });
  }

  // ---------- “Statistics” — as in 3d_floor/card.js (refreshStats, updateStatsTile, openStats, renderStatsView, updateStatsModel, statsPointer) ----------
  // sources — what Preview already shows: room climate sensors, meters from the HA “Energy” dashboard, all model entities
  function statsSrc(M: LookModel): StatsSources {
    const C = ed.sensorCtx();
    const sensor = (e: string | undefined): HaSensor | undefined => C.sensors.find(s => s.entity === e);
    const room = (a: string | null | undefined): LookRoom | null => {
      const r = roomOfArea(ed.plan, a);
      return r ? M.rooms.find(x => x.id === r.id) || null : null;
    };
    const climate = M.rooms
      .map(r => ({
        room: r.id,
        temperature: r.sens.t?.entity,
        humidity: r.sens.h?.entity,
        co2: r.sens.co2?.entity,
      }))
      .filter(s => s.temperature || s.humidity || s.co2);
    const energy = energySources(st.prefs, {
      room: s => room(sensor(s)?.area),
      name: s => sensor(s)?.name || s,
    });
    const H = new Map<string, HealthEntity>();
    const add = (
      entity: string | undefined,
      name: string | undefined,
      r?: string | null,
      device?: string | null,
    ): void => {
      if (entity && !H.has(entity))
        H.set(entity, {entity, name: name || entity, room: r || null, device: device || null});
    };
    for (const L of ed.plan.lights)
      if (L.entity && L.placed && !L.draft && !L.skip) add(L.entity, L.name, L.room);
    for (const d of ed.ha?.devices?.() || []) add(d.entity, d.name, room(d.area)?.id, d.device);
    for (const c of climate)
      for (const k of ['temperature', 'humidity', 'co2'] as const) {
        const x = sensor(c[k]);
        if (x) add(x.entity, x.name, c.room, x.device);
      }
    return {climate, energy, health: [...H.values()]};
  }
  // the HA “Energy” dashboard — every 10 minutes; until it arrives there is no energy section
  function energyPrefs(): void {
    if (!ed.ha?.energy || Date.now() - st.prefsAt < 6e5) return;
    st.prefsAt = Date.now();
    Promise.resolve(ed.ha.energy())
      .then(
        p => {
          st.prefs = p || null;
        },
        () => {
          st.prefs = null;
        },
      )
      .then(() => {
        if (on) render();
      });
  }
  // section data for a period: in HA — at most once every 10 minutes (connectivity — every 30: it is raw history); the key includes the sources too,
  // so a moved sensor does not show stale data
  const hash = (s: string): string => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
  };
  const keyOf = (id: SectionId, period: string): string =>
    `${id}:${period}:${hash(JSON.stringify(st.src?.[id] ?? null))}`;
  const statsFor = (id: SectionId, period = 'month'): SectionData | null | undefined => {
    const e = st.data.get(keyOf(id, period));
    return e ? e.data : undefined;
  }; // undefined — still computing, null — failed to load
  async function refreshStats(id: SectionId, period: string): Promise<void> {
    if (!st.src) return;
    const k = keyOf(id, period);
    const c = st.data.get(k);
    const ttl = ed.ha?.demo ? 6e4 : id === 'health' ? 18e5 : 6e5;
    if ((c && Date.now() - c.at < ttl) || st.loading.has(k)) return;
    st.loading.add(k);
    try {
      st.data.set(k, {at: Date.now(), data: await loadSection(id, ed.ha, st.src, period)});
    } catch (e) {
      console.warn('home-twin: statistics', k, e);
      if (!c) st.data.set(k, {at: Date.now(), data: null});
    } finally {
      st.loading.delete(k);
    }
    if (on) render();
  }
  // sections: sources exist and data was found for the month (shown while computing); failed to load or empty — no section
  // (render sets the sources before it draws a statistics tile or screen, and a tile's click comes after that)
  const statsIds = (): SectionId[] =>
    availableSections(st.src!).filter(id => {
      const d = statsFor(id);
      return d === undefined || (d && !d.empty);
    });
  const roomColour = (M: LookModel): ((id: string) => string) => {
    const i = new Map(M.rooms.map((r, k) => [r.id, k]));
    return id => `var(--rc${(i.get(id) ?? 9) % 10})`;
  };
  // overview: energy as a large tile with bars, the rest as small ones
  function statsPanel(M: LookModel): void {
    for (const id of availableSections(st.src!)) refreshStats(id, 'month'); // set by render, as in statsIds
    const ids = statsIds();
    const data = Object.fromEntries(ids.map(id => [id, statsFor(id)]));
    const rest = ids.filter(id => id !== 'energy');
    const name = (id: string): string => M.rooms.find(r => r.id === id)?.short || '';
    const html =
      // the energy section's data is the energy statistics (look/stats.ts loadSection)
      (ids.includes('energy') ? energyTileMarkup(data.energy as EnergyStats | null | undefined, name) : '') +
      (rest.length ? `<div class="stats-tiles">${sectionTilesMarkup(rest, data)}</div>` : '');
    $('.stats-panel').classList.toggle('is-empty', !ids.length);
    if (html !== st.tile) {
      st.tile = html;
      $('.stats-tile-host').innerHTML = html;
    }
  }
  // the section screen replaces the overview; the model shows the whole home, with numbers above the rooms
  function openStats(id: SectionId): void {
    editing = null;
    drafts = {};
    if (nav.current.level !== 'stats') nav.stats(ed.view.getView?.());
    const ids = statsIds();
    st.section = ids.includes(id) ? id : ids[0] || 'climate';
    st.room = null;
    ed.setRoomView?.(null);
    ed.view.setGlow?.([]);
    ed.view.setOutline?.(null);
    ed.view.home();
    render();
    $('.sidebar').scrollTop = 0;
  }
  function renderStats(M: LookModel): void {
    const host = $('.stats-view');
    const ids = statsIds();
    if (ids.length && !ids.includes(st.section)) st.section = ids[0];
    refreshStats(st.section, st.period);
    const k = keyOf(st.section, st.period);
    const e = st.data.get(k);
    st.shown = e?.data || null;
    const view = statsViewMarkup(st.shown, {
      section: st.section,
      sections: ids,
      period: st.period,
      room: st.room,
      rooms: M.rooms,
      colour: roomColour(M),
      demo: !!ed.ha?.demo,
      loading: !e || st.loading.has(k),
    });
    if (view.html !== st.html) {
      st.html = view.html;
      st.charts = view.charts;
      host.innerHTML = view.html;
      host.dataset.section = st.section;
      host.setAttribute(
        'aria-label',
        `${t('Statistics')}: ${t(STATS.find(s => s.id === st.section)?.label || '')}`,
      );
    }
  }
  // on the model — the section number above each room's floor (stat-pin, as in 3d_floor), at the room label point; moves with the view
  function pins(M: LookModel): void {
    const map = nav.current.level === 'stats' && !editing && st.shown ? sectionMap(st.section, st.shown) : {};
    const html = Object.entries(map)
      .map(([id, v]) => {
        const r = M.rooms.find(x => x.id === id);
        return r
          ? `<span class="stat-pin${st.room === id ? ' selected' : st.room ? ' dim' : ''}" data-room="${escape(id)}" style="visibility:hidden"><b>${escape(v.label)}</b><small>${escape(r.short)}</small></span>`
          : '';
      })
      .join('');
    if (html !== st.pinHtml) {
      st.pinHtml = html;
      $('.pins').innerHTML = html;
    }
    if (html && !st.raf) st.raf = requestAnimationFrame(placePins);
  }
  function placePins(): void {
    st.raf = 0;
    const box = $('.pins');
    if (!on || !box.children.length) return;
    const cam = ed.view.camera;
    const cv = ed.view.renderer?.domElement;
    if (cam && cv) {
      const b = box.getBoundingClientRect();
      const c = cv.getBoundingClientRect();
      for (const pin of box.children as HTMLCollectionOf<HTMLElement>) {
        const r = ed.plan.rooms.find(x => x.id === pin.dataset.room);
        if (!r) continue;
        let p = st.pins.get(r.id);
        if (p?.poly !== r.polygon) {
          p = {poly: r.polygon, at: labelPoint(r.polygon)};
          st.pins.set(r.id, p);
        }
        const v = cam.position.clone().set(p.at[0], 0.06, -p.at[1]).project(cam);
        pin.style.transform = `translate(${(c.left + ((v.x + 1) / 2) * c.width - b.left).toFixed(1)}px,${(c.top + ((1 - v.y) / 2) * c.height - b.top).toFixed(1)}px) translate(-50%,-50%)`;
        pin.style.visibility = v.z < 1 ? 'visible' : 'hidden';
      }
    }
    st.raf = requestAnimationFrame(placePins);
  }
  // a tooltip over a bar, a line point or an hour of the day; no event — remove it
  function statsPointer(e: PointerEvent | null): void {
    const view = $('.stats-view');
    const tip = view.querySelector<HTMLElement>('.stats-tip');
    if (!tip) return;
    const clear = (): void => {
      for (const n of view.querySelectorAll<HTMLElement>('.stats-cross,.stats-dot')) n.hidden = true;
      view.querySelector<HTMLElement>('.stats-col.hover')?.classList.remove('hover');
    };
    // a pointer event's target is an element
    const host = (e?.target as Element | null | undefined)?.closest?.<HTMLElement>('[data-chart]');
    const chart = host && st.charts[host.dataset.chart as string];
    if (!chart) {
      tip.hidden = true;
      clear();
      return;
    }
    const box = view.getBoundingClientRect();
    let html: string;
    let x: number;
    let y: number;
    if (chart.kind === 'profile') {
      clear();
      const r = find(host, 'svg').getBoundingClientRect();
      // a chart under the pointer came from an event
      const h = Math.max(0, Math.min(23, Math.round(((e!.clientX - r.left) / r.width) * 23)));
      const cross = find(host, '.stats-cross');
      const dot = find(host, '.stats-dot');
      cross.style.left = dot.style.left = ((h / 23) * 100).toFixed(2) + '%';
      dot.style.top = ((r.height * (60 - (chart.values[h] / chart.max) * 56)) / 60).toFixed(1) + 'px';
      cross.hidden = dot.hidden = false;
      html = statsTip(chart, h);
      x = r.left + (r.width * h) / 23 - box.left;
      y = r.top - box.top;
    } else {
      const col = (e!.target as Element).closest<HTMLElement>('.stats-col');
      if (!col) {
        tip.hidden = true;
        clear();
        return;
      }
      clear();
      col.classList.add('hover');
      html = statsTip(chart, +(col.dataset.i as string)); // a column has its index
      const r = col.getBoundingClientRect();
      const c = host.getBoundingClientRect();
      x = r.left + r.width / 2 - box.left;
      y = c.top - box.top;
    }
    tip.innerHTML = html;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(box.width - w - 4, x - w / 2)).toFixed(1) + 'px';
    tip.style.top = Math.max(4, y - tip.offsetHeight - 8).toFixed(1) + 'px';
  }

  // ---------- “Customize panel” and “Favorites” (look/layout.ts, look/favorites.ts) ----------
  // the overview layout (plan.panel) or the room screen layout (room.panel)
  const planRoom = (id: string): Room | undefined => ed.plan.rooms.find(x => x.id === id);
  const layout = (room: string | null = null): PanelCard[] =>
    room ? resolveLayout(planRoom(room)?.panel, ROOM_BUILTIN) : resolveLayout(ed.plan.panel);
  const favItems = (): Map<string, FavItem> =>
    new Map((ed.ha?.entities?.() || []).filter(x => FAV_DOMAINS.includes(x.domain)).map(x => [x.entity, x]));
  // overview: sections in layout order (reordered only when it changes), removed built-ins are hidden; “Favorites” get their own sections
  function applyLayout(): void {
    const cards = layout();
    const sb = $('.sidebar');
    const end = $('.room-panel');
    const all = favItems();
    for (const s of $$('.fav-panel')) if (!cards.some(c => c.id === s.dataset.card)) s.remove();
    const el = (c: PanelCard): HTMLElement => {
      // a card that is not “Favorites” is one of BUILTIN
      if (!isFav(c)) return $(BUILTIN.find(b => b.id === c.id)!.sel);
      let s = root.querySelector<HTMLElement>(`.fav-panel[data-card="${CSS.escape(c.id)}"]`);
      if (!s) {
        s = document.createElement('section');
        s.className = 'fav-panel';
        s.dataset.card = c.id;
        s.innerHTML = '<div class="section-head"><span></span></div><div class="tiles fav-tiles"></div>';
        sb.insertBefore(s, end);
      }
      return s;
    };
    const key = cards.map(c => c.id).join();
    if (sb.dataset.order !== key || cards.some(c => isFav(c) && !el(c).isConnected)) {
      for (const c of cards) sb.insertBefore(el(c), end);
      sb.dataset.order = key;
    }
    for (const b of BUILTIN) $(b.sel).classList.toggle('card-off', !cards.some(c => c.id === b.id));
    for (const c of cards.filter(isFav)) {
      const s = el(c);
      const items = favEntities(c, all);
      find(s, '.section-head span').textContent = c.title || t('Favorites');
      s.setAttribute('aria-label', c.title || t('Favorites'));
      s.classList.toggle('is-empty', !items.length);
      // a garage door's opener among them is known by its room (favTile), on whichever floor it is: the favorites are the
      // whole home's, and an opener of a floor not shown was a plain cover again, opening at one tap
      const rooms = items.some(item => item.domain === 'cover') ? model(true).rooms : [];
      const views = climateViews(ed.plan.panel);
      const html = items.map(item => favTile(item, rooms, views)).join('');
      const g = find(s, '.fav-tiles');
      if (g.dataset.html !== html) {
        g.dataset.html = html;
        g.innerHTML = html;
      }
    }
  }
  const favEntities = (c: FavCard, all = favItems()): FavItem[] =>
    c.entities.map(e => all.get(e) || {entity: e, name: e, domain: e.split('.')[0]});
  // A garage door's opener among the favorites is its own tile (garageTile): it asks before it opens and stops the door while
  // it runs (D-148). As a plain cover it opened at one tap and a tap while it ran turned it round, and its tile in "Devices"
  // is hidden while it is a favorite, so that was the only one left.
  function favTile(it: FavItem, rooms: LookRoom[], views: Record<string, ClimateCardView>): string {
    for (const room of it.domain === 'cover' ? rooms : []) {
      const contact = room.dev.contacts.find(candidate => candidate.entity === it.entity && candidate.opener);
      if (contact) return garageTile(contact, room);
    }
    // Climate devices keep their − and + on a custom card too: a tile only opened Home Assistant's window.
    if (it.domain === 'climate') return climateDevice(it.entity, it.name, views[it.entity] ?? 'row');
    if (it.domain === 'fan' || it.domain === 'humidifier') return airDevice(it);
    const v = favView(it, ed.ha?.entity?.(it.entity));
    const busy = pend.has(it.entity);
    const r = roomOfArea(ed.plan, it.area);
    return `<button class="tile ${escape(it.domain)}${v.on ? ' on' : ''}${v.off ? ' unavailable' : ''}" data-action="fav" data-id="${escape(it.entity)}"${r ? ` data-highlight="${escape(r.id)}"` : ''} ${v.action && !busy ? '' : 'disabled'}
      aria-label="${escape(it.name)}: ${escape(v.text)}"><span class="tile-chip">${icon(v.icon)}</span><span class="tile-text"><strong>${escape(it.name)}</strong><small>${escape(busy ? t('Sending command…') : v.text)}</small></span></button>`;
  }
  // tapping a “Favorites” tile: an HA command — the new state arrives via onState; sensor, lock, valve — the entity card in HA
  function favPress(id: string, b: HTMLElement): void {
    const it: FavItem = favItems().get(id) || {entity: id, name: id, domain: id.split('.')[0]};
    const x = ed.ha?.entity?.(id);
    const v = favView(it, x);
    if (v.action === 'info') {
      if (!ed.ha?.demo && ed.ha?.moreInfo) ed.ha.moreInfo(id);
      else if (b.dataset.highlight) flash([b.dataset.highlight]);
      return;
    }
    const c = favCommand(it, x, v.action);
    if (!c || pend.has(id)) return;
    pend.add(id);
    render();
    Promise.resolve(call(c[0], c[1], {entity_id: id})).finally(() => {
      pend.delete(id);
      render();
    });
  }
  // ---------- “Customize panel” — like the Android quick settings shade: the panel on the right, “Add to panel” slides out next to it ----------
  // Cards and devices are dragged from the shade into the panel, anything extra goes back; the panel holds the order. With a mouse — drag from anywhere,
  // with a finger — by long press (a short move scrolls). From the keyboard: the card handle + ↑ / ↓, “×” and “+”.
  // The “what is empty now” snapshot comes from the overview or room screen the settings were opened from (they are hidden in the settings)
  function openLayout(): void {
    const M = model();
    const empty = new Set<string>();
    const room = nav.current.level === 'room' ? cur() : null;
    if (room) {
      const r = M.rooms.find(x => x.id === room);
      if (!r) return;
      for (const [id, html] of Object.entries(roomParts(r, M))) if (!html.trim()) empty.add(id);
    } else {
      if (!homeSceneDevices(M).length) empty.add('scenes');
      if (!M.rooms.length) empty.add('rooms');
      for (const b of BUILTIN)
        if (
          ['controls', 'watch', 'vacuum', 'stats'].includes(b.id) &&
          $(b.sel).classList.contains('is-empty')
        )
          empty.add(b.id);
    }
    editing = null;
    drafts = {};
    lay = {
      cards: layout(room),
      empty,
      q: '',
      room,
      builtin: room ? ROOM_BUILTIN : BUILTIN,
      resetRoomOrder: false,
      views: climateViews((room ? planRoom(room) : ed.plan)?.panel),
    };
    ed.view.setGlow?.([]);
    render();
    layoutEditor();
    trayTop();
    $('.sidebar').scrollTop = 0;
  }
  // in the editor the mode panel hangs above the model — the shade starts below it (the HA card has none)
  function trayTop(): void {
    const m = document.getElementById('modes');
    const c = $('.map-card').getBoundingClientRect();
    const b = m?.getBoundingClientRect();
    const over = b && b.bottom > c.top && b.left < c.right && b.right > c.left ? b.bottom - c.top + 10 : 0;
    $('.layout-tray').style.setProperty('--tray-top', over ? Math.round(over) + 'px' : '');
  }
  addEventListener('resize', () => {
    if (lay) trayTop();
  });
  function closeLayout(): void {
    dragStop();
    leavePress();
    lay = null;
    render();
    $('.sidebar').scrollTop = 0;
  }
  function saveLayout(): void {
    // it runs only while “Customize panel” is open
    const draft = lay!;
    const v = layoutToSave(draft.cards, draft.builtin, draft.views);
    const o = draft.room ? planRoom(draft.room) : ed.plan;
    if (o) {
      if (draft.resetRoomOrder) saveRoomOrder(ed.plan, []);
      if (v) o.panel = v;
      else delete o.panel;
      ed.history.save(ed.plan);
    }
    closeLayout();
  }
  // A custom card just added (by + or a drop) is named at once: its title is selected, typing replaces it.
  function nameNewCard(before: Set<string>): void {
    const added = lay?.cards.find(card => isFav(card) && !before.has(card.id));
    if (!added) return;
    const input = root.querySelector<HTMLInputElement>(`[data-fav-title="${CSS.escape(added.id)}"]`);
    input?.focus({preventScroll: true});
    input?.select();
    input?.scrollIntoView({block: 'nearest'});
  }
  // while “Customize panel” is open (lay), and the card is one of its built-ins or “Favorites”
  const cardName = (c: PanelCard): string =>
    isFav(c) ? c.title || t('Favorites') : t(lay!.builtin.find(b => b.id === c.id)!.name);
  const xBtn = (a: string, id: string, label: string, from: string | null = ''): string =>
    `<button class="edit-x" data-action="${a}" data-id="${escape(id)}"${from ? ` data-from="${escape(from)}"` : ''} aria-label="${escape(label)}" title="${escape(label)}">${icon('close')}</button>`;
  const plusBtn = (a: string, id: string, label: string): string =>
    `<button class="edit-x" data-action="${a}" data-id="${escape(id)}" aria-label="${escape(label)}" title="${escape(label)}">${icon('plus')}</button>`;
  function tileOf(e: string, from: string): string {
    const x: FavItem = favItems().get(e) || {entity: e, name: e, domain: e.split('.')[0]};
    const ic = favView(x, {state: 'off', attributes: {}}).icon;
    return `<span class="edit-tile" data-drag="entity" data-id="${escape(e)}"${from ? ` data-from="${escape(from)}"` : ''}>${icon(ic)}<span>${escape(x.name)}</span>${from ? xBtn('tile-remove', e, t('Remove: {0}', x.name), from) : ''}</span>`;
  }
  function layoutGrip(id: string, name: string): string {
    return `<button class="layout-grip" data-grip="${escape(id)}" aria-label="${escape(t('Reorder: {0} (up and down arrows)', name))}" title="${escape(t('Drag'))}">${icon('grip')}</button>`;
  }

  // The gear of a card with something to press on it: its window (press-views.ts). Green: one of them has a view of its own.
  function cardGear(card: PanelCard): string {
    const scope = pressScope(card);
    if (!scope) return '';
    const isSet = scope.groups.some(({things}) => things.some(presses.isSet));
    const label = t('Settings: {0}', scope.title);
    return `<button class="edit-x${isSet ? ' set' : ''}" data-action="card-gear" data-id="${escape(card.id)}" aria-label="${escape(label)}" title="${escape(label)}">${icon('gear')}</button>`;
  }

  // Each climate device of a card in “Customize panel”: its name and its view, one line or the dial.
  function viewChoices(devices: {id: string; name: string}[], usual: ClimateCardView): string {
    const labels: Record<ClimateCardView, string> = {row: t('One line'), dial: t('Dial')};
    const option = (device: {id: string; name: string}, view: ClimateCardView): string => {
      const pressed = (lay!.views[device.id] ?? usual) === view;
      return `<button data-action="layout-view" data-id="${escape(device.id)}" data-view="${view}" aria-pressed="${pressed}" aria-label="${escape(device.name + ' · ' + labels[view])}" title="${escape(labels[view])}">${icon(view === 'row' ? 'oneline' : 'dial')}</button>`;
    };
    const lines = devices.map(
      device =>
        `<div class="edit-view"><span>${escape(device.name)}</span><div class="edit-view-options">${option(device, 'row')}${option(device, 'dial')}</div></div>`,
    );
    return lines.length ? `<div class="edit-views">${lines.join('')}</div>` : '';
  }
  // panel: cards are collapsed to a row (otherwise long lists cannot be dragged); “Favorites” shows its tiles and title right in the row
  function layoutEditor(): void {
    // it runs only while “Customize panel” is open
    const draft = lay!;
    const box = $('.layout-editor');
    const y = $('.sidebar').scrollTop;
    const rooms = draft.room ? model().rooms.filter(r => r.id === draft.room) : [];
    const custom = onCustomCard(draft.cards);
    const all = favItems();
    const builtinViews = (id: string): string => {
      if (id !== 'ac') return '';
      const devices = rooms.flatMap(r => climateOf(r, custom));
      const count = devices.length + rooms.flatMap(r => airOf(r, custom)).length;
      return viewChoices(devices, usualView(count));
    };
    const customViews = (c: FavCard): string => {
      const climate = favEntities(c, all).filter(item => item.domain === 'climate');
      return viewChoices(
        climate.map(item => ({id: item.entity, name: item.name})),
        'row',
      );
    };
    const card = (c: PanelCard): string => {
      // a card that is not “Favorites” is one of the built-ins
      const b = draft.builtin.find(x => x.id === c.id) as BuiltinCard;
      const name = cardName(c);
      const grip = layoutGrip(c.id, name);
      if (!isFav(c))
        return `<div class="edit-card" data-drag="card" data-id="${escape(c.id)}">${grip}<span class="mini-chip">${icon(b.icon)}</span>
        <span class="layout-text"><strong>${escape(name)}</strong><small>${escape(draft.empty.has(c.id) ? t('Empty now — hidden in the panel') : t(b.about))}</small></span>${cardGear(c)}${xBtn('layout-remove', c.id, t('Remove: {0}', name))}${builtinViews(c.id)}</div>`;
      return `<div class="edit-card fav" data-drag="card" data-id="${escape(c.id)}"><div class="edit-card-head">${grip}<span class="mini-chip">${icon('layers')}</span>
          <input class="edit-title" data-fav-title="${escape(c.id)}" value="${escape(c.title)}" placeholder="${escape(t('Card name'))}" maxlength="40" aria-label="${escape(t('Card name'))}">${cardGear(c)}${xBtn('layout-remove', c.id, t('Remove: {0}', name))}</div>
        <div class="edit-tiles" data-fav="${escape(c.id)}">${c.entities.map(e => tileOf(e, c.id)).join('') || `<span class="edit-tiles-empty">${escape(t('Drag devices here'))}</span>`}</div>${customViews(c)}</div>`;
    };
    const content =
      draft.cards.map(card).join('') ||
      `<p class="edit-empty">${escape(t('The panel is empty — drag a card here.'))}</p>`;
    // the rooms' own order (dragged on the strip or in “Rooms”) can be dropped here, on the overview's layout
    const roomOrderReset =
      !draft.room && !draft.resetRoomOrder && hasRoomOrder(ed.plan)
        ? `<button class="scene-reset" data-action="room-order-reset">${escape(t('Room order as on the plan'))}</button>`
        : '';
    box.innerHTML = `<p class="layout-hint">${escape(t('Drag cards and devices. Anything extra goes back to “Add to panel”.'))}</p>
      <div class="edit-cards">${content}</div>
      <div class="scene-editor-actions"><button class="all-off primary" data-action="layout-save">${escape(t('Done'))}</button><button class="all-off" data-action="layout-cancel">${escape(t('Cancel'))}</button></div>
      <button class="scene-reset" data-action="layout-reset">${escape(t('Restore default'))}</button>${roomOrderReset}`;
    $('.sidebar').scrollTop = y;
    tray();
  }
  // The window of a gear (D-162, press-views.ts): of a card and of a device in “Customize panel”, of what is picked in a step of the
  // editor. Over a step the panel itself is not shown: only the window is (.alone).
  // What the page showed when the window was opened, and shows again once it is closed; null: nothing is lent to the window.
  let pressFrom: PressFrom | null = null;
  // The floor the window asked for last is shown, or was not to be.
  let pressFloorShown: Promise<void> = Promise.resolve();
  const pressFloor = (): string | null =>
    ed.wholeHome?.() || ed.outsideLook?.() ? null : shownStorey(ed.plan).id;
  const presses = pressViews(ed, {
    box: () => $('.press-window'),
    floorShown: pressFloor,
    toFloor(floor, then) {
      const from = pressFrom;
      showForPress(
        nameOfFloor(floor),
        () => showFloor(floor),
        () => pressFrom === from && !from?.isLeaving && then(),
      );
    },
    thingOf: ({floor, room, device}) =>
      device === null ? roomThing(floor, room) : deviceThing(device, knownThings()),
    flyUsual({room, device}) {
      const shown = planRoom(room);
      if (!shown) return;
      if (device === null) focusRoom(shown);
      else flyToRoom(shown);
    },
    fly: flyAsSaved,
    leave: leavePress,
    outline: room => ed.view.setOutline?.(room),
    placed: placePress,
  });
  // The window is closed, or no longer to come: under its picture the page gets back the floor and the camera it had, so nothing is
  // seen to move. A floor on its way is waited for.
  function leavePress(): void {
    if (!pressFrom || pressFrom.isLeaving) return;
    pressFrom.isLeaving = true;
    presses.drop();
    placePress();
    void pressFloorShown.then(backFromPress);
  }
  function backFromPress(): void {
    const from = pressFrom;
    if (!from) return;
    if (from.floor === pressFloor()) return showAsBefore(from);
    const name = from.floor === null ? t('Whole home') : nameOfFloor(from.floor);
    showForPress(name, from.show, () => pressFrom === from && showAsBefore(from));
  }
  const homeViewText = (): string => JSON.stringify(ed.plan.view ?? null);
  function showAsBefore({floor, homeView, putViewBack, home, closed}: PressFrom): void {
    // the readings of the room opened come back to the wall they were on; the flight itself is not to be
    const room = planRoom(cur() ?? '');
    if (room) flyToRoom(room);
    else ed.setRoomView?.(null);
    ed.view.setOutline?.(cur());
    pressFrom = null;
    ed.insets3d?.();
    putViewBack();
    home.end();
    // the home was given another view in the window: the overview goes to it
    if (on && !room && floor !== null && homeViewText() !== homeView) ed.view.home();
    closed();
  }
  // The panel goes elsewhere, and the camera with it: the window is gone, the 3D is the page's again.
  function dropPress(): void {
    if (!pressFrom) return;
    presses.drop();
    pressFrom.home.end();
    pressFrom = null;
    placePress();
  }
  const nameOfFloor = (floor: string): string => storeysOf(ed.plan).find(({id}) => id === floor)?.name ?? '';
  // The 3D shows another floor or the whole home under the window; the panel stays where it is, its layout being changed too.
  function showForPress(name: string, show: () => void, then: () => void): void {
    const from = pressFrom;
    const change = (): void => {
      ed.setRoomView?.(null);
      ed.view.setOutline?.(null);
      show();
    };
    pressFloorShown = switchWithFeedback(ed, wait, name, () => {
      // the panel went elsewhere meanwhile
      if (!from || pressFrom !== from) return;
      if (ed.batchView) ed.batchView(change);
      else change();
      render();
      requestAnimationFrame(() => requestAnimationFrame(then));
    });
  }
  // closed: the window is gone again, and the page as it was.
  function openPress(scope: PressScope | null, closed: () => void): void {
    // the last window's floor is still coming back, or another one is coming
    if (!scope || pressFrom || !wait.hidden) return;
    // a view is set up from above
    if (insideShown) {
      stepOut();
      ed.view.inside.leave(false);
    }
    if (round) endRound();
    const floor = pressFloor();
    const show =
      floor !== null
        ? () => showFloor(floor)
        : ed.outsideLook?.()
          ? showOutside
          : () => ed.setWholeHome?.(true);
    pressFrom = {
      floor,
      show,
      homeView: homeViewText(),
      putViewBack: ed.view.keepView(),
      home: lendView(ed.view, host, HOME_SLOT),
      isLeaving: false,
      closed,
    };
    // over a step the panel was not drawn: its colours may be of another time
    theme();
    presses.open(scope);
  }
  // From a gear of “Customize panel”: once the window is closed the gear has the focus again. Its colour may be another then.
  function openPressFrom(gear: HTMLElement, scope: PressScope | null): void {
    const {action = '', id = ''} = gear.dataset;
    openPress(scope, () => {
      if (!lay) return;
      layoutEditor();
      const same = $$(`[data-action="${action}"]`).find(({dataset}) => dataset.id === id);
      same?.focus({preventScroll: true});
    });
  }
  // Dims what is round the window and moves the 3D into it; closed, the 3D is back on the page.
  function placePress(): void {
    const isOpen = presses.isOpen();
    $('.press-window').hidden = !isOpen;
    $('.press-shade').hidden = !isOpen;
    $('.main').inert = isOpen;
    host.hidden = !on && !isOpen;
    host.classList.toggle('pressing', isOpen);
    host.classList.toggle('alone', isOpen && !on);
    if (isOpen) pressFrom?.home.give();
    else pressFrom?.home.cover();
    ed.insets3d?.();
  }

  // A room as the window knows it, whichever floor is shown: `floor|room`.
  const onFloor = (id: string): string => (id.includes('|') ? id : `${shownStorey(ed.plan).id}|${id}`);
  const pressThing = (room: LookRoom, device: string | null, name: string, itsIcon: string): PressThing => ({
    room: onFloor(room.id),
    device,
    name,
    icon: itsIcon,
    moves: device === null,
  });
  const wholeRoom = (room: LookRoom): PressThing =>
    pressThing(room, null, room.name, ROOM_IC[room.kind] || 'home');
  // A floor itself, seen whole; the only one is the home. Its home view is the one “Save view” of the editor saves too.
  const wholeFloor = (floor: string): PressThing => ({
    room: null,
    device: null,
    name: hasStoreys(ed.plan) ? t('Whole floor') : t('Whole home'),
    icon: 'home',
    moves: true,
    whole: floor,
  });
  const lampThings = (room: LookRoom): PressThing[] =>
    room.lamps.map(lamp =>
      pressThing(room, lampById(lamp.id)?.entity ?? lamp.id, lamp.name, lampIcon(lamp.form, lamp.opt)),
    );
  const climateThings = (room: LookRoom): PressThing[] =>
    room.climate.map(device => pressThing(room, device.id, device.name, device.heater ? 'flame' : 'wind'));
  const airThings = (room: LookRoom): PressThing[] =>
    (room.dev.air ?? []).map(device => pressThing(room, device.entity, device.name, 'fan'));
  const coverThings = (room: LookRoom): PressThing[] =>
    room.covers.map(cover => pressThing(room, cover.entity, cover.name, cover.blind ? 'blind' : 'curtain'));
  const switchThings = (room: LookRoom): PressThing[] => [
    ...room.dev.contacts
      .filter(contact => contact.opener)
      .map(contact => pressThing(room, contact.entity, contact.name, 'garage')),
    ...room.dev.switches.map(device => pressThing(room, device.entity, device.name, device.icon)),
  ];
  const robotThings = (): PressThing[] =>
    vacOf(model()).map(robot => ({
      room: robot.room && onFloor(robot.room),
      device: robot.entity,
      name: robot.name,
      icon: 'vacuum',
      moves: true,
    }));
  // A room by its floor and its own id; a room the panel does not list: by the plan.
  function roomThing(floor: string, id: string): PressThing {
    const listed = model(true).rooms.find(room => onFloor(room.id) === `${floor}|${id}`);
    if (listed) return wholeRoom(listed);
    const name = storeyRooms(ed.plan, floor).find(room => room.id === id)?.name || t('Room');
    return {room: `${floor}|${id}`, device: null, name, icon: 'home', moves: true};
  }
  // Every device pressed on the cards made from the home: its room and icon are known.
  const knownThings = (): PressThing[] => [
    ...robotThings(),
    ...model(true).rooms.flatMap(room =>
      [lampThings, climateThings, airThings, coverThings, switchThings].flatMap(thingsIn => thingsIn(room)),
    ),
  ];
  // Every floor of the home, the one shown first.
  function floorsFromShown(): string[] {
    const {id: shown} = shownStorey(ed.plan);
    const all = storeysOf(ed.plan).map(({id}) => id);
    return [shown, ...all.filter(id => id !== shown)];
  }
  // The room of a Home Assistant area, on whichever floor it is.
  function placeOfArea(area: string | null | undefined): {floor: string; room: Room} | null {
    for (const floor of floorsFromShown()) {
      const room = roomOfArea({rooms: storeyRooms(ed.plan, floor)}, area);
      if (room) return {floor, room};
    }
    return null;
  }
  // The same as one name, `floor|room`; null: no room of the plan.
  function roomIdOfArea(area: string | null | undefined): string | null {
    const place = placeOfArea(area);
    return place && `${place.floor}|${place.room.id}`;
  }
  // A device by its entity alone, in its room when it has one.
  function deviceThing(entity: string, known: PressThing[]): PressThing {
    const listed = known.find(({device}) => device === entity);
    if (listed) return listed;
    const item = favItems().get(entity) ?? {entity, name: entity, domain: entity.split('.')[0]};
    return {
      room: roomIdOfArea(item.area),
      device: entity,
      name: item.name,
      icon: favView(item, {state: 'off', attributes: {}}).icon,
      moves: false,
    };
  }
  // The room of a thing with what is pressed in it, the room itself first; others: more of it that the panel's own cards do not
  // have. A thing of no room is there with the others alone.
  function roomScope(first: PressThing, known: PressThing[], others: PressThing[] = []): PressScope {
    const [floor, id] = first.room?.split('|') ?? [];
    const own =
      id === undefined ? [] : [roomThing(floor, id), ...known.filter(({room}) => room === first.room)];
    const things = [...own];
    for (const thing of [...others, first])
      if (!things.some(({device}) => device === thing.device)) things.push(thing);
    const [room] = own;
    return {
      title: room?.name ?? t('No room'),
      icon: room?.icon ?? first.icon,
      groups: [{name: '', things}],
      // the room itself is another object here than the one asked for
      first: things.find(({device}) => device === first.device)!,
    };
  }
  // The same for what is picked in a step of the editor.
  function targetScope({room, device}: PressTarget): PressScope {
    const known = knownThings();
    const {id: floor} = shownStorey(ed.plan);
    if (device === null) return roomScope(roomThing(floor, room ?? ''), known);
    const thing = deviceThing(device, known);
    // a device the panel does not list and Home Assistant gives no room stands in the room it was picked in
    return roomScope(thing.room || !room ? thing : {...thing, room: `${floor}|${room}`}, known);
  }
  // The same for a device of “Add to panel”: with everything the list has in its room.
  function trayScope(entity: string): PressScope {
    const known = knownThings();
    const room = roomIdOfArea(favItems().get(entity)?.area);
    const sameRoom = trayItems().filter(item => roomIdOfArea(item.area) === room);
    return roomScope(
      deviceThing(entity, known),
      known,
      sameRoom.map(item => deviceThing(item.entity, known)),
    );
  }
  // What is pressed on a card, for its gear's window; null: nothing that the 3D could answer.
  function pressScope(card: PanelCard): PressScope | null {
    const groups = pressGroups(card).filter(({things}) => things.length > 0);
    const things = groups.flatMap(group => group.things);
    if (!things.length) return null;
    const itsIcon = isFav(card) ? 'layers' : lay!.builtin.find(({id}) => id === card.id)!.icon;
    return {title: cardName(card), icon: itsIcon, groups, first: things.find(presses.isSet) ?? things[0]};
  }
  function pressGroups(card: PanelCard): PressGroup[] {
    if (isFav(card)) {
      const known = knownThings();
      return [{name: '', things: card.entities.map(entity => deviceThing(entity, known))}];
    }
    const rooms = roomButtons(model().rooms);
    const inRoom = (thingsIn: (room: LookRoom) => PressThing[]): PressGroup[] => [
      {name: '', things: rooms.filter(({id}) => id === lay!.room).flatMap(thingsIn)},
    ];
    if (lay!.room) {
      if (card.id === 'lights') return inRoom(lampThings);
      if (card.id === 'ac') return inRoom(room => [...climateThings(room), ...airThings(room)]);
      if (card.id === 'covers') return inRoom(coverThings);
      return card.id === 'switches' ? inRoom(switchThings) : [];
    }
    if (card.id === 'rooms') {
      const floors = [...new Set(rooms.map(({id}) => onFloor(id).split('|')[0]))];
      return floors.map(floor => ({
        name: floors.length > 1 ? nameOfFloor(floor) : '',
        things: [
          wholeFloor(floor),
          ...rooms.filter(({id}) => onFloor(id).startsWith(floor + '|')).map(wholeRoom),
        ],
      }));
    }
    if (card.id === 'controls')
      return rooms.map(room => ({
        name: room.name,
        things: [...lampThings(room), ...coverThings(room), ...climateThings(room)],
      }));
    return card.id === 'vacuum' ? [{name: '', things: robotThings()}] : [];
  }
  // shade: removed built-in cards and a new “Favorites”, below — HA entities by plan room (those already on the panel are not shown;
  // in room settings the room's devices come first)
  // The devices and scenes of the list, those on no card of one's own, by name.
  function trayItems(): FavItem[] {
    // it runs only while “Customize panel” is open
    const used = new Set(lay!.cards.filter(isFav).flatMap(card => card.entities));
    return [...favItems().values()]
      .filter(item => !used.has(item.entity))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
  }
  // The gear of a device in the list: the same window as its card's gear opens, on this device.
  function trayGear(item: FavItem, isSet: boolean): string {
    const label = t('What a press on the dashboard does');
    return `<button class="edit-x${isSet ? ' set' : ''}" data-action="tray-gear" data-id="${escape(item.entity)}" aria-label="${escape(`${item.name}: ${label}`)}" title="${escape(label)}">${icon('gear')}</button>`;
  }
  function tray(): void {
    // it runs only while “Customize panel” is open
    const draft = lay!;
    const box = $('.layout-tray');
    const y = box.scrollTop;
    const {id: shown} = shownStorey(ed.plan);
    const withView = new Set(savedPresses(ed.plan).map(({device}) => device));
    const groups = new Map<string, {name: string; list: FavItem[]}>();
    for (const x of trayItems()) {
      const place = placeOfArea(x.area);
      const k = roomIdOfArea(x.area) ?? '';
      if (!groups.has(k)) {
        const name = place ? place.room.name || ed.areaName?.(place.room.area) || '' : t('No room');
        // homes have a bathroom on every floor: a room of another floor is named with it
        const floorName = place && place.floor !== shown ? nameOfFloor(place.floor) : '';
        groups.set(k, {name: [name, floorName].filter(Boolean).join(' · '), list: []});
      }
      groups.get(k)!.list.push(x); // set just above
    }
    const ownFirst = draft.room ? onFloor(draft.room) : null;
    const byFloor = floorsFromShown().flatMap(floor =>
      storeyRooms(ed.plan, floor).map(room => `${floor}|${room.id}`),
    );
    const order = [...new Set([...(ownFirst ? [ownFirst] : []), ...byFloor, ''])].filter(k => groups.has(k));
    const cards = addable(draft.cards, draft.builtin)
      .map(id => {
        const b = draft.builtin.find(x => x.id === id);
        // a card of one's own (“Favorites” in the plan's terms): named so that it reads as a card for anything, not a list of
        // favourites (issue #1: a user asked for a “Climate” card, not knowing this one could be it)
        const name = b ? t(b.name) : t('Custom card');
        return `<div class="tray-card" data-drag="new" data-id="${id}"><span class="mini-chip">${icon(b ? b.icon : 'layers')}</span><span class="layout-text"><strong>${escape(name)}</strong>
        <small>${escape(b ? t(b.about) : t('Any HA devices, scenes and scripts. Name it: Climate, Kitchen…'))}</small></span>${plusBtn('tray-add', id, t('Add: {0}', name))}</div>`;
      })
      .join('');
    box.innerHTML = `<div class="tray-head"><strong>${escape(t('Add to panel'))}</strong><small>${escape(t('Drag to the panel or tap +'))}</small></div>
      <div class="section-label">${escape(t('Cards'))}</div><div class="tray-cards">${cards}</div>
      <div class="section-label">${escape(t('Devices and scenes'))}</div>
      <input class="fav-search" type="search" data-tray-search value="${escape(draft.q)}" placeholder="${escape(t('Search: name or room'))}" aria-label="${escape(t('Find a device'))}">
      ${
        order
          .map(k => {
            const g = groups.get(k)!; // order lists only the groups there are
            return `<div class="tray-group" data-q="${escape(g.name.toLowerCase())}"><div class="tray-group-name">${escape(g.name)}</div><div class="tray-tiles">${g.list
              .map(
                x =>
                  `<span class="edit-tile" data-drag="entity" data-id="${escape(x.entity)}" data-q="${escape((x.name + ' ' + x.entity + ' ' + g.name).toLowerCase())}">${icon(favView(x, {state: 'off', attributes: {}}).icon)}<span>${escape(x.name)}</span>${trayGear(x, withView.has(x.entity))}${plusBtn('tray-add-entity', x.entity, t('Add: {0}', x.name))}</span>`,
              )
              .join('')}</div></div>`;
          })
          .join('') || `<p class="layout-hint">${escape(t('Everything is already on the panel.'))}</p>`
      }`;
    filterTray();
    box.scrollTop = y;
  }
  function filterTray(): void {
    // it runs only while “Customize panel” is open
    const draft = lay!;
    const q = draft.q.trim().toLowerCase();
    for (const g of $$('.tray-group')) {
      let any = false;
      for (const x of g.querySelectorAll<HTMLElement>('.edit-tile')) {
        const ok = !q || (x.dataset.q as string).includes(q); // every tile in the shade has data-q
        x.hidden = !ok;
        any ||= ok;
      }
      g.hidden = !any;
    }
  }
  // ----- dragging: a ghost is dragged; the drop spot is a line between cards or between “Favorites” tiles; the shade — remove -----
  function dragStop(): void {
    if (!dnd) return;
    clearTimeout(dnd.timer);
    cancelAnimationFrame(dnd.raf as number); // none before the first frame: nothing to cancel
    dnd.ghost?.remove();
    dnd.el.classList.remove('dragging');
    root.querySelector<HTMLElement>('.drop-slot')?.remove();
    for (const n of $$('.drop-on,.drop-remove')) n.classList.remove('drop-on', 'drop-remove');
    dnd = null;
  }
  function dragBegin(): void {
    // it runs only while something is dragged
    const drag = dnd!;
    const r = drag.el.getBoundingClientRect();
    const s = $('.shell').getBoundingClientRect();
    const g = drag.el.cloneNode(true) as HTMLElement; // a copy of an element is one
    g.classList.add('drag-ghost');
    g.style.width = r.width + 'px';
    $('.shell').append(g);
    drag.ghost = g;
    drag.dx = drag.x - r.left;
    drag.dy = drag.y - r.top;
    drag.shell = s;
    drag.started = true;
    drag.el.classList.add('dragging');
    if (drag.touch) navigator.vibrate?.(12);
    dragAt();
    scrollLoop();
  }
  function slot(parent: HTMLElement, before: HTMLElement | null, cls: string): void {
    let n = root.querySelector<HTMLElement>('.drop-slot');
    if (!n) {
      n = document.createElement('i');
    }
    n.className = 'drop-slot ' + cls;
    if (n.parentElement !== parent || n.nextElementSibling !== before) parent.insertBefore(n, before);
  }
  function dragAt(): void {
    // it runs only while something is dragged
    const drag = dnd!;
    const {x, y} = drag;
    // dragBegin set the ghost and the offsets: it starts every drag before dragAt
    drag.ghost!.style.left = x - drag.dx! - drag.shell!.left + 'px';
    drag.ghost!.style.top = y - drag.dy! - drag.shell!.top + 'px';
    for (const n of $$('.drop-on,.drop-remove')) n.classList.remove('drop-on', 'drop-remove');
    const hit = root.elementFromPoint(x, y);
    const fromPanel = drag.kind === 'card' || (drag.kind === 'entity' && drag.from);
    drag.target = null;
    if (hit?.closest('.layout-tray')) {
      root.querySelector<HTMLElement>('.drop-slot')?.remove();
      if (fromPanel) {
        drag.target = {zone: 'tray'};
        $('.layout-tray').classList.add('drop-remove');
      }
      return;
    }
    const tiles = drag.kind === 'entity' && hit?.closest<HTMLElement>('.edit-tiles');
    if (tiles) {
      const list = [...tiles.querySelectorAll<HTMLElement>('.edit-tile')].filter(n => n !== drag.el);
      // the spot among tiles follows reading order: a row above or to the left of the cursor
      let i = 0;
      for (const n of list) {
        const b = n.getBoundingClientRect();
        if (b.bottom < y || (b.top <= y && b.left + b.width / 2 < x)) i++;
      }
      tiles.classList.add('drop-on');
      slot(tiles, list[i] || null, 'slot-tile');
      drag.target = {zone: 'fav', id: tiles.dataset.fav, index: i};
      return;
    }
    const panel = hit?.closest('.layout-editor');
    if (panel) {
      const wrap = $('.edit-cards');
      const list = [...wrap.querySelectorAll<HTMLElement>('.edit-card')].filter(n => n !== drag.el);
      let i = 0;
      for (const n of list) {
        const b = n.getBoundingClientRect();
        if (b.top + b.height / 2 < y) i++;
      }
      slot(wrap, list[i] || null, 'slot-card');
      drag.target = {zone: 'cards', index: i};
      return;
    }
    root.querySelector<HTMLElement>('.drop-slot')?.remove();
  }
  // at the edge of the panel or shade — scroll while held
  function scrollLoop(): void {
    if (!dnd?.started) return;
    const hit = root.elementFromPoint(dnd.x, dnd.y);
    const box = hit?.closest('.layout-tray') || hit?.closest('.sidebar');
    if (box) {
      const b = box.getBoundingClientRect();
      const edge = 48;
      const v =
        dnd.y < b.top + edge
          ? -(b.top + edge - dnd.y) / 3
          : dnd.y > b.bottom - edge
            ? (dnd.y - b.bottom + edge) / 3
            : 0;
      if (v) {
        box.scrollTop += v;
        dragAt();
      }
    }
    dnd.raf = requestAnimationFrame(scrollLoop);
  }
  function dragDrop(): void {
    // it runs only while something is dragged, and so “Customize panel” is open
    const d = dnd!;
    const draft = lay!;
    const tg = d.target;
    dragStop();
    if (!tg) return;
    const T = t('Custom card');
    const before = new Set(draft.cards.map(c => c.id));
    if (tg.zone === 'tray') {
      if (d.kind === 'card') draft.cards = draft.cards.filter(c => c.id !== d.id);
      else if (d.kind === 'entity' && d.from) draft.cards = removeEntity(draft.cards, d.id, d.from);
    } else if (tg.zone === 'fav' && d.kind === 'entity')
      draft.cards = placeEntity(draft.cards, d.id, tg.id, tg.index, d.from);
    else if (tg.zone === 'cards') {
      if (d.kind === 'card')
        draft.cards = placeCard(
          draft.cards,
          // a dragged card is one of the draft's
          draft.cards.find(c => c.id === d.id)!,
          tg.index,
        );
      else if (d.kind === 'new')
        draft.cards = placeCard(
          draft.cards,
          d.id === 'entities' ? newFav(draft.cards, T) : {id: d.id},
          tg.index,
        );
      else draft.cards = entityCard(draft.cards, d.id, tg.index, T, d.from);
    }
    layoutEditor();
    nameNewCard(before);
  }
  onRoot('pointerdown', e => {
    if (!lay || e.button > 0 || !e.isPrimary) return;
    // the events here come from our elements
    const el = (e.target as Element).closest?.<HTMLElement>('[data-drag]');
    if (!el || (e.target as Element).closest('button:not(.layout-grip),input')) return;
    dnd = {
      el,
      // every [data-drag] element has its kind and id
      kind: el.dataset.drag as string,
      id: el.dataset.id as string,
      from: el.dataset.from || null,
      pid: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      touch: e.pointerType === 'touch',
      started: false,
    };
    // finger — long press (as on Android), mouse — a move of a couple of pixels
    if (dnd.touch)
      dnd.timer = setTimeout(() => {
        if (dnd && !dnd.started) dragBegin();
      }, 300);
    else e.preventDefault();
  });
  onRoot('pointermove', e => {
    if (!dnd || e.pointerId !== dnd.pid) return;
    dnd.x = e.clientX;
    dnd.y = e.clientY;
    if (!dnd.started) {
      const far = Math.hypot(dnd.x - dnd.sx, dnd.y - dnd.sy);
      if (dnd.touch) {
        if (far > 8) dragStop();
      } else if (far > 4) dragBegin();
      return;
    }
    e.preventDefault();
    dragAt();
  });
  onRoot('pointerup', e => {
    if (!dnd || e.pointerId !== dnd.pid) return;
    if (dnd.started) dragDrop();
    else dragStop();
  });
  onRoot('pointercancel', e => {
    if (dnd && e.pointerId === dnd.pid) dragStop();
  });
  // while dragging with a finger the page does not scroll
  onRoot(
    'touchmove',
    e => {
      if (dnd?.started) e.preventDefault();
    },
    {passive: false},
  );
  onRoot('contextmenu', e => {
    if (lay && (e.target as Element).closest?.('[data-drag]')) e.preventDefault();
  });
  // from the keyboard: the card handle + arrows
  onRoot('keydown', e => {
    const g = (e.target as Element).closest?.<HTMLElement>('[data-grip]');
    if (!lay || !g || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const direction = e.key === 'ArrowUp' ? -1 : 1;
    // a grip has its card's id
    const id = g.dataset.grip as string;
    lay.cards = move(lay.cards, id, direction);
    layoutEditor();
    $(`[data-grip="${CSS.escape(id)}"]`).focus();
  });

  // ---------- weather and scenes — as in 3d_floor/card.js (updateWeather, scenes-panel, renderSceneEditor, runScene) ----------
  // current weather to the right of the title, the forecast strip below it; no weather in HA — neither is shown
  function weather(): void {
    const now = Date.now();
    const weather = ed.ha?.weather?.();
    const w = weather ? {...weather, ...ed.island?.sunTimes(now)} : null;
    const cur = weatherNow(w, now);
    const box = $('.weather-now');
    const bar = $('.forecast');
    box.hidden = !cur;
    if (cur) {
      find(box, '.weather-icon').innerHTML = cur.icon === 'unknown' ? '' : icon(cur.icon);
      find(box, '.weather-temp').textContent = degrees(cur.temperature);
      find(box, '.weather-label').textContent = cur.label;
      box.title = cur.feels != null ? t('{0}, feels like {1}', cur.label, degrees(cur.feels)) : cur.label;
      box.setAttribute(
        'aria-label',
        t('Outside {0}, {1}', degrees(cur.temperature), cur.label.toLowerCase()),
      );
    }
    const slots = forecastSlots(w, now);
    bar.hidden = !slots.length;
    bar.innerHTML = slots
      .map(
        s => `<div class="forecast-cell ${s.kind}" role="listitem" aria-label="${escape(s.label)}: ${escape(s.temperature || s.text)}">
      <small>${escape(s.label)}</small>${s.icon === 'unknown' ? '<svg></svg>' : icon(s.icon)}<b>${escape(s.temperature || s.text)}</b></div>`,
      )
      .join('');
  }
  const settings = (): SceneSettings => ed.plan.scenes || {};
  // The devices a scene acts on: every floor's, whichever the panel shows. The scenes are the whole home's (plan.scenes):
  // "Away" turned off the floor shown only, and a scene saved there dropped what it did on the other floors. `shown`: the
  // panel's model, taken as it is when it is the whole home already.
  function homeSceneDevices(shown?: LookModel): SceneDevice[] {
    const wholeShown = shown && (!hasStoreys(ed.plan) || ed.wholeHome?.());
    return sceneDevices((wholeShown ? shown : model(true)).rooms);
  }
  // scene buttons: nothing to control — no section; the tooltip says what it does (a customized one — how many actions)
  function scenes(M: LookModel): void {
    const D = homeSceneDevices(M);
    const S = settings();
    $('.scenes-panel').hidden = !D.length;
    for (const b of $$<HTMLButtonElement>('[data-action="scene-run"],[data-action="scene-edit"]'))
      b.disabled = busy;
    for (const b of $$('[data-action="scene-run"]')) {
      const s = SCENES.find(x => x.id === b.dataset.id)!; // the buttons are made from SCENES
      b.title = S[s.id]
        ? t('Custom scene · actions: {0}', scenePlan(s.id, D, S[s.id]).length)
        : t(s.description);
    }
  }
  // “Customize”: scene tabs, an action for each device grouped by room
  function sceneEditor(): void {
    const M = model(true);
    const D = sceneDevices(M.rooms);
    const d = drafts[editing!]; // the editor shows the open scene
    const opts = (k: string): Array<[string, string]> =>
      k === 'cover'
        ? [
            ['keep', t('No change')],
            ['open', t('Open|verb')],
            ['close', t('Close')],
          ]
        : [
            ['keep', t('No change')],
            ['on', k === 'ac' ? t('Turn on (last mode)') : t('Turn on')],
            ['off', t('Turn off')],
          ];
    const device = (x: SceneDevice): string =>
      `<div class="scene-device"><label>${escape(x.name || x.id)}<select data-scene-device="${escape(x.key)}">${opts(
        x.kind,
      )
        .map(
          ([v, l]) =>
            `<option value="${v}"${d[x.key]?.action === v ? ' selected' : ''}>${escape(l)}</option>`,
        )
        .join('')}</select></label></div>`;
    $('.scene-editor').innerHTML =
      `<div class="scene-tabs" role="tablist" aria-label="${escape(t('Scene'))}">${SCENES.map(
        s =>
          `<button role="tab" data-action="scene-tab" data-id="${s.id}" aria-selected="${s.id === editing}">${icon(s.icon)}<span>${escape(t(s.name))}</span></button>`,
      ).join('')}</div>
      <p>${escape(t('Choose an action for each device. “No change” leaves it out of the scene.'))}</p>
      ${M.rooms
        .map(r => {
          const L = D.filter(x => x.room === r.id);
          return L.length
            ? `<fieldset><legend>${escape(r.short)}</legend>${L.map(device).join('')}</fieldset>`
            : '';
        })
        .join('')}
      <div class="scene-editor-actions"><button class="all-off primary" data-action="scene-save">${escape(t('Save'))}</button><button class="all-off" data-action="scene-cancel">${escape(t('Cancel'))}</button></div>
      <button class="scene-reset" data-action="scene-reset">${escape(t('Restore default actions'))}</button>`;
  }
  function openScene(id: string): void {
    if (!drafts[id]) drafts[id] = sceneDraft(id, homeSceneDevices(), settings()[id]);
    editing = id;
    ed.view.setGlow?.([]);
    render();
    sceneEditor();
    $('.sidebar').scrollTop = 0;
  }
  function closeEditor(): void {
    editing = null;
    drafts = {};
    render();
    $('.sidebar').scrollTop = 0;
  }
  // the plan stores only actions (no “No change”); if they match the defaults — no setting, the scene follows the plan again
  function saveScenes(): void {
    const D = homeSceneDevices();
    const S = {...settings()};
    for (const [id, d] of Object.entries(drafts)) {
      // without “No change”, what is left are the actions
      const keep = Object.fromEntries(Object.entries(d).filter(([, v]) => v.action !== 'keep')) as Record<
        string,
        SceneSetting
      >;
      if (JSON.stringify(d) === JSON.stringify(sceneDraft(id, D))) delete S[id];
      else S[id] = keep;
    }
    if (Object.keys(S).length) ed.plan.scenes = S;
    else delete ed.plan.scenes;
    ed.history.save(ed.plan);
    closeEditor();
  }
  // running: lights — plan lamps right away, curtains and air conditioners — via HA commands; the result shows under the buttons, stays a while and goes away
  async function runScene(id: string): Promise<void> {
    if (busy || !SCENES.some(s => s.id === id)) return;
    const out = $('.scene-result');
    const steps = scenePlan(id, homeSceneDevices(), settings()[id]);
    // Nothing to send: said so, and where to choose, instead of "Completed" over nothing done. "Home" finds the hallway and the
    // kitchen by their names, and names in a language it does not know (a Turkish home, 2026-12-15) left it nothing to turn on.
    if (!steps.length) {
      clearTimeout(resultT);
      const homeFoundNothing = id === 'home' && !settings()[id];
      out.textContent = homeFoundNothing
        ? t('No hallway or kitchen found to light. Pick the lights in “Customize”.')
        : t('Nothing to change. Pick what it does in “Customize”.');
      resultT = setTimeout(() => {
        out.textContent = '';
      }, SCENE_NOTHING_TO_DO_MS);
      return;
    }
    busy = true;
    clearTimeout(resultT);
    out.textContent = t('Sending commands…');
    render();
    let lights = 0;
    const r = await executeScene(steps, async (s: SceneStep): Promise<boolean | undefined> => {
      if (s.kind === 'light') {
        // a lamp of any floor (homeSceneDevices)
        const L = lampById(s.id);
        if (!L) return false;
        if (!haLamp(L)) lights++;
        return lampCmd(L, s.action === 'on');
      }
      if (s.kind === 'cover')
        return call('cover', s.action === 'open' ? 'open_cover' : 'close_cover', {entity_id: s.id});
      return call('climate', s.action === 'on' ? 'turn_on' : 'turn_off', {entity_id: s.id});
    });
    busy = false;
    if (lights) ed.history.save(ed.plan);
    if (!on) return;
    out.textContent = [
      ed.ha?.demo ? t('Done') : t('Completed'),
      r.sent ? t('Commands sent: {0}', r.sent) : null,
      r.unchanged ? t('Already set: {0}', r.unchanged) : null,
      r.skipped ? t('Skipped: {0} (unavailable or busy)', r.skipped) : null,
      r.failed ? t('Errors: {0}. You can run it again.', r.failed) : null,
    ]
      .filter(Boolean)
      .join(' · ');
    render();
    resultT = setTimeout(
      () => {
        out.textContent = '';
      },
      r.failed ? 20000 : 8000,
    );
  }

  // ---------- room screen — as in 3d_floor/card.js (renderMetrics, renderAC, renderCoverTile, renderLightTile, renderExtras) ----------
  // the digits as is (num treats undefined as it did null: d == null)
  const num = (v: number): string => fmtNum(Math.round(v * 10) / 10, undefined, {grouping: 'auto'});
  function metrics(r: LookRoom, M: LookModel, mapTemperature?: MapTemperature): string {
    const c = M.climate[r.id];
    const ent = {temperature: r.sens.t?.entity, humidity: r.sens.h?.entity, co2: r.sens.co2?.entity};
    const card = (key: keyof RoomReadings): string => {
      const measurement = c[key];
      if (measurement == null) return '';
      const spec = METRICS[key];
      // The map label already includes the home's unit and its precise reading.
      const mapped = key === 'temperature' ? mapTemperature : undefined;
      const value = mapped ? mapped.text : key === 'temperature' ? num(measurement) : String(measurement);
      const colour = metricColor(key, measurement);
      const unit = mapped
        ? mapped.unit
        : key === 'temperature'
          ? ed.sensorCtx().sensors.find(s => s.entity === ent.temperature)?.unit || spec.unit
          : spec.unit;
      const path = sparkline(hist(ent[key]), {width: 160, height: 46, pad: 4, span: spec.span});
      return `<div class="metric-card ${key === 'co2' ? 'wide' : ''}" style="--metric:${colour}">
        <div class="metric-top"><span>${escape(t(spec.label))}</span>${icon(spec.icon)}</div>
        <div class="metric-value"><b data-climate="${key}">${escape(value)}</b><small>${escape(unit)}</small></div>
        ${path ? `<svg class="metric-graph" viewBox="0 0 160 46" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="metric-fill" d="${path.area}"/><path class="metric-line" d="${path.line}"/></svg>` : ''}</div>`;
    };
    const cards = card('temperature') + card('humidity') + card('co2');
    if (!cards) return '';
    return `<section class="metrics" aria-label="${escape(t('Climate|indoor'))}: ${escape(r.short)}">${cards}</section>
      <p class="metrics-note">${escape(ed.ha?.demo ? t('Demo data · Home Assistant not connected') : t('Home Assistant sensors'))}</p>`;
  }
  const expandedClimate = new Set<string>();
  // What the room's own custom cards hold stays there, so no device is shown twice.
  const onCustomCard = (cards: PanelCard[]): Set<string> =>
    new Set(cards.filter(isFav).flatMap(card => card.entities));
  // One device alone in "Heating & air" has room for its dial; several are one line each.
  const usualView = (count: number): ClimateCardView => (count > 1 ? 'row' : 'dial');
  const airOf = (r: LookRoom, custom: Set<string>): HaDevice[] =>
    (r.dev.air ?? []).filter(device => !custom.has(device.entity));
  const climateOf = (r: LookRoom, custom: Set<string>): LookClimate[] =>
    r.climate.filter(device => !custom.has(device.id));
  function acs(r: LookRoom): string {
    const custom = onCustomCard(layout(r.id));
    const air = airOf(r, custom);
    const climate = climateOf(r, custom);
    const views = climateViews(planRoom(r.id)?.panel);
    const usual = usualView(climate.length + air.length);
    return (
      climate.map(device => climateDevice(device.id, device.name, views[device.id] ?? usual)).join('') +
      air.map(airDevice).join('')
    );
  }
  function climateDevice(id: string, name: string, view: ClimateCardView): string {
    const state = stateNow(id);
    const remote = thermostatState(state);
    const full = renderAC({id, name}, remote, false, !!ed.ha?.demo);
    if (view === 'dial') return full;
    const a = acView(state);
    const band =
      remote.low == null || remote.high == null ? '' : ' · ' + num(remote.low) + '–' + num(remote.high) + '°';
    const current = a.current != null ? ' · ' + num(a.current) + '°' : '';
    const open = expandedClimate.has(id);
    const summary = climateRow(
      id,
      name,
      (acStatus(remote) ?? '') + (remote.on ? band : '') + current,
      a.ok,
      a.on,
      a.temp != null ? num(a.temp) + '°' : '',
      remote.canTemperature && a.temp != null && a.temp > remote.min,
      remote.canTemperature && a.temp != null && a.temp < remote.max,
      climateColor(remote),
      open,
      '',
      remote.canPower,
    );
    return summary + (open ? full : '');
  }
  function airDevice(device: Pick<HaDevice, 'entity' | 'name' | 'domain'>): string {
    const state = stateNow(device.entity);
    const ok = state?.state === 'on' || state?.state === 'off';
    const on = state?.state === 'on';
    const waits = state?.attributes.percentage === 0 || humidityView(state).action === 'idle';
    const setting = airSetting(device.entity, state);
    const humidity = device.domain === 'humidifier' ? humidityView(state) : null;
    const status = humidity
      ? humidityStatus(humidity)
      : on && state?.attributes.percentage === 0
        ? t('Idle|climate')
        : !ok
          ? t('Unavailable')
          : on
            ? t('On|entity')
            : t('Off|entity');
    const current = ok ? state?.attributes.current_humidity : undefined;
    const fan = device.domain === 'fan' ? fanOptions(state) : null;
    const modes = fan ? fan.presets : humidityModes(state);
    const mode = fan && on ? state?.attributes.preset_mode : humidity?.mode;
    const choice = (
      field: string,
      label: string,
      value: string | undefined,
      options: string[],
      labels: string[] = options,
    ): string =>
      `<label class="ac-option">${escape(label)}<select data-air-option="${field}" data-id="${escape(device.entity)}" aria-label="${escape(device.name + ' · ' + label)}">
        ${value && options.includes(value) ? '' : `<option disabled selected>${escape(value || '—')}</option>`}
        ${options.map((option, index) => `<option value="${escape(option)}" ${option === value ? 'selected' : ''}>${escape(labels[index])}</option>`).join('')}
        </select></label>`;
    const selector = [
      modes.length ? choice('mode', t('Mode'), mode, modes) : '',
      fan?.oscillation
        ? choice(
            'oscillation',
            t('Oscillation'),
            state?.attributes.oscillating?.toString(),
            ['true', 'false'],
            [t('On|entity'), t('Off|entity')],
          )
        : '',
      fan?.direction
        ? choice(
            'direction',
            t('Rotation'),
            state?.attributes.direction,
            ['forward', 'reverse'],
            [t('Forward|fan'), t('Reverse|fan')],
          )
        : '',
    ].join('');
    const details = [
      status,
      validHumidity(current) ? num(current) + '%' : '',
      modes.length ? '' : mode,
    ].filter(Boolean);
    return climateRow(
      device.entity,
      device.name,
      details.join(' · '),
      ok,
      on,
      setting ? num(setting.value) + '%' : '',
      !!setting && setting.value > setting.min,
      !!setting && setting.value < setting.max,
      on && !waits ? AIR_COLOR : null,
      undefined,
      selector,
    );
  }
  function climateRow(
    id: string,
    name: string,
    status: string,
    ok: boolean,
    on: boolean,
    value: string,
    less: boolean,
    more: boolean,
    // of what it is doing; null: off or waiting
    color: string | null,
    expanded?: boolean,
    selector: string = '',
    canPower = true,
  ): string {
    const action = expanded === undefined ? 'air' : 'ac';
    const button = (command: string, label: string, symbol: string, enabled: boolean): string =>
      `<button class="ac-button" data-action="${action}" data-id="${escape(id)}" data-command="${command}" aria-label="${escape(name + ' · ' + label)}" ${ok && enabled ? '' : 'disabled'}>${symbol}</button>`;
    const text = `<strong>${escape(name)}</strong><small>${escape(status)}</small>`;
    const title =
      expanded === undefined
        ? `<div>${text}</div>`
        : `<button data-action="expand-climate" aria-expanded="${expanded}" data-id="${escape(id)}" aria-label="${escape(name + ' · ' + (expanded ? t('Collapse') : t('Expand')))}">${text}${icon(expanded ? 'up' : 'down')}</button>`;
    return `<section data-air-card="${escape(id)}" class="air-row ${on ? 'active' : ''} ${color ? 'working' : ''}"${color ? ` style="--air-color:${color}"` : ''}><div class="air-title">${title}</div>
      ${ok && on && value ? `<div class="air-adjust">${button('decrease', '−', '−', less)}<b>${escape(value)}</b>${button('increase', '+', '+', more)}</div>` : ''}
      ${button('power', on ? t('Turn off') : t('Turn on'), '⏻', canPower)}${selector}</section>`;
  }
  const coverStatus = (c: RoomCover): string => {
    const v = c.blind;
    if (!c.ok) return t('Device unavailable');
    if (c.moving && c.closing) return v ? t('Lowering…') : t('Closing…');
    if (c.moving) return v ? t('Raising…') : t('Opening…|plural');
    // an available cover has its position
    if (c.pos! >= 99) return v ? t('Raised') : t('Open|plural');
    if (c.pos! <= 1) return v ? t('Lowered') : t('Closed|plural');
    return t('{0} % open', Math.round(c.pos!));
  };
  function coverTile(c: RoomCover): string {
    const v = c.blind;
    const dis = !c.ok ? 'disabled' : '';
    // an unavailable cover has no position: its slider stands at 0 and its value reads a dash
    const live = c.pos == null ? null : Math.round(c.pos);
    const level = live ?? 0;
    const valueText = live == null ? '—' : live + '%';
    const button = (command: string, title: string, symbol: string): string =>
      `<button class="cover-btn" data-action="cover" data-id="${escape(c.entity)}" data-command="${command}" title="${escape(title)}" aria-label="${escape(c.name)}: ${escape(title.toLowerCase())}" ${dis}>${icon(symbol)}</button>`;
    return `<div class="tile wide cover-tile ${level > 1 ? 'on' : ''}" style="--tile-accent:rgb(var(--color-green,62,118,88))" data-id="${escape(c.entity)}">
      <div class="tile-head-row"><span class="tile-head"><span class="tile-chip">${icon(v ? 'blind' : 'curtain')}</span>
          <span class="tile-text"><strong>${escape(c.name)}</strong><small>${escape(coverStatus(c))}</small></span></span>
        <div class="cover-buttons">${button('open', v ? t('Raise') : t('Open|verb'), v ? 'cover-up' : 'cover-open')}${button('stop', t('Stop'), 'stop')}${button('close', v ? t('Lower') : t('Close'), v ? 'cover-down' : 'cover-close')}</div></div>
      <div class="bar" style="--level:${level}%"><input type="range" min="0" max="100" step="1" value="${level}" data-cover="${escape(c.entity)}" aria-label="${escape(t('Position'))}: ${escape(c.name)}" ${dis}>
        <span class="bar-value">${valueText}</span></div></div>`;
  }
  // A lamp awaited (device-wait.ts): “Turning on…” while a slow one is awaited, “No response” once it did not answer. A quick
  // lamp shows nothing: its tile only changes.
  function lampWaitText(wait: DeviceAwaited | null): string {
    if (wait?.stage === 'slow') return wait.on ? t('Turning on…') : t('Turning off…');
    if (wait?.stage === 'silent') return t('No response');
    return '';
  }
  // the classes of an awaited control: “waiting turn-on” (the glow rises a little), “waiting turn-off”, “silent”
  function waitClass(wait: DeviceAwaited | null): string {
    if (wait?.stage === 'slow') return `waiting ${wait.on ? 'turn-on' : 'turn-off'}`;
    if (wait?.stage === 'silent') return 'silent';
    return '';
  }
  // An awaited control's age, for its style: its animations go on from there when the panel is drawn anew (card.css), and do
  // not start over on every state Home Assistant changes.
  const waitAge = (wait: DeviceAwaited | null): string =>
    wait && wait.stage !== 'sent' ? `--wait-age:${Math.round(wait.age)}ms` : '';
  // a round button's attributes while awaited: its age, and aria-busy while a slow lamp is awaited
  function waitAttributes(wait: DeviceAwaited | null): string {
    const age = waitAge(wait);
    const style = age ? ` style="${age}"` : '';
    return wait?.stage === 'slow' ? `${style} aria-busy="true"` : style;
  }
  // A lamp's tile (as the “glows by itself” design the owner chose): lit, it glows; off, only its name. A lamp with a dimmer glows
  // across as far as its brightness, its percent under the name: tap turns it on or off, a drag sideways (or ← →) sets the
  // brightness. No “Off” line: the glow says it. The percent's line is kept while it is off, so turning it on does not resize it.
  function lightTileOf(l: LookLamp, r: LookRoom): string {
    const gone = l.status === 'unavailable';
    const lit = l.on && !gone;
    const dim = l.dim !== null && !gone;
    const level = dim ? l.dim! : 100;
    const waitText = lampWaitText(l.wait);
    const status = gone ? t('Unavailable') : waitText || (dim && lit ? `${level}%` : '');
    const label = `${l.name} — ${r.short}${dim && lit ? `, ${level}%` : ''}${waitText ? `, ${waitText}` : ''}`;
    const classes = ['tile', 'light-tile', lit ? 'on' : '', dim ? 'dim' : '', waitClass(l.wait)]
      .filter(Boolean)
      .join(' ');
    const tip = dim ? ` title="${escape(t('Brightness: drag sideways or ← →'))}"` : '';
    const statusLine = waitText
      ? `<small class="wait-text${l.wait!.stage === 'silent' ? ' silent' : ''}">${escape(waitText)}</small>`
      : status
        ? `<small>${escape(status)}</small>`
        : dim
          ? '<small class="light-idle" aria-hidden="true">&nbsp;</small>'
          : '';
    return `<button class="${classes}" data-action="ltile-lamp" data-id="${escape(l.id)}"${dim ? ` data-dim="${level}"` : ''} aria-pressed="${lit}"
      aria-label="${escape(label)}"${tip} style="--lv:${level}%;${waitAge(l.wait)}" ${gone ? 'disabled' : ''}${l.wait?.stage === 'slow' ? ' aria-busy="true"' : ''}><span class="light-glow"></span>
      <span class="tile-chip">${icon(lampIcon(l.form, l.opt))}</span><span class="tile-text"><strong>${escape(l.name)}</strong>${statusLine}</span></button>`;
  }
  // “Lighting” and, for more than one lamp, how many are on and the room's switch: off turns off all that is on, on turns on
  // the main light (lightTile's power, as the room tile's bulb in the overview)
  function lightsHead(r: LookRoom): string {
    const title = `<span>${escape(t('Lighting'))}</span>`;
    const L = r.light;
    if (r.lamps.length < 2 || !L) return `<div class="section-label">${title}</div>`;
    const lit = L.state === 'on';
    const name = lit ? t('Turn lights off') : t('Turn lights on');
    const toggle = `<button class="toggle light-master" data-action="ltile-power" data-room="${escape(r.id)}" aria-pressed="${lit}" aria-label="${escape(r.short)}: ${escape(name)}" title="${escape(name)}" ${L.power ? '' : 'disabled'}></button>`;
    return `<div class="section-label light-head">${title}<span class="light-head-end">${lit ? `<span>${escape(L.status)}</span>` : ''}${toggle}</span></div>`;
  }
  // “More in the room”: window and door sensors and other area sensors (except service ones and those already shown as badges). They are
  // readings, not controls: rows of icon, name and value, with no button look and no hover (the owner: “sensors must not look like buttons”)
  // The rooms whose technical readings the user opened: kept while the panel redraws.
  const technicalOpen = new Set<string>();
  // on: in amber (an open door); tone: a class of its own (here: someone seen, in the presence violet)
  const reading = (ic: string, name: string, value: string, on = false, tone = ''): string =>
    `<div class="reading${on ? ' on' : ''}${tone ? ' ' + tone : ''}" role="listitem"><span class="reading-ic">${icon(ic)}</span><span class="reading-name">${escape(name)}</span><span class="reading-value">${escape(value)}</span></div>`;
  // Someone in a room (core/presence.ts), by the panel's room ids (a floor's `floor|room` in the whole home).
  function presenceShown(): Map<string, RoomPresence> {
    const shown = new Map<string, RoomPresence>();
    const sensors = presenceSensors(ed.ha?.entities?.() ?? []);
    if (!sensors.length) return shown;
    const stateOf = (entity: string): HassEntityState | null => ed.ha?.entity?.(entity) ?? null;
    for (const floor of floorPlans())
      for (const room of roomsPresence(floor.plan.rooms, sensors, stateOf))
        shown.set(floor.id ? `${floor.id}|${room.room}` : room.room, room);
    return shown;
  }
  // A room's presence sensors in "More in the room": "Motion" while one sees someone, else when it last saw anyone ("12 min
  // ago", "yesterday at 21:40"), or "No motion" when Home Assistant does not say when.
  function presenceReadings(r: LookRoom): string[] {
    const room = presenceShown().get(r.id);
    if (!room) return [];
    return room.sensors.map(sensor => {
      if (sensor.here === null) return reading('person', sensor.name, t('Device unavailable'));
      if (sensor.here) return reading('person', sensor.name, t('Motion'), false, 'here');
      const lastSeen = sensor.since === null ? t('No motion') : noteAge(sensor.since);
      return reading('person', sensor.name, lastSeen);
    });
  }
  function extras(r: LookRoom): string {
    const used = new Set([r.sens.t?.entity, r.sens.h?.entity, r.sens.co2?.entity].filter(Boolean));
    const technical: string[] = [];
    const areas = [
      ed.plan.rooms.find(x => x.id === r.id)?.area,
      ed.plan.rooms.find(x => x.id === r.id)?.zone?.area,
    ].filter(Boolean);
    const C = ed.sensorCtx();
    const reads = C.sensors
      .filter(
        s =>
          areas.includes(s.area) &&
          !used.has(s.entity) &&
          !s.cat &&
          !s.hidden &&
          (fitsAuto(s) || !isClimate(s)),
      )
      .flatMap(s => {
        const v = C.state(s.entity);
        const m = metricOf(s);
        // a sensor without a class reads no icon of its own
        const row = reading(
          READ_IC[s.cls as string] || 'device',
          s.name,
          v == null ? '—' : m.text(v, s.unit),
        );
        if (!TECHNICAL_CLASSES.has(s.cls as string)) return [row];
        technical.push(row);
        return [];
      });
    // a garage door's opener has its own tile under "Devices" (garageTile)
    const doors = r.dev.contacts
      .filter(c => !c.opener)
      .map(c =>
        reading(
          c.cls === 'window' ? 'window' : 'door',
          c.name,
          !c.ok ? t('Device unavailable') : c.open ? t('Open') : t('Closed'),
          c.open,
        ),
      );
    const all = [...presenceReadings(r), ...doors, ...reads];
    if (!all.length && !technical.length) return '';
    const label = `<div class="section-label">${escape(t('More in the room'))}</div>`;
    const rows = all.length ? `<div class="readings" role="list">${all.join('')}</div>` : '';
    return label + rows + technicalReadings(r, technical);
  }
  // The technical readings of a room (a valve's current, a plug's voltage): folded under one line, opened by the user.
  function technicalReadings(r: LookRoom, rows: string[]): string {
    if (!rows.length) return '';
    const open = technicalOpen.has(r.id);
    const name = t('Technical readings · {0}', rows.length);
    const toggle = `<button class="readings-more" data-action="extras-technical" data-room="${escape(r.id)}" aria-expanded="${open}"><span>${escape(name)}</span>${icon(open ? 'up' : 'down')}</button>`;
    const list = open ? `<div class="readings" role="list">${rows.join('')}</div>` : '';
    return toggle + list;
  }
  // room screen parts (ROOM_BUILTIN): an empty one is '' (it is not visible; in the settings — “Empty now”)
  const roomParts = (r: LookRoom, M: LookModel): Record<string, string> => ({
    climate: metrics(r, M),
    ac: acs(r),
    covers: r.covers.length ? `<div class="tiles">${r.covers.map(coverTile).join('')}</div>` : '',
    lights: r.lamps.length
      ? `${lightsHead(r)}<div class="tiles light-tiles">${r.lamps.map(l => lightTileOf(l, r)).join('')}</div>`
      : '',
    switches: switchTiles(r),
    extras: extras(r),
  });
  // "Devices" of a room (D-147): a tile for each switch of its areas that is not a light (a towel rail, a kettle, a
  // router), with its kind's icon and what its device draws; one in the room's own "Favorites" is not shown twice.
  function switchTiles(r: LookRoom): string {
    const inFavorites = new Set(
      layout(r.id)
        .filter(isFav)
        .flatMap(card => card.entities),
    );
    const shown = r.dev.switches.filter(sw => !inFavorites.has(sw.entity));
    const openers = r.dev.contacts.filter(c => c.opener && !inFavorites.has(c.entity));
    if (!shown.length && !openers.length) return '';
    const label = `<div class="section-label">${escape(t('Devices'))}</div>`;
    const tiles = [...openers.map(c => garageTile(c, r)), ...shown.map(sw => switchTile(sw, r))];
    return `${label}<div class="tiles switch-tiles">${tiles.join('')}</div>`;
  }
  // A garage door's opener (D-148): one tile, as the opener's own remote has one button. Shut, a tap asks first and the second
  // tap within 4 seconds opens it (a garage door opened by a stray tap leaves the home open); open, a tap shuts it; running,
  // a tap stops it.
  function garageTile(contact: RoomContact, r: LookRoom): string {
    const opener = contact.opener!; // the openers only are passed
    const busy = pend.has(contact.entity);
    const asking = ask?.entity === contact.entity && ask.action === 'garage-open';
    const opened = opener.ok && opener.open > 0.01;
    const text = !opener.ok
      ? t('Unavailable')
      : busy
        ? t('Sending command…')
        : asking
          ? t('Tap again to open')
          : opener.moving
            ? opener.closing
              ? t('Closing…')
              : t('Opening…|plural')
            : opened
              ? t('Open|plural')
              : t('Closed|plural');
    const classes = ['tile', 'switch', 'garage'];
    if (opened) classes.push('on');
    if (!opener.ok) classes.push('unavailable');
    if (asking) classes.push('confirm');
    const usable = opener.ok && !busy;
    return `<button class="${classes.join(' ')}" data-action="garage" data-id="${escape(contact.entity)}" data-highlight="${escape(r.id)}" aria-pressed="${opened}" ${usable ? '' : 'disabled'}
      aria-label="${escape(contact.name)}: ${escape(text)}"><span class="tile-chip">${icon('garage')}</span><span class="tile-text"><strong>${escape(contact.name)}</strong><small>${escape(text)}</small></span></button>`;
  }
  function garagePress(id: string): void {
    // every floor's: a favorite's opener may be on a floor the panel does not show
    const opener = model(true)
      .rooms.flatMap(room => room.dev.contacts)
      .find(candidate => candidate.entity === id)?.opener;
    if (!opener?.ok || pend.has(id)) return;
    const opened = opener.open > 0.01;
    const service = opener.moving ? 'stop_cover' : opened ? 'close_cover' : 'open_cover';
    clearTimeout(askT);
    if (service === 'open_cover') {
      const askedAlready = ask?.entity === id && ask.action === 'garage-open';
      if (!askedAlready) {
        ask = {entity: id, action: 'garage-open'};
        askT = setTimeout(() => {
          ask = null;
          render();
        }, 4000);
        render();
        return;
      }
    }
    ask = null;
    pend.add(id);
    render();
    Promise.resolve(call('cover', service, {entity_id: id})).finally(() => {
      pend.delete(id);
      render();
    });
  }
  function switchTile(sw: RoomSwitch, r: LookRoom): string {
    const busy = pend.has(sw.entity);
    const asking = ask?.entity === sw.entity && ask.action === 'switch-off';
    const drawing = sw.on && sw.watts != null && sw.watts > 0;
    const onText = drawing
      ? `${t('On|entity')} · ${wattsText(sw.watts!, (value, digits) => fmtNum(value, digits))}`
      : t('On|entity');
    const text = !sw.ok
      ? t('Unavailable')
      : busy
        ? t('Sending command…')
        : asking
          ? t('Tap again to turn off')
          : sw.on
            ? onText
            : t('Off|entity');
    const classes = ['tile', 'switch'];
    if (sw.on) classes.push('on');
    if (!sw.ok) classes.push('unavailable');
    if (asking) classes.push('confirm');
    const usable = sw.ok && !busy;
    return `<button class="${classes.join(' ')}" data-action="switch" data-id="${escape(sw.entity)}" data-highlight="${escape(r.id)}" aria-pressed="${sw.on}" ${usable ? '' : 'disabled'}
      aria-label="${escape(sw.name)}: ${escape(text)}"><span class="tile-chip">${icon(sw.icon)}</span><span class="tile-text"><strong>${escape(sw.name)}</strong><small>${escape(text)}</small></span></button>`;
  }
  // A switch's tile tapped: on or off. One that must stay on (a fridge, the router) turns off only on a second tap within 4
  // seconds, the tile red while it asks, as the water valve does.
  function switchPress(id: string): void {
    const sw = model()
      .rooms.flatMap(room => room.dev.switches)
      .find(candidate => candidate.entity === id);
    if (!sw?.ok || pend.has(id)) return;
    const turnOff = sw.on;
    if (turnOff && sw.ask) {
      clearTimeout(askT);
      const askedAlready = ask?.entity === id && ask.action === 'switch-off';
      if (!askedAlready) {
        ask = {entity: id, action: 'switch-off'};
        askT = setTimeout(() => {
          ask = null;
          render();
        }, 4000);
        render();
        return;
      }
      ask = null;
    }
    pend.add(id);
    render();
    Promise.resolve(call('switch', turnOff ? 'turn_off' : 'turn_on', {entity_id: id})).finally(() => {
      pend.delete(id);
      render();
    });
  }
  // by the room layout (room.panel): order, removed parts, “Favorites” — with a caption and tiles, like “Lighting”
  function roomPanel(M: LookModel): string {
    const r = M.rooms.find(x => x.id === cur());
    if (!r) return '';
    const P = roomParts(r, M);
    const all = favItems();
    // a garage door's opener among the room's favorites is known by the room (favTile)
    const views = climateViews(planRoom(r.id)?.panel);
    const favTiles = (c: FavCard): string =>
      favEntities(c, all)
        .map(item => favTile(item, [r], views))
        .join('');
    const parts = layout(r.id)
      .map(c => {
        const html = !isFav(c)
          ? P[c.id]
          : c.entities.length
            ? `<div class="section-label">${escape(c.title || t('Favorites'))}</div><div class="tiles room-fav">${favTiles(c)}</div>`
            : '';
        return html.trim() ? `<div class="room-part" data-part="${escape(c.id)}">${html}</div>` : '';
      })
      .join('');
    return parts || roomEmpty();
  }
  // A room with no light and no device: say so, and where they come from (in an example there is nothing to add them with).
  function roomEmpty(): string {
    const how = ed.ha?.demo
      ? ''
      : `<small>${escape(t('Place its lights in the editor: they show up here.'))}</small>`;
    return `<div class="room-empty">${icon('bulb')}<p>${escape(t('No lights or devices in this room'))}</p>${how}</div>`;
  }

  function roomStrip(rooms: LookRoom[], preview: boolean): void {
    const strip = $('.room-strip');
    strip.inert = preview;
    const reorderable = !preview && rooms.length > 1 && mayReorderRooms();
    strip.innerHTML = rooms
      .map(
        r => `<button class="room-chip${cur() === r.id ? ' selected' : ''}" data-action="room" data-room="${escape(r.id)}" data-name="${escape(r.name)}" data-highlight="${escape(r.id)}" aria-pressed="${cur() === r.id}"
      aria-label="${escape(t('Show: {0}', r.name))}"${reorderable ? ' aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"' : ''}>${reorderable ? reorderGrip('x') : ''}${icon(ROOM_IC[r.kind] || 'home')}<span>${escape(r.short)}</span></button>`,
      )
      .join('');
  }
  // The handle a room shows on hover where it can be dragged (a finger lifts it by a long press); its tip has the keys.
  function reorderGrip(axis: 'x' | 'y'): string {
    const tip = axis === 'x' ? t('Drag to reorder · Alt+← →') : t('Drag to reorder · Alt+↑ ↓');
    return `<i class="room-grip" aria-hidden="true" title="${escape(tip)}">${icon('grip')}</i>`;
  }
  // A room dropped in its new place on the strip or in “Rooms” (room-reorder.ts). They show the whole home's rooms, or one
  // floor's under their own ids: those of a home of several floors are named by their floor too in the saved order
  // (saveRoomOrder).
  function saveShownRoomOrder(shown: string[]): void {
    const severalFloors = hasStoreys(ed.plan);
    const floorPrefix = severalFloors && !ed.wholeHome?.() ? shownStorey(ed.plan).id + '|' : '';
    // every room of the home, in the order the plan draws them (a home of several floors: every floor's, whichever is shown)
    const allRooms = model(severalFloors).rooms;
    const drawingOrder = allRooms.map(room => room.id);
    const order = roomButtons(allRooms).map(room => room.id);
    const next = reorderShown(
      order,
      shown.map(id => floorPrefix + id),
    );
    const isDrawingOrder =
      next.length === drawingOrder.length && next.every((id, index) => id === drawingOrder[index]);
    saveRoomOrder(ed.plan, isDrawingOrder ? [] : next);
    ed.history.save(ed.plan);
    render();
  }

  function strip(M: LookModel): void {
    // while “Customize panel” is open the strip shows what “Done” will leave, and cannot be pressed
    roomStrip(M.rooms, !!lay);
    // day / night (D-068): the icon — what is shown now, “A” in the corner — auto; the tip on hover — how auto works
    const n = ed.night?.();
    const mode = ed.island?.enabled ? ed.island.quickMode : ed.dayMode?.();
    const auto = mode === 'auto';
    const dn = t('Day / night') + ': ' + (auto ? t('Auto') : n ? t('Night') : t('Day'));
    // A home of several floors (D-145): a button per floor, the top one first, before the view's own buttons. A floor where
    // a light is on in Home Assistant carries a dot: what goes on upstairs is seen from downstairs.
    const shownFloor = shownStorey(ed.plan).id;
    // the home drawn small, the floor's own place filled: as the editor's floor switcher draws it (icons.ts floorGlyph)
    const floorGlyphOf = (floor: string): string => {
      const place = floorPlace(ed.plan, floor);
      return floorGlyph(place.count, place.at, place.belowGround, 16);
    };
    const whole = !!ed.wholeHome?.();
    // where the panel has its own switch of the whole home and the floors (the editor's Preview, the card), the corner has
    // none: the same choice twice, and on a phone the corner's row ran out of room (the walks of 12.12: two switches on the
    // card, in opposite orders); a view without the whole home keeps its corner buttons
    const floors =
      hasStoreys(ed.plan) && !ed.setWholeHome
        ? `<div class="floor-btns" role="tablist" aria-label="${escape(t('Floors'))}">${storeysOf(ed.plan)
            .map(floor => {
              const on = !whole && floor.id === shownFloor;
              return `<button class="floor-btn${on ? ' selected' : ''}" role="tab" aria-selected="${on}" data-action="floor" data-floor="${escape(floor.id)}" title="${escape(floorLit(floor.id) ? `${floor.name} · ${t('Lights on')}` : floor.name)}">${floorGlyphOf(floor.id)}<span>${escape(floor.name)}</span>${floorLit(floor.id) ? '<i class="floor-lit" aria-hidden="true"></i>' : ''}</button>`;
            })
            .join('')}</div><div class="divider"></div>`
        : '';
    $('.view-controls').innerHTML =
      `${floors}<button class="icon-btn" data-action="home" title="${escape(t('Whole home'))}" aria-label="${escape(t('Whole home'))}">${icon('home')}</button>
      ${layers.button()}${manButton()}${mode === null ? '' : `<div class="divider"></div><button class="icon-btn${auto ? ' dn-auto' : ''}" data-action="night"${tipWanted() ? '' : ` title="${escape(dn)}"`} aria-label="${escape(dn)}">${icon(n ? 'moon' : 'sun')}</button>`}${pictureButton()}`;
    if (mode === null) return;
    const nb = $('.view-controls [data-action=night]');
    dayNightTip(nb, nb.closest('.canvas-wrap') || nb.closest('.map-card'), 'right', () => mode ?? 'auto');
    nb.addEventListener('dn-tip-off', () => strip(M));
  }
  // The little man: into the home at eye level, where one taps or where he is put down (look/little-man.ts); inside, the way
  // back above in the same place.
  function manButton(): string {
    if (!ed.plan.rooms.length) return '';
    const name = insideShown ? t('View from above') : t('Step inside');
    const title = insideShown ? name : t('Step inside: tap, or drag onto the floor');
    const off = editing || lay ? ' disabled' : '';
    return `<div class="divider"></div><button class="icon-btn man-btn" data-action="man" title="${escape(title)}" aria-label="${escape(name)}" aria-pressed="${insideShown}"${off}>${icon(insideShown ? 'cube' : 'man')}</button>`;
  }
  // the 3D picture's button, under day / night: only where the picture can be set (the editor's Preview, the card)
  function pictureButton(): string {
    if (!ed.picture) return '';
    const title = t('3D picture: quality and speed');
    return `<div class="divider"></div><button class="icon-btn" data-action="picture" title="${escape(title)}" aria-label="${escape(title)}" aria-expanded="${pictureOpen}">${icon('sliders')}</button>`;
  }
  function theme(): void {
    // At night the home stands on a dark sky and the panel's titles lie right on it: with a light theme's dark letters they
    // could not be read. The panel is dark then, as in a dark theme. The island has colours of its own (refreshSky).
    const onNightSky = !ed.island?.active && !!ed.night?.();
    const dark = onNightSky || ed.themeName?.() === 'dark';
    host.classList.toggle('on-dark', dark);
    for (const [k, v] of Object.entries(DARK))
      dark ? host.style.setProperty(k, v) : host.style.removeProperty(k);
  }
  function refreshSky(): void {
    const shell = $('.shell');
    const brightness = ed.island?.active ? ed.island.brightness : undefined;
    shell.classList.toggle('island-view', brightness !== undefined);
    // The sky changes gradually. Switch text polarity before the cards get too light.
    const daylightThreshold = 0.45;
    shell.classList.toggle('dim-sky', brightness !== undefined && brightness < daylightThreshold);
    if (brightness === undefined) shell.style.removeProperty('--sky-light');
    else shell.style.setProperty('--sky-light', `${Math.round(brightness * 100)}%`);
  }
  // The whole home and each floor, the one shown on; beside it, how the whole home stands: stacked as built, or its floors
  // side by side (a tap shows the whole home so).
  // What the floating floor switch covers at the view's right edge, with its margin: none where it is hidden.
  let lastFloatInset = 0;
  function floatInset(): number {
    const float = root.querySelector<HTMLElement>('.floor-float');
    return float && !float.hidden && float.offsetWidth ? float.offsetWidth + 14 : 0;
  }
  // A floor where a light is on in Home Assistant (an example's lamps live in its plan: those of a floor not shown are read
  // from there): its floor button carries a dot, what goes on upstairs is seen from downstairs.
  function lampLit(light: PlanLight): boolean {
    const state = haLamp(light);
    if (state) return state.state === 'on';
    return !!ed.ha?.demo && light.on !== false;
  }
  function floorLit(floor: string): boolean {
    return storeyLights(ed.plan, floor).some(light => light.placed && lampLit(light));
  }
  const wait = $('.view-wait');
  function switchView(pressed: HTMLElement | string, change: () => void): void {
    if (!wait.hidden) return;
    if (typeof pressed !== 'string') {
      const row = pressed.closest('.floor-row') ?? pressed.parentElement;
      for (const tab of row?.querySelectorAll<HTMLElement>('[data-action]') ?? []) {
        tab.style.transition = 'none';
        tab.classList.toggle('on', tab === pressed);
      }
    }
    const name = typeof pressed === 'string' ? pressed : (pressed.textContent?.trim() ?? '');
    switchWithFeedback(ed, wait, name, () => {
      if (!on) return;
      const apply = () => {
        ed.view.inside.leave(false);
        resetNavigation();
        change();
      };
      if (ed.batchView) ed.batchView(apply);
      else {
        apply();
        render();
      }
    });
  }
  function showFloor(floor: string) {
    ed.setOutsideLook?.(false);
    if (ed.wholeHome?.()) ed.setWholeHome?.(false, floor);
    else if (floor !== shownStorey(ed.plan).id) ed.showStorey?.(floor);
  }
  function showOutside() {
    if (hasStoreys(ed.plan)) {
      if (!ed.island?.enabled) ed.setWholeLayout?.('stacked');
      ed.setWholeHome?.(true);
    }
    ed.setOutsideLook?.(true);
  }
  // An island can also be viewed from outside without adding a roof.
  function outsideOffered(): boolean {
    return (
      !!ed.setOutsideLook &&
      (!!siteRoof(ed.plan) || !!ed.plan.yard || !!ed.plan.facadeLights?.length || !!ed.island?.enabled)
    );
  }
  function floorRow(column: boolean): string {
    const outside = !!ed.outsideLook?.();
    // the home from outside stands whole too (app.ts): its tab is the one on, not side by side's
    const whole = !outside && !!ed.wholeHome?.();
    const shown = outside ? 'outside' : whole ? 'whole' : shownStorey(ed.plan).id;
    const several = hasStoreys(ed.plan);
    const storeys = storeysOf(ed.plan);
    const belowGround = storeys.filter(floor => floor.level < 0).length;
    const tabs = [
      // the floating column lists the floors as they stand, the top one first; the panel's row reads from the ground up
      ...(column ? storeys : [...storeys].reverse()).map(storey => ({
        id: storey.id,
        // a home of one floor: that floor is "Inside", beside "Outside"
        name: several ? storey.name : t('Inside'),
        at: storeys.indexOf(storey),
      })),
    ];
    // a floor where a light is on carries a dot, as the card's floor buttons do
    const floors = tabs
      .map(floor => {
        const lit = floorLit(floor.id);
        const title = lit ? ` title="${escape(`${floor.name} · ${t('Lights on')}`)}"` : '';
        return `<button class="floor-tab${floor.id === shown ? ' on' : ''}" role="tab" aria-selected="${floor.id === shown}" data-action="floor" data-floor="${escape(floor.id)}"${title}>${floorGlyph(storeys.length, floor.at, belowGround, 18)}<span>${escape(floor.name)}</span>${lit ? '<i class="floor-lit" aria-hidden="true"></i>' : ''}</button>`;
      })
      .join('');
    // the home from outside, as the roof is over the top floor: first in the column, last in the row
    const outsideTab = outsideOffered()
      ? `<button class="floor-tab${outside ? ' on' : ''}" role="tab" aria-selected="${outside}" data-action="outside">${floorGlyph(storeys.length, 'outside', belowGround, 18)}<span>${escape(t('Outside'))}</span></button>`
      : '';
    const switchTabs = column ? outsideTab + floors : floors + outsideTab;
    // the whole home's floors side by side, on and off: off, the floor shown before it again
    const sideBySide = escape(t('All floors side by side'));
    const layouts =
      ed.setWholeLayout && several
        ? `<button class="layout-tab${whole ? ' on' : ''}" aria-pressed="${whole}" data-action="whole-layout" title="${sideBySide}" aria-label="${sideBySide}">${SIDE_BY_SIDE_SVG}<span>${escape(t('Side by side'))}</span></button>`
        : '';
    return (
      `<div class="floor-switch" role="tablist" aria-label="${escape(t('Floors'))}">${switchTabs}</div>` +
      (layouts
        ? `<div class="whole-layout" role="group" aria-label="${escape(t('How the floors stand'))}">${layouts}</div>`
        : '')
    );
  }
  // level: overview — its sections; room — the “← Room ⚙” row (the gear is the room screen settings) and the room screen;
  // scene “Customize” — replaces the overview, with the “← Scene settings ⌂” row
  function navigation(M: LookModel): void {
    const level = nav.current.level === 'overview';
    const overview = level && !editing && !lay;
    const r = M.rooms.find(x => x.id === cur());
    const dev = nav.current.level === 'device' && !editing;
    const stats = nav.current.level === 'stats' && !editing;
    $('.shell').dataset.level = nav.current.level;
    $('.panel-navigation').hidden = overview;
    $('.panel-navigation').classList.toggle('customizing', !!lay);
    // A home of several floors (D-145): the overview is the whole home's or the floor shown's, named so, and under the date
    // a switch of the whole home and each floor, the one shown on it (the owner, 2026-12-11: in Preview he did not find how
    // to go to the second floor; the floor buttons in the view's corner were missed among its icons).
    $('.overview-h h2').textContent = wholeName();
    // The same switch floats over the 3D too wherever the view is wide (the owner, 2026-12-11, again: "I still don't see the
    // floors in Preview" — the panel's switch is gone on a room's page and below the fold): a column at the view's right edge
    // beside the panel, the top floor on top, as maps and 3D tours show a building's floors (Google and Apple Maps, Matterport,
    // NavVis); the two layouts under it while the whole home is shown. The model fits beside it (insets). On a phone, where the
    // panel sits right under a small 3D, the panel's alone (CSS, the container query on .floor-float).
    const several = hasStoreys(ed.plan);
    const whole = !!ed.wholeHome?.() && !ed.outsideLook?.();
    // a home of one floor with a roof has the switch too: "Outside" and "Inside"
    const switchShown = several || outsideOffered();
    for (const row of root.querySelectorAll<HTMLElement>('.floor-row')) {
      const column = row.classList.contains('floor-float');
      row.hidden = !switchShown || (column && !ed.setWholeHome);
      row.classList.toggle('whole-on', whole);
      row.innerHTML = switchShown ? floorRow(column) : '';
    }
    const floatWidth = floatInset();
    if (floatWidth !== lastFloatInset) {
      lastFloatInset = floatWidth;
      ed.insets3d?.();
    }
    $('.panel-path').textContent = lay
      ? lay.room
        ? t('Layout: {0}', r?.short || '')
        : t('Panel layout')
      : editing
        ? t('Scene settings')
        : overview
          ? wholeName()
          : dev
            ? vac.find(v => v.entity === nav.current.id)?.name || ''
            : stats
              ? t('Statistics')
              : r?.short || '';
    for (const s of OVERVIEW) $(s).hidden = !overview;
    $('.room-panel').hidden = level || dev || nav.current.level === 'stats' || !!lay;
    $('.scene-editor').hidden = !editing;
    $('.stats-view').hidden = !stats;
    $('.layout-editor').hidden = !lay;
    $('.layout-tray').hidden = !lay;
    for (const s of $$('.fav-panel')) s.hidden = !overview;
    const gear = nav.current.level === 'room' && !lay && !editing;
    const end = $('[data-nav-end]');
    if (end.dataset.action !== (gear ? 'layout-edit' : 'home')) {
      const l = gear ? t('Customize panel') : t('Home overview');
      end.dataset.action = gear ? 'layout-edit' : 'home';
      end.innerHTML = icon(gear ? 'gear' : 'home');
      end.title = gear ? l : '';
      end.setAttribute('aria-label', l);
    }
    $('.vacuum-panel').hidden = !(overview || dev);
  } // in the overview — robot rows, on the device screen — just that one

  function render(): void {
    if (!on) return;
    refreshSky();
    listenForDoorbells();
    if (press.held()) {
      // a press is on: the control under it stays, the 3D still follows HA; the panel is redrawn once it is over
      syncLights();
      press.defer();
      return;
    }
    if (reorder.active()) {
      // a room chip is being dragged along the strip: it is redrawn once it is let go
      syncLights();
      return;
    }
    const M = model();
    notes.collect(noteCatalog(M));
    const sb = $('.sidebar');
    const y = sb.scrollTop;
    const active = root.activeElement as HTMLElement | null; // the panel's controls are HTML elements
    const refocus = active
      ? ['action', 'id', 'room', 'step', 'key', 'command', 'layer-room', 'layer-row']
          .map(k => {
            const value = active.getAttribute('data-' + k);
            return value ? `[data-${k}="${CSS.escape(value)}"]` : '';
          })
          .join('')
      : null;
    if (active?.matches?.('input[type=range],input[type=color],select:not(.press-window select)')) return; // a slider is being dragged or a list is open — do not redraw under the user's hand
    if (dial) return; // the remote's dial is being dragged — the same
    if (dimming?.moved) {
      // a lamp's brightness is being dragged: its tile stays under the hand, the 3D still follows what HA reports
      syncLights();
      return;
    }
    syncLights();
    vac = vacOf(M);
    theme();
    navigation(M);
    const lv = nav.current.level;
    if (!editing && !lay && (lv === 'overview' || lv === 'stats')) {
      energyPrefs();
      st.src = statsSrc(M);
    }
    // the rooms in their own order (issue #1), or, after “Room order as on the plan”, in the plan's until “Done”
    const navigationModel = lay?.resetRoomOrder ? M : {...M, rooms: roomButtons(M.rooms)};
    if (editing || lay) {
    } else if (lv === 'overview') {
      const on = new Set(layout().map(c => c.id));
      sec = secOf(M);
      cams = camsOf(M);
      heading(M);
      weather();
      nowChips(M);
      scenes(M);
      rows(navigationModel);
      tiles(navigationModel);
      watch();
      vacuums();
      if (on.has('stats')) statsPanel(M);
      applyLayout();
    } else if (lv === 'device') vacuums();
    else if (lv === 'stats') renderStats(M);
    else $('.room-panel').innerHTML = roomPanel(M);
    if (!editing && !lay && lv === 'overview') gardenPanelAt($<HTMLElement>('.home-controls'));
    else if (!editing && !lay && lv === 'room')
      gardenPanelAt(
        root.querySelector<HTMLElement>('.room-panel .light-tiles')?.parentElement ?? null,
        cur() ?? undefined,
      );
    else gardenPanel.remove();
    pins(M);
    layers.sync(
      lv === 'overview' &&
        !editing &&
        !lay &&
        !insideShown &&
        !presses.isOpen() &&
        !ed.wholeHome?.() &&
        !ed.outsideLook?.() &&
        !ed.view.outsideViewOn() &&
        !host.classList.contains('compact') &&
        !!ed.plan.rooms.length,
      () => {
        const byId = new Map(M.rooms.map(room => [room.id, room]));
        return ed.plan.rooms
          .filter(room => !room.solid)
          .map(({id, name}) => {
            const room = byId.get(id);
            return {id, short: room?.short || name || t('Room'), sens: room?.sens ?? {}};
          });
      },
      (id, temperature) => {
        const room = M.rooms.find(item => item.id === id);
        return room ? metrics(room, M, temperature) : '';
      },
    );
    const pinsVisible =
      !layers.active() &&
      !insideShown &&
      !editing &&
      !lay &&
      !presses.isOpen() &&
      !host.classList.contains('compact') &&
      lv !== 'stats';
    const cars = vehicles.sync();
    placeMarkers(pinsVisible ? [...cars, ...statuses.sync()] : []);
    if (thing) drawThing();
    roundBar();
    homeMap(M);
    strip(navigationModel);
    insideBar();
    sb.scrollTop = y;
    if (refocus) root.querySelector<HTMLElement>(refocus)?.focus({preventScroll: true});
    // the remote's dial has no data-action: it keeps the focus by its own attribute (set from the keyboard, it is redrawn by HA's answer)
    const dialId = active?.dataset?.acDial;
    if (dialId)
      root.querySelector<HTMLElement>(`[data-ac-dial="${CSS.escape(dialId)}"]`)?.focus({preventScroll: true});
  }

  // ---------- actions ----------
  const call = (
    domain: string,
    service: string,
    data?: Record<string, unknown>,
  ): Promise<boolean> | undefined => ed.ha?.call?.(domain, service, data);
  function turn(ids: string[], v: boolean): void {
    const sent = new Set<string | undefined>();
    let local = false;
    for (const L of lightsNow())
      if (ids.includes(L.id)) {
        if (haLamp(L)) {
          if (sent.has(L.entity)) continue;
          sent.add(L.entity);
        } else local = true;
        lampCmd(L, v);
      }
    if (local) ed.history.save(ed.plan);
    render();
  }
  // a room — the room screen in the panel, the camera flies to it, an outline on the floor (like selectRoom in 3d_floor)
  function selectRoom(id: string, fromIsland = !!ed.island?.active && !!ed.outsideLook?.()): void {
    const [floor, own] = id.includes('|') ? id.split('|') : [null, id];
    if (floor || ed.outsideLook?.()) {
      const target = floor ?? shownStorey(ed.plan).id;
      const name = storeyRooms(ed.plan, target).find(r => r.id === own)?.name;
      switchView(name ?? '', () => {
        showFloor(target);
        requestAnimationFrame(() => requestAnimationFrame(() => selectRoom(own, fromIsland)));
      });
      return;
    }
    const r = ed.plan.rooms.find(x => x.id === id);
    if (!r) return;
    dragStop();
    editing = null;
    drafts = {};
    dropPress();
    lay = null;
    nav.room(id, ed.view.getView?.(), fromIsland);
    ed.view.setGlow?.([]);
    ed.view.setOutline?.(id);
    // inside the home one walks there; a room with no floor to stand on is seen from above
    if (insideShown && ed.view.inside.mayEnter(id)) ed.view.inside.goToRoom(id);
    else if (insideShown) stepOut();
    else flyToRoom(r);
    render();
    $('.sidebar').scrollTop = 0;
  }
  // A tap on the 3D (model-tap.ts): in a room opened, one of its lamps under it is switched (lamp-tap.ts); else the room under
  // it opens, as its chip opens it. Not while a scene or the panel's layout is being changed (a tap would throw the changes away)
  // or a view for a press is set up (there the 3D is only turned). Not on a compact card, which opens the whole card itself
  // (card-main.ts).
  function tapModel(x: number, y: number): void {
    if (!on || host.classList.contains('compact')) return;
    if (editing || lay || dnd || presses.isOpen()) return;
    if (insideShown) return tapInside(x, y);
    if (layers.active()) {
      const room = roomAt(ed.plan, ed.view.pointAt(x, y, 0));
      if (room) layers.openRoom(room.id);
      return;
    }
    const hit = ed.view.pick(x, y);
    if (hit?.item && vehicles.open(hit.item)) return;
    if (hit?.item?.startsWith('gate:') && ed.view.outsideViewOn()) {
      const entity = ed.plan.yard?.gates[Number(hit.item.slice(5))]?.entity;
      if (entity) ed.ha.moreInfo?.(entity);
      return;
    }
    if (hit?.item?.startsWith('yard:') && ed.view.outsideViewOn()) {
      const entity = ed.plan.yard?.plants.find(plant => 'yard:' + plant.id === hit.item)?.entity;
      if (entity) ed.ha.moreInfo?.(entity);
      return;
    }
    if (hit?.item?.startsWith('facade:') && ed.view.outsideViewOn()) {
      const fixture = facadeItems(ed.plan, () => null, true).find(item => item.id === hit.item);
      const linked = fixture && gardenEntity(fixture);
      if (linked) return toggleGarden(linked);
    }
    // a home of several floors stands whole from outside: its panels are tapped, its rooms are not
    if (hit?.solar && ed.outsideLook?.()) return openSolar(hit.solar);
    if (ed.wholeHome?.()) return;
    const item = hit?.item && ed.plan.furniture.find(f => f.id === hit.item);
    const light = item && gardenEntity(item);
    if (light) return toggleGarden(light);
    const lamp = tappableLampAt(x, y);
    if (lamp) return switchTappedLamp(lamp, [x, y]);
    readings.tap(x, y);
    if (!hit || openTappedDevice(hit)) return;
    const room = listedRoom(hit.inside);
    if (room && room !== cur()) selectRoom(room);
  }
  // A climate device tapped in the 3D: its card in the panel; → whether there is one.
  function openTappedDevice(hit: PickHit): boolean {
    // Follow a linked appliance to its controls even if its HA area differs from its physical room.
    const entity = hit.item && ed.plan.devices.find(record => record.furn === hit.item)?.entity;
    if (entity && !ed.outsideLook?.() && /^(climate|fan|humidifier)\./.test(entity)) {
      const owner = model().rooms.find(
        room =>
          room.climate.some(device => device.id === entity) ||
          room.dev.air?.some(device => device.entity === entity),
      );
      if (owner) {
        if (entity.startsWith('climate.')) expandedClimate.add(entity);
        if (owner.id !== cur()) selectRoom(owner.id);
        else render();
        const key = CSS.escape(entity);
        const card =
          root.querySelector(`[data-ac-card="${key}"]`) ?? root.querySelector(`[data-air-card="${key}"]`);
        card?.scrollIntoView({block: 'center'});
        flyToDevice(entity);
        return true;
      }
    }
    // any other device with a view of its own: its room opens, and the 3D goes to that view
    const own = entity && !ed.outsideLook?.() ? devicePress(ed.plan, entity) : undefined;
    if (!entity || !own) return false;
    if (own.room !== cur() && isListed(own.room)) selectRoom(own.room);
    flyToDevice(entity);
    return true;
  }

  // ---------- the home from inside it, at eye level (core/inside-view.ts) ----------
  // The way in and back above is the little man's button (manButton). Until one has walked once in this browser, a room's
  // screen offers it in words too, and tells how to walk.
  const WALKED_KEY = 'home-twin:walked-inside';
  const touchScreen = matchMedia('(any-pointer: coarse)');
  let insideShown = false;
  let hasWalked = readWalked();
  // the words stay for the visit one first walks in: the way out is not taken away from under one
  let inWords = !hasWalked;
  function readWalked(): boolean {
    try {
      return localStorage.getItem(WALKED_KEY) !== null;
    } catch {
      return false;
    }
  }
  function insideBar(): void {
    const room = nav.current.level === 'room' && !editing && !lay ? cur() : null;
    const fromAbove = !!room && !ed.wholeHome?.() && !ed.outsideLook?.();
    const bar = $('.inside-bar');
    bar.hidden = !!round || !inWords || !(insideShown || (fromAbove && ed.view.inside.mayEnter(room)));
    if (bar.hidden) return;
    const name = insideShown ? t('View from above') : t('Step inside');
    $('.inside-btn').innerHTML = `${icon(insideShown ? 'cube' : 'man')}<span>${escape(name)}</span>`;
    const hint = $('.inside-hint');
    hint.hidden = !insideShown || hasWalked;
    hint.textContent = touchScreen.matches
      ? t('Drag the joystick to walk. Swipe the view to look around')
      : t('Click the floor to walk, a device to control it. Drag to look around, W A S D to go');
  }
  // The little man's tap: into the room opened; with none open, into the living room (roomsToStepInto).
  function stepIntoHome(): void {
    const floorSeen = !ed.wholeHome?.() && !ed.outsideLook?.();
    const opened = nav.current.level === 'room' ? cur() : null;
    if (floorSeen && opened && ed.view.inside.mayEnter(opened)) return stepInside();
    const fromIsland = !!ed.island?.active && !!ed.outsideLook?.();
    const goIn = (): void => {
      const room = roomsToStepInto(ed.plan.rooms).find(({id}) => isListed(id) && ed.view.inside.mayEnter(id));
      if (room) standIn(room.id, undefined, fromIsland);
    };
    if (floorSeen) return goIn();
    const floor = floorToStepOnto(ed.plan);
    const name = storeysOf(ed.plan).find(({id}) => id === floor)?.name;
    switchView(hasStoreys(ed.plan) && name ? name : t('Inside'), () => {
      showFloor(floor);
      requestAnimationFrame(() => requestAnimationFrame(goIn));
    });
  }
  // Opens a room and comes down into it; at: to this spot of it; facing: looking at this one.
  function standIn(id: string, at?: Point, fromIsland = false, facing?: Point): void {
    if (nav.current.level !== 'room' || id !== cur()) nav.room(id, ed.view.getView?.(), fromIsland);
    ed.view.setOutline?.(id);
    stepInside(at, facing);
    $('.sidebar').scrollTop = 0;
  }
  // The little man dragged onto the 3D: the room under his feet glows, with a mark where one would stand in it.
  const man = littleMan({
    over: (x, y) => {
      placeDraggedMan([x, y]);
      const landing = landingAt(x, y);
      ed.view.setGlow?.(landing ? [landing.room] : []);
      ed.view.inside.showLanding(landing);
      $('.man-dragged').classList.toggle('off', !landing && !manStepsOnFloor());
    },
    drop: (x, y) => {
      if (manStepsOnFloor()) return stepIntoHome();
      const landing = landingAt(x, y);
      if (landing) standIn(landing.room, landing.at);
    },
    end: () => {
      placeDraggedMan(null);
      ed.view.setGlow?.([]);
      ed.view.inside.showLanding(null);
    },
  });
  onRoot('pointerdown', e => {
    const button = (e.target as Element).closest<HTMLButtonElement>('[data-action=man]');
    if (button && !button.disabled && !insideShown) man.down(e);
  });
  // on the page: he is dragged off his button, and the button may be drawn anew meanwhile
  addEventListener('pointermove', e => man.move(e), true);
  addEventListener('pointerup', e => man.up(e), true);
  addEventListener('pointercancel', () => man.cancel(), true);
  addEventListener(
    'keydown',
    e => {
      // Esc puts him back, and does nothing else
      if (e.key !== 'Escape' || $('.man-dragged').hidden) return;
      man.cancel();
      e.stopImmediatePropagation();
    },
    true,
  );
  // From outside, or over the floors drawn one over another, no spot of the floor can be pointed at: he goes where a tap leads.
  const manStepsOnFloor = (): boolean => !!ed.wholeHome?.() || !!ed.outsideLook?.();
  function landingAt(x: number, y: number): {room: string; at: Point} | null {
    if (manStepsOnFloor() || !overModel(x, y)) return null;
    const hit = ed.view.pick(x, y);
    const room = hit && listedRoom(hit.inside);
    return room && ed.view.inside.mayEnter(room) ? {room, at: hit.inside} : null;
  }
  // over the 3D itself, not over the panel or a button on it
  const overModel = (x: number, y: number): boolean =>
    !(root.elementFromPoint(x, y) as Element | null)?.closest(
      '.sidebar,.room-strip,.floor-float,.view-controls',
    );
  function placeDraggedMan(spot: ScreenSpot | null): void {
    const dragged = $('.man-dragged');
    dragged.hidden = !spot;
    if (!spot) return;
    const box = dragged.parentElement!.getBoundingClientRect();
    dragged.style.transform = `translate(${spot[0] - box.left}px,${spot[1] - box.top}px) translate(-50%,-100%)`;
  }
  function stepInside(at?: Point, facing?: Point): void {
    const room = cur();
    if (!room) return;
    ed.view.setGlow?.([]);
    ed.view.inside.listen({
      floorAbove: () => floorBeside(true) !== null,
      onGround: () => !!siteRoof(ed.plan) || hasStoreys(ed.plan),
      onInside: showInside,
      onRoom: walkedInto,
      onFloor: (up, landing) => {
        const floor = floorBeside(up);
        if (!floor) return;
        ed.showStorey?.(floor);
        const room = listedRoom(landing);
        if (room) nav.room(room, undefined, false);
        render();
      },
      onWalk: () => {
        if (hasWalked) return;
        hasWalked = true;
        try {
          localStorage.setItem(WALKED_KEY, '1');
        } catch {
          // a private window: told again next time
        }
        insideBar();
      },
    });
    ed.view.inside.enter(room, {at, facing});
  }
  // Back above the room one is in.
  function stepOut(): void {
    const room = planRoom(cur() ?? '');
    // the panel first: the view from above is fitted to what it leaves free
    showInside(false);
    if (room) flyToRoom(room);
    else ed.view.home();
    ed.view.inside.leave();
    render();
  }
  function showInside(shown: boolean): void {
    if (shown === insideShown) return;
    insideShown = shown;
    // the tips over the things are the view from above's; inside, a tap shows a thing's own card
    readings.clear();
    ed.view.setHighlight('item', null);
    if (!shown) {
      inWords = !hasWalked;
      showThing(null);
      if (!round?.changingFloor) round = null;
    }
    $('.shell').classList.toggle('inside-home', shown);
    ed.insets3d?.();
    if (shown) faceReadings();
    render();
  }
  // One walked into another room: its screen in the panel, its readings on a wall one looks at.
  function walkedInto(id: string): void {
    if (id !== cur()) {
      if (!model().rooms.some(room => room.id === id)) return;
      nav.room(id, undefined, false);
      ed.view.setOutline?.(id);
      render();
      $('.sidebar').scrollTop = 0;
    }
    faceReadings();
  }
  function faceReadings(): void {
    const room = cur();
    const [x, y] = ed.view.inside.looking();
    if (room) ed.setRoomView?.({room, cam: [-x, -y]});
  }
  // The floor with rooms right over the one shown, or under it; null: none.
  function floorBeside(up: boolean): string | null {
    // the top floor first
    const floors = storeysOf(ed.plan);
    const at = floors.findIndex(floor => floor.id === shownStorey(ed.plan).id);
    const beside = floors[up ? at - 1 : at + 1];
    return beside && storeyRooms(ed.plan, beside.id).length > 0 ? beside.id : null;
  }
  // ---------- the plan beside the view from inside: where one is on it, and which way one looks (look/home-map.ts) ----------
  const MAP_FOLDED_KEY = 'home-twin:map-folded';
  // How far what one sees is shown on the plan.
  const MAP_SIGHT_METRES = 5;
  let mapFolded = readMapFolded();
  let mapOf: {version: string; floor: ShownFloor; square: MapSquare} | null = null;
  let litOnMap = new Set<string>();
  let mapFrame = 0;
  let manShownAt = '';
  function readMapFolded(): boolean {
    try {
      return localStorage.getItem(MAP_FOLDED_KEY) !== null;
    } catch {
      return false;
    }
  }
  function foldMap(): void {
    mapFolded = !mapFolded;
    try {
      if (mapFolded) localStorage.setItem(MAP_FOLDED_KEY, '1');
      else localStorage.removeItem(MAP_FOLDED_KEY);
    } catch {
      // a private window: as it is until the page is closed
    }
    render();
  }
  function homeMap(M: LookModel): void {
    const map = $('.home-map');
    const now = insideShown ? ed.view.inside.shownFloor() : null;
    const square = now && mapSquare(now.floor.walls);
    map.hidden = !square;
    if (!now || !square) return;
    map.classList.toggle('folded', mapFolded);
    const fold = $('.map-fold');
    const name = mapFolded ? t('Show the plan') : t('Hide the plan');
    if (fold.title !== name) {
      fold.title = name;
      fold.setAttribute('aria-label', name);
      fold.setAttribute('aria-expanded', String(!mapFolded));
      fold.innerHTML = icon(mapFolded ? 'map' : 'collapse');
    }
    if (mapFolded) return;
    litOnMap = new Set(M.rooms.filter(({lamps}) => lamps.some(({on}) => on)).map(({id}) => ownId(id)));
    drawMapFloor(true);
    if (!mapFrame) moveManOnMap();
  }
  // The floor on the map: drawn anew when it is another one, or has changed; its rooms with a light on.
  function drawMapFloor(relit: boolean): void {
    const now = ed.view.inside.shownFloor();
    if (!now) return;
    const isSame = mapOf?.version === now.version && mapOf.floor.walls === now.floor.walls;
    if (!isSame) {
      const square = mapSquare(now.floor.walls);
      if (!square) return;
      mapOf = {...now, square};
      $('.map-floor').innerHTML = floorOnMap(now.floor, square);
      manShownAt = '';
    }
    if (isSame && !relit) return;
    for (const shape of root.querySelectorAll<SVGElement>('.map-room'))
      shape.classList.toggle('lit', litOnMap.has(now.floor.rooms[Number(shape.dataset.at)].id));
  }
  // He goes where one goes, and turns as one does.
  function moveManOnMap(): void {
    mapFrame = 0;
    if (!insideShown || mapFolded) return;
    mapFrame = requestAnimationFrame(moveManOnMap);
    // the floor a staircase leads to is there a little after the panel has its name
    drawMapFloor(false);
    const {p, yaw} = ed.view.inside.standing();
    const at = `${p[0].toFixed(3)} ${p[1].toFixed(3)} ${yaw.toFixed(3)}`;
    if (at === manShownAt) return;
    manShownAt = at;
    const man = $('.map-man');
    placeOnMap(man, p);
    man.style.setProperty('--turn', `${(-yaw * 180) / Math.PI}deg`);
    const glow = $('.map-floor radialGradient');
    glow.setAttribute('cx', String(p[0]));
    glow.setAttribute('cy', String(-p[1]));
    glow.setAttribute('r', String(MAP_SIGHT_METRES));
    $('.map-sight').setAttribute('d', mapPath([ed.view.inside.sight(MAP_SIGHT_METRES)]));
  }
  function placeOnMap(mark: HTMLElement, p: Point): void {
    if (!mapOf) return;
    const [across, down] = shareOnMap(mapOf.square, p);
    mark.style.left = `${(across * 100).toFixed(2)}%`;
    mark.style.top = `${(down * 100).toFixed(2)}%`;
  }
  // The plan tapped: one walks to that spot of the room there.
  onRoot('click', e => {
    const plan = (e.target as Element).closest('.map-plan');
    if (!plan || !mapOf) return;
    const box = plan.getBoundingClientRect();
    const {clientX, clientY} = e as MouseEvent;
    const at = pointOnMap(mapOf.square, (clientX - box.left) / box.width, (clientY - box.top) / box.height);
    const room = mapOf.floor.rooms.find(({solid, polygon}) => !solid && pointIn(at, polygon));
    if (!room || !ed.view.inside.mayEnter(room.id)) return;
    showThing(null);
    ed.view.inside.goToRoom(room.id, {at});
    const mark = $('.map-mark');
    mark.hidden = true;
    placeOnMap(mark, at);
    // its fading out begins anew
    void mark.offsetWidth;
    mark.hidden = false;
  });
  // ---------- a round of the home: through the rooms where something is left on or open (look/home-round.ts) ----------
  interface HomeRound {
    /** The rooms to see, as the whole home names them (model). */
    rooms: string[];
    /** The room it is in, an index into rooms; past the last one: all are seen. */
    at: number;
    /** How many lamps were turned off on it. */
    turnedOff: number;
    /** Its next room is on another floor, which is being opened. */
    changingFloor: boolean;
  }
  // After the lights of a room go off, one sees it dark for a moment before going on.
  const SEEN_DARK_MS = 1600;
  let round: HomeRound | null = null;
  let roundGoesOn: ReturnType<typeof setTimeout> | 0 = 0;
  const floorOfRoom = (id: string): string | null => (id.includes('|') ? id.split('|')[0] : null);
  const ownId = (id: string): string => id.split('|').at(-1)!;
  // every floor's rooms: a round is of the whole home, whichever floor is shown
  const roundRooms = (M: LookModel): RoundRoom[] =>
    M.rooms.map(room => ({...room, floor: floorOfRoom(room.id)}));
  const roundOffered = (M: LookModel): boolean => !editing && !lay && roundRooms(M).some(worthALook);
  function startRound(): void {
    const outside = ed.wholeHome?.() || ed.outsideLook?.();
    const floors = storeysOf(ed.plan)
      .sort((one, other) => one.level - other.level)
      .map(({id}) => id);
    const several = hasStoreys(ed.plan);
    const first = !several ? null : outside ? floorToStepOnto(ed.plan) : shownStorey(ed.plan).id;
    const rooms = roundOrder(roundRooms(model(true)), first, several ? floors : []);
    if (!rooms.length) return;
    // Leave the joystick under the thumb throughout the round. On touchscreens the actions go with the room.
    if (touchScreen.matches) $('.panel-navigation').after($('.round-bar'));
    else $('.home-map').before($('.round-bar'));
    round = {rooms, at: 0, turnedOff: 0, changingFloor: false};
    goToRoundRoom();
  }
  const roundRoom = (): LookRoom | undefined =>
    model(true).rooms.find(({id}) => id === round?.rooms[round.at]);
  // The room it is at: walked to on the floor one is on, come down into from above, or on another floor.
  function goToRoundRoom(): void {
    const id = round?.rooms[round.at];
    if (!round || !id) return;
    const floor = floorOfRoom(id);
    const own = ownId(id);
    showThing(null);
    const outside = !!ed.wholeHome?.() || !!ed.outsideLook?.();
    if (outside || (floor && floor !== shownStorey(ed.plan).id)) {
      const target = floor ?? shownStorey(ed.plan).id;
      const name = storeysOf(ed.plan).find(found => found.id === target)?.name;
      const fromIsland = !!ed.island?.active && outside;
      round.changingFloor = true;
      switchView(name || t('Inside'), () => {
        showFloor(target);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (round) round.changingFloor = false;
            if (round) comeToRoundRoom(own, fromIsland);
          }),
        );
      });
      return;
    }
    comeToRoundRoom(own, false);
  }
  function comeToRoundRoom(own: string, fromIsland: boolean): void {
    // no floor to stand on there: the next one
    if (!ed.view.inside.mayEnter(own)) return nextRoundRoom();
    const facing = toSeeIn(own);
    if (insideShown) {
      nav.room(own, undefined, false);
      ed.view.setOutline?.(own);
      ed.view.inside.goToRoom(own, {facing});
      $('.sidebar').scrollTop = 0;
    } else standIn(own, undefined, fromIsland, facing);
    render();
  }
  // What to look at in a room of the floor shown: the window or the door left open; none: the most there is to see of the room.
  function toSeeIn(own: string): Point | undefined {
    const room = roundRoom();
    if (!room) return undefined;
    for (const entity of leftIn(room).open) {
      const on = ed.plan.devices.find(device => device.entity === entity && device.opening)?.opening;
      const opening = ed.plan.openings.find(({id}) => id === on);
      if (opening?.a && opening.b) return centroid([opening.a, opening.b]);
    }
    return undefined;
  }
  function roundLightsOff(): void {
    const room = roundRoom();
    if (!round || !room) return;
    const {lamps, open} = leftIn(room);
    round.turnedOff += lamps.length;
    turn(lamps, false);
    // a window left open is read before one goes on
    if (open.length) return;
    const at = round.at;
    clearTimeout(roundGoesOn);
    roundGoesOn = setTimeout(() => {
      if (round?.at === at) nextRoundRoom();
    }, SEEN_DARK_MS);
  }
  // On to the next room with something still to see to: a light may have been turned off meanwhile.
  function nextRoundRoom(): void {
    if (!round) return;
    clearTimeout(roundGoesOn);
    const {rooms} = model(true);
    const toSee = new Set(rooms.filter(worthALook).map(({id}) => id));
    do round.at++;
    while (round.at < round.rooms.length && !toSee.has(round.rooms[round.at]));
    if (round.at < round.rooms.length) goToRoundRoom();
    else render();
  }
  function endRound(): void {
    clearTimeout(roundGoesOn);
    round = null;
    render();
  }
  let roundShownHtml = '';
  function roundBar(): void {
    const bar = $('.round-bar');
    const html = round && insideShown ? roundHtml(round) : '';
    if (html === roundShownHtml) return;
    roundShownHtml = html;
    const focused = !!root.activeElement?.closest('.round-bar');
    bar.hidden = !html;
    bar.innerHTML = html;
    // by the keys the round goes on from the same button
    if (focused) bar.querySelector<HTMLElement>('.round-main')?.focus();
  }
  function roundHtml({rooms, at, turnedOff}: HomeRound): string {
    const done = at >= rooms.length;
    const M = model(true);
    const steps = rooms.map((_, i) => `<i${i < at ? ' class="seen"' : i === at ? ' class="now"' : ''}></i>`);
    const track = `<span class="round-track" aria-hidden="true">${steps.join('')}</span>`;
    const stop = `<button class="round-stop" data-action="round-stop" title="${escape(t('Stop the round'))}" aria-label="${escape(t('Stop the round'))}">${icon('close')}</button>`;
    const stillOpen = (list: LookRoom[]): string[] =>
      list.flatMap(({dev}) => dev.contacts.filter(({open}) => open).map(({name}) => name));
    if (done) {
      const open = stillOpen(M.rooms);
      const parts = [
        turnedOff ? t('{0, plural, one {# light turned off} other {# lights turned off}}', turnedOff) : '',
        open.length ? t('Open: {0}', open.join(', ')) : '',
      ].filter(Boolean);
      return `${track}<span class="round-chip done">${icon('check')}</span>
        <span class="round-text" role="status"><strong>${escape(t('All rooms seen'))}</strong><small>${escape(parts.join(' · '))}</small></span>
        <span class="round-acts"><button class="round-main" data-action="round-done">${escape(t('View from above'))}</button></span>${stop}`;
    }
    const room = M.rooms.find(({id}) => id === rooms[at]);
    if (!room) return '';
    const {lamps, open} = leftIn(room);
    const parts = [
      lamps.length ? t('{0, plural, one {# light on} other {# lights on}}', lamps.length) : '',
      open.length ? t('Open: {0}', stillOpen([room]).join(', ')) : '',
    ].filter(Boolean);
    const last = at === rooms.length - 1;
    const onward = `<button class="round-next${lamps.length ? '' : ' round-main'}" data-action="round-next">${escape(last ? t('Done') : t('Next'))}</button>`;
    const off = lamps.length
      ? `<button class="round-main lit" data-action="round-off">${icon('bulb')}${escape(t('Turn off'))}</button>`
      : '';
    return `${track}<span class="round-chip${lamps.length ? ' lit' : ''}">${icon(lamps.length ? 'bulb' : open.length ? 'door' : 'check')}</span>
      <span class="round-text" role="status"><strong>${escape(room.short)}</strong><small>${escape(parts.join(' · ') || t('Everything is off'))}</small></span>
      <span class="round-acts">${off}${onward}</span>${stop}`;
  }

  // A tap inside: a lamp is switched, a curtain opens or shuts, any other device shows its controls beside it; anything else
  // is walked to.
  function tapInside(x: number, y: number): void {
    showThing(null);
    const hit = ed.view.pick(x, y);
    if (hit?.item && vehicles.open(hit.item)) return;
    const {lamp, entity} = thingUnder(x, y, hit);
    const light = ed.plan.lights.find(({id}) => id === lamp);
    if (light) {
      turn([light.id], !lampState(light.id).on);
      const at = hit?.lamp ? hit.p : (light.points[0] ?? light.segments[0]?.[0]);
      const height = hit?.lamp ? hit.height : (light.h ?? 0);
      if (at) showThing({id: light.id, lamp: true, at, height});
      return;
    }
    if (hit && entity) {
      showThing({id: entity, lamp: false, at: hit.p, height: hit.height});
      moveTappedCover(entity);
      return;
    }
    ed.view.inside.goTo(x, y, hit);
  }
  // What a tap there controls: the lamp hit, or the device; else a lamp within a finger's reach (its backlight, for a TV that
  // nothing in Home Assistant switches). Of no device without controls.
  function thingUnder(
    x: number,
    y: number,
    hit: PickHit | null,
  ): {lamp: string | null; entity: string | null} {
    if (hit?.lamp) return {lamp: hit.lamp, entity: null};
    const vacuums = ed.ha ? vacuumSpots(ed.plan, ed.ha) : [];
    const entity = hit && entityOfThing(hit, {plan: ed.plan, vacuums});
    if (entity && thingControls({id: entity, lamp: false})) return {lamp: null, entity};
    return {lamp: lampNear(x, y, hit), entity: null};
  }
  // The mouse resting over a spot inside: the hand over what a tap controls. Not looked for on every move: it takes a ray
  // through the whole home.
  const HOVER_REST_MS = 45;
  let thingHover: ReturnType<typeof setTimeout> | 0 = 0;
  function hoverInside(x: number, y: number): void {
    if (!insideShown) return;
    const hit = ed.view.pick(x, y);
    const {lamp, entity} = thingUnder(x, y, hit);
    hoverLamp(lamp, [x, y]);
    const controlled = lamp !== null || entity !== null;
    ed.view.inside.overThing(controlled);
    ed.view.setHighlight('item', entity === null ? null : (hit?.item ?? null));
    const canvas = ed.view.renderer?.domElement;
    if (canvas) canvas.style.cursor = controlled ? 'pointer' : 'grab';
  }
  // A curtain or a blind tapped: open when it is shut, else shut; on its way it stops.
  function moveTappedCover(entity: string): void {
    const cover =
      model()
        .rooms.flatMap(room => room.covers)
        .find(found => found.entity === entity) ?? deviceOfNoRoom(entity).covers[0];
    if (!cover?.ok) return;
    const service = cover.moving ? 'stop_cover' : cover.pos! > 1 ? 'close_cover' : 'open_cover';
    call('cover', service, {entity_id: entity});
  }

  // ---------- the controls of a thing tapped inside, beside it (look/thing-card.ts) ----------
  interface TappedDevice {
    /** A lamp of the plan, or a Home Assistant entity. */
    id: string;
    lamp: boolean;
    /** Where it was tapped. */
    at: Point;
    height: number;
  }
  // a lamp's card goes by itself, a while after it was last touched: its lamp is switched already
  const LAMP_CARD_MS = 4000;
  // the editor's own bar, and Home Assistant's menu button, are at the top of the view
  const VIEW_TOP_PX = 60;
  let thing: TappedDevice | null = null;
  let thingUntil = Infinity;
  let thingFrame = 0;
  let thingShownHtml = '';
  // null: the card goes.
  function showThing(next: TappedDevice | null): void {
    thing = next;
    thingUntil = next?.lamp ? performance.now() + LAMP_CARD_MS : Infinity;
    thingShownHtml = '';
    drawThing();
  }
  // The card as the device is now; it goes with a device that is no more.
  function drawThing(): void {
    const card = $('.thing-card');
    const html = thing ? thingControls(thing) : '';
    if (html !== thingShownHtml) {
      thingShownHtml = html;
      card.innerHTML = html && `<div class="tiles">${html}</div>`;
    }
    if (!html) thing = null;
    if (!thingFrame) placeThing();
  }
  // The same controls the panel has for it, whichever room lists it.
  function thingControls({id, lamp}: Pick<TappedDevice, 'id' | 'lamp'>): string {
    const robot = vac.find(({entity}) => entity === id);
    if (robot) return vacuumCard(robot, false);
    for (const room of model().rooms) {
      const light = lamp && room.lamps.find(found => found.id === id);
      if (light) return lightTileOf(light, room);
      const climate = room.climate.find(found => found.id === id);
      if (climate) return climateDevice(id, climate.name, 'row');
      const air = room.dev.air?.find(({entity}) => entity === id);
      if (air) return airDevice(air);
      const cover = room.covers.find(({entity}) => entity === id);
      if (cover) return coverTile(cover);
      const opener = room.dev.contacts.find(found => found.entity === id && found.opener);
      if (opener) return garageTile(opener, room);
      const powered = room.dev.switches.find(({entity}) => entity === id);
      if (powered) return switchTile(powered, room);
    }
    const {acs, covers, air} = deviceOfNoRoom(id);
    if (acs[0]) return climateDevice(id, acs[0].title, 'row');
    if (covers[0]) return coverTile(covers[0]);
    return air?.[0] ? airDevice(air[0]) : '';
  }
  // A device that Home Assistant has in no room's area is on no room's page, yet it can stand on the plan, and is seen inside.
  function deviceOfNoRoom(entity: string): ReturnType<typeof deviceViews> {
    const devices = ed.ha?.devices?.().filter(device => device.entity === entity) ?? [];
    return deviceViews(devices, {entity: stateNow});
  }
  // Kept beside its thing as one looks round.
  function placeThing(): void {
    thingFrame = 0;
    const card = $('.thing-card');
    if (!thing) {
      card.hidden = true;
      return;
    }
    if (card.matches(':hover') || dimming)
      thingUntil = thing.lamp ? performance.now() + LAMP_CARD_MS : Infinity;
    card.hidden = false;
    const spot = ed.view.onPage(thing.at, thing.height);
    const box = card.parentElement!.getBoundingClientRect();
    const free = freeView();
    // an air conditioner's controls, all shown, are taller than a low window: they scroll in the card
    card.style.maxHeight = `${tallestCard(free)}px`;
    const place = spot && cardSpot(spot, {width: card.offsetWidth, height: card.offsetHeight}, free);
    if (!place || performance.now() > thingUntil) {
      thing = null;
      card.hidden = true;
      return;
    }
    card.style.transform = `translate(${(place[0] - box.left).toFixed(1)}px,${(place[1] - box.top).toFixed(1)}px)`;
    thingFrame = requestAnimationFrame(placeThing);
  }
  // The part of the page where the 3D is seen: beside the panel, over the room buttons.
  function freeView(): Box {
    const map = $('.map-card').getBoundingClientRect();
    const beside = getComputedStyle($('.sidebar')).position === 'absolute';
    const right = beside ? $('.sidebar').offsetWidth + floatInset() : 0;
    const strip = $('.room-strip');
    // over its buttons only: above them it is a shade over the 3D
    const shade = parseFloat(getComputedStyle(strip).paddingTop);
    const bottom = beside && strip.offsetHeight ? strip.offsetHeight - shade : 0;
    return {
      left: map.left,
      top: map.top + VIEW_TOP_PX,
      width: map.width - right,
      height: map.height - VIEW_TOP_PX - bottom,
    };
  }
  // The lamp of the room within a finger's reach of a spot, unless what was hit stands before it.
  function lampNear(x: number, y: number, hit: PickHit | null): string | null {
    const id = tappableLampAt(x, y);
    const light = ed.plan.lights.find(found => found.id === id);
    if (!light || light.h == null) return null;
    const {h} = light;
    const points = [...light.points, ...light.segments.flat()];
    const hidden = !!hit && points.every(point => ed.view.inside.hides(hit, point, h));
    return hidden ? null : light.id;
  }

  /** A tap on the solar panels or the collectors: their sensor's card in Home Assistant, the power's or the water's first. */
  function openSolar(use: SolarUse): void {
    const {power, energy} = ed.solarOutput.sources();
    const {water, collector} = ed.plan.roof?.solar ?? {};
    const sensor = use === 'power' ? (power[0] ?? energy[0]) : (water ?? collector);
    if (sensor && !ed.ha?.demo) ed.ha?.moreInfo?.(sensor);
  }

  // ---------- a lamp switched by a tap on it in the 3D (look/lamp-tap.ts) ----------
  // How long a lamp's name and state stay beside it after a tap, when it answers at once.
  const LAMP_TIP_MS = 1800;
  // The lamp tapped last, its tip shown until `until` or while the lamp is awaited (device-wait.ts); null: none.
  let tappedLamp: {id: string; until: number} | null = null;
  // The lamp under the mouse; null: none.
  let hoveredLamp: string | null = null;
  // Where the mouse is over that lamp, or where the lamp was tapped: the tip stands over the spot of the fitting nearest it.
  let lampPointer: ScreenSpot = [0, 0];
  let lampTipFrame = 0;
  let lampTipShownHtml = '';
  /** How much of the 3D's right side the panel floats over; 0: it stands beside or under the 3D. */
  function coveredRight(): number {
    const sidebar = $('.sidebar');
    const isFloating = getComputedStyle(sidebar).position === 'absolute';
    return isFloating ? sidebar.offsetWidth + floatInset() : 0;
  }
  /** Whether the 3D tells of what is under the mouse or tapped: not in the whole home of several floors, on a compact card, or while the panel is being changed. */
  function takesTips(): boolean {
    if (!on || ed.wholeHome?.()) return false;
    return !layers.active() && !host.classList.contains('compact') && !editing && !lay && !dnd;
  }
  // The lamps of the room opened, each with its fitting on the page. None outside a room, in the whole home of several floors
  // (its floors are drawn stacked), on a compact card, or while the panel is being changed.
  function openRoomLampsOnScreen(): LampOnScreen[] {
    return takesTips() ? roomLampsOnScreen() : [];
  }
  function roomLampsOnScreen(): LampOnScreen[] {
    const room = nav.current.level === 'room' ? cur() : null;
    if (!room || !ed.view.renderer?.domElement) return [];
    // a lamp on a wall hidden to show the room is not drawn, and takes no tap
    const drawn = ed.plan.lights.filter(light => ed.view.lampShown(light.id));
    return lampsOnScreen(drawn, room, (point, height) => ed.view.onPage(point, height));
  }
  // The lamp of the room opened under a spot of the page; null: none within reach.
  function tappableLampAt(x: number, y: number): string | null {
    return lampUnder(openRoomLampsOnScreen(), [x, y]);
  }
  // A lamp tapped in the 3D: switched as its tile switches it, its name and what it does now shown beside it.
  function switchTappedLamp(id: string, pointer: ScreenSpot): void {
    const turnOn = !lampState(id).on;
    turn([id], turnOn);
    flyToDevice(lampById(id)?.entity ?? id);
    tappedLamp = {id, until: performance.now() + LAMP_TIP_MS};
    lampPointer = pointer;
    showLampTip();
  }
  // The mouse came over a lamp of the room opened, or left it: the hand over a lamp, the view's own grab elsewhere.
  // The cursor is set again on every move over a lamp: the view's own drag sets its grab back when a press ends (scene.ts).
  function hoverLamp(id: string | null, pointer?: ScreenSpot): void {
    const canvas = ed.view.renderer?.domElement;
    if (canvas && id) canvas.style.cursor = 'pointer';
    if (id && pointer) lampPointer = pointer;
    if (id === hoveredLamp) return;
    if (canvas && !id) canvas.style.cursor = 'grab';
    hoveredLamp = id;
    showLampTip();
  }
  function showLampTip(): void {
    if (!lampTipFrame) lampTipFrame = requestAnimationFrame(placeLampTip);
  }
  // The tip beside the lamp under the mouse or tapped, kept beside it as the camera moves; hidden once there is none.
  function placeLampTip(): void {
    lampTipFrame = 0;
    const tip = $('.lamp-tip');
    const id = lampTipLamp();
    const lamp = id ? openRoomLampsOnScreen().find(found => found.id === id) : undefined;
    const spot = lamp ? lampTipSpot(lamp, lampPointer) : null;
    ed.view.setHighlight('lamp', spot ? id : null);
    if (!id || !spot) {
      tip.hidden = true;
      return;
    }
    const html = lampTipHtml(id);
    if (html !== lampTipShownHtml) {
      lampTipShownHtml = html;
      tip.innerHTML = html;
    }
    const box = tip.parentElement!.getBoundingClientRect();
    const left = (spot[0] - box.left).toFixed(1);
    const top = (spot[1] - box.top).toFixed(1);
    tip.style.transform = `translate(${left}px,${top}px) translate(-50%,calc(-100% - 12px))`;
    tip.hidden = false;
    lampTipFrame = requestAnimationFrame(placeLampTip);
  }
  // The lamp whose tip is shown: the one under the mouse, else the one tapped while its time lasts or while it is awaited.
  function lampTipLamp(): string | null {
    if (hoveredLamp) return thing?.id === hoveredLamp ? null : hoveredLamp;
    if (!tappedLamp) return null;
    const wait = lampState(tappedLamp.id).wait;
    const awaited = wait !== null && wait.stage !== 'sent';
    if (awaited || performance.now() < tappedLamp.until) return tappedLamp.id;
    tappedLamp = null;
    return null;
  }
  // "Ceiling light / On", or what an awaited lamp is doing ("Turning on…", "No response").
  function lampTipHtml(id: string): string {
    const light = lightsNow().find(found => found.id === id);
    const state = lampState(id);
    const doing = lampWaitText(state.wait) || (state.on ? t('On') : t('Off'));
    return `<b>${escape(light?.name || id)}</b><small>${escape(doing)}</small>`;
  }
  // The room the panel lists under a spot of the 3D: the spot a little inside from what was hit (a wall's face is a room's
  // wall), else a room within a step of it; null: outside the home, or a room the panel does not list. The whole home of
  // several floors: none, its lower floors are drawn never to be picked (scene.ts).
  function roomUnder(x: number, y: number): string | null {
    if (ed.wholeHome?.()) return null;
    const hit = ed.view.pick(x, y);
    return hit ? listedRoom(hit.inside) : null;
  }
  function listedRoom(inside: Point): string | null {
    const room = roomAt(ed.plan, inside);
    if (!room) return null;
    return isListed(room.id) ? room.id : null;
  }
  const isListed = (id: string): boolean => model().rooms.some(room => room.id === id);
  // To a room pressed: as it was set up (D-162, core/press-view.ts), else from an angle picked for it.
  function flyToRoom(room: Room): void {
    if (room.press) flyAsSaved(room.press, room);
    else focusRoom(room);
  }
  // The camera goes as a view kept on this room says; the readings of the room opened come to a wall seen from there (RoomView).
  function flyAsSaved(press: PressView, room: Room): void {
    ed.view.flyTo(viewOnPlan(press.view, room), press);
    if (cur() !== room.id) return;
    const {theta} = ed.view.flightTo() ?? ed.view.getView();
    ed.setRoomView?.({room: room.id, cam: [Math.sin(theta), -Math.cos(theta)]});
  }
  // A device pressed goes to its own view, when one was set up; → whether it was. Its floor is shown for it from the overview; a
  // room's screen stays in its room. Not inside the home, where one walks, nor on a compact card, which only looks.
  function flyToDevice(device: string): boolean {
    if (insideShown || editing || lay || round || presses.isOpen() || host.classList.contains('compact'))
      return false;
    const own = devicePress(ed.plan, device);
    if (!own) return false;
    const shown = !ed.wholeHome?.() && !ed.outsideLook?.() && shownStorey(ed.plan).id === own.floor;
    if (!shown) {
      if (nav.current.level !== 'overview') return false;
      switchView(storeysOf(ed.plan).find(({id}) => id === own.floor)?.name ?? '', () => {
        showFloor(own.floor);
        requestAnimationFrame(() => requestAnimationFrame(() => flyToDevice(device)));
      });
      return true;
    }
    const room = planRoom(own.room);
    if (room) flyAsSaved(own.press, room);
    return !!room;
  }
  // the camera flies to the room from a side that shows its readings too, and they come to a wall seen from there (RoomView)
  function focusRoom(room: Room): void {
    const readings = (toCamera: Vector): PlacedSensor[] => ed.roomReadings?.(room.id, toCamera) ?? [];
    const angle = ed.view.focus(room.polygon, {pad: 1.25, readings});
    if (!angle) return ed.setRoomView?.(null);
    ed.setRoomView?.({room: room.id, cam: [Math.sin(angle.theta), -Math.cos(angle.theta)]});
  }
  function goBack(): void {
    const e = nav.back();
    if (e?.island) return goHome(true);
    if (nav.current.level !== 'room' && nav.current.level !== 'device') ed.setRoomView?.(null);
    ed.view.setOutline?.(cur());
    if (e?.camera) ed.view.flyTo?.(e.camera);
    else ed.view.home();
    render();
    $('.sidebar').scrollTop = 0;
  }
  // the overview's name: the whole home, or the floor shown of a home of several (its rooms are the ones listed)
  const wholeName = (): string =>
    hasStoreys(ed.plan) && !ed.wholeHome?.() ? shownStorey(ed.plan).name : t('Whole home');
  function resetNavigation(): void {
    editing = null;
    drafts = {};
    dropPress();
    lay = null;
    nav.home();
    ed.setRoomView?.(null);
    ed.view.setOutline?.(null);
    $('.sidebar').scrollTop = 0;
  }
  function goHome(overview = false): void {
    if (overview && ed.island?.enabled && !ed.outsideLook?.()) return switchView(t('Outside'), showOutside);
    resetNavigation();
    showInside(false);
    ed.view.home();
    ed.view.inside.leave();
    render();
  }
  // hovering in the overview (and on the room buttons at the bottom — always) — light rises from the floor of those rooms
  const glowAt = (e: PointerEvent, anywhere: boolean): void => {
    if (flashT) return;
    const h = (e.target as Element).closest?.<HTMLElement>('[data-highlight]');
    const shown = h && (anywhere || ['overview', 'stats'].includes(nav.current.level));
    const rooms = shown ? (h.dataset.highlight as string).split(' ').filter(Boolean) : []; // the selector asks for it
    // the room opened is in view and outlined: the pointer left on its button after the press would keep it alight
    const opened = nav.current.level === 'room' ? cur() : null;
    ed.view.setGlow?.(rooms.filter(id => id !== opened));
  };
  onRoot('pointerover', e => {
    if (e.pointerType === 'touch') return;
    glowAt(e, !!(e.target as Element).closest?.('.room-strip'));
  });
  onRoot('pointerout', e => {
    if (!e.relatedTarget || !root.contains(e.relatedTarget as Node)) {
      if (!flashT) ed.view.setGlow?.([]);
    }
    if (
      nav.current.level === 'stats' &&
      !(e.relatedTarget as Element | null)?.closest?.('.stats-view [data-chart]')
    )
      statsPointer(null);
  });
  onRoot('pointermove', e => {
    if (nav.current.level === 'stats' && (e.target as Element).closest?.('.stats-view')) statsPointer(e);
  });
  onRoot('click', e => {
    // the events here come from our elements; an element with an action is a button
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-action]');
    if (!b || b.disabled) return;
    // each action's button carries the id or the room its action reads
    const {action: a, id, room} = b.dataset as DOMStringMap & {id: string; room: string};
    if (a === 'room-map') layers.toggle();
    else if (a === 'room') selectRoom(room);
    else if (a?.startsWith('press-')) presses.act(a, b);
    else if (a === 'card-gear') {
      // the gear stands on a card of “Customize panel”
      openPressFrom(b, pressScope(lay!.cards.find(card => card.id === id)!));
    } else if (a === 'tray-gear') openPressFrom(b, trayScope(id));
    else if (a === 'back') {
      if (lay) closeLayout();
      else if (editing) closeEditor();
      else if (insideShown) stepOut();
      else goBack();
    } else if (a === 'inside') {
      if (insideShown) stepOut();
      else stepInside();
    } else if (a === 'man') {
      // let go over his button again: given up
      if (man.justDragged()) return;
      if (insideShown) stepOut();
      else stepIntoHome();
    } else if (a === 'map-fold') foldMap();
    else if (a === 'round') startRound();
    else if (a === 'round-off') roundLightsOff();
    else if (a === 'round-next') nextRoundRoom();
    else if (a === 'round-stop') endRound();
    else if (a === 'round-done') goHome();
    else if (a === 'layout-edit') openLayout();
    else if (a === 'layout-save') saveLayout();
    else if (a === 'layout-cancel') closeLayout();
    // the layout buttons show only while “Customize panel” is open (lay)
    else if (a === 'room-order-reset') {
      // the strip shows the plan's order at once; “Done” keeps it, “Cancel” brings back the rooms' own
      lay!.resetRoomOrder = true;
      layoutEditor();
      render();
      $('[data-action="layout-reset"]').focus({preventScroll: true});
    } else if (a === 'layout-reset') {
      lay!.cards = resolveLayout(null, lay!.builtin);
      lay!.views = {};
      layoutEditor();
    } else if (a === 'layout-view') {
      const view: ClimateCardView = b.dataset.view === 'dial' ? 'dial' : 'row';
      lay!.views[id] = view;
      layoutEditor();
      const chosen = `[data-action="layout-view"][data-id="${CSS.escape(id)}"][data-view="${view}"]`;
      root.querySelector<HTMLElement>(chosen)?.focus({preventScroll: true});
    } else if (a === 'layout-remove') {
      lay!.cards = lay!.cards.filter(c => c.id !== id);
      layoutEditor();
    } else if (a === 'tile-remove') {
      lay!.cards = removeEntity(lay!.cards, id, b.dataset.from);
      layoutEditor();
    } else if (a === 'tray-add') {
      const before = new Set(lay!.cards.map(c => c.id));
      lay!.cards = [...lay!.cards, id === 'entities' ? newFav(lay!.cards, t('Custom card')) : {id}];
      layoutEditor();
      $('.sidebar').scrollTop = $('.sidebar').scrollHeight;
      nameNewCard(before);
    } else if (a === 'tray-add-entity') {
      const before = new Set(lay!.cards.map(c => c.id));
      lay!.cards = addEntity(lay!.cards, id, t('Custom card'));
      layoutEditor();
      nameNewCard(before);
    } else if (a === 'fav') favPress(id, b);
    else if (a === 'scene-run') runScene(id);
    else if (a === 'scene-edit') {
      if (!busy) {
        drafts = {};
        openScene(SCENES[0].id);
      }
    } else if (a === 'scene-tab') openScene(id);
    else if (a === 'scene-save') saveScenes();
    else if (a === 'scene-cancel') closeEditor();
    // the reset button is in the open scene's editor
    else if (a === 'scene-reset') {
      drafts[editing!] = sceneDraft(editing!, homeSceneDevices());
      sceneEditor();
    } else if (a === 'home') goHome(true);
    else if (a === 'floor') {
      const floor = b.dataset.floor;
      if (floor && (ed.wholeHome?.() || ed.outsideLook?.() || floor !== shownStorey(ed.plan).id)) {
        switchView(b, () => showFloor(floor));
      } else if (floor && nav.current.level === 'room') goHome();
    } else if (a === 'whole-layout') {
      switchView(b, () => {
        if (ed.wholeHome?.() && !ed.outsideLook?.()) ed.setWholeHome?.(false);
        else {
          ed.setOutsideLook?.(false);
          ed.setWholeLayout?.('apart');
          ed.setWholeHome?.(true);
        }
      });
    } else if (a === 'outside') {
      if (!ed.outsideLook?.()) switchView(b, showOutside);
    } else if (a === 'night') {
      ed.toggleNight?.();
      render();
    } else if (a === 'picture') {
      showPicture(!pictureOpen);
    } else if (a === 'garden-power') toggleGarden(id);
    else if (a === 'all-off')
      turn(
        [
          ...model().rooms.flatMap(r => r.lamps.filter(l => l.on).map(l => l.id)),
          ...outsideLamps().map(l => l.id),
        ],
        false,
      );
    else if (a === 'ltile-lamp') {
      if (performance.now() < dimClickUntil) return; // the end of a brightness drag, not a tap
      const L = lampById(id);
      if (L) turn([id], !lampState(id).on);
    } else if (a === 'extras-technical') {
      if (technicalOpen.has(room)) technicalOpen.delete(room);
      else technicalOpen.add(room);
      render();
    } else if (a === 'ltile-power') {
      const p = model().rooms.find(x => x.id === room)?.light?.power;
      if (p) turn(p.ids, p.on);
    } else if (a === 'ctile-power' || a === 'ctile-step' || a === 'ac') {
      const command = b.dataset.command;
      if (a === 'ctile-power' || command === 'power') {
        targets.drop(id);
        sendClimate(id, 'power', 0);
      } else {
        const state = thermostatState(stateNow(id));
        const direction = a === 'ctile-step' ? Number(b.dataset.step) : command === 'increase' ? 1 : -1;
        if (state.temperature != null) sendSetpoint(id, state.temperature + state.step * direction);
      }
    } else if (a === 'expand-climate') {
      if (expandedClimate.has(id)) expandedClimate.delete(id);
      else expandedClimate.add(id);
      render();
    } else if (a === 'air') {
      const domain = id.split('.')[0];
      const state = stateNow(id);
      if (!['fan', 'humidifier'].includes(domain) || !state || !['on', 'off'].includes(state.state)) return;
      const command = b.dataset.command;
      if (command === 'power') {
        targets.drop(id);
        call(domain, state.state === 'on' ? 'turn_off' : 'turn_on', {entity_id: id});
      } else {
        const setting = airSetting(id, state);
        if (!setting || state.state !== 'on') return;
        const next = setting.value + (command === 'increase' ? 1 : -1) * setting.step;
        const value = Math.round(Math.max(setting.min, Math.min(setting.max, next)));
        askTarget(id, setting.key, value, setting.step);
      }
    } else if (a === 'covers-toggle') {
      const C =
        model()
          .rooms.find(x => x.id === room)
          ?.covers.filter(c => c.ok) || [];
      const open = C.some(c => c.pos! > 1); // an available cover has its position
      for (const c of C) call('cover', open ? 'close_cover' : 'open_cover', {entity_id: c.entity});
    } else if (a === 'cover-toggle') {
      // one curtain from its room tile: open when it is closed, else closed
      const cover = model()
        .rooms.flatMap(x => x.covers)
        .find(c => c.entity === id);
      if (cover?.ok) call('cover', cover.pos! > 1 ? 'close_cover' : 'open_cover', {entity_id: id});
    } else if (a === 'cover')
      // a cover button's command is one of the three
      call(
        'cover',
        {open: 'open_cover', close: 'close_cover', stop: 'stop_cover'}[
          b.dataset.command as 'open' | 'close' | 'stop'
        ],
        {
          entity_id: id,
        },
      );
    else if (a === 'water') waterPress(id);
    else if (a === 'switch') switchPress(id);
    else if (a === 'garage') garagePress(id);
    else if (a === 'vacuum-open') openVacuum(id);
    else if (a === 'stats-open')
      openStats(b.dataset.section as SectionId); // a statistics tile names its section
    else if (a === 'stats-section') {
      if (id !== st.section) {
        st.section = id as SectionId; // a section button's id is its section's
        st.room = null;
        render();
      }
    } else if (a === 'stats-period') {
      if (id !== st.period) {
        st.period = id;
        render();
      }
    } else if (a === 'stats-room') {
      st.room = st.room === room ? null : room;
      render();
    } else if (a === 'vacuum-start')
      vacuumPress(id, (b.dataset.command as VacuumAction | undefined) || 'start'); // the main button names its command (vacuumButton)
    else if (a === 'vacuum-home') vacuumPress(id, 'home');
    else if (a === 'leak') {
      if (!ed.ha?.demo && ed.ha?.moreInfo) ed.ha.moreInfo(id);
      else if (b.dataset.highlight) flash([b.dataset.highlight]);
    } else if (a === 'cam-open') {
      if (ed.ha?.demo) openCameraPreview(root, sec.camera?.name);
      else if (cams.length > 1) openCameraWall(root, cams, cameraWindows);
      else ed.ha?.moreInfo?.(id);
    } else if (a === 'now-chip') {
      const c = chips.find(x => x.key === b.dataset.key);
      if (!c) return;
      // shut-off water — show the valve tile; a triggered sensor — its card in HA (in the demo — the room)
      if (c.key === 'water') {
        const tl = $('.water-tile');
        if (!tl) return;
        tl.scrollIntoView({block: 'nearest', behavior: 'smooth'});
        tl.classList.remove('flash');
        void tl.offsetWidth;
        tl.classList.add('flash');
        return;
      }
      if (c.key.startsWith('alert:') && !ed.ha?.demo && ed.ha?.moreInfo) {
        ed.ha.moreInfo(c.devices[0].id);
        return;
      }
      if (c.key === 'vacuum') {
        openVacuum(c.devices[0].id);
        return;
      }
      if (c.key === 'solar') {
        // the panels are on the roof: seen from outside
        if (!ed.outsideLook?.()) switchView(b, showOutside);
        return;
      }
      if (c.key === 'light' && !c.rooms.length && gardenPanel.isConnected) {
        gardenPanel.open = true;
        gardenPanel.scrollIntoView({block: 'nearest'});
      } else if (c.rooms.length === 1) selectRoom(c.rooms[0]);
      else if (c.rooms.length) flash(c.rooms);
    }
  });
  // A press on a device's own control takes the 3D to the device's own view, when one was set up (flyToDevice). A − or a + of it, a
  // slider or a curtain's stop leaves the 3D alone, and so does the end of a brightness drag.
  const DEVICE_PRESSES = new Set([
    'ltile-lamp',
    'ctile-power',
    'expand-climate',
    'cover-toggle',
    'cover',
    'switch',
    'garage',
    'fav',
    'vacuum-start',
    'vacuum-home',
  ]);
  onRoot('click', e => {
    const button = (e.target as Element).closest<HTMLButtonElement>('[data-action]');
    if (!button || button.disabled) return;
    const {action = '', id, command} = button.dataset;
    // The controls inside a layer dialog never invoke a saved device camera.
    if (e.composedPath().some(node => node instanceof Element && node.classList.contains('layer-dialog')))
      return;
    const isPower = (action === 'ac' || action === 'air') && command === 'power';
    if (!id || command === 'stop' || !(isPower || DEVICE_PRESSES.has(action))) return;
    if (action !== 'ltile-lamp') flyToDevice(id);
    else if (performance.now() >= dimClickUntil) flyToDevice(lampById(id)?.entity ?? id);
  });
  // curtain slider: the bar and percentage update right away, the command is sent on release
  onRoot('input', e => {
    // “Favorites”: the title goes into the draft right away, search hides non-matching rows
    // input comes from the fields of “Customize panel” and the curtain sliders
    const field = e.target as HTMLInputElement;
    if (field.matches?.('input[data-ac],input[data-garden][type=range]')) {
      const output = field.parentElement?.querySelector('output');
      if (output) output.textContent = num(field.valueAsNumber) + field.dataset.unit;
      return;
    }
    if (lay && field.matches?.('[data-fav-title]')) {
      const c = lay.cards.find(x => x.id === field.dataset.favTitle);
      if (c) (c as FavCard).title = field.value; // a title field belongs to a “Favorites” card
      return;
    }
    if (lay && field.matches?.('[data-tray-search]')) {
      lay.q = field.value;
      filterTray();
      return;
    }
    const i = field.closest?.<HTMLInputElement>('input[data-cover]');
    if (!i) return;
    const bar = i.closest('.bar') as HTMLElement; // a slider sits in its bar
    bar.style.setProperty('--level', i.value + '%');
    find(bar, '.bar-value').textContent = i.value + '%';
  });
  // ---------- the remote's dial (ac-control.ts), as in 3d_floor/card.js acPointerDown / acKeyDown ----------
  // Drag the knob round the arc: the setpoint follows the pointer and is sent when let go; arrows step it, Home and End go to the ends.
  // While it is dragged the panel is not redrawn (render), so an HA update does not take the dial from under the hand.
  function sendClimate(id: string, field: string, value: string | number): void {
    const command = climateCommand(thermostatState(ed.ha.entity(id)), field, value);
    if (command) call('climate', command.service, {entity_id: id, ...command.data});
  }
  // a target past the device's own ends is its end: a press on − or + there asks for nothing
  const sendSetpoint = (id: string, temperature: number): void => {
    const {min, max, step} = thermostatState(stateNow(id));
    askTarget(id, 'temperature', Math.max(min, Math.min(max, temperature)), step);
  };
  const dialAt = (node: SVGSVGElement, e: PointerEvent, range: DialRange): number => {
    const box = node.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 240 - 120;
    const y = ((e.clientY - box.top) / box.height) * 240 - 120;
    return dialValue(x, y, range);
  };
  onRoot('pointerdown', e => {
    if (lay || e.button > 0) return;
    const node = (e.target as Element).closest?.<SVGSVGElement>('svg[data-ac-dial]');
    if (!node || node.getAttribute('aria-disabled') === 'true') return;
    const id = node.dataset.acDial as string; // the dial names its air conditioner
    const v = acView(stateNow(id));
    if (!v.on || v.temp == null) return;
    e.preventDefault();
    node.focus({preventScroll: true});
    node.setPointerCapture(e.pointerId);
    // with a temperature acView gives its range and step
    const range: DialRange = {min: v.min!, max: v.max!, step: v.step!};
    dial = {node, id, pid: e.pointerId, range, from: v.temp, value: dialAt(node, e, range)};
    paintDial(node, dial.value);
  });
  onRoot('pointermove', e => {
    if (!dial || e.pointerId !== dial.pid) return;
    dial.value = dialAt(dial.node, e, dial.range);
    paintDial(dial.node, dial.value);
  });
  onRoot('pointerup', e => {
    if (!dial || e.pointerId !== dial.pid) return;
    const {id, from} = dial;
    const value = dialAt(dial.node, e, dial.range);
    dial = null;
    if (value !== from) sendSetpoint(id, value);
    else render();
  });
  onRoot('pointercancel', e => {
    if (!dial || e.pointerId !== dial.pid) return;
    dial = null;
    render(); // back to the setpoint HA has
  });
  onRoot('keydown', e => {
    const node = (e.target as Element).closest?.<SVGSVGElement>('svg[data-ac-dial]');
    if (!node || node.getAttribute('aria-disabled') === 'true') return;
    const id = node.dataset.acDial as string; // the dial names its air conditioner
    const v = acView(stateNow(id));
    if (v.temp == null) return;
    // with a temperature acView gives its range and step
    const min = v.min!;
    const max = v.max!;
    const step = v.step!;
    let temperature: number;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') temperature = v.temp + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') temperature = v.temp - step;
    else if (e.key === 'Home') temperature = min;
    else if (e.key === 'End') temperature = max;
    else return;
    e.preventDefault();
    temperature = Math.max(min, Math.min(max, temperature));
    if (temperature === v.temp) return;
    paintDial(node, temperature);
    sendSetpoint(id, temperature);
  });

  // ---------- a lamp's dimmer on its room tile ----------
  // Tap: on / off (the click action ltile-lamp). Drag sideways: the brightness follows the pointer, is sent to HA a few times a
  // second while dragging (the real lamp follows the hand) and once more when let go. ← → step it by 10 %.
  const DIM_SEND_MS = 250;
  const DIM_STEP = 10;
  // a few pixels of slack, so a tap that wobbles stays a tap and a vertical swipe scrolls the panel
  const DIM_SLACK_PX = 6;
  const dimAt = (node: HTMLElement, clientX: number): number => {
    const box = node.getBoundingClientRect();
    const share = (clientX - box.left) / (box.width || 1);
    return Math.max(1, Math.min(100, Math.round(share * 100)));
  };
  // the tile shows a brightness before HA answers: lit, its glow and track that far, the percentage under the name
  function paintDim(node: HTMLElement, level: number): void {
    node.style.setProperty('--lv', level + '%');
    node.dataset.dim = String(level);
    node.classList.add('on');
    node.setAttribute('aria-pressed', 'true');
    const text = node.querySelector('.tile-text') as HTMLElement; // every lamp tile has its text
    let small = text.querySelector('small');
    if (!small) small = text.appendChild(document.createElement('small'));
    small.textContent = level + '%';
  }
  function sendDim(id: string, level: number): void {
    const L = lampById(id);
    // a tile has a dimmer only for a light HA reports one for
    if (L?.entity && id.startsWith('garden:')) {
      const data = gardenSetting(L.entity, haLamp(L), 'brightness', String(level));
      if (data) call('light', 'turn_on', data);
    } else if (L?.entity) call('light', 'turn_on', {entity_id: L.entity, brightness_pct: level});
  }
  onRoot('pointerdown', e => {
    if (lay || e.button > 0) return;
    const node = (e.target as Element).closest?.<HTMLButtonElement>('.light-tile[data-dim]');
    if (!node || node.disabled) return;
    const level = +(node.dataset.dim as string); // a dimmable tile carries its brightness
    dimming = {
      node,
      id: node.dataset.id as string,
      pid: e.pointerId,
      x: e.clientX,
      moved: false,
      level,
      sent: level,
      at: 0,
    };
  });
  onRoot('pointermove', e => {
    if (!dimming || e.pointerId !== dimming.pid) return;
    if (!dimming.moved) {
      if (Math.abs(e.clientX - dimming.x) < DIM_SLACK_PX) return;
      // an HA update may have drawn the tile again since the pointer went down
      if (!dimming.node.isConnected) {
        const again = root.querySelector<HTMLElement>(
          `.light-tile[data-dim][data-id="${CSS.escape(dimming.id)}"]`,
        );
        if (!again) {
          dimming = null;
          return;
        }
        dimming.node = again;
      }
      dimming.moved = true;
      dimming.node.setPointerCapture(e.pointerId);
      dimming.node.classList.add('dragging');
    }
    e.preventDefault();
    dimming.level = dimAt(dimming.node, e.clientX);
    paintDim(dimming.node, dimming.level);
    const now = performance.now();
    if (dimming.level !== dimming.sent && now - dimming.at > DIM_SEND_MS) {
      sendDim(dimming.id, dimming.level);
      dimming.sent = dimming.level;
      dimming.at = now;
    }
  });
  onRoot('pointerup', e => {
    if (!dimming || e.pointerId !== dimming.pid) return;
    const {id, moved, level, sent, node} = dimming;
    dimming = null;
    if (!moved) return; // a tap: the click turns the lamp on or off
    node.classList.remove('dragging');
    dimClickUntil = performance.now() + 400;
    if (level !== sent) sendDim(id, level);
    render();
  });
  onRoot('pointercancel', e => {
    if (!dimming || e.pointerId !== dimming.pid) return;
    const moved = dimming.moved;
    dimming = null;
    if (moved) render(); // back to the brightness HA has
  });
  onRoot('keydown', e => {
    const node = (e.target as Element).closest?.<HTMLButtonElement>('.light-tile[data-dim]');
    if (!node || node.disabled) return;
    const step = e.key === 'ArrowRight' ? DIM_STEP : e.key === 'ArrowLeft' ? -DIM_STEP : 0;
    if (!step) return;
    e.preventDefault();
    const from = +(node.dataset.dim as string); // a dimmable tile carries its brightness
    // off, → turns it on where it was; on, the brightness steps along the tens
    const lit = node.classList.contains('on');
    const level =
      !lit && step > 0
        ? from
        : Math.max(1, Math.min(100, Math.round((from + step) / DIM_STEP) * DIM_STEP || 1));
    if (lit && level === from) return;
    paintDim(node, level);
    sendDim(node.dataset.id as string, level);
  });

  onRoot('change', e => {
    // change comes from the scene and AC lists and the curtain sliders
    const i = e.target as HTMLInputElement | HTMLSelectElement;
    if (i.dataset.garden && i.dataset.id) {
      const entity = i.dataset.id;
      i.blur();
      if (!gardenBindings().has(entity)) return;
      const data = gardenSetting(entity, ed.ha?.entity?.(entity), i.dataset.garden, i.value);
      if (data)
        call('light', 'turn_on', data)?.then(done => {
          if (done) return;
          delete gardenPanel.dataset.html;
          render();
        });
    } else if (i.matches?.('select[data-scene-device]')) {
      // a scene list names its device and offers only the actions
      if (editing) drafts[editing][i.dataset.sceneDevice as string] = {action: i.value};
    } else if (i.matches?.('input[data-cover]')) {
      call('cover', 'set_cover_position', {entity_id: i.dataset.cover, position: +i.value});
      i.blur();
    } else if (i.matches?.('select[data-air-option]')) {
      const entity_id = i.dataset.id;
      if (!entity_id) return;
      const state = ed.ha.entity(entity_id);
      const field = i.dataset.airOption;
      targets.settle(entity_id);
      if (entity_id.startsWith('humidifier.') && field === 'mode' && humidityModes(state).includes(i.value))
        call('humidifier', 'set_mode', {entity_id, mode: i.value});
      if (entity_id.startsWith('fan.')) {
        const fan = fanOptions(state);
        if (field === 'mode' && fan.presets.includes(i.value))
          call('fan', 'set_preset_mode', {entity_id, preset_mode: i.value});
        if (field === 'oscillation' && fan.oscillation && ['true', 'false'].includes(i.value))
          call('fan', 'oscillate', {entity_id, oscillating: i.value === 'true'});
        if (field === 'direction' && fan.direction && ['forward', 'reverse'].includes(i.value))
          call('fan', 'set_direction', {entity_id, direction: i.value});
      }
      i.blur();
    } else if (i.dataset.ac && i.dataset.acField) {
      targets.settle(i.dataset.ac);
      sendClimate(i.dataset.ac, i.dataset.acField, i instanceof HTMLInputElement ? i.valueAsNumber : i.value);
      i.blur();
    }
  });

  return {
    // the weather shifts with the clock (forecast cells, sunrise and sunset) — once a minute while the overview is visible
    open() {
      if (on) return;
      on = true;
      nav.home();
      host.classList.toggle('edit-preview', !!ed.saveView);
      host.hidden = false;
      shown.clear();
      shownDim.clear();
      st.tile = st.html = '';
      unsub = ed.ha?.onState?.(render) || null;
      doorbellsHeard.clear();
      notes.open();
      render();
      wxT = setInterval(() => {
        if (on && nav.current.level === 'overview' && !editing) weather();
      }, 60e3);
      camT = setInterval(camera, ed.ha?.demo ? 2000 : 10000);
    },
    close() {
      if (!on) return;
      reorder.stop();
      on = false;
      host.hidden = true;
      unsub?.();
      unsub = null;
      notes.close();
      layers.close();
      placeMarkers([]);
      vehicles.close();
      statuses.close();
      clearTimeout(flashT);
      flashT = 0;
      clearInterval(wxT);
      clearInterval(camT);
      clearTimeout(askT);
      ask = null;
      // the demo camera's, the cameras' screen, the doorbell's
      for (const dialog of root.querySelectorAll<HTMLDialogElement>('.camera-dialog')) dialog.close();
      clearTimeout(resultT);
      $('.scene-result').textContent = '';
      editing = null;
      drafts = {};
      nav.home();
      ed.view.inside.leave(false);
      ed.view.setOutline?.(null);
      ed.view.setGlow?.([]);
      cancelAnimationFrame(st.raf);
      st.raf = 0;
      st.room = null;
      st.pinHtml = '';
      $('.pins').innerHTML = '';
      dragStop();
      press.stop();
      waits.stop();
      targets.stop();
      dropPress();
      lay = null;
    },
    esc() {
      if (layers.active() && !pictureOpen) {
        layers.toggle();
        return true;
      }
      if (pictureOpen) {
        showPicture(false);
        return true;
      }
      if (dnd) {
        dragStop();
        return true;
      }
      if (presses.isOpen()) {
        presses.close();
        return true;
      }
      // over a step the window may still be on its way, its floor first
      if (pressFrom && !on) {
        leavePress();
        return true;
      }
      if (lay) {
        closeLayout();
        return true;
      }
      if (editing) {
        closeEditor();
        return true;
      }
      if (thing) {
        showThing(null);
        return true;
      }
      if (round) {
        endRound();
        return true;
      }
      if (insideShown) {
        stepOut();
        return true;
      }
      if (nav.current.level !== 'overview') {
        goBack();
        return true;
      }
      return false;
    },
    escOnCard() {
      return (insideShown || pictureOpen || layers.active()) && this.esc();
    },
    // what covers the 3D: the glass panel on the right (landscape screen) or the panel below the model (narrow, portrait)
    insets() {
      // in the window of a gear nothing covers it
      if (!on || presses.isOpen()) return {right: 0, bottom: 0};
      const map = $('.map-card');
      const hr = host.getBoundingClientRect();
      const right = coveredRight();
      if (right) return {right, bottom: 0};
      const mr = map.getBoundingClientRect();
      return {right: 0, bottom: Math.max(0, hr.bottom - mr.bottom), belowToolbar: layers.active()};
    },
    width: () => (on ? coveredRight() : 0),
    // where the buttons at the top right of the 3D begin (the notifications' dots and gear), from the screen's left edge; hidden — null
    topRight() {
      if (!on) return null;
      const gear = root.querySelector<HTMLElement>('.note-gear');
      if (!gear || !gear.offsetWidth) return null;
      return gear.getBoundingClientRect().left;
    },
    refresh: render,
    refreshSky,
    // a room's screen, as a click on its chip (the dashboard card opened with ?room=)
    room: id => {
      if (on) selectRoom(id);
    },
    roomAt: (x, y) => (on ? roomUnder(x, y) : null),
    openPress: (target, closed) => openPress(targetScope(target), closed),
    isPressSet: ({room, device}) =>
      device === null ? !!planRoom(room ?? '')?.press : !!devicePress(ed.plan, device),
    isPressing: () => pressFrom !== null && !on,
    dropPress,
  };
}
