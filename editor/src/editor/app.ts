import {BuildingScope, buildingBounds} from './building-scope.ts';
import {fillCeilingList, fillThicknessList, outerThicks, innerThicks} from './building-panel.ts';
import {siteRoof, roomHeights} from '../core/buildings.ts';
import {yardLevel, gatePosition, yardItems} from '../core/yard.ts';
import type {Item3d} from '../core/furniture3d.ts';
// Editor: state, history, the 2D–3D link, screen layout, mouse and keyboard.
import {facadeGeometry, facadeItems} from '../core/facade.ts';
import {gardenGeometry} from '../core/garden-lights.ts';
import {t} from '../i18n/i18n.ts';
import {setFloorCeiling} from '../core/building-edits.ts';
import {createView, type SkyLight} from '../core/scene.ts';
import {
  validate,
  wallsAt,
  offsetVar,
  edgeThickness,
  ceilingOf,
  openingCoords,
  WALL,
} from '../core/geometry.ts';
import {closeOuterOpen} from '../core/open-plan.ts';
import {migrate, emptyPlan, roomById, wallDefaults} from '../core/plan.ts';
import {footRects, furnitureConflicts, isBesideHome} from '../core/layout.ts';
import {syncRuns} from '../core/runs.ts';
import {syncFurnStrips} from '../core/fixtures.ts';
import {byId, nameOf} from '../core/catalog.ts';
import {sensorsMode} from './modes/sensors.ts';
import {devicesMode} from './modes/devices.ts';
import {createView2d} from './view2d.ts';
import {createDragGesture} from './drag-gesture.ts';
import {planPinch, type PinchStep} from './plan-pinch.ts';
import {createHistory} from './history.ts';
import {idbStore} from './idb.ts';
import {createVersions} from './versions.ts';
import {openVersions} from './versions-panel.ts';
import {haBacklights, mergePlanLights} from './ha.ts';
import {
  anyRooms,
  hasStoreys,
  lightOnStorey,
  areaOnStorey,
  shownStorey,
  storeyAsPlan,
  storeyNext,
  allRooms,
  storeyRooms,
  storeysOf,
  withStoreyShown,
} from '../core/storeys.ts';
import {browserPhotosFor, storeyPhotos, type StoreyPhotos} from './underlay.ts';
import {createUnderlay} from './underlay.ts';
import {dimNeighbours, drawPlan, drawGuides, readPalette} from './draw.ts';
import {icon, fillIcons} from './icons.ts';
import {roomsMode, drawRect} from './modes/rooms.ts';
import {outsideMode} from './modes/outside.ts';
import {solarReader} from './solar-output.ts';
import {parked, parkedFloors} from '../core/vehicle.ts';
import {solarReadings} from './solar-water.ts';
import {roofIn3d, roofKey, roofShapes, solarIn3d, solarKey} from '../core/roof.ts';
import type {RoofShape} from '../core/roof-shape.ts';
import {loadSkeleton, onSkeletonsCome, skeletonFor, skeletonsPending} from '../core/roof-skeleton.ts';
import {reloadEditor} from '../frontend-build.ts';
import {furnitureMode} from './modes/furniture.ts';
import {lightsMode} from './modes/lights.ts';
import {
  $,
  el,
  esc,
  ask,
  banner,
  dismissibleBanner,
  find,
  popover,
  setHintMarkup,
  tip,
  tipsOnFocus,
  tipsOnHelp,
} from './ui.ts';
import {noteVisit} from './visits.ts';
import type {DoorLeafState} from '../core/door-leaf.ts';
import type {PopoverItem} from './ui.ts';
import {
  watchInputKind,
  keyboardInUse,
  holdFocus,
  keyTargetOf,
  historyKey,
  editorKeyAllowed,
  rovingFocus,
  firstFocusable,
  lastFocusable,
  focusIndexIn,
  refocusAt,
  typingIn,
  followFocusGoing,
  keepFocusThroughRenders,
  nudgeKeyAllowed,
} from './keyboard.ts';
import type {HeldFocus} from './keyboard.ts';
import {arrowOf, burstGoesOn, nudgeStep, PLAN_AXES} from './nudge.ts';
import type {NudgeBurst, ScreenAxes} from './nudge.ts';
import {createCoach} from './coach.ts';
import {createViewDemo} from './view-demo.ts';
import {createLook} from './look.ts';
import {switchWithFeedback} from './view-switch.ts';
import {SHOWCASE} from './showcase.ts';
import {eveningRooms, shownByDay} from '../core/evening.ts';
import {homeFacts} from './gallery.ts';
import {NOT_ADMIN_CSS} from '../look/roles.ts';
import {stopTapThrough} from '../look/tap-through.ts';
import {liveScene, shareStackedCovers} from '../core/devices.ts';
import type {LiveScene} from '../core/devices.ts';
import {isGarageDoor} from '../core/garage-door.ts';
import {switchScene} from '../core/switches.ts';
import {roomsWithSomeoneNow} from '../core/presence.ts';
import {
  lowerStoreys,
  lowerStoreysKey,
  litRoomsBelow,
  openingsBelow,
  planWalls,
  wallsKey,
  planFurniture,
  planSpots,
  roomReadings,
  type WholeHomeLayout,
} from '../core/plan-scene.ts';
import {createPath, fitProgressLine} from './wizard-path.ts';
import {
  DOCK_QUERY,
  clipFoldButtons,
  clipStillShown,
  coachClip,
  coachResizeCorner,
  coachSpot,
  coachWidth,
  detailWanted,
  fitCoachPanel,
  makeCoachMovable,
  storeDetail,
  stepClipCardPill,
} from './wizard-clip-panel.ts';
import type {ClipBox, CoachFit} from './wizard-clip-panel.ts';
import {stepReadyToFinish, areaOnPlan, lampWaits} from './wizard-state.ts';
import {LANGS, getLang} from '../i18n/i18n.ts';
import {nudgeWords, units} from '../core/units.ts';
import {readMode, saveMode, nextMode, isNight, tipWanted, onModeChange} from '../core/daynight.ts';
import {controlPicture} from '../core/picture.ts';
import type {PictureStart} from '../core/picture.ts';
import {sensorContext, type RoomView} from '../core/sensors.ts';
import {noteAutoStep, setUpPictureButton} from './picture-panel.ts';
import {dayNightTip} from './daynight-tip.ts';
import {settleStairs} from './stairs-ui.ts';
import type {DayNightMode, HaLayer, Lang, Opening, Plan, PlanLight, Point, UiState} from '../core/types.ts';

/** Safari's trackpad gesture: the two fingers' rotation in degrees and the pinch's scale. */
interface GestureEvent extends UIEvent {
  rotation: number;
  scale: number;
  clientX: number;
  clientY: number;
}

/** A rectangle on the plan canvas: [left, top, right, bottom], CSS pixels from its top-left corner. */
type PixelBox = [number, number, number, number];
import type {PhotoStore, UnderlaySnapshot} from './underlay.ts';
import type {
  Aim,
  BannerButton,
  CanvasPoint,
  BannerItem,
  CloseLook,
  Editor,
  EditorTool,
  Pane,
  PaneRole,
  ModeId,
  PlanPointer,
  RoomTool,
  ScreenRect,
  StepOptions,
  WizardStep,
} from './editor-types.ts';

/** What the editor is built from (boot.ts): HA's lamps as plan lamps, the HA layer, and where the plan photo is kept. */
export interface AppOptions {
  /** HA's lamps as plan lamps not placed yet (ha.ts haPlanLights). */
  haLights: () => PlanLight[];
  ha: HaLayer;
  /** None: this browser (underlay.ts browserPhotos). */
  photos?: PhotoStore;
  /** The 3D picture's settings as the page starts (core/picture.ts startPicture). */
  picture: PictureStart;
}

// A mouse wheel steps by 120 (wheelDelta), a trackpad — in small fractions and often with deltaX.
const isMouseWheel = (e: WheelEvent & {wheelDeltaY?: number}): boolean =>
  e.deltaX === 0 && e.wheelDeltaY !== undefined && e.wheelDeltaY !== 0 && e.wheelDeltaY % 120 === 0;
const UI = 'home-twin-editor:ui';
// How far the pointer may go between pressing the button and letting it go for a click, not a pan, px.
const CLICK_PX = 5;
/** The panel over the selection is not narrowed below this, CSS pixels: its row of buttons needs it. */
const LEAST_PANEL_WIDTH = 280;
// the scene settings and the dashboard layout are not plan edits: a restored or undone plan keeps the ones there are now
const previewSettings = [
  'scenes',
  'panel',
  'environment',
  'islandWeather',
  'islandTime',
  'islandCondition',
  'islandSleigh',
  'islandHolidays',
  'north',
  'dashboards',
] as const;
const carryOver = <Key extends (typeof previewSettings)[number]>(key: Key, from: Plan, to: Plan): void => {
  if (from[key] !== undefined) to[key] = from[key];
  else delete to[key];
};

/** Which floor's plan photo a plan shows: null for the home's first floor (and a home of one floor), else the floor's id. */
const photoKeyOf = (plan: Plan): string | null => {
  const id = shownStorey(plan).id;
  return id === 'main' ? null : id;
};

export function createApp({haLights, ha, photos, picture}: AppOptions): Editor {
  const areaName = <AreaId extends string | null | undefined>(id: AreaId): string | AreaId =>
    (ed.linkNames ?? ha.areas()).find(a => a.area_id === id)?.name || id;
  fillIcons();
  // the rest of the editor's members are set below, before it is returned
  const ed = {
    plan: emptyPlan(),
    buildings: new BuildingScope(),
    sel: {},
    guides: [],
    drag: null,
    capture: null,
    grid: true,
    errors: [],
    conflicts: new Map(),
    hidden: 0,
    areaName,
    linkNames: null,
    ha,
    hover: null,
    debug: new URLSearchParams(location.search).has('debug'),
    ask,
  } as Partial<Editor> as Editor;
  // A wizard step (“Split into rooms…”) stays until its “Done” is pressed. A temporary hint goes on top of it
  // and, once closed, brings the step back. A step lives in its own mode: gone to “Furniture” — hidden, back — visible again.
  let step: WizardStep | null = null;
  // the floating panels can be placed: the layout below has run once (the card is drawn before it only while starting)
  let floatsReady = false;
  // the step card docked on the left as the coach panel (D-111): its place, and its box when the plan was last fitted beside it
  let dockPlace: {x: number; y: number} | null = null;
  let dockedKey = '';
  // The wizard is pinned at the bottom; aim is used only for separate contextual hints outside the wizard.
  const coach = createCoach($('work'), $('banner'));
  const path = createPath(ed);
  ed.path = path;
  function syncFinishHint(): void {
    const bn = $('banner');
    const button = bn.querySelector<HTMLElement>('.wizard-actions > button.primary');
    if (!button) return;
    // the view step: “Save view” pulses while there is something to save (ed.viewReady — below, at “Save view”)
    const ready =
      !bn.hidden &&
      step?.mode === ed.mode &&
      (stepReadyToFinish(ed.plan, document.body.dataset.wizard) || !!ed.viewReady?.()) &&
      !ed.drag &&
      !ed.capture &&
      !ed.mode.hasUnconfirmedEdits?.();
    button.classList.toggle('ready-to-finish', !!ready);
  }
  // a wizard step (has “Exit setup”) — the path strip at the top of the card
  // o.id — a stable hint key, o.short — a short instruction; the full text is available via the help button. o.look — shown in “Preview” too.
  const show = (
    text?: string | null,
    buttons?: BannerItem[],
    aim?: Aim | null,
    o: StepOptions = {},
  ): void => {
    // an element on the card has none of these marks: undefined
    const wizard = !!(text && buttons?.some(x => (x as BannerButton).exit || (x as BannerButton).path));
    const phase = wizard ? path.cur() : null;
    if (phase) path.enter(phase);
    // The id does not depend on the text, the counter or the language: the first edit does not restart the tutorial.
    const key = text && ed.plan.id + '|' + (o.id || phase || text.split('<small>')[0]);
    const bn = $('banner');
    // the clip goes on where it was when the same step's card is only redrawn: asked before the card is emptied
    const clipWasShown = clipStillShown();
    banner(text, buttons);
    bn.classList.toggle('wizard-card', wizard);
    bn.classList.toggle('in-look', !!o.look);
    bn.classList.remove('short', 'has-path');
    document.body.dataset.wizard = phase || '';
    syncEarlyStage();
    // the step's clip of its action in the card (D-110, D-111); none on other cards and on the final one
    const clipStep = phase && phase !== 'fin' ? phase : null;
    if (wizard) {
      const message = bn.querySelector(':scope>span') as HTMLElement; // banner() puts the text in a span
      const full = message.innerHTML;
      const pe = path.el();
      if (pe) bn.prepend(pe);
      message.className = 'wizard-message';
      // the clip under the progress line, and the buttons that fold and unfold it on the line (D-111); shown where the card
      // is the panel on the left (styles.css: .docked), at the bottom its “Watch how” pill opens it instead
      const clip = clipStep ? coachClip(clipStep, clipWasShown) : null;
      if (clip && clipStep && pe) {
        pe.append(...clipFoldButtons(clipStep, placeFloats));
        pe.after(clip);
      }
      // “Exit setup” — on the right of the path row, like the close button in a header; on a narrow screen — as a cross
      const ex = bn.querySelector<HTMLElement>(':scope>button.wizard-exit');
      if (ex && pe) {
        const label = ex.textContent;
        ex.replaceChildren(el('<span></span>'), el(icon('x', 14)));
        ex.firstChild!.textContent = label; // the span just put in
        ex.title = label;
        ex.setAttribute('aria-label', label);
        pe.append(ex);
      }
      // the step phrase with “?” — as one block: a short one sits on one line with the buttons, a long one wraps the buttons below (D-043)
      const say = el('<div class="wizard-say"></div>');
      message.replaceWith(say);
      say.append(message);
      if (phase !== 'fin') {
        const firstPart = full.split('<small>')[0];
        // through setHintMarkup, as banner() put it: o.short is a hint of its own, and a cut of the hint is markup again
        setHintMarkup(message, o.short || firstPart);
        if (full.trim() !== message.innerHTML.trim()) {
          // the longer hint, only if it adds something, without the phrase already shown above it. In the panel on the left it
          // is open unless the user folded it (remembered for every step), its button a chevron; at the bottom it opens by “?”
          // (syncStepDetail, from placeCoach).
          const help = el(
            `<button type="button" class="wizard-help" aria-expanded="false" aria-controls="wizard-detail"><span class="wizard-help-q">${icon('help', 15)}</span><span class="wizard-help-chev">${icon('down', 15)}</span></button>`,
          );
          const detail = el('<div id="wizard-detail" class="wizard-detail" hidden></div>');
          setHintMarkup(detail, o.short ? full : full.slice(firstPart.length));
          help.onclick = () => {
            const open = help.getAttribute('aria-expanded') !== 'true';
            // in the panel on the left: remembered; opened by hand it stays open on this card even short of height (it scrolls)
            if (bn.classList.contains('docked')) {
              storeDetail(open);
              help.dataset.force = open ? '1' : '';
            } else help.dataset.open = open ? '1' : '';
            placeFloats();
            ed.draw();
          };
          say.append(help);
          say.after(detail);
        }
      }
      const actions = el('<div class="wizard-actions"></div>');
      for (const b of [...bn.children]) if (b.tagName === 'BUTTON') actions.append(b);
      // the outline is drawn with the mouse; from the keyboard its size is typed — a button only keyboard users meet
      if (phase === 'rect') actions.append(typeOutlineButton());
      // where the card is at the bottom (a phone, a tablet held upright) a “Watch how” pill on it opens the clip over the page
      if (clip && clipStep) actions.prepend(stepClipCardPill(clipStep));
      bn.append(actions);
      // the corner that widens or narrows the panel on the left (shown only there)
      bn.append(coachResizeCorner(placeFloats));
    }
    if (text) keepCardFocus();
    syncFinishHint();
    ed.syncSave?.();
    // with a text there is its key
    if (text)
      coach.show(key as string, wizard ? null : aim, {
        ...o,
        fixed: wizard || o.fixed,
        compact: wizard || o.compact,
      });
    else coach.hide();
    // the card docks on the left or goes to the bottom, with its width and its clip's state (D-111)
    if (floatsReady) placeFloats();
    requestAnimationFrame(() => placeCtx());
  };
  // Before the home has rooms of its own (the outline and rooms steps), the modes after the plan and Preview are dimmed and the
  // lights count is left out (styles.css: .modes.early): there is nothing to do there yet (D-111). They still open.
  function syncEarlyStage(): void {
    const modesReady = !!ed.modes?.rooms && !!ed.modes.sensors;
    const phase = modesReady ? path.cur() : null;
    const early = !ed.plan.rooms.length || phase === 'rect' || phase === 'split';
    $('modes').classList.toggle('early', early);
  }
  // Keyboard focus and the card (D-096): pressing a card's button with the keyboard rebuilds the card for the next step, and
  // the focus would fall to the page's start (so would closing a dialog whose button is gone). Lost like that, it goes to the
  // new card's main button, so the path goes on with Enter. A focus that is somewhere, and a mouse user's, are left alone.
  function keepCardFocus(): void {
    const active = document.activeElement;
    const lost = !active || active === document.body;
    if (lost && keyboardInUse()) ed.focusStep();
  }
  ed.focusStep = () => {
    const bn = $('banner');
    // a keyboard-only button (“Type the size”) is never the step's main one: focused, it would show up on its own
    const buttons = [...bn.querySelectorAll<HTMLElement>(':scope > button, .wizard-actions > button')].filter(
      b => !b.classList.contains('kb-only'),
    );
    const main = buttons.find(b => b.classList.contains('primary')) || buttons.at(-1);
    main?.focus({preventScroll: true});
  };
  function typeOutlineButton(): HTMLElement {
    const b = el(`<button class="kb-only">${esc(t('Type the size'))}</button>`);
    b.onclick = () => ed.modes.rooms.typeOutline();
    return b;
  }
  // Each step has “Exit setup” (except “yes / no” questions: {exit:false}).
  // “Back” — to the previous step on the path (wizard-path.ts); on the first step — correct the area, without a photo — to the start screen.
  ed.exitBtn = () => {
    const b: BannerButton = [t('Exit setup'), () => ed.exitWizard(), 'quiet wizard-exit'];
    b.exit = true;
    return b;
  };
  ed.backBtn = () => {
    const b: BannerButton = [t('Back'), () => path.back()];
    b.back = true;
    return b;
  };
  ed.wizBtns = bs => {
    // an element on the card has neither mark: undefined
    bs = (bs || []).filter(b => !(b as BannerButton).exit && !(b as BannerButton).back);
    return [...(path.canBack() ? [ed.backBtn()] : []), ed.exitBtn(), ...bs];
  };
  ed.step = (text, buttons, aim, {exit = true, ...o} = {}) => {
    step = text ? {mode: ed.mode, text, buttons: exit ? ed.wizBtns(buttons) : buttons || [], aim, o} : null;
    ed.banner();
    ed.applySide?.();
  };
  ed.stepNow = () => step;
  // a question goes before the step: a hint shown over it, another step or Preview brings it back until it is answered
  let question: {text: string; buttons?: BannerItem[]} | null = null;
  ed.question = (text, buttons) => {
    question = text ? {text, buttons} : null;
    ed.banner();
  };
  ed.banner = dismissibleBanner((text, buttons, aim, o) => {
    if (text) show(text, buttons, aim, o);
    else if (question) show(question.text, question.buttons, null, {look: true});
    else if (step && step.mode === ed.mode) show(step.text, step.buttons, step.aim, step.o);
    else show();
  });
  coach.onCalm = () => {};
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  ed.reducedMotion = () => motion.matches;
  motion.addEventListener('change', () => ed.draw());
  ed.view = createView($('view3d'), {smoothing: picture.details.smoothing, addsLamps: true});
  ed.v = createView2d($('plan') as HTMLCanvasElement); // the plan's canvas
  // Screen areas for the step hint: plan points (the visible part), an element, a union of several.
  {
    const box = (pts: Point[] | null | undefined): ScreenRect | null => {
      if (!pts?.length) return null;
      const c = ed.v.cv.getBoundingClientRect();
      let l = Infinity;
      let tp = Infinity;
      let r = -Infinity;
      let b = -Infinity;
      for (const p of pts) {
        const [X, Y] = ed.v.S(p);
        l = Math.min(l, X);
        r = Math.max(r, X);
        tp = Math.min(tp, Y);
        b = Math.max(b, Y);
      }
      l = Math.max(l, 0);
      tp = Math.max(tp, 0);
      r = Math.min(r, c.width);
      b = Math.min(b, c.height);
      return r > l && b > tp
        ? {left: c.left + l, top: c.top + tp, right: c.left + r, bottom: c.top + b}
        : null;
    };
    const elBox = (id: string): ScreenRect | null => {
      const e = $(id);
      if (!e || e.hidden || !e.offsetWidth || e.classList.contains('closed') || e.classList.contains('off'))
        return null;
      return e.getBoundingClientRect();
    };
    const join = (rs: Array<ScreenRect | null>): ScreenRect | null => {
      rs = rs.filter(Boolean);
      // the empty ones are gone
      const found = rs as ScreenRect[];
      return found.length
        ? {
            left: Math.min(...found.map(r => r.left)),
            top: Math.min(...found.map(r => r.top)),
            right: Math.max(...found.map(r => r.right)),
            bottom: Math.max(...found.map(r => r.bottom)),
          }
        : null;
    };
    ed.aim = {
      pts: f => () => box(f()),
      el: id => () => elBox(id),
      join:
        (...fs) =>
        () =>
          join(fs.map(f => f())),
      photo: () => (ed.underlay.ready && ed.underlay.visible ? box(ed.underlay.corners()) : null),
      // As when building walls: the frame covers the outer faces, including the thickness and the corner joints.
      rooms: () => {
        const {outer} = wallDefaults(ed.plan);
        return box(
          ed.plan.rooms.flatMap(r =>
            offsetVar(
              r.polygon,
              r.polygon.map((_, i) => edgeThickness(r, i, outer) - WALL.inner),
            ),
          ),
        );
      },
    };
  }
  // A step's plan photo placement is put back once the step's floor is shown (restore below): the floors of one sheet share
  // the photo, and put back before, one floor's placement went into the other floor's (12.12 evening: Undo after a floor
  // switch swapped the two floors' places on the sheet).
  let photoBack: UnderlaySnapshot | null = null;
  // The floor whose photo the plan photo holds (ed.photosOf), not the floor shown: a floor switch is saved as a step before
  // the new floor's photo is taken, so its step held the floor before's placement marked as the new floor's, and a Redo put
  // it on the new floor for good (the walks of 13.12, #51: the ninth floor's drawing moved to the tenth's place on the sheet).
  let photoFloor: string | null = null;
  ed.history = createHistory(undefined, {
    capture: () => {
      const snapshot = ed.underlay?.snapshot();
      return snapshot ? {...snapshot, floor: photoFloor ?? shownStorey(ed.plan).id} : snapshot;
    },
    restore: snapshot => {
      photoBack = snapshot ?? null;
    },
    store: idbStore,
  });
  // Version history (versions.ts, the dialog — versions-panel.ts): mark — a snapshot now ('step' — a step passed, 'before' — before
  // a large edit, 'auto'); tick — after an edit, every third one (or the first after 10 minutes). Written with a delay, and the undo steps — before the tab closes.
  {
    const V = createVersions({store: idbStore});
    const photo = (): UnderlaySnapshot | null =>
      photoFloor === shownStorey(ed.plan).id ? (ed.underlay?.snapshot() ?? null) : null;
    ed.versions = {
      list: V.list,
      ready: V.ready,
      open: V.open,
      mark: (kind, what = null, o = {}) =>
        ed.plan && anyRooms(ed.plan)
          ? V.add(ed.plan, {kind, what, photo: photo(), ...o})
          : Promise.resolve(null),
      tick: () => {
        V.edited();
        if (V.due()) ed.versions.mark('auto');
      },
    };
    ed.showVersions = () => openVersions(ed);
    addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') ed.history.flush();
    });
    addEventListener('pagehide', () => ed.history.flush());
  }
  // Where the plan photo is kept (absent — this browser): one photo per floor of the home (D-145), the store in use following
  // the floor shown.
  const photoStore: StoreyPhotos =
    photos && 'use' in photos
      ? (photos as StoreyPhotos)
      : storeyPhotos((storey, home) => (!storey && photos ? photos : browserPhotosFor(storey, home)));
  ed.photosOf = plan => {
    photoFloor = shownStorey(plan).id;
    photoStore.use(photoKeyOf(plan), plan.id);
    for (const floor of storeysOf(plan))
      if (floor.id !== photoFloor) photoStore.inspect(floor.id === 'main' ? null : floor.id);
  };
  ed.photoOf = storey => photoStore.peek(storey === 'main' ? null : storey);
  ed.underlay = createUnderlay(() => {
    ed.draw();
    ed.mode.refresh?.();
  }, photoStore);
  ed.modes = {
    rooms: roomsMode(ed),
    furniture: furnitureMode(ed),
    lights: lightsMode(ed),
    devices: devicesMode(ed),
    sensors: sensorsMode(ed),
    outside: outsideMode(ed),
  };
  ed.mode = ed.modes.rooms;

  // Lamps “from Home Assistant”: the list comes from HA (for now — demo data), the plan stores only their place.
  // The placement is kept even for entities that are not in the HA list right now.
  // On a home of several floors a floor is offered its own lamps (core/storeys.ts lightOnStorey).
  // a Home Assistant area's floor, where Home Assistant knows it (core/storeys.ts areaOnStorey)
  const areaFloor = (area: string): string | null | undefined =>
    ha.areas().find(each => each.area_id === area)?.floor_id;
  const mergeLights = (saved: PlanLight[], plan: Plan = ed.plan): PlanLight[] => {
    const here = haLights().filter(lamp => lightOnStorey(plan, lamp, areaFloor));
    const merged = mergePlanLights(saved, here, ha.switches?.() || [], haBacklights(ha));
    // a lamp offered before the floor's rooms were linked, now another floor's: off this floor's list unless placed here
    return hasStoreys(plan)
      ? merged.filter(lamp => lamp.placed || lightOnStorey(plan, lamp, areaFloor))
      : merged;
  };
  // A home of several floors: which lamps a floor is offered follows its rooms' areas and whether the other floors are drawn,
  // so the list is merged again when they change (a room linked in the names step).
  let storeyLightsKey = '';
  const syncStoreyLights = (): void => {
    if (!hasStoreys(ed.plan)) return;
    const key = JSON.stringify([
      shownStorey(ed.plan).id,
      ed.plan.rooms.map(room => [room.area, room.zone?.area]),
      (ed.plan.storeys ?? []).map(storey => [
        storey.rooms.map(room => room.area),
        storey.lights.filter(l => l.placed).length,
      ]),
    ]);
    if (key === storeyLightsKey) return;
    storeyLightsKey = key;
    ed.plan.lights = mergeLights(ed.plan.lights);
  };
  ed.setPlan = (plan, {fit = true} = {}) => {
    ed.cancelDrag?.();
    ed.capture = null;
    ed.drag = null;
    ed.guides = [];
    ed.toolDone?.('rotate');
    ed.v.cv.style.cursor = '';
    step = null;
    Object.values(ed.modes).forEach(md => md.reset?.()); // another plan — the previous wizard step is not about it
    ed.plan = migrate(plan);
    frameBuilding = false;
    ed.buildings = new BuildingScope();
    ed.buildings.sync(ed.plan);
    ed.photosOf(ed.plan);
    // covers placed on top of each other at one window by an older editor share it as sections
    shareStackedCovers(ed.plan);
    ed.plan.lights = mergeLights(ed.plan.lights);
    ed.sel = {};
    ed.forgetView?.();
    ed.syncAreas();
    ed.history.reset(ed.plan);
    ed.versions.open(ed.plan.id);
    ed.view.reframe();
    keys.walls = keys.lights = keys.mask = '';
    $('plan-name').textContent = ed.plan.name || t('My home');
    $('brand-btn').title = t('{0} — file', ed.plan.name || t('My home'));
    ed.mode.refresh?.();
    ed.applySide?.();
    if (fit) ed.fit();
    ed.update();
  };
  // An edit is done: what follows the plan is brought along, then the history keeps it — a new step, or the current one
  // changed (a burst of arrow presses).
  const finishEdit = (keep: (plan: Plan) => void): void => {
    closeOuterOpen(ed.plan);
    syncFurnStrips(ed.plan);
    keep(ed.plan);
    ed.versions.tick();
    ed.update();
    ed.mode.refresh?.();
    coach.acted();
  };
  ed.commit = () => finishEdit(plan => ed.history.commit(plan));
  // The arrows (nudge.ts): the first press of a burst makes a history step, the next ones on the same thing change it, so one
  // ⌘Z takes the whole burst back.
  // The pause is counted from when the last press was done to when the next key went down (its event's time): on a slow
  // machine held keys queue up while a press is drawn, and they are still one burst.
  let nudgeBurst: NudgeBurst | null = null;
  let nudgePressedAt: number | null = null;
  ed.commitNudge = what => {
    const pressedAt = nudgePressedAt ?? performance.now();
    if (burstGoesOn(nudgeBurst, what, ed.history.step(), pressedAt))
      finishEdit(plan => ed.history.amend(plan));
    else ed.commit();
    nudgeBurst = {what, step: ed.history.step(), at: performance.now()};
  };
  // restoring a version is an edit: ⌘Z brings it back. Scene settings and the dashboard layout stay current (as with undo);
  // HA lamps — reconciled with the current list, the photo position — from that version, if the photo is the same
  ed.applyPlan = (input, photo) => {
    ed.cancelDrag?.();
    ed.capture = null;
    const p = migrate(structuredClone(input));
    p.id = ed.plan.id;
    for (const k of previewSettings) carryOver(k, ed.plan, p);
    p.lights = mergeLights(p.lights, p);
    const floor = shownStorey(p).id;
    const switched = floor !== shownStorey(ed.plan).id;
    // Moving just the drawing does not make a plan edit. Undo must bring back
    // its last position, even if it changed since the last history step.
    if (ed.underlay.ready) ed.history.captureExtra();
    ed.plan = p;
    ed.sel = {};
    ed.syncAreas();
    // Older versions have no explicit floor on the snapshot. They belong to the
    // floor shown in that version, even if two floors use the same drawing.
    if (switched) showStoreyPhoto(p, photo ? {floor, ...photo} : null);
    else if (photo && (photo.floor ?? floor) === floor) ed.underlay.restore(photo);
    keys.walls = keys.lights = keys.mask = '';
    ed.commit();
  };
  ed.amend = () => {
    ed.history.amend(ed.plan);
    ed.update();
  };
  // Another floor of the home (D-145): its lists become the plan's own, the selection, the step's state and a drag on the
  // floor before go, and the views are drawn anew. The plan photo under the plan is the floor's (its own, or none yet).
  const takeStoreys = (next: Plan): void => {
    ed.cancelDrag?.();
    ed.capture = null;
    ed.drag = null;
    ed.guides = [];
    step = null;
    Object.values(ed.modes).forEach(md => md.reset?.());
    next.lights = mergeLights(next.lights, next);
    const floorChanged = shownStorey(next).id !== shownStorey(ed.plan).id;
    ed.plan = next;
    ed.sel = {};
    ed.syncAreas();
    keys.walls = keys.lights = keys.mask = '';
    // another floor is seen whole in 3D: the next walls fit it (a flight to the floor before's view is stopped)
    if (floorChanged) {
      ed.view.reframe();
      if (ed.buildings.active && !look) frameBuilding = true;
    }
    ed.commit();
    // the plan at its automatic fit is fitted to this floor and the one under it; one the user moved stays where it is
    if (floorChanged && ed.v.fitted) ed.fit();
    if (floorChanged) showStoreyPhoto(next);
    ed.applySide?.();
    // the step shown was the floor before's: this floor's own step if its setup is under way, else none
    if (floorChanged) ed.banner();
  };
  // the floor's own plan photo under the plan, or none until one is uploaded for it; `placed`: where an undone step had it
  const showStoreyPhoto = (plan: Plan, placed: UnderlaySnapshot | null = null): void => {
    ed.photosOf(plan);
    ed.underlay.forget();
    ed.underlay.load().then(loaded => {
      if (loaded && placed && placed.floor === photoFloor) {
        ed.underlay.restore(placed);
        // A cross-floor restore commits before the image has finished loading.
        if (ed.plan === plan) ed.history.captureExtra();
      }
      ed.draw();
      ed.mode.refresh?.();
    });
  };
  ed.showStorey = id => {
    // a staircase being set on the top floor goes to the floor below before another floor is shown (stairs-ui.ts)
    const next = withStoreyShown(settleStairs(ed.plan), id);
    if (next === ed.plan) return;
    takeStoreys(next);
  };
  // a floor taken away takes its plan photo with it
  ed.changeStoreys = next => {
    const kept = new Set(storeysOf(next).map(storey => storey.id));
    const gone = storeysOf(ed.plan).filter(storey => !kept.has(storey.id));
    takeStoreys(next);
    for (const storey of gone) void photoStore.drop(storey.id === 'main' ? null : storey.id);
  };
  // undo does not close the lamp panel if the lamp is still on the plan after undo. Scene settings (“Preview” → “Customize”) and
  // the dashboard layout (“Customize panel”) are not plan edits: undo does not roll them back
  const restore = (p: Plan | null): void => {
    if (!p) return;
    const was = ed.sel.light;
    for (const k of previewSettings) carryOver(k, ed.plan, p);
    // undo or redo across a change of floor (D-145) shows the floor that step was on, with its plan photo
    const floorChanged = shownStorey(p).id !== shownStorey(ed.plan).id;
    const placed = photoBack;
    photoBack = null;
    ed.history.save(p);
    ed.plan = p;
    ed.sel = was && p.lights?.some(l => l.id === was && l.placed) ? {light: was} : {};
    ed.view.select(null);
    if (floorChanged) {
      ed.view.reframe();
      Object.values(ed.modes).forEach(md => md.reset?.());
      keys.walls = keys.lights = keys.mask = '';
      showStoreyPhoto(p, placed);
    } else if (placed && (placed.floor ?? shownStorey(p).id) === shownStorey(p).id)
      ed.underlay.restore(placed);
    ed.update();
    ed.mode.refresh?.();
    if (floorChanged) {
      ed.applySide?.();
      // said, or the next edit lands on a floor the user did not pick (12.12 evening: a wall bent on the floor below)
      ed.banner(t('Switched to {0}: that step was there.', shownStorey(p).name), [
        [t('Got it'), () => ed.banner(), true],
      ]);
    }
  };
  ed.undo = () => {
    ed.cancelDrag?.();
    restore(ed.history.undo());
  };
  ed.redo = () => {
    ed.cancelDrag?.();
    restore(ed.history.redo());
  };
  // the 3D's day or night follows the mode in the editor (set below, with day / night: showNight)
  let syncNight = (): void => {};
  const waitForView = () => {
    const wait = document.querySelector<HTMLElement>('.storey-wait');
    if (wait && $('loading').hidden) void switchWithFeedback(ed, wait, '');
  };
  ed.syncEnvironment = () => {
    if (look || ed.mode.id !== 'outside') return;
    const switching = ed.island && ed.island.active !== ed.island.enabled;
    ed.island?.set(ed.island.enabled);
    if (switching) waitForView();
    const roof =
      !!ed.yardPreview ||
      !!siteRoof(ed.plan) ||
      !!ed.plan.yard ||
      !!ed.plan.facadeLights?.length ||
      ed.modes.outside.lightingOpen();
    if (ed.view.outsideViewOn() !== roof) {
      ed.view.setOutsideView(roof);
      ed.view.reframe();
      ed.update();
    } else if (!roof) {
      // Without a roof, changing dashboards can add or remove the Outside tab.
      ed.floors?.render();
    }
    syncNight();
  };
  // Another step, Preview: nothing is selected there, and the floor of the room picked on the plan is no longer blue in the 3D.
  const dropSelection = (): void => {
    ed.sel = {};
    ed.view.select(null);
  };
  // Fit once the new floor's walls have reached both canvases. Repeated edits preserve the user's camera.
  let frameBuilding = false;
  function fitBuilding(): void {
    frameBuilding = false;
    if (look || bare || ed.yardPreview) return;
    const building = ed.buildings.active;
    ed.fit();
    if (!building) {
      ed.view.focus(null);
      return;
    }
    const outside = ed.mode.id === 'outside';
    ed.view.focus(building.footprint[0], {
      pad: outside ? 1.72 : 1.28,
      bounds: outside ? buildingBounds(ed.plan, building) : undefined,
    });
  }
  function showBuildingFloor(): void {
    if (!ed.buildings.multiple || ed.mode.id === 'outside') return;
    const floor = ed.buildings.interiorFloor(ed.plan);
    if (floor.id !== shownStorey(ed.plan).id) ed.showStorey(floor.id);
  }
  ed.setBuilding = key => {
    if (look || !ed.buildings.multiple) return;
    if (ed.modes.lights.guardLeave?.(() => ed.setBuilding(key))) return;
    ed.cancelDrag?.();
    ed.capture = null;
    dropSelection();
    ed.hover = null;
    ed.furnHover = null;
    ed.mode.reset?.();
    ed.buildings.choose(key);
    if (ed.mode.id === 'outside') ed.modes.outside.buildingChanged();
    else showBuildingFloor();
    frameBuilding = true;
    ed.mode.refresh?.();
    $('side-body').scrollTop = 0;
    ed.update();
  };
  ed.setMode = id => {
    ed.cancelDrag?.();
    if (ed.mode.id !== id && ed.modes.lights.guardLeave?.(() => ed.setMode(id))) return;
    if (ed.tool !== 'select' && ed.mode.id !== id) ed.setTool('select');
    const switchingEnvironment = (ed.mode.id === 'outside') !== (id === 'outside');
    if (lookUI.isPressing()) lookUI.dropPress();
    ed.mode.leave?.();
    ed.mode = ed.modes[id];
    dropSelection();
    ed.capture = null;
    ed.banner();
    document
      .querySelectorAll<HTMLElement>('.modes [data-mode]')
      .forEach(b => b.classList.toggle('on', b.dataset.mode === id));
    document.body.dataset.mode = id;
    if (switchingEnvironment) layout();
    syncNight();
    if (switchingEnvironment && ed.buildings.multiple) {
      showBuildingFloor();
      frameBuilding = !!ed.buildings.active;
    }
    ed.mode.enter?.();
    ed.mode.refresh?.();
    ed.update();
    ed.refreshCursor?.();
  };
  ed.select = (kind, id) => {
    ed.sel = {[kind]: id};
    if (kind === 'room') ed.view.select(id);
    ed.mode.refresh?.();
    ed.draw();
  };

  // ---------- validation, 3D, the problems badge ----------
  const keys: {
    walls: string;
    lights: string;
    mask: string;
    view?: string;
    below?: string;
    belowLit?: string;
    belowOpenings?: string;
    presence?: string;
  } = {
    walls: '',
    lights: '',
    mask: '',
  };
  let pending = false;
  let furnishedBelow = false;
  // the last 3D build: how long it took, or why it failed
  let last: {ms?: number; fail?: string | null} = {};
  // HA areas are the source of names: a linked room always has its name from HA (renamed there — changed here),
  // the area was deleted in HA — the room is unlinked again. Demo rooms with an area id are linked by id.
  // the HA registries have not arrived yet (ha.ready) — an empty list does not mean “the areas were deleted”: links are not touched
  ed.syncAreas = () => {
    if (ha.ready && !ha.ready()) return false;
    const list = ha.areas();
    let ch = false;
    // every floor's rooms (D-145): another floor's links decide which areas are not on the floor shown
    const otherFloorsRooms = (ed.plan.storeys ?? []).flatMap(storey => storey.rooms);
    const allRooms = [...ed.plan.rooms, ...otherFloorsRooms];
    for (const r of allRooms) {
      if (!r.area && list.some(a => a.area_id === r.id)) {
        r.area = r.id;
        ch = true;
      }
      if (!r.area) continue;
      const a = list.find(x => x.area_id === r.area);
      if (!a) {
        delete r.area;
        ch = true;
      } else if (r.name !== a.name) {
        r.name = a.name;
        ch = true;
      }
    }
    for (const r of allRooms)
      if (r.zone?.area && !list.some(x => x.area_id === r.zone!.area)) {
        r.zone.area = null;
        ch = true;
      }
    return ch;
  };
  ha.onChange(() => {
    if (ed.syncAreas()) {
      ed.history.save(ed.plan);
      ed.update();
    }
    ed.mode.refresh?.();
    ed.draw();
  });
  ed.areaOnPlan = a => areaOnPlan(ed.plan, a);
  ed.areaHere = a => ed.buildings.area(a) && areaOnStorey(ed.plan, a, areaFloor);
  ed.lampWaits = L => lampWaits(ed.plan, L); // wizard-state.ts
  // lists by area (lights, devices, sensors): first the plan rooms in their order, then “No area”,
  // at the end — areas that are not on the plan
  ed.sortAreas = list => {
    const at = (a: string): number => {
      if (!a) return 1e5;
      const i = ed.plan.rooms.findIndex(r => r.area === a || r.zone?.area === a);
      return i >= 0 ? i : 1e6;
    };
    return [...list].sort(
      (a, b) => at(a) - at(b) || (a && b ? ed.areaName(a).localeCompare(ed.areaName(b)) : 0),
    );
  };
  // Readings on the walls (D-033): what to write — from the sensors of the room's area, where — the free space of a visible wall.
  ed.sensorCtx = () => sensorContext(ha);
  let roomView: RoomView | null = null;
  ed.setRoomView = view => {
    roomView = view;
    ed.update();
  };
  ed.roomReadings = (room, cam) => roomReadings(ed.plan, ed.sensorCtx(), room, ed.view.homeCam?.(), cam);
  ed.sensorSpots = (plan = ed.plan, moving = ed.drag?.S?.id) =>
    planSpots(plan, ed.sensorCtx(), {moving, cam: ed.view.homeCam?.(), roomView});
  ha.onState?.(() => ed.update());
  // what the solar panels make: the numbers lit on them, the dashboard's panel, and the sensors named in the Environment step
  let solarCounted = '';
  ed.solarOutput = solarReader({
    ha,
    plan: () => ed.plan,
    changed: () => {
      ed.update();
      if (look) lookUI.refresh();
      const counted = JSON.stringify(ed.solarOutput.counted());
      if (counted === solarCounted) return;
      solarCounted = counted;
      if (ed.mode.id === 'outside' && !look) ed.mode.refresh();
    },
  });
  // The door or the window selected on the plan has its leaf or its frame and sashes in 3D, shut, with no sensor on it too: its
  // look is picked by it (D-150). Its panel's button shows it open: nothing else in the editor says how it moves, and a
  // sensor is not opened from a desk (the owner could not find how to see a window open, 2026-12-24).
  let sensed: Pick<LiveScene, 'doors' | 'windows' | 'garages'> = {doors: [], windows: [], garages: []};
  /** Shown open or shut by that button while it is selected, until its own sensor says something new. */
  let tried: {opening: string; open: boolean; sensed: boolean | null} | null = null;
  let leafShown: string | null = null;
  // The 3D comes close to it, a doorway with no door in it too, and goes back when it is let go (the owner, 2026-12-22). So it
  // does to what a step works on: the reading picked, the room being furnished (EditorMode.closeLook).
  let lookedAt: {key: string; subject?: string} | null = null;
  let restOverRoom: ReturnType<typeof setTimeout> | undefined;
  /** How long, ms, a piece in hand rests over a room of the plan before the 3D goes there: it may only be passing by. */
  const REST_OVER_ROOM_MS = 350;
  const sensedOpen = (id: string): boolean | null => {
    const states = [...sensed.doors, ...sensed.windows].filter(state => state.opening === id);
    const garage = sensed.garages.find(state => state.opening === id);
    if (garage) return garage.open > 0.5;
    return states.length ? states.some(state => state.open) : null;
  };
  // in "Devices": the opening its selected sensor is on, once the panel's button was pressed
  const triedByDevice = (): string | null => {
    const device = ed.sel.device && ed.plan.devices.find(each => each.entity === ed.sel.device);
    return device && tried && device.opening === tried.opening ? tried.opening : null;
  };
  const pickedOpening = (): Opening | null => {
    const id = ed.sel.opening ?? triedByDevice();
    return ed.plan.openings.find(opening => opening.id === id) ?? null;
  };
  const pickedLeaf = (): string | null => {
    const opening = pickedOpening();
    return opening && (opening.kind === 'window' || opening.leaf !== false) ? opening.id : null;
  };
  let readingPicked: string | null = null;
  function framePickedReading(): void {
    const picked = ed.mode.id === 'sensors' && !ed.look() ? (ed.sel.sensor ?? null) : null;
    if (picked === readingPicked) return;
    readingPicked = picked;
    ed.view.pickReading?.(picked);
  }
  function lookAtPicked(): void {
    clearTimeout(restOverRoom);
    // the window of a press has the 3D: what is picked is looked at again once it is closed (scene.ts keepView)
    if (ed.presses.isOpen()) return;
    const opening = pickedOpening()?.id;
    const work = opening ? null : placeOfWork();
    if (work === undefined) return;
    const place = opening ? {key: 'opening:' + opening, subject: opening} : work;
    if (!place) {
      if (lookedAt) ed.view.lookAtOpening?.(null);
      lookedAt = null;
      return;
    }
    const isThere = place.key === lookedAt?.key;
    const isSameThing = isThere && place.subject === lookedAt?.subject;
    if (isSameThing) return;
    if (isThere && ed.view.isClose?.()) {
      lookedAt = place;
      return;
    }
    const go = (): void => {
      // an opening just added is in the 3D with the walls built next
      const isSeen = opening ? ed.view.lookAtOpening?.(opening) : work && ed.view.lookAtRoom?.(work);
      if (isSeen !== false) lookedAt = place;
    };
    if (work?.inHand) restOverRoom = setTimeout(go, REST_OVER_ROOM_MS);
    else go();
  }
  function placeOfWork(): CloseLook | null | undefined {
    const {mode} = ed;
    return mode.closeLook && !ed.look() ? mode.closeLook() : null;
  }
  function showOpenings(): void {
    const picked = pickedOpening();
    if (tried && (tried.opening !== picked?.id || tried.sensed !== sensedOpen(tried.opening))) tried = null;
    leafShown = pickedLeaf();
    const own = tried;
    const shownNow = <State extends {opening: string}>(states: State[]): State[] =>
      states.filter(state => state.opening !== own?.opening);
    const isPicked = (kind: 'door' | 'window' | 'garage'): boolean =>
      !!picked && !!leafShown && (isGarageDoor(picked) ? 'garage' : picked.kind) === kind;
    const withPicked = (states: DoorLeafState[], kind: 'door' | 'window'): DoorLeafState[] => {
      if (!isPicked(kind) || (!own && sensedOpen(leafShown!) !== null)) return states; // isPicked: there is one
      return [...shownNow(states), {opening: leafShown!, open: own?.open ?? false}];
    };
    ed.view.setDoors?.(withPicked(sensed.doors, 'door'));
    ed.view.setWindows?.(withPicked(sensed.windows, 'window'));
    const garage = own && isPicked('garage') ? [{opening: own.opening, open: own.open ? 1 : 0}] : [];
    ed.view.setGarageDoors?.([...shownNow(sensed.garages), ...garage]);
  }
  // While dragging on the plot, reuse the latest house and device states. A regular update
  // refreshes them and draws the same draft, even when Home Assistant changes mid-drag.
  let houseItems: Item3d[] = [];
  ed.syncYard = () => {
    const plan = ed.plan;
    const yard = ed.view.outsideViewOn() ? (ed.yardPreview?.yard ?? plan.yard) : undefined;
    ed.view.setYard?.(
      yard,
      yard ? yardLevel(plan) : 0,
      yard?.gates.map((gate, index) => {
        if (!gate.entity && ed.yardPreview?.gateDemo === index) return (gate.open ?? 0) >= 50 ? 0 : 100;
        return gatePosition(gate, id => ha.entity(id));
      }) ?? [],
    );
    const plants = yard ? yardItems({...plan, yard}, id => ha.entity(id)) : [];
    const items = plants.length ? [...houseItems, ...plants] : houseItems;
    ed.view.setFurniture(ed.look() ? items.filter(parked) : items);
  };
  ed.openingIsOpen = id => (tried?.opening === id ? tried.open : (sensedOpen(id) ?? false));
  ed.tryOpening = (id, open) => {
    tried = {opening: id, open, sensed: sensedOpen(id)};
    if (ed.role('3d') === 'off') showPip();
    showOpenings();
    ed.draw(); // the 3D comes close
    ed.mode.refresh?.();
  };
  ed.update = () => {
    syncStoreyLights();
    syncRuns(ed.plan);
    syncFurnStrips(ed.plan);
    ed.syncSave?.();
    ed.flows?.syncExample?.(); // a strip on furniture moves with it, also while dragging
    ed.spots = ed.sensorSpots();
    ed.errors = validate(ed.plan.rooms);
    ed.conflicts = furnitureConflicts(ed.plan);
    if (ed.errors.length || !ed.plan.rooms.length) {
      ed.walls2d = ed.rails2d = ed.glass2d = null;
      if (keys.walls !== 'empty') keys.walls = '';
    }
    const hadSelection = !!ed.buildings.active;
    ed.buildings.sync(ed.plan);
    if (hadSelection && !ed.buildings.active) frameBuilding = true;
    if (!look && ed.mode.id !== 'outside') {
      const floor = shownStorey(ed.plan).id;
      // Undo, a newly drawn level or an explicit floor change can take us outside the chosen building.
      if (ed.buildings.active && !ed.buildings.active.rooms.has(floor)) ed.buildings.choose();
      ed.buildings.remember(floor);
    }
    ed.floors?.render();
    // Outside renders the highest storey. Count the lights the Lights step would actually open.
    const lightFloor =
      ed.mode.id === 'outside' && ed.buildings.multiple
        ? storeyAsPlan(ed.plan, ed.buildings.interiorFloor(ed.plan).id)
        : ed.plan;
    const L = lightFloor.lights.filter(
      l => !lampWaits(lightFloor, l) && ed.buildings.light(l, shownStorey(lightFloor).id),
    );
    const done = L.filter(l => (l.placed && !l.draft) || l.skip).length;
    const badge = $('lights-badge');
    badge.hidden = !L.length;
    badge.textContent = `${done}/${L.length}`;
    badge.classList.toggle('done', done === L.length);
    syncEarlyStage();
    // the 3D window waits for the first room (D-111): it comes and goes with the rooms
    if (floatsReady && pipWaits() !== pipWaited) layout();
    ed.draw();
    ed.status();
    ed.applySide?.();
    if (pending) return;
    pending = true;
    // ed.hold: an example is about to replace this plan (flows.ts) — it is not built in 3D for nothing
    requestAnimationFrame(() => {
      pending = false;
      if (ed.hold) return;
      const plan = ed.plan;
      // the own home view from the plan (another plan, undo) — into 3D; the sensor labels are placed for it — recompute
      {
        const vk = JSON.stringify(plan.view || null);
        if (vk !== keys.view) {
          keys.view = vk;
          ed.view.setHome?.(plan.view);
          requestAnimationFrame(() => ed.update());
        }
      }
      // devices from HA (D-048): curtains — how far open, air conditioners — the airflow, open windows and doors glow
      const live = liveScene(plan, ha);
      // the switches (D-147): an appliance on or off, a switch of nothing the catalog has as its icon
      const switchesNow = switchScene(
        plan,
        ha.switches?.() ?? [],
        entity => ha.entity?.(entity),
        ha.pm25Sensor,
      );
      const mounted = ed.view.outsideViewOn() ? facadeItems(plan, id => ha.entity(id), true) : [];
      const carried = ed.modes.furniture.carried();
      const furniture = carried
        ? [...plan.furniture.filter(item => item.id !== carried.id), carried]
        : plan.furniture;
      const items = planFurniture({...plan, furniture}, {...live, power: switchesNow.power});
      houseItems = [...items, ...mounted];
      ed.syncYard();
      ed.view.setSensors(ed.trialSpots ?? ed.spots!); // update set them before this frame
      ed.view.setClimate?.(live.climate);
      ed.view.setSwitchMarks?.(switchesNow.marks);
      ed.view.setContacts?.(live.contacts);
      sensed = live;
      showOpenings();
      ed.view.setVacuums?.(live.vacuums);
      ed.view.setSolarReadings(solarReadings(ed.solarOutput.read(), ha, plan.roof?.solar));
      // someone in a room (presence.ts): its floor glows; set only when the rooms change, as each change draws the frames anew
      const present = roomsWithSomeoneNow(plan.rooms, ha);
      const presentKey = JSON.stringify([present, switchesNow.heated]);
      if (presentKey !== keys.presence) {
        keys.presence = presentKey;
        ed.view.setPresence?.(present, switchesNow.heated);
      }
      const placed = plan.lights.filter(l => l.placed);
      const ceiling = ceilingOf(plan);
      // the openings too: the windows' daylight is kept to its rooms by the same mask (D-143)
      const lk = JSON.stringify([
        placed,
        facadeGeometry(mounted),
        gardenGeometry(plan),
        plan.rooms,
        ceiling,
        plan.buildings,
        plan.openings,
      ]);
      if (lk !== keys.lights) {
        keys.lights = lk;
        ed.view.setLights(
          placed,
          plan.rooms,
          ceiling,
          ed.island?.active ? plan.storeys : undefined,
          roomHeights(plan),
        );
      }
      // the floors under the one shown (D-145), before its walls: they fit the whole house
      {
        const whole = floorsBelowShown();
        const below = ed.look() ? parkedFloors(plan, id => ha.entity(id)) : plan;
        const bk = lowerStoreysKey(below, whole);
        if (bk !== keys.below) {
          keys.below = bk;
          keys.belowLit = '';
          keys.belowOpenings = '';
          const floors = lowerStoreys(below, whole);
          furnishedBelow = floors.some(floor => floor.whole);
          ed.view.setBelow(floors);
          if (keys.walls !== 'empty') keys.walls = '';
        }
        // The whole home or a detached building still visible beside the selected floor.
        if (furnishedBelow) {
          // as Preview's panel reads a lamp (look.ts lampState): HA's state where it has the lamp, else the plan's
          const lit = litRoomsBelow(plan, lamp => {
            const state = lamp.entity ? ha.entity?.(lamp.entity) : null;
            return state ? state.state === 'on' : lamp.on !== false;
          });
          const lk = JSON.stringify(lit);
          if (lk !== keys.belowLit) {
            keys.belowLit = lk;
            ed.view.setBelowLit?.(lit);
          }
          const openings = openingsBelow(plan, ha);
          const openingsKey = JSON.stringify(openings);
          if (openingsKey !== keys.belowOpenings) {
            keys.belowOpenings = openingsKey;
            ed.view.setBelowOpenings(openings);
          }
        }
      }
      $('pane-3d').toggleAttribute('data-empty', !plan.rooms.length); // an attribute: the pane layout rewrites className
      if (!plan.rooms.length) {
        if (keys.walls !== 'empty') {
          keys.walls = 'empty';
          ed.view.set(null);
          last = {};
        }
      } else if (!ed.errors.length) {
        const wk = wallsKey(plan);
        if (wk !== keys.walls) {
          keys.walls = wk;
          const t0 = performance.now();
          try {
            const {g, ops, hidden, looks} = planWalls(plan);
            ed.hidden = hidden;
            ed.view.set(g, plan.rooms, ops, ed.sel.room, looks);
            keys.mask = '';
            ed.walls2d = wallsAt(g);
            ed.rails2d = g.rails;
            ed.glass2d = g.glassRails;
            ed.draw();
            last = {ms: performance.now() - t0, fail: null};
            if (ed.debug) console.log('3D', last.ms!.toFixed(0), 'ms'); // just set
          } catch (err) {
            last = {fail: String((err as Error).message || err).slice(0, 80)}; // a thrown value, as it was read
          }
        }
      }
      syncRoof(plan);
      if (frameBuilding) fitBuilding();
      // The “light does not leave the room” mask rebuilds the shaders — set it when the mouse is released.
      if (!ed.drag && keys.mask !== lk) {
        keys.mask = lk;
        ed.view.applyMask(plan.rooms.filter(r => !r.solid));
      }
      ed.status();
    });
  };
  // ---------- the roof (core/roof.ts) ----------
  // Built while it can be seen: in the "Environment" step and while the home is seen from outside (Preview's "Outside"). The
  // skeleton's module is fetched the first time; the roof comes once it is there. A new outline's skeleton is worked out in
  // the background (core/roof-skeleton.ts): the roof shown stays until it comes, then it is built again.
  let roofBuilt = '';
  // the shapes of the roof shown, and what its solar panels were last laid by
  let roofShown: RoofShape[] = [];
  let solarBuilt = '';
  const buildRoofAgain = (): void => ed.update();
  /** The solar panels on the roof shown: laid again when they or the roof under them changed. */
  function syncSolar(plan: Plan): void {
    const chosen = ed.mode.id === 'outside' && !ed.look() ? ed.modes.outside.chosenSolar() : null;
    const key = roofShown.length ? JSON.stringify([solarKey(plan), chosen]) : 'none';
    if (key === solarBuilt) return;
    solarBuilt = key;
    ed.view.setSolar(solarIn3d(roofShown, plan, chosen));
  }
  function syncRoof(plan: Plan): void {
    const wanted = ed.mode.id === 'outside' || ed.view.outsideViewOn();
    const roof = siteRoof(plan);
    const key = wanted ? roofKey(plan, roof) : 'none';
    if (key === roofBuilt) {
      syncSolar(plan);
      return;
    }
    if (!wanted || !roof) {
      roofBuilt = key;
      ed.view.setRoof(null);
      roofShown = [];
      solarBuilt = 'none';
      return;
    }
    // a flat or a shed roof needs no skeleton (skeletonFor)
    const skeletonOf = skeletonFor(roof);
    if (!skeletonOf) {
      // not come (offline): the roof is asked for again with a later edit
      loadSkeleton().then(
        () => ed.update(),
        () => {},
      );
      return;
    }
    const shapes = roofShapes(plan, roof, skeletonOf);
    if (skeletonsPending()) {
      onSkeletonsCome(buildRoofAgain);
      return;
    }
    roofBuilt = key;
    ed.view.setRoof(roofIn3d(shapes, roof));
    roofShown = shapes;
    solarBuilt = '';
    syncSolar(plan);
  }
  // Every item the furniture check finds, listed over the badge: a pick selects that item.
  function listConflicts(pill: HTMLElement): void {
    const items: PopoverItem[] = [...ed.conflicts].map(([id, why]) => {
      const item = ed.plan.furniture.find(f => f.id === id);
      const name = item ? nameOf(item) : '';
      return ['alert', t('“{0}” {1}', name, why), () => ed.select('furn', id)];
    });
    popover(pill, items, 'start');
    // the badge is at the bottom of the plan: the list opens over it
    const list = document.querySelector<HTMLElement>('.menu.pop');
    if (list) list.style.top = Math.max(8, pill.getBoundingClientRect().top - list.offsetHeight - 6) + 'px';
  }
  // The badge at the bottom of the plan — only when there is something to say. A click selects the culprit.
  ed.status = () => {
    const pill = $('pill');
    let text = '';
    let warn = false;
    let go = null;
    let tip = '';
    if (ed.errors.length) {
      const e = ed.errors[0];
      const nm = roomById(ed.plan, e.room)?.name;
      const more = ed.errors.length - 1;
      text = more
        ? t('“{0}” {1} · {2} more — 3D on hold', nm, e.text, more)
        : t('“{0}” {1} — 3D on hold', nm, e.text);
      go = () => {
        if (ed.mode.id !== 'rooms') ed.setMode('rooms');
        ed.select('room', e.room);
      };
    } else if (last.fail) {
      text = t('Walls failed to build — 3D shows the previous plan');
    } else if (ed.mode.id === 'furniture' && ed.conflicts.size) {
      const [id, why] = [...ed.conflicts][0];
      const g = ed.plan.furniture.find(f => f.id === id);
      const nm = g ? nameOf(g) : '';
      const more = ed.conflicts.size - 1;
      warn = true;
      text = more ? t('“{0}” {1} · {2} more', nm, why, more) : t('“{0}” {1}', nm, why);
      // one: a click selects it; several: a click lists them all, each selected from the list (the walks of 12.12: "· 2 more"
      // could not be opened)
      go = more ? () => listConflicts(pill) : () => ed.select('furn', id);
    } else if (ed.mode.id === 'rooms' && ed.hidden) {
      warn = true;
      // one is named, its kind and its room, as it is drawn nowhere to be found (the walks of 12.12)
      const lost = ed.hidden === 1 ? ed.plan.openings.find(o => !openingCoords(ed.plan.rooms, o)) : null;
      const lostRoom = lost && roomById(ed.plan, lost.at.room)?.name;
      text = lostRoom
        ? t('{0} of “{1}” no longer fits its wall', lost.kind === 'door' ? t('Door') : t('Window'), lostRoom)
        : t("Openings that don't fit the wall: {0}", ed.hidden);
      // they are drawn nowhere, so nothing else selects them: a click takes them out, one step to undo
      tip = t('Click to remove them. ⌘Z brings them back.');
      go = () => {
        ed.plan.openings = ed.plan.openings.filter(o => openingCoords(ed.plan.rooms, o));
        ed.commit();
      };
    }
    pill.hidden = !text;
    pill.textContent = text;
    pill.classList.toggle('warn', warn);
    pill.onclick = go;
    pill.title = tip;
  };
  // The panel above the selection: the mode provides the content (refresh) and the selection frame in meters (anchor).
  // On the right of the first row — a handle: the panel can be moved aside if it covers something needed. The offset holds while the same thing is selected
  // (and moves with it); something else selected — the panel is back in its place. A double click on the handle resets it.
  let ctxOff: {key: string; l: number; t: number} | null = null;
  // A pin beside the handle: the panel holds the place it was left at while other things are clicked — it does not jump
  // to each new selection. The pin belongs to this visit only: a reload starts unfixed, and it can be pinned again.
  let ctxPinned = false;
  let ctxPinBtn: HTMLButtonElement | null = null;
  const ctxPinTitle = (on: boolean): string =>
    on
      ? t('Unpin: the panel follows the selection again')
      : t('Pin the panel: clicking something else leaves it here');
  // The steady panel's side and width the plan was last fitted for: a plan at its automatic fit is fitted again beside the panel
  // once, when it appears or changes side or width, so only a view the user set can be covered.
  let steadyFitKey = '';
  // what the panel is about: another object — the panel is at it again. A mode can say broader (ctxPin): in the “Lights” step — the room, and
  // a dragged panel stays in place while the lamps of this room are gone through
  const selKey = (): string => {
    const {part, vertex, ...s} = ed.sel;
    return ed.mode.id + '|' + JSON.stringify(s) + '|' + (ed.mode.ctxKey?.() ?? '');
  };
  const ctxKey = (): string => {
    const pin = ed.mode.ctxPin?.();
    if (pin) return ed.mode.id + '|' + pin;
    return selKey();
  };
  // Once the panel has found its place by an object, it holds that place (the owner: a turn or a flip changes the object's box,
  // and the panel jumping away from under the pointer is in the way). It moves with the object and with panning; a zoom or
  // another object — a new place is chosen; closed — forgotten. Kept as the offset from the object's centre on screen.
  type CtxHold = {key: string; sc: number; dx: number; dy: number; below: boolean};
  type CtxPlace = {x: number; y: number; below: boolean};
  let ctxHold: CtxHold | null = null;
  // The panel moving to another object (hovered another room, selected something else) — smooth; panning and zooming — follows without delay.
  let ctxLast: {k: string; x: number; y: number} | null = null;
  let ctxGlideT: ReturnType<typeof setTimeout> | 0 = 0;
  const putCtx = (x: number, y: number, below: boolean): void => {
    const c = $('ctx');
    const k = ctxKey();
    if (ctxLast && (ctxLast.k !== k || Math.hypot(x - ctxLast.x, y - ctxLast.y) > 120)) {
      c.classList.add('glide');
      clearTimeout(ctxGlideT);
      ctxGlideT = setTimeout(() => c.classList.remove('glide'), 650);
    }
    ctxLast = {k, x, y};
    c.classList.toggle('below', below);
    c.style.left = x + 'px';
    c.style.top = y + 'px';
  };
  let ctxDetailsKey: string | null = null;
  const ctxFocusGoing = followFocusGoing($('ctx'));
  // a pinned panel can end up beside the floor stack and be covered by it (.fl is z 15, the panel is z 12): a click on the
  // panel brings it above those, so its handle and pin are reachable again — menus and dialogs (z 40+) stay over it
  $('ctx').addEventListener('pointerdown', () => {
    $('ctx').style.zIndex = '16';
  });
  ed.showCtx = nodes => {
    const c = $('ctx');
    const k = ctxKey() + '|' + path.cur();
    const opened = k === ctxDetailsKey ? [...c.querySelectorAll('details')].map(d => d.open) : [];
    ctxDetailsKey = k;
    // the panel is rebuilt below: a keyboard user's focus in it comes back to the same place (a pick, the next question)
    // A change typed in the panel's own field (an item's exact size) keeps the panel where it is and the focus in that field,
    // or in the field pressed or tabbed to next (the change is made as the field left loses the focus): the item's box
    // changed, the panel moved after it, the next click meant for the next field landed beside it, and Backspace deleted
    // the item (the walks of 13.12).
    const goingTo = ctxFocusGoing();
    const focusAt = goingTo >= 0 ? goingTo : focusIndexIn(c);
    const typing = typingIn(c) || goingTo >= 0;
    const keepAt: CtxPlace | null =
      typing && ctxLast && ctxLast.k === ctxKey()
        ? {x: ctxLast.x, y: ctxLast.y, below: c.classList.contains('below')}
        : null;
    c.innerHTML = '';
    if (!nodes) {
      c.hidden = true;
      ctxLast = null;
      ctxHold = null;
      placePip();
      return;
    }
    c.append(...nodes);
    const first = c.querySelector<HTMLElement>('.line');
    if (first) {
      // the handle is for the pointer only (drag, double-click): Tab passes it
      const g = el(
        `<button class="ib grip" tabindex="-1" title="${t('Drag panel · double-click to reset')}">${icon('grip', 15)}</button>`,
      );
      first.append(g);
      gripDrag(g);
      // a pin beside it: clicking something else leaves the panel where it is. The keyboard reaches it (Tab).
      const pin = el<HTMLButtonElement>(
        `<button class="ib ctx-pin" aria-pressed="${ctxPinned}" title="${t(ctxPinTitle(ctxPinned))}">${icon('pin', 15)}</button>`,
      );
      pin.onclick = () => setCtxPinned(!ctxPinned);
      ctxPinBtn = pin;
      first.append(pin);
    }
    c.querySelectorAll('details').forEach((d, i) => {
      d.open = !!opened[i];
      d.addEventListener('toggle', () => placeCtx());
    });
    c.hidden = false;
    placeCtx(keepAt);
    placePip();
    refocusAt(c, focusAt, typing);
  };
  // dragged by the handle — the panel stays there on screen (the top-left in canvas coordinates): zooming and panning the plan do not move it
  // (the owner); a double click on the handle — back at the object
  function gripDrag(g: HTMLElement): void {
    g.onpointerdown = e => {
      e.preventDefault();
      e.stopPropagation();
      g.setPointerCapture(e.pointerId);
      const c = $('ctx');
      const r = c.getBoundingClientRect();
      const cr = ed.v.cv.getBoundingClientRect();
      const o = {key: ctxKey(), l: r.left - cr.left, t: r.top - cr.top};
      const x0 = e.clientX;
      const y0 = e.clientY;
      const l0 = o.l;
      const t0 = o.t;
      ctxOff = o;
      g.onpointermove = ev => {
        o.l = l0 + ev.clientX - x0;
        o.t = t0 + ev.clientY - y0;
        placeCtx();
      };
      g.onpointerup =
        g.onpointercancel =
        g.onlostpointercapture =
          () => {
            g.onpointermove = g.onpointerup = g.onpointercancel = g.onlostpointercapture = null;
          };
    };
    g.ondblclick = () => setCtxPinned(false);
  }
  // the pin: pressed, it takes hold of the place the panel stands at now — dragged aside or placed by the selection;
  // released, the offset is forgotten and the panel goes back to what is selected (as the handle's double click does)
  function setCtxPinned(on: boolean): void {
    ctxPinned = on;
    const c = $('ctx');
    if (on) {
      if (!ctxOff) {
        const r = c.getBoundingClientRect();
        const cr = ed.v.cv.getBoundingClientRect();
        ctxOff = {key: ctxKey(), l: r.left - cr.left, t: r.top - cr.top};
      }
    } else ctxOff = null;
    if (ctxPinBtn) {
      ctxPinBtn.setAttribute('aria-pressed', String(on));
      ctxPinBtn.title = ctxPinTitle(on);
    }
    placeCtx();
  }
  /** placeCtx with keep: the panel stays at this place on screen, held there for its object (ctxHold) from now on. */
  function placeCtx(keep: CtxPlace | null = null): void {
    const c = $('ctx');
    if (c.hidden) return;
    c.classList.remove('tight');
    c.style.width = '';
    const box = ed.mode.anchor?.();
    if (!box) {
      c.hidden = true;
      ctxLast = null;
      ctxHold = null;
      return;
    }
    const kitchen = c.querySelector('.props.kitchen');
    if (kitchen && innerWidth > 640) side.style.removeProperty('--kitchen-space');
    if (innerWidth <= 640) {
      const cr = ed.v.cv.getBoundingClientRect();
      const bn = $('banner');
      // in the AI build's review its own sheet is at the bottom (bareBottom), the editor's bars are hidden
      const bar = bare
        ? cr.bottom - bareBottom
        : bn.hidden
          ? $('dock').getBoundingClientRect().top
          : bn.getBoundingClientRect().top;
      const pill = $('pill');
      const bottom = kitchen && !pill.hidden ? Math.min(bar, pill.getBoundingClientRect().top) : bar;
      if (kitchen) {
        // On a short landscape screen put the panels next to each other. Otherwise keep enough
        // of the catalog above the swatches to scroll the cards, even with the search field open.
        const PANEL_HEIGHT_PX = 160;
        const MIN_SWATCH_WIDTH_PX = 240;
        const GAP_PX = 8;
        const catalog = side.getBoundingClientRect();
        const top = catalog.top - cr.top;
        const available = Math.max(0, bottom - cr.top - top - 10);
        const left = catalog.right - cr.left + GAP_PX;
        const width = ed.v.w - left - 12;
        const catalogHeight = side.classList.contains('closed') ? catalog.height : PANEL_HEIGHT_PX;
        if (available < catalogHeight + PANEL_HEIGHT_PX && width >= MIN_SWATCH_WIDTH_PX) {
          c.style.width = width + 'px';
          c.style.maxHeight = available + 'px';
          side.style.setProperty('--kitchen-space', available + 'px');
          putCtx(left + width / 2, top, true);
          return;
        }
        const reserve = Math.min(catalogHeight, available / 2);
        c.style.maxHeight = Math.max(0, available - reserve - GAP_PX) + 'px';
        const y = top + available - c.offsetHeight;
        side.style.setProperty('--kitchen-space', Math.max(0, y - top - GAP_PX) + 'px');
        putCtx(ed.v.w / 2, y, true);
        return;
      }
      c.style.maxHeight = Math.max(120, bottom - cr.top - 118) + 'px';
      const y = Math.max(112, bottom - cr.top - c.offsetHeight - 10);
      putCtx(ed.v.w / 2, y, true);
      return;
    }
    c.style.maxHeight = '';
    const [x0, y0, x1, y1] = box;
    const [X0, top] = ed.v.S([x0, y1]);
    const [X1, bottom] = ed.v.S([x1, y0]);
    const X = (X0 + X1) / 2;
    const Y = (top + bottom) / 2;
    // the place chosen below is held for this object (see ctxHold)
    const place = (x: number, y: number, below: boolean): void => {
      ctxHold = {key: selKey(), sc: ed.v.sc, dx: x - X, dy: y - Y, below};
      putCtx(x, y, below);
    };
    // Above the object; does not fit under the top panels — below it; does not fit there either (the bottom bar, the step banner) — beside it
    // (to the right, otherwise to the left; not over the 3D window); no room beside it either — at the top edge, over the object.
    // Only panels that are horizontally under the panel get in the way.
    // an open left panel (not pinned) lies over the plan — the panel above an object does not go under it
    const cr = ed.v.cv.getBoundingClientRect();
    const besideCatalog = floatingOpen() || (kitchen && innerWidth <= 760 && ed.sideOpen());
    let sr = besideCatalog ? side.getBoundingClientRect().right - cr.left + 8 : 6;
    // the panel's right limit: the canvas's edge, or the AI build's review panel over the plan's right side (bareRight; the
    // owner, 2026-12-01: the "Which room is this" panel went under it on the rooms check)
    let sl = ed.v.w - 6 - (bare ? bareRight : 0);
    // the step card docked as the coach panel (D-111) is a column of its own on its side (the user may move it to the right):
    // the panel stays beside it, on the plan's side
    const card = dockedCardBox();
    if (card) {
      const shift = cr.left - work.getBoundingClientRect().left;
      if (cardOnLeft(card)) sr = Math.max(sr, card.left + card.width + 8 - shift);
      else sl = Math.min(sl, card.left - 8 - shift);
    }
    // the steady panel (the lights step) docks at the edge itself, the floors' stack going under it (placeFloorStack)
    const edgeRight = sl;
    // the floors' stack (D-145) is a column of its own at the right edge: the panel stays left of it (the walks of 12.12: the
    // stack covered the item's swatches)
    const floorsStack = $('storeys');
    if (!floorsStack.hidden && innerWidth > 640) {
      const stackBox = floorsStack.getBoundingClientRect();
      if (stackBox.width) sl = Math.min(sl, stackBox.left - cr.left - 8);
    }
    // The plan beside the 3D on a tablet, with the list open over it: the panel was wider than what is left between them and
    // went under the 3D with its right part. There its lines wrap.
    const room = Math.max(LEAST_PANEL_WIDTH, sl - sr);
    if (c.offsetWidth > room) {
      c.classList.add('tight');
      c.style.width = room + 'px';
    }
    const w = c.offsetWidth;
    const h = c.offsetHeight;
    // a collapsed left panel — the header under the logo: also at the top
    const bounds = (x: number): [number, number] => {
      const across = (id: string): DOMRect | null => {
        const e = $(id);
        const r = e.getBoundingClientRect();
        return !e.hidden && r.width && r.right - cr.left > x - w / 2 && r.left - cr.left < x + w / 2
          ? r
          : null;
      };
      return [
        Math.max(
          4,
          ...[
            'topr',
            'modes',
            'brand',
            ...(work.classList.contains('building-header') ? ['building-tabs'] : []),
            ...(side.classList.contains('closed') ? ['side'] : []),
          ]
            .map(across)
            .filter((r): r is DOMRect => Boolean(r))
            .map(r => r.bottom - cr.top + 6),
        ),
        Math.min(
          ed.v.h - 6 - (bare ? bareBottom : 0),
          // A held kitchen panel follows the plan on pan. Keep its last row above the clickable conflict warning.
          ...['dock', ...(coach.bottom() ? ['banner'] : []), ...(kitchen ? ['pill'] : [])]
            .map(across)
            .filter((r): r is DOMRect => Boolean(r))
            .map(r => r.top - cr.top - 6),
        ),
      ];
    };
    // a pinned panel keeps its place through other selections; an unpinned one is put back where the new thing is
    if (!ctxPinned && ctxOff && ctxOff.key !== ctxKey()) ctxOff = null;
    if (ctxHold && (ctxHold.key !== selKey() || ctxHold.sc !== ed.v.sc)) ctxHold = null;
    // Kept steady (ctxSteady: the “Lights” step, going from room to room): the panel has a place of its own, the top corner across
    // from the step card, and stays there from room to room (the owner: beside each room in turn, it jumped at every one). The plan
    // at its automatic fit leaves room for it (fit: steadyPanelSide).
    if (!ed.mode.ctxSteady?.()) steadyFitKey = '';
    else if (!ctxOff) {
      const panelSide = steadyPanelSide();
      const dockX = panelSide === 'left' ? sr + w / 2 : edgeRight - w / 2;
      const [mt] = bounds(dockX);
      putCtx(dockX, mt, true);
      refitForSteadyPanel(panelSide, w);
      // the floors' stack goes under the panel (placeFloorStack); placeFloats itself places this panel, so only the stack
      placeFloorStack(stackRight);
      return;
    }
    if (keep && !ctxOff)
      ctxHold = {key: selKey(), sc: ed.v.sc, dx: keep.x - X, dy: keep.y - Y, below: keep.below};
    // A panel held across a resize may be at a different horizontal position from its item.
    // Limit its height there, where the available space above the dock and warnings is known.
    const center = kitchen && ctxOff ? ctxOff.l + w / 2 : ctxHold && !ctxOff ? X + ctxHold.dx : X;
    let x = Math.max(sr + w / 2, Math.min(sl - w / 2, center));
    const [minTop, maxBot] = bounds(x);
    if (kitchen && h > maxBot - minTop) {
      c.style.maxHeight = Math.max(0, maxBot - minTop) + 'px';
      putCtx(x, minTop, true);
      return;
    }
    if (kitchen && ctxOff) {
      putCtx(x, Math.max(minTop, Math.min(maxBot - h, ctxOff.t)), true);
      return;
    }
    if (!ctxOff && ctxHold) {
      const held = Y + ctxHold.dy;
      const hy = ctxHold.below
        ? Math.max(minTop, Math.min(maxBot - h, held))
        : kitchen
          ? Math.min(maxBot, Math.max(minTop + h, held))
          : held;
      putCtx(x, hy, ctxHold.below);
      return;
    }
    // The panel is always right against its object — beside it, below or above it, sharing a border (the owner: otherwise it looks like
    // the panel of a neighbouring room). Of those places — the one where it is least in the way: not on other rooms and not on the 3D window;
    // at an outer wall — right behind it, outside the plan. In the way everywhere — it lies on the neighbouring rooms where it covers the least.
    // Beside is slightly better than below and above. It never covers the step hint, the top panels or the bottom bar.
    // It does not fit right against it anywhere (the object is almost full screen) — as before.
    if (!ctxOff && ed.plan.rooms.length) {
      const rp = ed.plan.rooms.map(r => r.polygon.map(q => ed.v.S(q)));
      const ps = rp.flat();
      const L = Math.min(...ps.map(q => q[0]));
      const R = Math.max(...ps.map(q => q[0]));
      const T = Math.min(...ps.map(q => q[1]));
      const B = Math.max(...ps.map(q => q[1]));
      const e = 0.35 * ed.v.sc;
      const rbox = (r: ScreenRect): PixelBox => [
        r.left - cr.left - 6,
        r.top - cr.top - 6,
        r.right - cr.left + 6,
        r.bottom - cr.top + 6,
      ];
      const bn = $('banner');
      const pill = $('pill');
      const pip = ed.role('3d') === 'win' ? rbox($('pane-3d').getBoundingClientRect()) : null;
      // the step card stays uncovered, also docked on the left as the coach panel (D-111)
      const hard = [!bn.hidden && bn.getBoundingClientRect(), !pill.hidden && pill.getBoundingClientRect()]
        .filter((r): r is DOMRect => Boolean(r))
        .map(rbox);
      const obs = [pip, ...hard].filter((o): o is PixelBox => Boolean(o));
      const ov = (a: PixelBox, b: PixelBox): number =>
        Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
        Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
      const inPoly = (x: number, y: number, P: CanvasPoint[]): boolean => {
        let c = false;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
          const [xi, yi] = P[i];
          const [xj, yj] = P[j];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
        }
        return c;
      };
      // what it covers: the share on rooms and the share on walls (inside the plan, but not in a room) — on a grid of points
      const cover = (r: PixelBox): [number, number] => {
        let rm = 0;
        let wl = 0;
        const N = 16;
        const M = 6;
        for (let i = 0; i < N; i++)
          for (let j = 0; j < M; j++) {
            const x = r[0] + ((i + 0.5) * (r[2] - r[0])) / N;
            const y = r[1] + ((j + 0.5) * (r[3] - r[1])) / M;
            if (rp.some(P => inPoly(x, y, P))) rm++;
            else if (x > L - e && x < R + e && y > T - e && y < B + e) wl++;
          }
        return [rm / (N * M), wl / (N * M)];
      };
      const oh = bottom - top;
      const ow = X1 - X0;
      const ocy = (top + bottom) / 2;
      const W = sl;
      const cand: Array<{cx: number; ty: number; g: number; beside: boolean}> = [];
      // the gap: right against it (12 px) or, if only a wall is left to the plan edge, — right behind it
      const gaps = (d: number): number[] =>
        d >= 0 && d < 0.6 * ed.v.sc ? [12, Math.max(12, d + e + 14)] : [12];
      const along = (a: number, z: number, want: number, edges: number[]): number[] => {
        if (a > z) return [];
        const v = [want, a, z, ...edges];
        for (let k = 1; k < 8; k++) v.push(a + ((z - a) * k) / 8);
        return v.map(t => Math.max(a, Math.min(z, t)));
      };
      for (const right of [true, false])
        for (const g of gaps(right ? R - X1 : X0 - L)) {
          const cx = right ? X1 + g + w / 2 : X0 - g - w / 2;
          const [mt, mb] = bounds(cx);
          const n = 0.5 * Math.min(h, oh);
          const a = cx - w / 2;
          const z = cx + w / 2;
          for (const ty of along(
            Math.max(mt, top - h + n),
            Math.min(mb - h, bottom - n),
            ocy - h / 2,
            obs.filter(o => o[0] < z && a < o[2]).flatMap(o => [o[1] - h, o[3]]),
          ))
            cand.push({cx, ty, g, beside: true});
        }
      for (const down of [true, false])
        for (const g of gaps(down ? B - bottom : top - T)) {
          const ty = down ? bottom + g : top - g - h;
          const n = 0.5 * Math.min(w, ow);
          for (const l of along(
            Math.max(sr, X0 - w + n),
            Math.min(W - w, X1 - n),
            X - w / 2,
            obs.filter(o => o[1] < ty + h && ty < o[3]).flatMap(o => [o[0] - w, o[2]]),
          )) {
            const cx = l + w / 2;
            const [mt, mb] = bounds(cx);
            if (ty >= mt && ty + h <= mb) cand.push({cx, ty, g, beside: false});
          }
        }
      const ok = cand.filter(c => {
        const r: PixelBox = [c.cx - w / 2, c.ty, c.cx + w / 2, c.ty + h];
        return r[0] >= sr && r[2] <= W && !hard.some(o => ov(r, o) > 0);
      });
      const cost = (c: (typeof cand)[number]): number => {
        const r: PixelBox = [c.cx - w / 2, c.ty, c.cx + w / 2, c.ty + h];
        const [rm, wl] = cover(r);
        const p = pip ? ov(r, pip) / (w * h) : 0;
        return (
          1000 * (rm + p) +
          300 * wl +
          0.5 * c.g +
          0.1 * (c.beside ? Math.abs(c.ty + h / 2 - ocy) : Math.abs(c.cx - X)) +
          (c.beside ? 0 : 15)
        );
      };
      if (ok.length) {
        let best: (typeof cand)[number] | null = null;
        let bc = Infinity;
        for (const c of ok) {
          const v = cost(c);
          if (v < bc) {
            bc = v;
            best = c;
          }
        }
        // Always shown, over the next rooms when there is no place off them: hidden, a small inner room had no way to its
        // trash while splitting (the owner could not delete one).
        place(best!.cx, best!.ty, true); // ok has places, and any cost is below Infinity
        return;
      }
    }
    const up = top - 12 - h >= minTop;
    const down = bottom + 12 + h <= maxBot;
    let below = !up && (down || maxBot - bottom > top - minTop);
    let y = below ? bottom + 12 : top - 12;
    if (!up && !down) {
      const pip = ed.role('3d') === 'win' ? $('pane-3d').getBoundingClientRect() : null;
      const beside = (cx: number): number | null => {
        const [mt, mb] = bounds(cx);
        const ty = Math.max(mt, Math.min(mb - h, top));
        const L = cx - w / 2 + cr.left;
        const R = cx + w / 2 + cr.left;
        const ok =
          cx - w / 2 >= sr &&
          cx + w / 2 <= ed.v.w - 6 &&
          ty + h <= mb &&
          (!pip ||
            R <= pip.left ||
            L >= pip.right ||
            ty + h + cr.top <= pip.top ||
            ty + cr.top >= pip.bottom);
        return ok ? ty : null;
      };
      const at = [X1 + 12 + w / 2, X0 - 12 - w / 2]
        .map((cx): [number, number | null] => [cx, beside(cx)])
        .find((place): place is [number, number] => place[1] != null);
      below = true;
      if (at) {
        x = at[0];
        y = at[1];
      } else {
        // does not fit fully anywhere — where it covers the object the least (the 3D window may be covered, but less)
        const ov = (a: PixelBox, b: PixelBox): number =>
          Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
          Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
        const obj: PixelBox = [X0, top, X1, bottom];
        const pr: PixelBox | null = pip && [
          pip.left - cr.left,
          pip.top - cr.top,
          pip.right - cr.left,
          pip.bottom - cr.top,
        ];
        const cl = (cx: number): number => Math.max(sr + w / 2, Math.min(sl - w / 2, cx));
        const cand = [
          [cl(X1 + 12 + w / 2), top],
          [cl(X0 - 12 - w / 2), top],
          [x, minTop],
          [x, maxBot - h],
        ].map(([cx, ty]) => {
          const [mt, mb] = bounds(cx);
          ty = Math.max(mt, Math.min(mb - h, ty));
          const r: PixelBox = [cx - w / 2, ty, cx + w / 2, ty + h];
          return {cx, ty, cost: 3 * ov(r, obj) + (pr ? ov(r, pr) : 0)};
        });
        const b = cand.reduce((a, c) => (c.cost < a.cost ? c : a));
        x = b.cx;
        y = b.ty;
      }
    }
    // moved aside by the handle — an offset over the default place, within the plan
    if (ctxOff) {
      below = true;
      y = Math.max(4, Math.min(ed.v.h - h - 4, ctxOff.t));
      x = Math.max(4, Math.min(ed.v.w - w - 4, ctxOff.l)) + w / 2;
      putCtx(x, y, below);
      return;
    }
    place(x, y, below);
  }
  const zoomEl = $('zoom');
  // Environment handles its roof picks in both views. The small plan, Preview and the
  // guided outline check keep their own gestures.
  const editingBuilding = (): boolean =>
    !!ed.buildings.active &&
    !look &&
    !bare &&
    !ed.yardPreview &&
    ed.mode.id !== 'outside' &&
    ed.role('plan') !== 'win';
  ed.draw = () => {
    drawPlan(ed);
    ed.mode.draw?.();
    if (editingBuilding()) dimNeighbours(ed);
    ed.capture?.draw?.();
    drawGuides(ed);
    ed.knob?.draw();
    placeCtx();
    if (pickedLeaf() !== leafShown) showOpenings();
    lookAtPicked();
    framePickedReading();
    syncFinishHint();
    const z = Math.round((ed.v.sc / (ed.v.fitSc || ed.v.sc)) * 100) + '%';
    if (zoomEl.textContent !== z) zoomEl.textContent = z;
  };

  // ---------- screen layout (D-017) ----------
  // The main view is full screen; the second one — a small window in the corner (win), side by side (dock) or collapsed (off). The left panel floats over the main one.
  let savedUI: unknown;
  try {
    savedUI = JSON.parse(localStorage.getItem(UI) || '{}');
  } catch {}
  // what saveUI wrote in this browser; main, pip and sideBy are checked below
  const ui: UiState = Object.assign(
    {
      main: 'plan',
      pip: 'win',
      pipW: Math.round(Math.min(360, Math.max(240, innerWidth * 0.26))),
      pipH: 0,
      view: 40,
      sideBy: {},
    },
    savedUI as Partial<UiState> | undefined,
  );
  if (!['plan', '3d'].includes(ui.main)) ui.main = 'plan';
  if (!['win', 'dock', 'off'].includes(ui.pip)) ui.pip = 'win';
  ui.sideBy ||= {};
  const saveUI = (): void => {
    try {
      localStorage.setItem(UI, JSON.stringify(ui));
    } catch {}
  };
  const work = $('work');
  stopTapThrough(work);
  const side = $('side');
  const panes: Record<Pane, HTMLElement> = {plan: $('pane-plan'), '3d': $('pane-3d')};
  const root = document.documentElement.style;
  // “Side by side” — only on a wide screen; on a narrow one the second view stays a small window.
  // “Preview” (D-047, look.ts): 3D full screen, the home panel on the right; no plan and no small window, the ui layout does not change
  let look = false;
  // The whole home seen at once in Preview (Editor.setWholeHome), and the floor shown before it, given back on leaving
  let wholeHome = false;
  let wholeFrom: string | null = null;
  // shown in Preview, and in the bare 3D a picture of the home is taken from (tools/render-examples.ts: a card's picture shows
  // a home of several floors whole)
  const wholeShown = (): boolean => wholeHome && (look || bare === '3d') && hasStoreys(ed.plan);
  ed.wholeHome = wholeShown;
  // The "Environment" step's outside view is the house as Preview's "Outside" shows it, each floor with its windows and what is
  // behind them; closed blocks with dark panes under a real top floor looked like two houses (the owner's screenshot, 2026-12-24).
  const environmentOutside = (): boolean =>
    !look && ed.mode.id === 'outside' && ed.view.outsideViewOn() && hasStoreys(ed.plan);
  const floorsBelowShown = (): WholeHomeLayout | null => {
    if (environmentOutside()) return 'stacked';
    if (!wholeShown()) return null;
    return ed.island?.active && outsideLook ? 'stacked' : wholeLayout;
  };
  // stacked or side by side, as the viewer last chose, in this browser (a stack until then)
  let wholeLayout = readWholeLayout();
  ed.wholeLayout = () => wholeLayout;
  ed.setWholeLayout = layout => {
    if (layout === wholeLayout) return;
    wholeLayout = layout;
    saveWholeLayout(layout);
    keys.below = '';
    ed.view.reframe();
    ed.update();
    if (!ed.island?.active) requestAnimationFrame(() => requestAnimationFrame(() => ed.view.home()));
  };
  ed.setWholeHome = (on, floor) => {
    if (on === wholeHome) return;
    if (on) {
      if (!hasStoreys(ed.plan)) return;
      wholeFrom = shownStorey(ed.plan).id;
      wholeHome = true;
      // the top floor with rooms is the one shown, every floor under it open (one added and not drawn yet would be empty)
      const floors = storeysOf(ed.plan);
      const top = floors.find(floor => storeyRooms(ed.plan, floor.id).length > 0) ?? floors[0];
      if (top.id !== wholeFrom) ed.showStorey(top.id);
    } else {
      wholeHome = false;
      const target = floor ?? wholeFrom;
      if (target && target !== shownStorey(ed.plan).id && storeysOf(ed.plan).some(s => s.id === target))
        ed.showStorey(target);
    }
    keys.below = '';
    ed.view.reframe();
    ed.update();
    // fitted once the floors are built (the update draws on the next frame): the whole home, or the floor alone again
    if (!ed.island?.active) requestAnimationFrame(() => requestAnimationFrame(() => ed.view.home()));
  };
  // Preview's "Outside": the home seen from outside, its facades whole and its roof on; a home of several floors stands whole,
  // as built (look.ts). Preview opens inside, on a floor: as planners do, a floor is seen open from above and the roof only
  // from outside (the owner, 2026-12-17: on the second floor the roof hid everything). The outside view the "Outside" step
  // had on is put back on leaving Preview.
  let outsideLook = false;
  let outsideViewBeforeLook = false;
  ed.outsideLook = () => outsideLook;
  ed.setOutsideLook = on => {
    if (on === outsideLook) return;
    if (ed.island?.enabled) {
      ed.island.set(true, !on);
      // A one-storey home has the same walls when its roof comes off.
      keys.walls = '';
    }
    outsideLook = on;
    ed.view.setOutsideView(
      on && (!ed.island?.active || !!siteRoof(ed.plan) || !!ed.plan.yard || !!ed.plan.facadeLights?.length),
    );
    // zoomed in, its roof lifts off: a closer look is a look inside
    ed.view.setRoofLid(on);
    ed.view.reframe();
    ed.update();
    // fitted once the roof is built (the update draws on the next frame): the home with its roof, or the floor again
    if (!ed.island?.active) requestAnimationFrame(() => requestAnimationFrame(() => ed.view.home()));
  };
  const lookUI = createLook(ed, work);
  ed.presses = {
    open(target) {
      const {mode} = ed;
      const picked = {...ed.sel};
      // the home in the window is seen as on the dashboard, no floor lit for being picked
      ed.view.select(null);
      lookUI.openPress(target, () => {
        if (ed.mode !== mode) return;
        // another floor may have been shown in the window, which lets go of what was picked
        ed.sel = picked;
        ed.view.select(picked.room ?? null);
        mode.refresh?.();
        ed.draw();
        document.querySelector<HTMLElement>('#ctx [data-press-gear]')?.focus({preventScroll: true});
      });
    },
    isSet: lookUI.isPressSet,
    isOpen: lookUI.isPressing,
  };
  // the showcase (?show): the home panel offers nothing that changes the plan, and the editor's tools are hidden (styles.css)
  if (SHOWCASE) {
    const notAdmin = document.createElement('style');
    notAdmin.textContent = NOT_ADMIN_CSS;
    $('look').shadowRoot?.append(notAdmin);
    document.body.dataset.showcase = 'on';
  }
  // “Bare” (the AI build's review, ai-review.ts): one view alone, 'plan' or '3d', full screen, without the editor's tools; the
  // review's own panel covers bareRight pixels on the right (bareBottom at the bottom on a phone). The ui layout does not change.
  let bare: Pane | null = null;
  let bareRight = 0;
  let bareBottom = 0;
  // While the plan has no rooms the 3D window is not shown (D-111): it would only say that rooms appear there. A 3D view chosen
  // as the main one stays.
  // Keep the plan editor's layout preference when inspecting the environment in 3D.
  let environmentPane: Pane = '3d';
  const mainPane = () => (ed.mode.id === 'outside' ? environmentPane : ui.main);
  const pipWaits = (): boolean => !look && !bare && mainPane() === 'plan' && !ed.plan.rooms.length;
  let pipWaited = false;
  const pipMode = (): PaneRole =>
    look || bare || pipWaits()
      ? 'off'
      : ui.pip === 'dock' && (work.clientWidth || innerWidth) < 1100
        ? 'win'
        : ui.pip;
  ed.role = id =>
    bare
      ? id === bare
        ? 'main'
        : 'off'
      : look
        ? id === '3d'
          ? 'main'
          : 'off'
        : id === mainPane()
          ? 'main'
          : pipMode();
  const big = (r: PaneRole): boolean => r === 'main' || r === 'dock';
  let pw = 0;
  let ph = 0;
  let planRole: PaneRole | null = null;
  let planSaved: {sc: number; c: Point} | null = null;
  let roleFit: (() => void) | null = null;
  function layout(): void {
    const W = work.clientWidth || innerWidth;
    const H = work.clientHeight || innerHeight;
    pw = Math.round(Math.max(200, Math.min(W * 0.45, ui.pipW)));
    ph = Math.round(Math.max(140, Math.min(H * 0.6, ui.pipH || pw * 0.66)));
    for (const [id, p] of Object.entries(panes)) {
      const r = ed.role(id as Pane); // the keys of panes are the views
      p.className = `pane ${id === 'plan' ? 'plan-pane' : 'view-pane'} ${r === 'win' ? 'pip' : r}${id === '3d' && pipGrow ? ' grow' : ''}`;
      const d = p.querySelector<HTMLElement>('[data-c=dock]');
      if (d) {
        d.innerHTML = icon(r === 'dock' ? 'window' : 'columns', 15);
        d.title = r === 'dock' ? t('Small window in the corner') : t('Side by side, half screen');
      }
    }
    const pm = pipMode();
    work.classList.toggle('docked', pm === 'dock');
    work.classList.toggle('narrow', W < 1100);
    document.body.dataset.main = mainPane();
    root.setProperty('--view', ui.view + '%');
    root.setProperty('--pip-w', pw + 'px');
    root.setProperty('--pip-h', ph + 'px');
    pipWaited = pipWaits();
    const show = $('pip-show');
    show.hidden = pm !== 'off' || pipWaited;
    show.innerHTML = mainPane() === 'plan' ? icon('window') + '3D' : icon('plan') + t('Plan');
    show.title = t('Show as a small window');
    // The plan goes into the small window — fit it whole; it comes back — the same zoom and center as before.
    const pr = ed.role('plan');
    if (planRole && pr !== planRole) {
      if (big(planRole) && !big(pr) && ed.v.w)
        planSaved = ed.v.fitted ? null : {sc: ed.v.sc, c: ed.v.W([ed.v.w / 2, ed.v.h / 2])};
      if (pr === 'win') roleFit = () => ed.fit();
      else if (big(pr) && !big(planRole))
        roleFit = () => {
          if (!planSaved) return ed.fit();
          const v = ed.v;
          v.fitted = false;
          v.sc = planSaved.sc;
          v.ox = v.w / 2 - planSaved.c[0] * v.sc;
          v.oy = v.h / 2 + planSaved.c[1] * v.sc;
        };
    }
    planRole = pr;
    insets3d();
    placeFloats();
    syncPipHint();
    ed.syncSave?.();
  }
  // The “Lights” step: the 3D window is small (narrower than 440 px) — it smoothly grows by 20% right away (once per project), and the corner by which
  // it is resized pulses for the first 2.4 seconds or until it is pressed — also once per project (ed.hints: pipGrow:<id>,
  // pipGrip:<id>). Once started, the pulse runs to the end, even if the window is already wider than 440 px.
  // pipGrow — the window is growing now: the grow class (styles.css) smoothly changes the size and sends an accent ring around it three times.
  let pipAsk = false;
  let pipTimer: ReturnType<typeof setTimeout> | 0 = 0;
  let pipOn = false;
  let pipGrow = false;
  const PIP_HINT = (): string => 'pipGrip:' + ed.plan.id;
  const PIP_GROW = (): string => 'pipGrow:' + ed.plan.id;
  ed.pipHint = on => {
    pipAsk = on;
    syncPipHint();
  };
  function syncPipHint(): void {
    const can = pipAsk && ed.role('3d') === 'win' && !!ed.hints && ed.hints.count(PIP_HINT()) < 1;
    if (can && !pipOn && pw < 440) {
      pipOn = true;
      pipTimer = setTimeout(() => {
        pipTimer = 0;
        ed.hints.done(PIP_HINT(), 1);
        syncPipHint();
      }, 2400);
      if (ed.hints.count(PIP_GROW()) < 1) {
        ed.hints.done(PIP_GROW(), 1);
        growPip(1.2);
      }
    }
    if (pipOn && !can) {
      pipOn = false;
      clearTimeout(pipTimer);
      pipTimer = 0;
    }
    find(panes['3d'], '.pip-grip').classList.toggle('pulse', pipOn);
  }
  let growTimer: ReturnType<typeof setTimeout> | 0 = 0;
  function growPip(k: number): void {
    pipGrow = true;
    layout(); // first the class with the transition, then the new size — then it moves smoothly
    requestAnimationFrame(() => {
      if (!pipGrow) return;
      ui.pipW = Math.round(pw * k);
      ui.pipH = Math.round(ph * k);
      layout();
      ui.pipW = pw;
      ui.pipH = ph;
      saveUI();
    });
    growTimer = setTimeout(endGrow, 2400);
  }
  // the corner was grabbed — the growth and the ring end at once: with a transition the window would lag behind the mouse
  function endGrow(): void {
    clearTimeout(growTimer);
    growTimer = 0;
    if (!pipGrow) return;
    pipGrow = false;
    layout();
  }
  ed.forgetView = () => {
    planSaved = null;
  };
  // The statistics' '3D view' step (visits.ts): the 3D made the big view, or turned or zoomed in its corner window, where it
  // is shown from the start, so being on screen alone says nothing. Heard on the way down (capture): the 3D's own trackpad
  // handler stops the wheel from going further (scene.ts).
  $('view3d').addEventListener('pointerdown', () => noteVisit('3d'), {capture: true});
  $('view3d').addEventListener('wheel', () => noteVisit('3d'), {capture: true, passive: true});
  ed.setMain = id => {
    if (mainPane() === id) return;
    if (id === '3d') noteVisit('3d');
    if (ed.mode.id === 'outside') environmentPane = id;
    else {
      ui.main = id;
      saveUI();
    }
    layout();
  };
  ed.swap = () => ed.setMain(mainPane() === 'plan' ? '3d' : 'plan');
  const setPip = (p: UiState['pip']): void => {
    ui.pip = p;
    saveUI();
    layout();
  };
  const showPip = (): void => setPip('win');
  $('pip-show').onclick = showPip;
  for (const p of Object.values(panes)) {
    const c = el(
      `<span class="pane-ctl"><button class="ib" data-c="swap" title="${t('Swap (Tab)')}">${icon('swap', 15)}</button><button class="ib" data-c="dock"></button><button class="ib" data-c="hide" title="${t('Hide')}">${icon('hide', 15)}</button></span>`,
    );
    find(p, '.view-tools').appendChild(c);
    find(c, '[data-c=swap]').onclick = e => {
      e.stopPropagation();
      ed.swap();
    };
    find(c, '[data-c=dock]').onclick = e => {
      e.stopPropagation();
      setPip(pipMode() === 'dock' ? 'win' : 'dock');
    };
    find(c, '[data-c=hide]').onclick = e => {
      e.stopPropagation();
      setPip('off');
    };
    // The window size — by the top-left corner.
    const g = find(p, '.pip-grip');
    g.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      g.setPointerCapture(e.pointerId);
      endGrow();
      if (ed.hints && g.classList.contains('pulse')) {
        ed.hints.done(PIP_HINT(), 1);
        syncPipHint();
      }
      const s = {x: e.clientX, y: e.clientY, w: pw, h: ph};
      const mv = (ev: PointerEvent): void => {
        ui.pipW = s.w - (ev.clientX - s.x);
        ui.pipH = s.h - (ev.clientY - s.y);
        layout();
      };
      const up = (): void => {
        g.removeEventListener('pointermove', mv);
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
          g.removeEventListener(type, up);
        ui.pipW = pw;
        ui.pipH = ph;
        saveUI();
      };
      g.addEventListener('pointermove', mv);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) g.addEventListener(type, up);
    });
  }
  // A click on the small plan window swaps the views (the plan there is only a picture). A click on the small 3D window does not:
  // the 3D there is turned and looked at; the views swap by its ⇆ button or Tab (the owner).
  find(panes.plan, '.pip-cover').onclick = () => ed.swap();
  const div = $('divider');
  const setView = (pct: number): void => {
    ui.view = Math.round(Math.max(20, Math.min(75, pct)));
    saveUI();
    layout();
  };
  div.addEventListener('pointerdown', e => {
    div.setPointerCapture(e.pointerId);
    div.classList.add('drag');
    const r = work.getBoundingClientRect();
    const mv = (ev: PointerEvent): void => setView(((r.right - ev.clientX) / r.width) * 100);
    const up = (): void => {
      div.classList.remove('drag');
      div.removeEventListener('pointermove', mv);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        div.removeEventListener(type, up);
    };
    div.addEventListener('pointermove', mv);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) div.addEventListener(type, up);
  });
  div.ondblclick = () => setView(50);
  addEventListener('resize', layout);

  // The guided path's card as the coach panel on the left (D-111): under the side panel's header (under the logo while the side
  // panel is hidden), or right of the open side panel; as wide as fitCoachPanel says, its clip open or folded, never reaching
  // the toolbar or the test panel. Elsewhere (a phone, a tablet held upright, Preview, a card that is not a step of the path)
  // the card is placed by the coach as before: at its area or at the bottom.
  const dockMedia = matchMedia(DOCK_QUERY);
  // the docked panel is never shorter than this, px: it scrolls inside below it
  const DOCK_MIN_HEIGHT = 160;
  makeCoachMovable($('banner'), () => placeFloats());
  function placeCoach(): void {
    const bn = $('banner');
    const docked = !bn.hidden && bn.classList.contains('wizard-card') && dockMedia.matches && !look;
    bn.classList.toggle('docked', docked);
    // only the panel on the left moves by its progress line
    const progressLine = bn.querySelector<HTMLElement>(':scope>.path');
    if (progressLine) progressLine.title = docked ? t('Drag to move. Double-click: back in place') : '';
    if (!docked) {
      dockPlace = null;
      bn.classList.remove('clip-open', 'clip-no-room');
      bn.style.removeProperty('--dock-max-h');
      syncStepDetail(bn, false);
      return;
    }
    // the longer hint as the user wants it; dropped below if the clip and it do not both fit
    syncStepDetail(bn, true);
    const sideShown = !side.hidden;
    const sideOpen = sideShown && !side.classList.contains('closed');
    const brand = $('brand');
    let left = sideOpen ? side.offsetLeft + side.offsetWidth + 12 : 12;
    let top = brand.offsetTop + brand.offsetHeight + 12;
    if (sideOpen) top = side.offsetTop;
    else if (sideShown) top = side.offsetTop + side.offsetHeight + 12;
    // moved by its progress line (makeCoachMovable): where the user put it, its whole width inside the work area
    const spot = coachSpot();
    if (spot) left = Math.max(12, Math.min(spot.x, work.clientWidth - bn.offsetWidth - 12));
    // what the panel keeps above: the toolbar and the test panel, where they are across from its widest
    const workBox = work.getBoundingClientRect();
    const reach = left + Math.max(420, coachWidth() ?? 0) + 12;
    let bottomLimit = work.clientHeight - 12;
    for (const below of [$('dock'), document.querySelector<HTMLElement>('.dev')]) {
      if (!below || below.hidden) continue;
      const box = below.getBoundingClientRect();
      const across = box.left - workBox.left < reach && box.right - workBox.left > left - 12;
      if (across && box.width) bottomLimit = Math.min(bottomLimit, box.top - workBox.top - 12);
    }
    // moved: its top where the user put it, with room below for at least its line, hint and buttons
    // (never over the top bars: the logo, the modes and the buttons on the right are all as high as the logo's bar)
    const belowTopBars = brand.offsetTop + brand.offsetHeight + 12;
    if (spot) top = Math.max(belowTopBars, Math.min(spot.y, bottomLimit - DOCK_MIN_HEIGHT));
    const clip = bn.querySelector<HTMLElement>('.coach-clip');
    const clipNow = clip?.offsetHeight ? clip.offsetHeight + 8 : 0; // with the gap above it
    const detail = bn.querySelector<HTMLElement>('.wizard-detail');
    const detailNow = detail && !detail.hidden ? detail.offsetHeight + 8 : 0;
    const room = {
      left,
      top,
      containerWidth: work.clientWidth,
      bottomLimit,
      // the clip goes first: the panel's fit leaves the longer hint out
      cardHeight: bn.offsetHeight - clipNow - detailNow,
    };
    // a card without a clip (the summary, devices, sensors) is as wide as one with its clip folded
    const fit: CoachFit = clip ? fitCoachPanel(room) : fitCoachPanel(room, 'closed');
    bn.style.setProperty('--wiz-w', fit.width + 'px');
    bn.style.setProperty('--dock-max-h', Math.max(DOCK_MIN_HEIGHT, bottomLimit - top) + 'px');
    bn.classList.toggle('clip-open', fit.clip === 'open');
    bn.classList.toggle('clip-no-room', fit.clip === 'no-room');
    // short of height with the clip in place, the longer hint folds rather than the panel scrolling
    if (detailNow && bn.scrollHeight > bn.clientHeight + 1) syncStepDetail(bn, true, true);
    dockPlace = {x: left, y: top};
  }
  /** Opens or folds the step card's longer hint: in the panel on the left as the user chose (unless noRoom), at the bottom only
   * after a click on “?”. */
  function syncStepDetail(bn: HTMLElement, docked: boolean, noRoom = false): void {
    const help = bn.querySelector<HTMLElement>('.wizard-help');
    const detail = bn.querySelector<HTMLElement>('.wizard-detail');
    if (!help || !detail) return;
    let open = help.dataset.open === '1';
    if (docked) open = detailWanted() && (!noRoom || help.dataset.force === '1');
    detail.hidden = !open;
    help.setAttribute('aria-expanded', String(open));
    const label = open ? t('Hide hint') : t('Show hint');
    help.title = label;
    help.setAttribute('aria-label', label);
  }
  /** The side the steady panel stands on: across from the docked step card (on the right while the card is on the left). */
  function steadyPanelSide(): 'left' | 'right' {
    const card = dockedCardBox();
    return card && !cardOnLeft(card) ? 'left' : 'right';
  }
  function refitForSteadyPanel(side: 'left' | 'right', width: number): void {
    const key = side + ':' + Math.round(width / 40);
    if (key === steadyFitKey) return;
    steadyFitKey = key;
    requestAnimationFrame(refitIfCovered);
  }
  /** Whether the docked card stands on the left half of the work area (its own place); moved by the user, it may be on the right. */
  function cardOnLeft(card: ClipBox): boolean {
    return card.left + card.width / 2 < work.clientWidth / 2;
  }
  /** The docked card's box in the work area, or null where the card is not the coach panel. */
  function dockedCardBox(): ClipBox | null {
    const bn = $('banner');
    if (!dockPlace || bn.hidden) return null;
    return {left: dockPlace.x, top: dockPlace.y, width: bn.offsetWidth, height: bn.offsetHeight};
  }
  // Floating panels centered in the free part of the screen: the modes and the bottom bar — between the edges of the main view,
  // badges — to the right of the open left panel; all — without running onto the 3D window, the title and the buttons on the right.
  // The floors' stack (D-145, storeys-ui.ts): at the right edge of the plan (left of a 3D docked beside it), in the middle of
  // the height between the top bar and the 3D window under it; on a short screen the window came up over the stack's lower
  // buttons. Too tall for that space, it starts under the top bar.
  // the stack's distance from the right edge as placeFloats last set it (a 3D docked beside the plan, the Preview panel)
  let stackRight = 0;
  function placeFloorStack(right: number): void {
    stackRight = right;
    const stack = document.getElementById('storeys');
    if (!stack || stack.hidden) return;
    // The phone opens the shared panel from the header, without reserving a column on the plan.
    const shared = ed.buildings.multiple;
    if (shared && innerWidth <= 760) {
      stack.removeAttribute('style');
      return;
    }
    const H = work.clientHeight;
    const top = Math.max(...['modes', 'topr'].map(id => $(id).offsetTop + $(id).offsetHeight)) + 12;
    const workTop = work.getBoundingClientRect().top;
    const pipPane = pipMode() === 'win' ? panes[mainPane() === '3d' ? 'plan' : '3d'] : null;
    const pipTop = pipPane && !pipPane.hidden ? pipPane.getBoundingClientRect().top - workTop : H;
    const bottom = Math.min(pipTop, H) - 12;
    // the lights step's steady panel docked at the right edge: the stack goes under it, in the same column (the walks of
    // 12.12: the stack covered the panel's shapes)
    const ctxBox = $('ctx');
    const steadyRight = ed.mode.ctxSteady?.() && !ctxBox.hidden && steadyPanelSide() === 'right';
    const under = steadyRight ? ctxBox.getBoundingClientRect().bottom - workTop + 12 : top;
    const available = bottom - under;
    // Short screens can scroll the buildings and floors together.
    const minimumStackPx = 156;
    stack.style.maxHeight = shared ? Math.max(minimumStackPx, available) + 'px' : '';
    const height = stack.offsetHeight;
    // no room for it between the panel and the 3D window under it: beside the window, its top level with the window's
    if (steadyRight && pipPane && !pipPane.hidden && under + height > bottom) {
      stack.style.right = right + pipPane.offsetWidth + 24 + 'px';
      stack.style.top = Math.round(Math.max(top, pipTop)) + 'px';
      stack.style.transform = 'none';
      return;
    }
    const centred = (Math.max(top, under) + bottom) / 2 - height / 2;
    const y = shared ? Math.max(top, under) : Math.max(top, under, Math.min(centred, bottom - height));
    stack.style.right = right + 12 + 'px';
    stack.style.top = Math.round(Math.max(top, y)) + 'px';
    stack.style.transform = 'none';
  }
  // On a phone the bottom bar takes the whole width and lay over the small window: the window stands on the bar. The selection's
  // panel lies on that bar too (placeCtx), and the window stands on it when it is one row, or a door's looks, which are seen in
  // 3D alone; a taller one leaves no room for both. During the setup the window stays behind the card, which needs the plan
  // above it free.
  const ONE_ROW_PANEL_PX = 64;
  function placePip(): void {
    const isSetup = !$('banner').hidden && $('banner').classList.contains('wizard-card');
    let bottom = '';
    if (innerWidth <= 760 && pipMode() === 'win' && !isSetup) {
      const panel = $('ctx');
      const isUnder =
        innerWidth <= 640 &&
        !panel.hidden &&
        (panel.offsetHeight <= ONE_ROW_PANEL_PX || !!panel.querySelector('.door-forms'));
      const overDock = 12 + $('dock').offsetHeight + 8;
      bottom = overDock + (isUnder ? panel.offsetHeight + 10 : 0) + 'px';
    }
    for (const pane of Object.values(panes)) pane.style.bottom = pane.classList.contains('pip') ? bottom : '';
  }
  ed.placeFloats = () => placeFloats();
  function placeFloats(): void {
    const W = work.clientWidth;
    placePip();
    const R = look ? lookUI.width() + 12 : pipMode() === 'dock' ? (W * ui.view) / 100 + 5 : 0;
    const open = !look && !side.classList.contains('closed');
    const pinL = ui.pinned && open ? side.offsetWidth : 0;
    const floatL = open ? side.offsetLeft + side.offsetWidth + 12 : 12;
    const brandR = $('brand').offsetLeft + $('brand').offsetWidth + 8;
    const toprL = W - $('topr').offsetWidth - 20;
    const pipL = pipMode() === 'win' ? W - 12 - pw - 10 : W;
    const put = (e: HTMLElement, a: number, b: number, lo: number, hi: number, mid?: boolean): void => {
      if (e.hidden) return;
      const w = e.offsetWidth;
      let c = (a + b) / 2;
      c = Math.max(lo + w / 2, Math.min(hi - w / 2, c));
      e.style.left = (mid ? c : c - w / 2) + 'px';
    };
    // in Preview the notifications' dots and gear sit at the top right of the 3D: the modes end before them
    const gearL = look ? lookUI.topRight() : null;
    let modesR = gearL == null ? toprL : Math.min(toprL, gearL - work.getBoundingClientRect().left - 8);
    // the modes nearly fit (a laptop with the 3D beside the plan) — “Preview” is its eye alone, so the steps keep their names;
    // they do not fit (a tablet next to the “Preview” panel, a phone) — icons, a label only for the selected one; the name — in the tooltip;
    // still too wide (“Add to dashboard” is there too) — “Preview” and “Add to dashboard” are icons as well
    const M = $('modes');
    M.classList.remove('brief', 'compact', 'tight', 'snug');
    const ownRow = innerWidth <= 760;
    const buildingToggle = work.querySelector<HTMLElement>('.building-toggle');
    if (ownRow && buildingToggle && !buildingToggle.hidden) {
      const width = Math.min(218, Math.max(0, toprL - brandR));
      buildingToggle.style.width = width + 'px';
      put(buildingToggle, 0, W, brandR, toprL);
    }
    const modesRoom = (ownRow ? W - 24 : Math.min(W - R, modesR) - brandR) - 8;
    if (M.scrollWidth > modesRoom) M.classList.add('brief');
    if (M.scrollWidth > modesRoom) M.classList.add('compact');
    if (M.scrollWidth > modesRoom) M.classList.add('tight');
    // Keep the step names when possible. If the buildings do not fit beside them,
    // their buttons stay with the floors. Long names must never cover the undo button.
    const tabs = document.getElementById('building-tabs');
    let inHeader = false;
    if (tabs && !tabs.hidden && !ownRow && !look && !bare) {
      const panelGap = 12;
      const left = $('topr').offsetLeft - panelGap - tabs.offsetWidth;
      const space = left - panelGap - brandR;
      const brief = M.classList.contains('brief');
      if (M.offsetWidth > space) M.classList.add('snug');
      if (M.offsetWidth > space) M.classList.add('brief');
      inHeader = M.offsetWidth <= space;
      if (inHeader) {
        tabs.style.left = left + 'px';
        modesR = left - panelGap;
      } else {
        M.classList.remove('snug');
        M.classList.toggle('brief', brief);
      }
    }
    work.classList.toggle('building-header', inHeader);
    if (ownRow) put(M, 0, W, 12, W - 12);
    else if (inHeader) put(M, Math.max(pinL, brandR), Math.min(W - R, modesR), brandR, modesR);
    else put(M, pinL, W - R, brandR, modesR);
    put($('dock'), pinL, W - R, pinL + 12, Math.min(W - R - 12, pipL));
    put($('pill'), pinL, W - R, floatL, Math.min(W - R - 12, pipL), true);
    placeFloorStack(R);
    if (ed.buildings.multiple) ed.insets3d?.();
    // the step hint — at its area (coach.ts), no area — at the bottom above the toolbar (at the top it covered the wall
    // menu); the problems badge — above the hint, if it is at the bottom
    // lane — between the open side panel and the 3D window: there the card covers neither. Too narrow for it (a tablet held upright
    // with the catalog open) — the card goes right of the panel and above the 3D window (wide); narrower still — over the panel, as before
    const lane = (): {
      W: number;
      R: number;
      floatL: number;
      right: number;
      wide: number;
      pipT: number | null;
    } => {
      const W = work.clientWidth;
      const R = pipMode() === 'dock' ? (W * ui.view) / 100 + 5 : 0;
      const open = !side.classList.contains('closed');
      const win = pipMode() === 'win';
      const floatL = open ? side.offsetLeft + side.offsetWidth + 12 : 12;
      const pipL = win ? W - 12 - pw - 10 : W;
      const pip = win ? panes[mainPane() === '3d' ? 'plan' : '3d'].getBoundingClientRect() : null;
      return {
        W,
        R,
        floatL,
        right: Math.min(W - R - 12, pipL),
        wide: W - R - 12,
        pipT: pip ? pip.top - work.getBoundingClientRect().top : null,
      };
    };
    const WIZ_MIN = 440;
    coach.env ??= {
      home: (w, h) => {
        if (dockPlace) return {...dockPlace, docked: true};
        const {W, R, floatL, right, wide, pipT} = lane();
        let y = Math.max(110, $('dock').offsetTop - 8 - h);
        let left;
        let edge;
        if (right - floatL >= w) {
          left = floatL;
          edge = right;
        } else if (wide - floatL >= w && floatL > 12 && pipT != null) {
          left = floatL;
          edge = wide;
          y = Math.max(110, Math.min(y, pipT - 8 - h));
        } else {
          left = 12;
          edge = right - left >= w ? right : W - R - 12;
        }
        const c = Math.max(left + w / 2, Math.min(edge - w / 2, (left + edge) / 2));
        return {x: Math.round(c - w / 2), y};
      },
      free: () => {
        const W = work.clientWidth;
        const R = pipMode() === 'dock' ? (W * ui.view) / 100 + 5 : 0;
        return {
          l: 12,
          r: W - R - 12,
          t: Math.max(...['modes', 'brand', 'topr'].map(id => $(id).offsetTop + $(id).offsetHeight)) + 10,
          b: $('dock').offsetTop - 8,
        };
      },
      avoid: () => [
        ...['side', 'ctx', 'pill', 'dock'].map(id => {
          const e = $(id);
          return e.hidden || (e.classList.contains('closed') && id !== 'side')
            ? null
            : e.getBoundingClientRect();
        }),
        pipMode() === 'win' && mainPane() !== '3d'
          ? panes['3d'].getBoundingClientRect()
          : pipMode() === 'win'
            ? panes.plan.getBoundingClientRect()
            : null,
        document.querySelector<HTMLElement>('.dev')?.getBoundingClientRect(),
      ],
    };
    placeCoach();
    // the wizard card's width at the bottom (D-043: at 1024 px with the catalog open it covered the catalog's bottom): 680 px if the
    // lane has them, else as wide as the lane (from 440 px; the buttons wrap below), else as wide as the room right of the panel
    // (lifted above the 3D window); docked on the left, placeCoach has set it
    if (!dockPlace) {
      const g = lane();
      const lane1 = g.right - g.floatL;
      const wide = g.wide - g.floatL;
      const b = $('banner');
      const fit =
        lane1 >= 680
          ? 680
          : lane1 >= WIZ_MIN
            ? lane1
            : g.floatL > 12 && g.pipT != null && wide >= WIZ_MIN
              ? Math.min(680, wide)
              : 680;
      b.style.setProperty('--wiz-w', fit + 'px');
      b.classList.toggle('tight', fit < 560);
    }
    fitProgressLine($('banner'));
    coach.place();
    // a view still at its automatic fit is fitted again beside the docked card when the card appears or changes its size,
    // so only a view the user set can be covered
    const cardBox = dockedCardBox();
    const cardKey = cardBox ? [cardBox.left, cardBox.top, cardBox.width, cardBox.height].join() : '';
    if (cardKey !== dockedKey) {
      dockedKey = cardKey;
      refitIfCovered();
    }
    placeCtx();
    const bn = $('banner');
    $('pill').style.bottom = 70 + (bn.hidden || !coach.bottom() ? 0 : bn.offsetHeight + 8) + 'px';
  }
  {
    let q = false;
    const ro = new ResizeObserver(() => {
      if (q) return;
      q = true;
      requestAnimationFrame(() => {
        q = false;
        placeFloats();
      });
    });
    for (const id of ['work', 'dock', 'modes', 'banner', 'pill', 'side', 'topr', 'brand']) ro.observe($(id));
  }

  // Theme: light or dark; “Match system” — by the system setting (in HA later — by the HA theme). The plan drawing takes its colors from the theme.
  const mq = matchMedia('(prefers-color-scheme: dark)');
  // “Match system”: in the HA panel — whether the HA theme is dark (ha-panel.ts: HOME_TWIN_DARK), otherwise — the system's
  ed.themeName = () =>
    ui.theme === 'dark' || ((ui.theme || 'auto') === 'auto' && (globalThis.HOME_TWIN_DARK ?? mq.matches))
      ? 'dark'
      : 'light';
  ed.applyTheme = () => {
    const t = ed.themeName();
    document.documentElement.dataset.theme = t;
    readPalette();
    ed.view.setTheme(t === 'dark');
    if (look) lookUI.refresh();
    document
      .querySelectorAll<HTMLElement>('#theme-seg [data-th]')
      .forEach(b => b.classList.toggle('on', b.dataset.th === (ui.theme || 'auto')));
    ed.draw();
  };
  ed.setTheme = t => {
    ui.theme = t;
    saveUI();
    ed.applyTheme();
  };
  // Language (D-036): the list is in each language's own name; changed — save and reload: the strings are assembled at load time
  {
    const sel = $('lang');
    for (const [id, name] of LANGS) sel.appendChild(el(`<option value="${id}">${name}</option>`));
    (sel as HTMLSelectElement).value = getLang();
    sel.onchange = () => {
      ui.lang = (sel as HTMLSelectElement).value as Lang; // the language list offers LANGS
      saveUI();
      reloadEditor();
    };
  }
  mq.addEventListener('change', () => {
    if ((ui.theme || 'auto') === 'auto') ed.applyTheme();
  });
  document
    .querySelectorAll<HTMLElement>('#theme-seg [data-th]')
    // the theme buttons carry the themes
    .forEach(b => (b.onclick = () => ed.setTheme(b.dataset.th as NonNullable<UiState['theme']>)));
  ed.applyTheme();

  // The left panel: each mode has its own “open / collapsed”. Until the user chooses — by meaning:
  // in “Plan” collapsed (the rooms are on the canvas anyway), in “Furniture” open (the catalog), in “Lights” — while there are lamps without a place.
  // in the “Lights” wizard step the list is collapsed: the wizard itself leads through the lamps, and an open list would cover the question
  const sideAuto = {
    rooms: () => false,
    furniture: () => path.cur() !== 'fin',
    sensors: () => path.cur() !== 'fin',
    devices: () => path.cur() !== 'fin',
    // the roof's settings are the step: its panel is open
    outside: () => true,
    lights: () =>
      path.cur() !== 'fin' && !ed.modes.lights.wizardOn?.() && ed.plan.lights.some(l => !l.placed && !l.skip),
  };
  // in the “Outline” and “Rooms” wizard steps the list is collapsed: everything is done on the plan, an open list would cover it (the owner).
  // In the “Lights” step it is open: the area's lights and its switches are there, a switch with a light behind it is added from
  // it (“It's a light”), and a light is dragged from it onto the plan (the owner).
  // Folded or opened by the user — so until the end of the step; after the wizard — as chosen for the mode
  let wizSide: {k: string; open: boolean} | null = null;
  const wizStep = (): 'rect' | 'split' | 'lights' | null => {
    if (ed.mode.id === 'lights' && ed.modes.lights.wizardOn?.()) return 'lights';
    const k = ed.mode.id === 'rooms' && ed.path?.cur();
    return k === 'rect' || k === 'split' ? k : null;
  };
  // Over a shared plot the phone's settings panel would cover the buildings being picked.
  // Keep its disclosure local so picking a garage never changes a single home's saved layout.
  const phone = matchMedia('(max-width: 760px)');
  const phonePlot = (): boolean => phone.matches && ed.buildings.multiple && ed.mode.id === 'outside';
  let phonePlotOpen = false;
  phone.addEventListener('change', () => ed.applySide?.());
  ed.sideOpen = () => {
    if (phonePlot()) return phonePlotOpen;
    const k = wizStep();
    if (wizSide?.k !== k) wizSide = null;
    if (k) return wizSide?.open ?? k === 'lights';
    return ui.sideBy[ed.mode.id] ?? sideAuto[ed.mode.id]?.() ?? true;
  };
  // The panel lies on top and does not move the view: the plan and 3D are moved only by the user.
  // The part free of the panel is taken into account by “Whole plan” (⤢, Home) and “starting view” (⟲).
  // Pinned (📌) — a column on the left: the main view starts after it, nothing is covered. Collapsed — always a header on top.
  let sideState = '';
  ed.applySide = () => {
    // the Plan mode's panel lists the rooms and the plan photo: with neither it is not shown (D-111)
    const empty = ed.mode?.id === 'rooms' && !ed.plan.rooms.length && !ed.underlay?.ready;
    const open = ed.sideOpen() && !empty;
    const st = open + '|' + !!ui.pinned + '|' + empty;
    if (st === sideState) return;
    sideState = st;
    side.hidden = empty;
    $('side-chev').innerHTML = icon(open ? 'up' : 'down', 15);
    side.classList.toggle('closed', !open);
    work.classList.toggle('side-open', open);
    work.classList.toggle('pinned', !!ui.pinned);
    const pin = $('side-pin');
    pin.classList.toggle('on', !!ui.pinned);
    if (ed.mode.id === 'outside') insets3d();
    pin.title = ui.pinned ? t('Unpin: panel over the plan') : t('Pin left: plan next to the panel');
    placeFloats();
  };
  // The panel's width: its right edge is dragged (the owner: long light and switch names were cut), a double click gives the
  // usual width back. Kept for every mode, in this browser.
  // At most what leaves room on its right for the step's card and the panel of what is selected (about 880 px together):
  // wider, the two met and the card covered the room's lights (checked at 1280 px). Narrowed again when the window is.
  const SIDE_MIN = 220;
  // Not dragged yet: three cards of the catalog in a row, with their names whole (the owner, 2026-12-24: 280 px was narrow).
  const SIDE_USUAL = 340;
  const SIDE_ROOM = 880;
  const sideMax = (): number => Math.max(280, Math.min(640, work.clientWidth - SIDE_ROOM));
  const setSideWidth = (width: number = SIDE_USUAL): void =>
    root.setProperty('--side', Math.max(SIDE_MIN, Math.min(sideMax(), width)) + 'px');
  setSideWidth(ui.sideW);
  addEventListener('resize', () => {
    setSideWidth(ui.sideW);
    placeFloats();
  });
  const sideGrip = el(`<div class="side-resize" title="${esc(t('Drag to resize'))}"></div>`);
  side.append(sideGrip);
  sideGrip.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    sideGrip.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = side.offsetWidth;
    sideGrip.classList.add('drag');
    const move = (moveEvent: PointerEvent): void => {
      setSideWidth(startWidth + moveEvent.clientX - startX);
      placeFloats();
      insets3d();
    };
    const up = (): void => {
      sideGrip.removeEventListener('pointermove', move);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        sideGrip.removeEventListener(type, up);
      sideGrip.classList.remove('drag');
      ui.sideW = side.offsetWidth;
      saveUI();
      ed.draw();
    };
    sideGrip.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      sideGrip.addEventListener(type, up);
  });
  sideGrip.addEventListener('dblclick', event => {
    event.stopPropagation();
    delete ui.sideW;
    saveUI();
    setSideWidth(undefined);
    placeFloats();
    insets3d();
    ed.draw();
  });
  $('side-pin').onclick = e => {
    e.stopPropagation();
    ui.pinned = !ui.pinned;
    saveUI();
    ed.applySide();
    insets3d();
  };
  ed.toggleSide = () => {
    const k = wizStep();
    if (phonePlot()) phonePlotOpen = !phonePlotOpen;
    else if (k) wizSide = {k, open: !ed.sideOpen()};
    else {
      ui.sideBy[ed.mode.id] = !ed.sideOpen();
      saveUI();
    }
    ed.applySide();
  };
  ed.sideHead = (t, c = '') => {
    find(side, '.t').textContent = t;
    find(side, '.c').textContent = c;
  };
  $('side-head').onclick = $('side-chev').onclick = () => ed.toggleSide();
  const floatingOpen = (): boolean => !ui.pinned && !side.hidden && !side.classList.contains('closed');
  function insets3d(): void {
    if (ed.yardPreview || lookUI.isPressing()) {
      ed.view.setInsets(0);
      return;
    }
    if (bare) {
      ed.view.setInsets(0, bareRight, bareBottom);
      return;
    }
    if (look) {
      const i = lookUI.insets();
      const top = i.belowToolbar
        ? $('modes').getBoundingClientRect().bottom - work.getBoundingClientRect().top
        : 0;
      ed.view.setInsets(0, i.right, i.bottom, top);
      return;
    }
    const main = mainPane() === '3d';
    const buildings = main && ed.buildings.multiple && innerWidth > 760;
    const width = buildings ? document.getElementById('storeys')?.offsetWidth : 0;
    ed.view.setInsets(main && floatingOpen() ? side.offsetWidth + 24 : 0, width ? width + 24 : 0);
  }
  ed.insets3d = insets3d;
  function planPoints(): Point[] {
    const selected = !look && !bare && !ed.yardPreview && ed.buildings.active;
    if (selected) {
      if (ed.mode.id === 'outside') return [...selected.footprint[0]];
      const rooms = selected.rooms.get(shownStorey(ed.plan).id) ?? [];
      return rooms.flatMap(room => room.polygon);
    }
    if (ed.mode?.id === 'outside') return allRooms(ed.plan).flatMap(room => room.polygon);
    const below = storeyNext(ed.plan, shownStorey(ed.plan).id);
    const rooms = below ? [...ed.plan.rooms, ...storeyRooms(ed.plan, below.id)] : ed.plan.rooms;
    return rooms.flatMap(room => room.polygon);
  }
  const topInset = (): number => (innerWidth <= 760 ? 176 : 60);
  // Whether something covers the plan: it reaches past the canvas or under the top or bottom bar, or one of the panels over
  // it (the left panel, the floors' stack, the step card, the steady panel, the small 3D window) lies over it. A plan in the
  // small window is always fitted again with it.
  function planCovered(): boolean {
    if (!big(ed.role('plan'))) return true;
    const points = planPoints();
    if (!points.length) return false;
    const canvas = ed.v.cv.getBoundingClientRect();
    const onScreen = points.map(point => ed.v.S(point));
    // the outer walls lie outside the room outlines (as in ed.fit)
    const walls = 0.35 * ed.v.sc;
    const box = {
      left: canvas.left + Math.min(...onScreen.map(point => point[0])) - walls,
      right: canvas.left + Math.max(...onScreen.map(point => point[0])) + walls,
      top: canvas.top + Math.min(...onScreen.map(point => point[1])) - walls,
      bottom: canvas.top + Math.max(...onScreen.map(point => point[1])) + walls,
    };
    const narrow = innerWidth <= 760;
    if (box.left < canvas.left || box.right > canvas.right) return true;
    if (box.top < canvas.top + topInset() || box.bottom > canvas.bottom - (narrow ? 110 : 64)) return true;
    const over: Array<HTMLElement | null> = [$('banner'), document.getElementById('storeys')];
    if (!narrow && floatingOpen()) over.push(side);
    if (ed.mode.ctxSteady?.()) over.push($('ctx'));
    if (pipMode() === 'win') over.push(document.querySelector<HTMLElement>('.pane.pip'));
    return over.some(element => {
      if (!element || element.hidden || !element.offsetWidth) return false;
      const rect = element.getBoundingClientRect();
      return rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
    });
  }
  // A panel came, went or changed its size: a plan still at its automatic fit is fitted again only when the panel now covers
  // it. The view moves only when the user moves it (the walks of 12.12: the plan jumped at each catalog, step card or step
  // change, and a drop aimed at one room landed in the next).
  function refitIfCovered(): void {
    if (ed.v.fitted && planCovered()) ed.fit();
  }
  // The whole plan (or only points — “zoom to the room”) — into the part of the screen not covered by panels.
  // o.card — fit taking the step hint into account: there is no room for it beside the area — leave room at the bottom; o.pad — margins
  ed.fit = (points, o = {}) => {
    const only = Array.isArray(points) && points.length;
    // A floor of a home of several (D-145) fits together with the floor it is drawn over (dashed under it, draw.ts): the two
    // are seen whole, and two floors over each other are framed alike, so the view stays put when the other one is shown.
    const selected = !look && !bare && !ed.yardPreview && ed.buildings.active;
    const pts = only ? [...points] : planPoints();
    // what stands in the garden is a part of the whole plan too
    if (!only && !selected)
      pts.push(...ed.plan.furniture.filter(f => isBesideHome(ed.plan, f)).flatMap(f => footRects(f).flat()));
    // a margin for the outer walls (they are outside the room outlines)
    if (pts.length) {
      const xs = pts.map(p => p[0]);
      const ys = pts.map(p => p[1]);
      const e = 0.35;
      pts.push([Math.min(...xs) - e, Math.min(...ys) - e], [Math.max(...xs) + e, Math.max(...ys) + e]);
    }
    if (!pts.length && ed.underlay.ready) {
      const {width: w, height: h} = ed.underlay.img!; // a ready photo has its image
      pts.push(
        ...(
          [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
          ] satisfies Point[]
        ).map(ed.underlay.toWorld),
      );
    }
    const r = ed.role('plan');
    if (!big(r)) {
      ed.v.fit(pts, 12);
      ed.v.fitted = true;
      ed.draw();
      return;
    }
    // Fit into what is not covered by the left panel and the 3D window (the window is avoided on the right or at the bottom — wherever the plan comes out larger).
    let ins: {l: number; r?: number; t?: number; b?: number} = {
      l: innerWidth > 760 && r === 'main' && floatingOpen() ? side.offsetWidth + 24 : 0,
    };
    // at the top — the title and the modes, at the bottom — the bottom bar
    ins.t = topInset();
    ins.b = innerWidth <= 760 ? 110 : 64;
    // The model's settings fill the width below the plan on a phone.
    if (innerWidth <= 640 && ed.mode.id === 'devices' && ed.sel.furn && !$('ctx').hidden) {
      const covered = ed.v.cv.getBoundingClientRect().bottom - $('ctx').getBoundingClientRect().top;
      ins.b = Math.max(ins.b, covered + 8);
    }
    // the guided path's card docked on the left (D-111): the plan goes beside it or below it, and beside or above the 3D
    // window — whichever leaves it larger
    let options = [ins];
    const card = r === 'main' ? dockedCardBox() : null;
    if (card) {
      const canvas = ed.v.cv.getBoundingClientRect();
      const area = work.getBoundingClientRect();
      // beside it on the plan's side: right of a card on the left, left of one the user moved to the right
      const besideCard = cardOnLeft(card)
        ? {...ins, l: Math.max(ins.l, card.left + card.width + 12 - (canvas.left - area.left))}
        : {...ins, r: Math.max(ins.r ?? 0, canvas.right - area.left - card.left + 12)};
      const belowCard = {...ins, t: Math.max(ins.t, card.top + card.height + 12 - (canvas.top - area.top))};
      options = [besideCard, belowCard];
    }
    // The building panel only occupies the top corner. On a tablet the plan can be much
    // larger below it than in the narrow strip between the two panels.
    const stack = document.getElementById('storeys');
    if (r === 'main' && stack && !stack.hidden) {
      const reserve = stack.offsetWidth + 24;
      if (!ed.buildings.multiple) {
        options = options.map(option => ({...option, r: Math.max(option.r ?? 0, reserve)}));
      } else if (innerWidth > 760) {
        const below = stack.getBoundingClientRect().bottom - ed.v.cv.getBoundingClientRect().top + 12;
        options = options.flatMap(option => [
          {...option, r: Math.max(option.r ?? 0, reserve)},
          {...option, t: Math.max(option.t ?? 0, below)},
        ]);
      }
    }
    // the steady panel (the “Lights” step) has its own place in a top corner: the plan goes beside it
    const ctxBox = $('ctx');
    if (r === 'main' && ed.mode.ctxSteady?.() && !ctxBox.hidden) {
      const reserve = ctxBox.offsetWidth + 24;
      // beside the panel, or below it: a wide panel (a room's list of lights with the shapes) beside the docked card left the
      // plan a strip a third of the screen wide, though the space under the panel was empty
      const canvasTop = ed.v.cv.getBoundingClientRect().top;
      const below = ctxBox.getBoundingClientRect().bottom - canvasTop + 12;
      options = options.flatMap(option => [
        steadyPanelSide() === 'left'
          ? {...option, l: Math.max(option.l, reserve)}
          : {...option, r: Math.max(option.r ?? 0, reserve)},
        {...option, t: Math.max(option.t ?? 0, below)},
      ]);
    }
    if (r === 'main' && pipMode() === 'win')
      options = options.flatMap(option => [
        {...option, r: Math.max(option.r ?? 0, pw + 24)},
        {...option, b: Math.max(option.b ?? 0, ph + 24)},
      ]);
    let bestScale = -Infinity;
    for (const option of options) {
      const scale = ed.v.fit(pts, 24, option);
      if (scale > bestScale) {
        bestScale = scale;
        ins = option;
      }
    }
    const pad = o.pad ?? (only ? 60 : selected && innerWidth > 760 ? 52 : 24);
    ed.v.fit(pts, pad, ins);
    // the hint landed beside it — good; at the bottom and covering the area — fit above it
    // the card's place — where it was put (style.top), not where it is now: it may still be moving
    if ((o.card || innerWidth <= 760) && !$('banner').hidden) {
      coach.place();
      const bn = $('banner');
      const wt = work.getBoundingClientRect().top;
      const btop = wt + parseFloat(bn.style.top || '0');
      const cr = ed.v.cv.getBoundingClientRect();
      const low = Math.max(...pts.map(p => ed.v.S(p)[1])) + cr.top;
      if (bn.dataset.side === 'bottom' && low > btop - 8) {
        ins = {...ins, b: Math.max(ins.b!, cr.bottom - btop + 12)}; // set above
        ed.v.fit(pts, pad, ins);
        coach.place();
      }
    }
    ed.v.fitted = !only;
    if (!only) ed.v.fitSc = ed.v.sc;
    ed.draw();
  };
  layout();
  floatsReady = true;

  // ---------- mouse ----------
  // Pan the plan: “hand” (H), Space + mouse, the middle or right button, an empty spot; trackpad — two fingers.
  // Zoom: the mouse wheel or a pinch; on a touch screen two fingers (plan-pinch.ts). The whole plan — Home or Shift+1.
  // As in Figma and Photoshop.
  const cv = ed.v.cv;
  cv.tabIndex = -1;
  // panning: where it started and the view then; a press: its pointer, a modal tool's drag, the plan before a drag; the pointer
  let pan: {
    X: number;
    Y: number;
    ox: number;
    oy: number;
    fitted: boolean | undefined;
    building?: string;
  } | null = null;
  let space = false;
  let press: {id: number; modal?: boolean; before?: Plan | null} | null = null;
  let lastPointer: Omit<PlanPointer, 'buttons'> | null = null;
  // the fingers on the plan: two zoom and move it
  const pinch = planPinch();
  ed.hand = false;
  const P = (e: {offsetX: number; offsetY: number}): Point => ed.v.W([e.offsetX, e.offsetY]);
  const gesture = createDragGesture((cursor: string | null) => {
    document.documentElement.classList.toggle('plan-drag', !!cursor);
    if (cursor) {
      root.setProperty('--drag-cursor', cursor);
      cv.style.cursor = cursor;
    } else root.removeProperty('--drag-cursor');
  });
  const handCursor = (): void => {
    if (!ed.drag) cv.style.cursor = pan ? 'grabbing' : ed.hand || space ? 'grab' : '';
  };
  const neighbourAt = (point: Point): string | undefined =>
    editingBuilding() ? ed.buildings.neighbourAt(point)?.key : undefined;
  const hoverPlan = (event: PlanPointer, point: Point): void => {
    if (neighbourAt(point)) cv.style.cursor = 'pointer';
    else ed.mode.move?.(event, point);
  };
  const refreshCursor = (): void => {
    if (ed.hand || space || pan) {
      handCursor();
      return;
    }
    cv.style.cursor = '';
    if (lastPointer) {
      const e = {...lastPointer, buttons: 0};
      if (ed.capture) ed.capture.move?.(P(e), e);
      else hoverPlan(e, P(e));
    }
  };
  ed.refreshCursor = refreshCursor;
  const release = (): void => {
    const id = press?.id;
    press = null;
    gesture.end();
    if (id != null && cv.hasPointerCapture(id)) cv.releasePointerCapture(id);
  };
  ed.cancelDrag = () => {
    if (!press) return ed.mode.cancelCarried?.() ?? false;
    const before = press.before;
    const changed = ed.drag?.moved;
    ed.mode.cancelDrag?.();
    if (changed && before) ed.plan = before;
    if (pan) {
      ed.v.ox = pan.ox;
      ed.v.oy = pan.oy;
      ed.v.fitted = pan.fitted;
      pan = null;
    }
    ed.drag = null;
    ed.guides = [];
    release();
    if (changed) ed.update();
    ed.mode.refresh?.();
    ed.draw();
    refreshCursor();
    return true;
  };
  // Exactly one tool (a state machine): select | rect | poly (only “Plan”) | hand | rotate.
  // Turning on another one turns off the previous one; a repeated click on the active one, V or Esc — back to select.
  // Plan rotation is modal (ed.capture), when it ends by itself — ed.toolDone. Space — a temporary hand, does not change the tool.
  const ROOM_TOOLS: EditorTool[] = ['rect', 'poly', 'split'];
  ed.tool = 'select';
  const syncTools = (): void =>
    document
      .querySelectorAll<HTMLElement>('#dock [data-tool]')
      .forEach(b => b.classList.toggle('on', b.dataset.tool === ed.tool));
  ed.syncTools = syncTools;
  // setTool — just turn on; toggleTool — for the bar buttons and H: pressing the active one again returns to select
  ed.toggleTool = t => ed.setTool(t === ed.tool && t !== 'select' ? 'select' : t);
  ed.setTool = t => {
    ed.cancelDrag?.();
    if (ROOM_TOOLS.includes(t) && ed.mode.id !== 'rooms') t = 'select';
    // the "Link rooms" step alone (the AI build's rooms check) edits no wall: selecting and moving the plan only, so neither
    // a key (S: a wall that splits a room) nor a button draws, splits or turns anything there (the owner, 2026-12-01)
    if (ed.mode.id === 'rooms' && ed.modes.rooms.linkingOnly() && t !== 'select' && t !== 'hand')
      t = 'select';
    // nothing to split yet — the apartment outline first
    if (t === 'split' && !ed.plan.rooms.length) {
      t = 'rect';
      if (!ed.stepNow()) ed.step(drawRect(ed.plan));
    }
    // everything modal (rotation, scale by a wall, photo editing) is finished; rotation — with saving
    if (ed.capture) (ed.capture.done || ed.capture.cancel)?.call(ed.capture);
    ed.tool = t;
    ed.hand = t === 'hand';
    handCursor();
    // a tool of ROOM_TOOLS is the rooms mode's own
    if (ed.mode.id === 'rooms') ed.modes.rooms.setTool(ROOM_TOOLS.includes(t) ? (t as RoomTool) : 'select');
    if (ROOM_TOOLS.includes(t)) ed.setMain('plan');
    syncTools();
    if (t === 'rotate') ed.flows.rotatePlan(); // boot.ts adds flows before a tool can be chosen
    refreshCursor();
  };
  // the “Select” button for the bottom bar — the same tool in all modes
  ed.selectButton = () => {
    const b = el(
      `<button class="ib ${ed.tool === 'select' ? 'on' : ''}" data-tool="select" title="${t('Select (V)')}">${icon('pointer')}</button>`,
    );
    b.onclick = () => ed.setTool('select');
    return b;
  };
  ed.toolDone = t => {
    if (ed.tool === t) {
      ed.tool = 'select';
      ed.hand = false;
      syncTools();
    }
  };
  // A second finger on the plan: the first finger's press is dropped as if it had not been, the drag it began undone;
  // a pan it began stays where it took the plan.
  const dropPress = (): void => {
    if (!press) return;
    if (pan) {
      pan = null;
      release();
      handCursor();
      return;
    }
    ed.capture?.drop?.();
    ed.cancelDrag();
  };
  // a finger came down; true: the pinch has it, not the editor
  const fingerDown = (e: PointerEvent): boolean => {
    const beginsPinch = pinch.down(e.pointerId, e.offsetX, e.offsetY, e.isPrimary);
    if (beginsPinch) dropPress();
    if (!pinch.owns(e.pointerId)) return false;
    // the plan keeps every finger of the pinch, the first one's too (the dropped press let it go)
    for (const pointerId of pinch.fingers()) {
      if (!cv.hasPointerCapture(pointerId)) cv.setPointerCapture(pointerId);
    }
    return true;
  };
  const zoomByFingers = (step: PinchStep): void => {
    ed.v.ox += step.dx;
    ed.v.oy += step.dy;
    ed.v.zoomAt(step.x, step.y, step.k);
    ed.v.fitted = false;
    ed.draw();
  };
  // a finger came up or the browser took it; true: it was the pinch's
  const fingerUp = (e: PointerEvent): boolean => {
    const pinchFinger = pinch.owns(e.pointerId);
    pinch.up(e.pointerId);
    if (pinchFinger && cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
    return pinchFinger;
  };
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && fingerDown(e)) return;
    if (press || e.isPrimary === false || ![0, 1, 2].includes(e.button)) return;
    cv.focus({preventScroll: true});
    cv.setPointerCapture(e.pointerId);
    ed.guides = [];
    press = {id: e.pointerId};
    lastPointer = {offsetX: e.offsetX, offsetY: e.offsetY, shiftKey: e.shiftKey};
    const p = P(e);
    const grab = ed.hand || space || e.button === 1 || e.button === 2;
    if (!grab && ed.capture && e.button === 0) {
      ed.capture.down(p, e);
      if (press && ed.capture?.dragCursor) {
        press.modal = true;
        gesture.begin(e, ed.capture.dragCursor());
      }
      return;
    }
    // A tap on a dimmed building changes the selection on release. A drag still pans, and
    // a second finger can still start a pinch. Never send the press to the editing tool.
    const building = grab ? undefined : neighbourAt(p);
    const before = grab || building ? null : structuredClone(ed.plan);
    if (grab || building || !ed.mode.down?.(e, p)) {
      pan = {X: e.offsetX, Y: e.offsetY, ox: ed.v.ox, oy: ed.v.oy, fitted: ed.v.fitted, building};
      if (!grab && !building) ed.mode.deselect?.();
      gesture.begin(e, 'grabbing');
      handCursor();
      ed.draw();
    } else if (ed.drag && press) {
      press.before = before;
      gesture.begin(e, ed.mode.dragCursor?.() || null);
    }
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') {
      const step = pinch.move(e.pointerId, e.offsetX, e.offsetY);
      if (step) zoomByFingers(step);
      if (pinch.owns(e.pointerId)) return;
    }
    if (press && e.pointerId !== press.id) return;
    lastPointer = {offsetX: e.offsetX, offsetY: e.offsetY, shiftKey: e.shiftKey};
    const p = P(e);
    if (pan) {
      if (!gesture.move(e)) return;
      pan.building = undefined;
      ed.v.ox = pan.ox + e.offsetX - pan.X;
      ed.v.oy = pan.oy + e.offsetY - pan.Y;
      ed.v.fitted = false;
      ed.draw();
      return;
    }
    if (ed.drag) {
      if (gesture.move(e)) ed.mode.move?.(e, p);
      return;
    }
    if (ed.hand || space) {
      handCursor();
      return;
    }
    if (ed.capture) {
      if (!press?.modal || gesture.move(e)) ed.capture.move?.(p, e);
      return;
    }
    hoverPlan(e, p);
  });
  cv.addEventListener('pointerup', e => {
    if (e.pointerType === 'touch' && fingerUp(e)) return;
    if (!press || e.pointerId !== press.id) return;
    // Release the capture before commit: it may switch the wizard tool.
    release();
    if (pan) {
      // the right button pans the plan; let go where it was pressed, it is a right-click: the mode's menu of what is there
      const click = Math.hypot(e.offsetX - pan.X, e.offsetY - pan.Y) < CLICK_PX;
      const building = pan.building;
      pan = null;
      if (click && building && e.button === 0) ed.setBuilding(building);
      else if (click && e.button === 2 && !neighbourAt(P(e))) ed.mode.menuAt?.(e, P(e));
    } else if (ed.capture?.up) ed.capture.up(P(e), e);
    else ed.mode.up?.(e, P(e));
    ed.guides = [];
    refreshCursor();
  });
  cv.addEventListener('pointercancel', e => {
    if (e.pointerType === 'touch' && fingerUp(e)) return;
    if (e.pointerId === press?.id) {
      ed.capture?.cancel?.();
      ed.cancelDrag();
    }
  });
  cv.addEventListener('lostpointercapture', e => {
    if (e.pointerId === press?.id) {
      ed.capture?.cancel?.();
      ed.cancelDrag();
    }
  });
  cv.addEventListener('pointerleave', () => {
    if (!press) lastPointer = null;
    if (ed.hover || ed.furnHover || ed.furnAlso) {
      ed.hover = null;
      ed.furnHover = null;
      ed.furnAlso = null;
      ed.draw();
    }
  });
  cv.addEventListener('dblclick', e => {
    if (!neighbourAt(P(e))) ed.mode.dblclick?.(e, P(e));
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  let lastPinch = 0;
  // The room panel, the banner and the hints lie over the plan: the wheel and gestures over them keep moving the plan instead of being cut off
  const panel = $('ctx');
  const overPlan = [cv, panel, $('banner'), $('ask')];
  const onPlan = <PlanEvent extends Event>(type: string, fn: (e: PlanEvent) => void): void =>
    overPlan.forEach(x => x.addEventListener(type, fn as EventListener, {passive: false}));
  const at = (e: {clientX: number; clientY: number}): CanvasPoint => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  onPlan<WheelEvent>('wheel', e => {
    if (e.defaultPrevented) return;
    // Let the kitchen panel scroll natively, even at its limits so the plan doesn't jump.
    // Ctrl+wheel is a pinch and still belongs to the plan.
    if (
      e.currentTarget === panel &&
      !e.ctrlKey &&
      panel.querySelector('.props.kitchen') &&
      panel.scrollHeight > panel.clientHeight
    )
      return;
    e.preventDefault();
    if (ed.drag || pan) return;
    const [x, y] = at(e);
    // in rotate mode two fingers left and right rotate (Chrome and Firefox do not pass the trackpad rotation gesture to sites)
    if (!e.ctrlKey && !isMouseWheel(e) && ed.capture?.spin) {
      ed.capture.spin(-(e.deltaX + e.deltaY * 0.35) * 0.004);
      return;
    }
    ed.v.fitted = false;
    if (e.ctrlKey) {
      lastPinch = performance.now();
      ed.v.zoomAt(x, y, Math.exp(-e.deltaY * 0.01));
    } // pinch
    else if (isMouseWheel(e))
      ed.v.zoomAt(x, y, Math.exp(-e.deltaY * 0.0015)); // wheel
    else {
      ed.v.ox -= e.deltaX;
      ed.v.oy -= e.deltaY;
    } // two fingers
    ed.draw();
  });
  // Safari: a real trackpad gesture — a two-finger rotation (like a map) and a pinch. Rotation — only in rotate mode,
  // so that a regular pinch does not rotate the plan. Zoom — here, only if the browser did not send the pinch as a wheel with Ctrl.
  let g0: {rot: number; scale: number; x: number; y: number} | null = null;
  onPlan<GestureEvent>('gesturestart', e => {
    e.preventDefault();
    g0 = {rot: e.rotation || 0, scale: e.scale || 1, x: e.clientX, y: e.clientY};
  });
  onPlan<GestureEvent>('gesturechange', e => {
    e.preventDefault();
    if (!g0) return;
    const r = cv.getBoundingClientRect();
    if (ed.capture?.spin) {
      const d = ((e.rotation - g0.rot) * Math.PI) / 180;
      g0.rot = e.rotation;
      ed.capture.spin(-d);
    }
    // fingers on the plan zoom it by their pointers (plan-pinch.ts): an iPad sends their pinch as a gesture too
    const byFingers = pinch.fingers().length > 0;
    if (performance.now() - lastPinch > 150 && !byFingers) {
      ed.v.zoomAt((g0.x || e.clientX) - r.left, (g0.y || e.clientY) - r.top, e.scale / g0.scale);
      ed.v.fitted = false;
      ed.draw();
    }
    g0.scale = e.scale;
  });
  onPlan<GestureEvent>('gestureend', e => {
    e.preventDefault();
    g0 = null;
    ed.capture?.spinEnd?.();
  });

  // The pointer is over the plan (Space pans it then, whatever has the focus: the keydown below).
  let pointerOnPlan = false;
  ed.v.cv.addEventListener('pointerenter', () => {
    pointerOnPlan = true;
  });
  ed.v.cv.addEventListener('pointerleave', () => {
    pointerOnPlan = false;
  });
  // A pressed button (or list row) gives the focus up, so Space and the editor's keys go on working for the mouse user.
  addEventListener('pointerup', e => {
    const b = (e.target as Element).closest?.<HTMLElement>('button,.row'); // a pointer is released over an element (or the document)
    if (b) setTimeout(() => b.blur());
  });
  // ---------- keyboard ----------
  // The keyboard alone (D-096, keyboard.ts): which input came last decides whether the focus is moved for the user; tooltips
  // show on keyboard focus; the rows of the left panel's lists are one Tab stop each, walked with the arrows, pressed with
  // Enter or Space (the lists are re-rendered by every mode, so they are set up whenever the panel changes).
  watchInputKind();
  tipsOnFocus();
  tipsOnHelp();
  const sideBody = $('side-body');
  const rowsByKeyboard = (): void => {
    const lists = new Set<HTMLElement>();
    for (const row of sideBody.querySelectorAll<HTMLElement>('.row'))
      if (row.parentElement) lists.add(row.parentElement);
    for (const list of lists) rovingFocus(list, '.row');
    // each group of the furniture catalog is a grid of its own (only the first one had the arrows)
    for (const catalog of sideBody.querySelectorAll<HTMLElement>('.catalog'))
      rovingFocus(catalog, '.item', {grid: true});
  };
  // a row or a tool pressed with the keyboard re-renders its panel: the focus comes back to the same place
  keepFocusThroughRenders(sideBody, rowsByKeyboard);
  keepFocusThroughRenders($('tools'));
  // The selection panel stands by its object but comes early in the page: Tab from the step card's last control or from the
  // selected row of a list goes into it, and Shift+Tab from its first control goes back there.
  let ctxCameFrom: HTMLElement | null = null;
  addEventListener(
    'keydown',
    e => {
      const ctxPanel = $('ctx');
      if (e.key !== 'Tab' || e.metaKey || e.ctrlKey || e.altKey || ctxPanel.hidden) return;
      const target = e.target as HTMLElement;
      if (e.shiftKey) {
        if (!ctxCameFrom?.isConnected || target !== firstFocusable(ctxPanel)) return;
        e.preventDefault();
        ctxCameFrom.focus();
        return;
      }
      const fromCard = target === lastFocusable($('banner'));
      const fromRow = !!target.matches?.('#side-body .row.sel');
      const first = firstFocusable(ctxPanel);
      if ((!fromCard && !fromRow) || !first) return;
      e.preventDefault();
      ctxCameFrom = target;
      first.focus();
    },
    true,
  );
  // “Keyboard shortcuts” is a dialog: the page under it sleeps, Escape closes it, the focus goes back to what opened it.
  const keysBox = $('keys');
  let keysHeld: HeldFocus | null = null;
  const hideKeys = (): void => {
    keysBox.hidden = true;
    keysHeld?.release();
    keysHeld = null;
  };
  ed.showKeys = () => {
    if (!keysBox.hidden) return;
    ed.syncSettings();
    keysBox.hidden = false;
    keysHeld = holdFocus(keysBox, {onEscape: hideKeys});
  };
  keysBox.onclick = e => {
    if (e.target === keysBox || (e.target as Element).closest('[data-close]')) hideKeys();
  };
  addEventListener('keyup', e => {
    if (e.code === 'Space') {
      space = false;
      if (!ed.drag) refreshCursor();
    }
  });
  addEventListener('blur', () => {
    space = false;
    if (press) ed.capture?.cancel?.();
    ed.cancelDrag();
    handCursor();
  });
  addEventListener('keydown', e => {
    // Rebuilding the plot panel can leave focus on the page. The plan underneath stays inactive.
    if (ed.yardPreview) return;
    // A field takes the typing and a popup its own keys; a focused button keeps Enter, Space, Tab and the arrows (keyboard.ts).
    const target = e.target as Element; // an element or the document
    if (arrowOf(e.key)) {
      nudgeByKey(e, target);
      return;
    }
    // Space with the pointer over the plan pans it, also when a button kept the focus (the step card gives it to its own
    // buttons as it is drawn again): the walks of 12.12, Space did nothing there and the drag moved a whole room instead.
    // The button gives the focus up before Space's key-up would press it.
    const spaceOverPlan = e.code === 'Space' && pointerOnPlan && !!target.closest?.('button,.row');
    if (spaceOverPlan) (target as HTMLElement).blur();
    // Tab turns the split line while the pointer is on the plan, wherever the focus was left (the walks of 12.12: after Escape
    // or a cut the focus sat on a button, and Tab walked the toolbar instead, so it took one to three presses)
    const turnCut =
      e.key === 'Tab' &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      pointerOnPlan &&
      !look &&
      !lookUI.isPressing() &&
      ed.tool === 'split' &&
      !!ed.mode.flipCut &&
      keyTargetOf(target) !== 'field' &&
      keyTargetOf(target) !== 'popup';
    if (turnCut) {
      e.preventDefault();
      if (target !== cv) (target as HTMLElement).blur?.();
      ed.mode.flipCut!();
      return;
    }
    // ⌘Z and ⌘⇧Z also from a button of the step card or a note (it is no dialog): "Switched to {0}" took the focus after
    // one Undo, and the next ⌘Z did nothing
    const action = historyKey(e);
    const undoInBanner = action && !!target.closest?.('#banner');
    if (!spaceOverPlan && !undoInBanner && !editorKeyAllowed(keyTargetOf(target), e.key)) return;
    // Delete removes what is selected: on a list row that is not the selected one it would remove something else
    if ((e.key === 'Delete' || e.key === 'Backspace') && target.closest?.('.row:not(.sel)')) return;
    // there are no edits in “Preview” and under the window of a press: the editor keys do not work
    if (look || lookUI.isPressing()) {
      if (e.key === 'Escape') lookUI.esc();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (action) {
      e.preventDefault();
      ed[action]();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!space) {
        space = true;
        handCursor();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (ed.capture) {
        ed.capture.cancel?.();
        ed.cancelDrag();
        return;
      }
      if (ed.cancelDrag()) return;
      if (ed.mode.closeHint?.()) return;
      if (ed.tool !== 'select' && ed.tool !== 'rotate') {
        ed.setTool('select');
        return;
      }
    }
    if (!mod && e.code === 'KeyH') {
      ed.toggleTool('hand');
      return;
    }
    if (!mod && e.code === 'KeyV') {
      ed.setTool('select');
      return;
    }
    if (!mod && e.code === 'Backslash') {
      ed.toggleSide();
      return;
    }
    if (e.key === '?') {
      ed.showKeys();
      return;
    }
    // Tab on the plan — swap the plan and 3D; in “Split” — rotate the split line. Shift+Tab leaves the plan, and anywhere else
    // Tab moves the focus as usual: the modes never get it.
    if (e.key === 'Tab') {
      if (mod || e.shiftKey || e.target !== cv) return;
      e.preventDefault();
      if (ed.tool === 'split' && ed.mode.flipCut) ed.mode.flipCut();
      else ed.swap();
      return;
    }
    if (e.key === 'Home' || (e.shiftKey && e.code === 'Digit1')) {
      mainPane() === '3d' ? $('view-reset').click() : ed.fit();
      return;
    }
    ed.mode.key?.(e);
  });
  // The arrows nudge what is selected (nudge.ts), from the plan, the 3D or a focused button; a field, a menu, a list or the
  // catalog keeps them. They never move the camera: a press a mode takes does not reach the page either.
  function nudgeByKey(e: KeyboardEvent, target: Element): void {
    if (!nudgeKeyAllowed(keyTargetOf(target), target, e.defaultPrevented)) return;
    if (look || lookUI.isPressing() || ed.drag || ed.capture) return; // no edits in “Preview”; a drag or a tool has the plan
    const step = nudgeStep(e, mainPane() === '3d' ? cameraAxes() : PLAN_AXES);
    if (!step) return;
    nudgePressedAt = e.timeStamp;
    if (ed.mode.nudge?.(step)) e.preventDefault();
    nudgePressedAt = null;
  }
  // In 3D, where the screen's right and up point on the floor: the camera's right, and its view along the floor
  // (the plan's y is the scene's −z).
  function cameraAxes(): ScreenAxes {
    const camera = ed.view.camera;
    camera.updateMatrixWorld();
    // the camera's matrix is column-major: its first column is its right, its third points back from the view
    const matrix = camera.matrixWorld.elements;
    const rightX = matrix[0];
    const rightZ = matrix[2];
    const backX = matrix[8];
    const backZ = matrix[10];
    return {right: [rightX, -rightZ], up: [-backX, backZ]};
  }
  // When the layout or the window size changes, the plan center stays in place.
  new ResizeObserver(() => {
    const first = !ed.v.w;
    const c = first ? null : ed.v.W([ed.v.w / 2, ed.v.h / 2]); // null only the first time, which fits
    ed.v.resize();
    if (!ed.v.w) return;
    if (roleFit) {
      const f = roleFit;
      roleFit = null;
      f();
    } else if (first) ed.fit();
    else {
      ed.v.ox = ed.v.w / 2 - c![0] * ed.v.sc;
      ed.v.oy = ed.v.h / 2 + c![1] * ed.v.sc;
      refitIfCovered();
    }
    ed.draw();
  }).observe(cv);
  document.querySelectorAll<HTMLElement>('.modes [data-mode]').forEach(
    b =>
      (b.onclick = () => {
        ed.setLook(false);
        ed.setMode(b.dataset.mode as ModeId); // the mode buttons carry the modes
      }),
  );
  // “Preview”: entering — 3D to the home view (as on the card); leaving — the mode we were in. An unsaved lights edit
  // in a room — a question first, as when switching modes.
  ed.bare = () => bare;
  ed.setBare = (view, {right = 0, bottom = 0} = {}) => {
    bare = view || null;
    bareRight = right;
    bareBottom = bottom;
    if (bare) document.body.dataset.bare = bare;
    else delete document.body.dataset.bare; // styles.css: body[data-bare] hides the tools
    if (bare) {
      ed.setLook(false);
      ed.cancelDrag?.();
      dropSelection();
      ed.hover = null;
      ed.furnHover = null;
      ed.furnAlso = null;
    }
    layout();
    insets3d();
    ed.draw();
  };
  ed.look = () => look;
  ed.setLook = (v, {outside = false} = {}) => {
    v = !!v;
    if (v === look) return;
    // the showcase is Preview only
    if (SHOWCASE && !v) return;
    if (lookUI.isPressing()) lookUI.dropPress();
    if (v) {
      if (ed.modes.lights.guardLeave?.(() => ed.setLook(true, {outside}))) return;
      if (ed.mode.id === 'outside') ed.mode.reset?.();
      ed.cancelDrag?.();
      if (ed.tool !== 'select') ed.setTool('select');
      dropSelection();
      ed.mode.refresh?.();
    }
    // A home of several floors opens in Preview on the floor shown, and the editor comes back on the floor seen last in
    // Preview (the walks of 12.12: Preview from the basement opened the top floor, leaving it went to another floor); from the
    // whole home side by side, on the floor shown before it.
    const backToExterior = !v && ed.mode.id === 'outside';
    if (!v && wholeHome) {
      wholeHome = false;
      keys.below = '';
      if (
        !backToExterior &&
        wholeFrom &&
        wholeFrom !== shownStorey(ed.plan).id &&
        storeysOf(ed.plan).some(s => s.id === wholeFrom)
      )
        ed.showStorey(wholeFrom);
    }
    ed.island?.set(false);
    // Preview opens inside (ed.setOutsideLook); leaving it gives back the outside view the step had
    if (v) {
      outsideViewBeforeLook = ed.view.outsideViewOn();
      ed.view.setOutsideView(false);
    } else {
      outsideLook = false;
      ed.view.setRoofLid(false);
      ed.view.setOutsideView(outsideViewBeforeLook);
    }
    look = v;
    if (!look && ed.buildings.active) {
      showBuildingFloor();
      frameBuilding = true;
    }
    document.body.dataset.look = v ? 'on' : '';
    syncNight();
    document
      .querySelectorAll<HTMLElement>('.modes [data-mode]')
      .forEach(b => b.classList.toggle('on', !v && b.dataset.mode === ed.mode.id));
    $('look-btn').classList.toggle('on', v);
    // Garden examples open on the same view of the grounds as their card.
    if (v && (ed.island?.enabled || outside)) {
      if (hasStoreys(ed.plan)) ed.setWholeHome?.(true);
      ed.setOutsideLook?.(true);
    }
    if (v) {
      lookUI.open();
      waitForView();
    } else {
      lookUI.close();
      if (backToExterior) {
        // Preview may have ended on a lower floor. Environment fits the roof over the top one.
        ed.mode.enter?.();
        ed.mode.refresh?.();
      }
    }
    // the dashboard may have been made or deleted in HA since: “Add to dashboard” is shown only while there is none
    ed.flows?.syncBoard?.();
    // the button that led here (“See the result”) is gone: a keyboard user's focus goes to “Preview” itself, between the
    // modes (Shift+Tab, the way back) and the preview (Tab)
    const focusLost = !document.activeElement || document.activeElement === document.body;
    if (v && focusLost && keyboardInUse()) $('look-btn').focus({preventScroll: true});
    layout();
    insets3d();
    placeFloats();
    if (v) {
      requestAnimationFrame(() => {
        insets3d();
        placeFloats();
      });
      ed.view.home();
    }
    // A car away from home still has a parking spot while editing.
    ed.update();
    ed.flows?.syncRoute?.();
  };
  $('look-btn').onclick = () => ed.setLook(!look);
  $('hand').onclick = () => ed.toggleTool('hand');
  $('rotate-plan').onclick = () => ed.toggleTool('rotate');
  $('fit').onclick = $('zoom').onclick = () => ed.fit();
  $('help').onclick = ed.showKeys;
  const zoomBy = (k: number): void => {
    ed.v.zoomAt(ed.v.w / 2, ed.v.h / 2, k);
    ed.v.fitted = false;
    ed.draw();
  };
  $('zoom-in').onclick = () => zoomBy(1.25);
  $('zoom-out').onclick = () => zoomBy(1 / 1.25);
  $('undo').onclick = ed.undo;
  $('redo').onclick = ed.redo;
  // Home view (D-035): “Home view” — smoothly to its own view (none — to the previous angle). Rotated by hand — “Save view”:
  // the current view becomes the home view (plan.view), the home opens from it and that is how it will be seen on the card.
  $('view-reset').onclick = $('home-pip').onclick = e => {
    e?.stopPropagation?.();
    insets3d();
    ed.view.home();
  };
  // The view step is the first tile of “Sensors”: saved — the step moves on, wherever it was pressed (the card or 3D).
  const viewAsk = (): boolean => step?.mode === ed.mode && !!ed.modes?.sensors.needView?.();
  ed.saveView = ({quiet} = {}) => {
    const inSens = !!ed.modes.sensors.needView?.();
    const v = ed.view.ownView();
    ed.plan.view = v;
    ed.view.setHome(v);
    ed.commit();
    ed.view.home();
    if (inSens) {
      ed.mode.refresh?.();
      return;
    }
    ed.mode.refresh?.();
    if (!quiet)
      ed.banner(t('Home view saved — your home opens like this, and the card shows it.'), [
        [t('Got it'), () => ed.banner()],
      ]);
  };
  $('save-view').onclick = $('save-view-pip').onclick = e => {
    e.stopPropagation();
    if ((e.currentTarget as HTMLElement).classList.contains('done')) return; // the button the handler is on
    ed.saveView();
  };
  // The step text (the owner, 2026-11-07: “makes no damn sense”): what is in 3D now and what to do.
  ed.viewTip = () => {
    const now = ed.view.moved?.() ? '' : t('The 3D view now shows the default view.') + ' ';
    return {
      short: now + t('Rotate the model with the mouse and click “Save view”.'),
      // the line above says the view was reset: the text under it does not say it again (the walks of 12.12)
      full: t(
        'Rotate the model with the mouse the way you want it on your Home Assistant dashboard, and click “Save view”.',
      ),
    };
  };
  // “Save view” at 3D — only in “Sensors” (at other times it is unclear what it is for — the owner); in the whole mode, not only
  // its wizard step (the owner, 2026-11-19: the readings go on the walls seen from that view, so it belongs to Sensors).
  // Entering Sensors, a small 3D window grows to SENSORS_PIP once, so the view is seen well enough to choose.
  // There it is always visible: there is something to save (no view yet or the model was rotated) — it pulses; saved — “View saved”,
  // inactive until the model is rotated again. In the view step a cursor moves over the 3D window and shows how to rotate (view-demo.ts).
  let viewMoved = false;
  let asked = false;
  const SENSORS_PIP = 440;
  let saveTip = '';
  for (const id of ['save-view', 'save-view-pip']) tip($(id), () => saveTip);
  let sensorsGrew = false;
  const demo = createViewDemo(panes['3d'], ed.view);
  ed.viewReady = () => viewAsk() && (!ed.plan.view || viewMoved);
  ed.syncSave = () => {
    if (!ed.modes) return;
    const ask = viewAsk();
    const scope = !look && ed.mode === ed.modes.sensors;
    if (!scope) sensorsGrew = false;
    else if (!sensorsGrew && ed.role('3d') === 'win') {
      sensorsGrew = true;
      if (pw < SENSORS_PIP) growPip(Math.min(1.8, SENSORS_PIP / pw));
    }
    const live = !ed.plan.view || viewMoved;
    if (ask && !asked && ed.role('3d') === 'off') showPip(); // a step about 3D, and the window is collapsed — show it
    asked = ask;
    for (const id of ['save-view', 'save-view-pip']) {
      const b = $(id);
      b.hidden = !scope;
      b.classList.toggle('pulse', scope && live);
      b.classList.toggle('done', scope && !live);
      b.setAttribute('aria-disabled', String(scope && !live));
      find(b, 'span').textContent = live ? t('Save view') : t('View saved');
      // what it does, on hover at once (the owner: a title took a second, and nobody knew what the button was for)
      saveTip = live
        ? t('Save as the home view — your home opens with it, and the card shows it')
        : t('Rotate the model to save a new view');
      b.removeAttribute('title');
    }
    demo.run(ask && !viewMoved && !ed.reducedMotion() && ed.role('3d') !== 'off');
    syncFinishHint();
    const draft = ed.plan.lights.some(l => l.draft);
    if (ed.remoteStatus) return ed.remoteStatus(draft);
    const saved = document.querySelector<HTMLElement>('.saved');
    const failed = !!ed.newerPlan || !!ed.history.error;
    if (saved) {
      saved.replaceChildren(
        el(icon(failed ? 'alert' : 'check', 14)),
        document.createTextNode(failed ? t('Not saved') : draft ? t('Draft saved') : t('Saved')),
      );
      saved.title = ed.newerPlan
        ? t('Home Twin was updated')
        : failed
          ? t('Could not save the plan in this browser. Download the plan file.')
          : draft
            ? t('Light placement still needs confirmation. The draft is saved in this browser.')
            : ed.keptOnAccount
              ? t('The plan saves automatically in this browser and in your account')
              : t('The plan saves automatically in this browser');
      const plotSave = document.querySelector<HTMLElement>('#yard-editor .yard-save');
      if (plotSave) {
        plotSave.textContent = failed ? t('Not saved') : t('Saved');
        plotSave.title = saved.title;
        plotSave.classList.toggle('failed', failed);
      }
    }
  };
  ed.view.onMoved?.(m => {
    viewMoved = m;
    ed.syncSave();
  });
  // Default wall thicknesses are a plan property (the house is like that), so they change through the history.
  ed.syncSettings = () => {
    const d = wallDefaults(ed.plan);
    // the thickness lists, the ceiling height and the per-wall checkbox
    fillThicknessList($('wall-outer') as HTMLSelectElement, outerThicks(), d.outer);
    fillThicknessList($('wall-inner') as HTMLSelectElement, innerThicks(), d.inner);
    fillCeilingList($('wall-height') as HTMLSelectElement, ceilingOf(ed.plan));
    // a home of several floors: each floor has its own ceiling height (D-145)
    $('wall-height').title = hasStoreys(ed.plan)
      ? t('For this floor: ceiling lights, curtains and tall cabinets follow it')
      : t('For the whole home: ceiling lights, curtains and tall cabinets follow it');
    ($('wall-each') as HTMLInputElement).checked = !!ui.wallEach;
    // the label says the grid's step (gridStep)
    $('grid-label').textContent = units() === 'ft' ? t('Snap to 1 in grid') : t('Snap to 5 cm grid');
    // the shortcut list says what the arrows do now
    $('key-nudge').textContent = t('move the selected thing {0} (Shift: {1})', ...nudgeWords());
  };
  // Per-wall thickness is off: two shared thicknesses are enough 99% of the time. When on, it shows the thickness in the wall menu and a handle.
  // This is a user setting (not a plan one): thicknesses from the plan (for example, from an AI draft) are always visible in 3D.
  ed.prefs = {
    get wallEach() {
      return !!ui.wallEach;
    },
  };
  // Tutorial hints: how many times shown (stored in this browser). done — do not show again.
  const setHint = (k: string, n: number): void => {
    ui.hints = {...ui.hints, [k]: n};
    saveUI();
  };
  ed.hints = {
    count: k => +(ui.hints?.[k] || 0),
    bump: k => setHint(k, ed.hints.count(k) + 1),
    done: (k, n = 99) => {
      if (ed.hints.count(k) < n) setHint(k, n);
    },
  };
  // The wizard step is per project and survives a page reload: ui.wiz[plan id] = {open, names}; the last 10 are stored.
  // Exit the wizard at any step: then on your own, in the modes at the top. Sizing by area, if still approximate, — by the rooms.
  // “Undo” — back to the same step.
  ed.exitWizard = () => {
    const k = path.cur();
    if (ed.modes.lights.guardLeave?.(() => ed.exitWizard())) return;
    ed.capture = null;
    ed.modes.rooms.wizardAt(null);
    ed.wizard.set(ed.plan.id, null);
    ed.step(null);
    if (ed.mode === ed.modes.rooms) ed.setTool('select');
    ed.v.cv.style.cursor = '';
    for (const m of Object.values(ed.modes)) if (m !== ed.modes.rooms) m.reset?.();
    if (ed.plan.scaleBy === 'rect') ed.fitArea?.('rooms', {commit: false});
    ed.commit();
    ed.draw();
    ed.banner(t('Setup closed — carry on in the modes at the top.'), [
      ...((k
        ? [
            [
              t('Undo'),
              () => {
                ed.banner();
                k === 'fin' ? path.finale() : path.go(k);
              },
            ],
          ]
        : []) satisfies BannerItem[]),
      [t('Got it'), () => ed.banner(), true],
    ]);
  };
  // a plan without an id (one not migrated yet) has no steps kept: they would land under "undefined", shared by every such plan
  // Each floor of a home of several has its own place in the setup (D-145): the plan's id stands for the floor shown.
  const wizardKey = (id: string | undefined): string | undefined => {
    if (id === undefined || id !== ed.plan?.id) return id;
    const storey = shownStorey(ed.plan).id;
    return storey === 'main' ? id : `${id}:${storey}`;
  };
  ed.wizard = {
    get: given => {
      const id = wizardKey(given);
      return id === undefined ? null : ui.wiz?.[id] || null;
    },
    set: (given, v) => {
      const id = wizardKey(given);
      if (id === undefined) return;
      const w = {...(ui.wiz || {})};
      delete w[id];
      if (v) w[id] = v;
      const ks = Object.keys(w);
      for (const k of ks.slice(0, Math.max(0, ks.length - 10))) delete w[k];
      ui.wiz = w;
      saveUI();
    },
  };
  $('wall-each').onchange = e => {
    ui.wallEach = (e.target as HTMLInputElement).checked; // the checkbox the handler is on
    saveUI();
    ed.mode.refresh?.();
    ed.draw();
  };
  for (const [id, k] of [
    ['wall-outer', 'outer'],
    ['wall-inner', 'inner'],
  ])
    $(id).onchange = e => {
      ed.plan.wall = {...ed.plan.wall, [k]: +(e.target as HTMLSelectElement).value}; // the list the handler is on
      ed.commit();
    };
  // The level has a shared ceiling except where a building sets its own.
  $('wall-height').onchange = e => {
    setFloorCeiling(ed.plan, +(e.target as HTMLSelectElement).value); // the list the handler is on
    ed.commit();
  };
  // Day / night (D-068): auto — by the sun (it opens as it is outside, turns night after sunset and day after sunrise), or always day,
  // always night (core/daynight.ts). The button steps auto → day → night; the label says the mode, the icon what is shown now.
  // The mode is Preview's (and the showcase's): in the editor the 3D is by day while the home is drawn and furnished, and at night
  // from the lights on (the lights, devices and sensors), so the lamps are seen; the editor's own buttons stay hidden.
  // The sun: ha.sunDown (sun.sun in HA, the weather profile in the demo), checked on HA changes and once a minute (the demo has no sun events)
  let night: boolean | null = null;
  // the showcase opens at night (the evening, D-116), and a viewer's choice there is not kept for the editor
  let dayMode: DayNightMode = SHOWCASE ? 'night' : readMode();
  const dnButtons = (): void => {
    const label = dayMode === 'auto' ? t('Auto') : night ? t('Night') : t('Day');
    const title = t('Day / night') + ': ' + label;
    $('daynight').innerHTML = icon(night ? 'moon' : 'sun') + `<span>${label}</span>`;
    $('daynight-pip').innerHTML = icon(night ? 'moon' : 'sun', 15);
    for (const id of ['daynight', 'daynight-pip']) {
      const b = $(id);
      b.classList.toggle('on', !!night); // null (before the first check) is false, as the DOM reads it
      b.classList.toggle('auto', dayMode === 'auto');
      b.title = tipWanted() ? '' : title;
      b.setAttribute('aria-label', title);
    }
  };
  const NIGHT_MODES: ReadonlySet<ModeId> = new Set(['lights', 'devices', 'sensors']);
  let previousLight: SkyLight | undefined;
  const showNight = (force = false): void => {
    // The island's light also reaches a floor or a room opened from its overview.
    const previewNight = ed.yardPreview?.night;
    const sky = (look || ed.mode.id === 'outside') && ed.island?.enabled ? ed.island.syncTime() : undefined;
    const n =
      previewNight ?? sky?.night ?? (look ? isNight(dayMode, ha.sunDown?.()) : NIGHT_MODES.has(ed.mode.id));
    const changed = n !== night || force;
    if (!changed && previousLight === sky?.light) return;
    night = n;
    previousLight = sky?.light;
    ed.view.setNight(n, previousLight);
    if (!changed) {
      // At twilight the sky and the panel change every minute, even with the same sun icon.
      if (look) lookUI.refreshSky();
      return;
    }
    dnButtons();
    if (look) lookUI.refresh();
  };
  syncNight = () => showNight();
  ed.night = () => night;
  ed.dayMode = () => dayMode;
  ed.toggleNight = () => {
    if (look && ed.island?.enabled) ed.island.stepTime();
    else {
      dayMode = nextMode(dayMode);
      if (!SHOWCASE) saveMode(dayMode);
    }
    showNight(true);
  };
  // The light a home is shown in (D-116): a small home by day with every lamp off, a larger one in the evening — night (not kept)
  // and only the lamps of a couple of rooms on. In the demo a lamp's state is the plan's (ha.ts), so the home panel and the 3D see
  // the same.
  ed.showcaseLight = () => {
    const evening = eveningRooms(ed.plan.rooms, ed.plan.lights);
    // No room with a lamp to light: an evening would be a dark home, so it is shown by day.
    const byDay = shownByDay(homeFacts(ed.plan.rooms).area) || evening.size === 0;
    const lit = byDay ? new Set<string>() : evening;
    for (const lamp of ed.plan.lights) {
      const on = !!lamp.room && lit.has(lamp.room);
      lamp.on = on;
      ed.view.setLightOn(lamp.id, on);
    }
    dayMode = byDay ? 'day' : 'night';
    showNight(true);
    if (look) lookUI.refresh();
  };
  // A linked window (link.ts, D-118) switched a lamp or stepped day / night: this one shows the same.
  ed.setLampOn = (id, on) => {
    const lamp = ed.plan.lights.find(light => light.id === id);
    if (!lamp || (lamp.on !== false) === on) return;
    lamp.on = on;
    ed.view.setLightOn(id, on);
    if (look) lookUI.refresh();
  };
  ed.setDayMode = mode => {
    if (mode === dayMode) return;
    dayMode = mode;
    showNight(true);
  };
  $('daynight').onclick = $('daynight-pip').onclick = e => {
    e.stopPropagation();
    ed.toggleNight();
  };
  // The 3D picture (D-143; core/picture.ts, picture-panel.ts): Auto or a level, kept in this browser. A change of materials
  // draws the home again: its floors and furniture are built anew in the other materials.
  const pictureControl = controlPicture(
    ed.view,
    picture,
    () => {
      keys.walls = '';
      ed.update();
    },
    step => noteAutoStep(ed, pictureControl, step),
  );
  ed.picture = pictureControl;
  setUpPictureButton($('quality'), pictureControl);
  dayNightTip($('daynight'), document.body, 'above');
  dayNightTip($('daynight-pip'), document.body, 'below');
  addEventListener('daynight-tip-off', dnButtons); // dismissed here or in Preview: the buttons get their title back
  showNight(true);
  ha.onState?.(() => showNight());
  setInterval(() => showNight(), 60e3);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (look || ed.mode.id === 'outside')) showNight(ed.island?.enabled);
  });
  onModeChange(m => {
    dayMode = m;
    showNight(true);
  });
  return ed;
}

// Where the viewer's choice of how the whole home stands is kept (Editor.setWholeLayout): this browser only.
const WHOLE_LAYOUT_KEY = 'home-twin-whole-home-layout';

function readWholeLayout(): WholeHomeLayout {
  try {
    return localStorage.getItem(WHOLE_LAYOUT_KEY) === 'apart' ? 'apart' : 'stacked';
  } catch {
    // storage closed to the page (a private window)
    return 'stacked';
  }
}

function saveWholeLayout(layout: WholeHomeLayout): void {
  try {
    localStorage.setItem(WHOLE_LAYOUT_KEY, layout);
  } catch {
    // kept for this visit only
  }
}
