// Start screen, the “upload plan → align → trace” wizard, the “⋯” menu.
import {makeFloors, pickedFloorNames, storeySwitcher, suggestedFloors} from './storeys-ui.ts';
import type {FloorPick} from './storeys-ui.ts';
import {
  allRooms,
  anyRooms,
  boxOf,
  cardFloor,
  dwellingOf,
  fitOver,
  hasStoreys,
  shownStorey,
  storeyAsPlan,
  storeyNext,
  storeyOutline,
  storeyRooms,
  storeysOf,
  withStoreyShown,
} from '../core/storeys.ts';
import type {Box} from '../core/storeys.ts';
import {placeAfter, placeOf} from '../core/floor-build.ts';
import {t, num, getLang} from '../i18n/i18n.ts';
import {localizePublishedPlan} from '../i18n/demo-names.ts';
import {emptyPlan, migrate, movePlan, rotatePlan, scalePlan} from '../core/plan.ts';
import {$, el, esc, find} from './ui.ts';
import {floorGlyph} from './floor-glyph.ts';
import {icon} from './icons.ts';
import {pointIn, area, offset, OUTER, WALL} from '../core/geometry.ts';
import {pal, dimLabel} from './draw.ts';
import {drawRect} from './modes/rooms.ts';
import {tiltOf, fitPhoto} from './underlay.ts';
import {readPlan} from '../core/plan-file.ts';
import {NewerPlanError, newerPlanText} from '../core/plan-format.ts';
import {autoPlace} from '../core/devices.ts';
import {autoBindSwitches, deviceSwitches} from '../core/switches.ts';
import {idb} from './underlay.ts';
import {axisCursor} from './drag-gesture.ts';
import {routeHash, tellAddressChanged} from './route.ts';
import {noteVisit, watchBuilder} from './visits.ts';
import {AREA_CHECK_SHARE, OUTLINE_LIVING_SHARE, builderNote} from './wizard-state.ts';
import {holdFocus, menuKeys, focusMenuStart} from './keyboard.ts';
import {cardPicture, factsLine, fetchGallery, galleryView, homeFacts} from './gallery.ts';
import {drawPlan, changedWhen} from './versions-panel.ts';
import {EXAMPLE, GALLERY_KIND} from './example-info.ts';
import {SHOWCASE} from './showcase.ts';
import {openRepo, starAskOnce} from './star-ask.ts';
import type {ExampleInfo} from './example-info.ts';
import type {GalleryHome, GalleryView} from './gallery.ts';
import type {HeldFocus} from './keyboard.ts';
import type {Dwelling, Outline, Plan, PlanInput, Point, Room, UnderlayPlace, Vector} from '../core/types.ts';
import type {Underlay} from './underlay.ts';
import type {AiPage, Route, RoutePage, Router} from './route.ts';
import type {
  BannerButton,
  BannerItem,
  CanvasPoint,
  Editor,
  EditorFlows,
  ModeId,
  PathStep,
  PreviousStore,
} from './editor-types.ts';

/** An example's plan photo (the designer interiors): its image and the two "pixel → metres" pairs that place it. */
interface ExamplePhoto {
  src: string;
  match: [Point, Point, Point, Point];
}

/** A start screen example (main.ts): its id, its plan, its plan photo (none: null) and its 3D render (D-113; none: null). */
export interface FlowsExample {
  id: string;
  plan: PlanInput;
  underlay?: unknown;
  render?: string | null;
}

/** An example whose plan has its rooms, as every generated example has. */
type RoomedExample = FlowsExample & {plan: PlanInput & Pick<Plan, 'rooms'>};
/** What tells a plan's rooms apart: the rooms of the floor shown, and the other floors' (an example's, a published home's). */
type RoomsOfFloors = Pick<Plan, 'rooms' | 'storey' | 'storeys'>;

export interface FlowsOptions {
  examples?: FlowsExample[];
  /** The example whose HA data are loaded; null: none. */
  example?: string | null;
  router?: Router | null;
  /** The address of the list of homes the server publishes for the gallery (D-113); none: the examples alone. */
  gallery?: string | null;
  /** Where the home kept before lives (in HA); none: this browser only. */
  previous?: PreviousStore | null;
}

/** The previous plan kept aside ('home-twin-editor:prev'): the plan and its photo's placement (null: no photo). */
interface PrevSlot {
  plan: PlanInput;
  photo: UnderlayPlace | null;
}

/** The photo rotation knob being dragged: the centre, the pointer's first angle, the placement and angle it started from, the turn. */
interface KnobDrag {
  c: Point;
  a0: number;
  u0: Point;
  b0: Point;
  ang0: number;
  t: number;
}

/** What a press on the photo's frame does (moveUnderlay). */
type UnderlayPart = 'rotate' | 'scale' | 'move' | 'outside';

/** A press on the photo's frame: what it does, where it started, the placement then, the centre, the angle and distance from it. */
interface UnderlayOp {
  k: UnderlayPart;
  p0: Point;
  a: Point;
  b: Point;
  ctr: Point;
  ang0: number;
  r0: number;
  moved?: boolean;
}

// the “Outline” and “Rooms” steps: the home is one outline, not split into rooms yet
const OUTLINE_STEPS: Array<PathStep | null> = ['rect', 'split'];

const UPLOAD_WIDTH_M = 12; // until the scale is set, the plan image is assumed to be 12 m wide — a typical apartment
// The start screen's row of examples (D-111): a designer interior, three apartments of different sizes, a house
const FEATURED_EXAMPLES: string[] = ['loft', 'studio', 'family', 'altbau', 'house'];
// Homes opened from the gallery that are not examples (D-113): their rooms' fingerprints, so playing with one is not taken
// for your own work (the backup slot below), as with an example. A few dozen at most.
const PUBLISHED_OPENED = 'home-twin-editor:gallery-opened';
const PUBLISHED_OPENED_MAX = 40;
// How long a published home's plan is waited for.
const PUBLISHED_PLAN_TIMEOUT_MS = 20000;
// a small outline of the rooms for an example's card (north up)
function planThumb(plan: Pick<Plan, 'rooms'>): string {
  const P = plan.rooms.map(r => r.polygon);
  const xs = P.flat().map(p => p[0]);
  const ys = P.flat().map(p => p[1]);
  const x0 = Math.min(...xs);
  const y1 = Math.max(...ys);
  const w = Math.max(...xs) - x0;
  const h = y1 - Math.min(...ys);
  const d = (q: Outline): string =>
    'M' + q.map(([x, y]) => (x - x0).toFixed(2) + ' ' + (y1 - y).toFixed(2)).join('L') + 'Z';
  return `<svg viewBox="-.4 -.4 ${(w + 0.8).toFixed(2)} ${(h + 0.8).toFixed(2)}" aria-hidden="true">${P.map(q => `<path d="${d(q)}"/>`).join('')}</svg>`;
}

// router — the address (route.ts, D-066): hashRouter in the standalone editor, haRouter in the HA panel; absent — the address is not used
export function createFlows(
  ed: Editor,
  {
    examples: givenExamples = [],
    example = null,
    router = null,
    gallery = null,
    previous = null,
  }: FlowsOptions,
): EditorFlows {
  // the generated examples' plans always have their rooms
  const examples = givenExamples as RoomedExample[];
  // filled below, before it is returned
  const f = {} as EditorFlows;
  const EX = 'home-twin-editor:example';
  const COVER = 'home-twin-editor:loading';
  // an example in the address opens right away (also after the reload for its HA data); until then the plan saved last time is not built
  // in 3D (ed.hold, app.ts) — it would only flash before the example
  const r0 = router?.read() || null;
  ed.hold = !!(r0?.ex && r0.ex === example);
  // ---------- loading: the cover from shell.html is up until the editor has started and the plan is drawn ----------
  // Opening an example shows its card from the start screen — over a reload too: the card goes to sessionStorage, shell.html puts it up at the first paint
  // While it is up the 3D draws nothing (the GPU is left to the page: the bar does not stutter); before it goes, the new home's shaders
  // compile in parallel (scene.ts: warm), so its first frame does not freeze the page either.
  const cover = $('loading');
  const frame = (): Promise<unknown> => new Promise(r => requestAnimationFrame(r));
  if (!cover.hidden) ed.view.pause?.();
  const coverUp = (card: string): void => {
    find(cover, '.loading-ex').innerHTML = card;
    cover.dataset.ex = '';
    delete cover.dataset.boot;
    cover.classList.remove('out');
    cover.hidden = false;
    ed.view.pause?.();
  };
  const coverDown = async (): Promise<void> => {
    ed.hold = false;
    try {
      sessionStorage.removeItem(COVER);
    } catch {}
    delete cover.dataset.boot;
    if (cover.hidden) {
      ed.view.resume?.();
      return;
    }
    await frame();
    await frame(); // the 3D is built in the next frame (ed.update)
    await Promise.race([ed.view.warm?.().catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
    ed.view.resume?.();
    await frame();
    await frame(); // drawn
    cover.classList.add('out');
    setTimeout(() => {
      cover.hidden = true;
      cover.classList.remove('out');
    }, 260);
  };
  // ---------- start screen ----------
  // the first call is the start of the editor: the page in the address opens instead, if there is one
  let started = false;
  // whether the start screen offers "Continue" when the gallery goes back to it: as last shown, at first as boot.ts said
  let startCanContinue = true;
  f.showStart = ({canContinue}) => {
    if (!started) {
      started = true;
      startCanContinue = canContinue;
      go(r0, {canContinue}).finally(() => {
        quiet--;
        writeRoute(false);
      });
      return;
    }
    startScreen(canContinue);
  };
  // The start screen covers the editor: while it is up, the editor under it sleeps (Tab goes through its choices only),
  // and a keyboard user lands on its first choice.
  let startHeld: HeldFocus | null = null;
  const startScreen = (canContinue: boolean): void => {
    startCanContinue = canContinue;
    coverDown();
    hideGallery();
    const box = $('start');
    box.hidden = false;
    box.toggleAttribute('data-back', canContinue);
    box.toggleAttribute('data-empty', !anyRooms(ed.plan));
    const continueCard = find(box, '[data-a=continue]');
    continueCard.hidden = !canContinue;
    if (canContinue) fillContinueCard(continueCard);
    syncPrev();
    f.syncRoute();
    startHeld?.release();
    startHeld = holdFocus(box);
  };
  // “Continue” as the plan it goes back to: its drawing, its name, its area and rooms, and when it was last changed
  // (drawPlan sizes the drawing by its box, so the card is on screen by now)
  function fillContinueCard(card: HTMLElement): void {
    const plan = ed.plan;
    // in Home Assistant the plan is what its dashboard shows: the heading says so once there is a dashboard and a room on it
    // (it said so before either existed)
    const onBoard = !!ed.ha?.board?.exists() && anyRooms(plan);
    find($('start'), '.start-label[data-for=plan]').textContent = onBoard
      ? t('On your dashboard')
      : t('Your plan');
    const example = exampleOf(plan);
    const name = plan.name || (example ? exampleHome(example).name : t('My home'));
    find(card, '.cont-name').textContent = name;
    card.title = name;
    const picture = find(card, '.cont-pic');
    // a home of several floors (D-145): its entrance floor drawn (or the floor with rooms nearest to it), the rooms of every
    // floor counted, and how many floors it has said after them
    const hasRooms = anyRooms(plan);
    if (hasRooms) {
      picture.innerHTML = '<canvas></canvas>';
      const drawn = hasStoreys(plan) ? storeyAsPlan(plan, cardFloor(plan)) : plan;
      drawPlan(find<HTMLCanvasElement>(picture, 'canvas'), drawn);
    } else picture.innerHTML = icon('house', 24);
    const facts: string[] = [];
    if (hasRooms) facts.push(factsLine(homeFacts(allRooms(plan))));
    else facts.push(t('No rooms yet'));
    if (hasStoreys(plan))
      facts.push(t('{0, plural, one {# floor} other {# floors}}', storeysOf(plan).length));
    const changedAt = ed.history.lastAt();
    const factsBox = find(card, '.cont-facts');
    factsBox.textContent = facts.join(' · ');
    if (changedAt) {
      if (facts.length) factsBox.append(' · ');
      factsBox.insertAdjacentHTML('beforeend', icon('clock', 13));
      factsBox.append(changedWhen(changedAt));
    }
  }
  // a plan opens: the start screen and the gallery go
  const hideStart = (): void => {
    $('start').hidden = true;
    startHeld?.release();
    startHeld = null;
    hideGallery();
    f.syncRoute();
  };
  f.hideStart = hideStart;
  // The AI build (D-073, D-074, ai-build.ts): offered only where its service answers (main.ts); the card is the AI build's own
  // (aiStartCard: a build on its way shows there)
  f.offerAi = setup => {
    const b = find($('start'), '[data-a=ai]');
    b.hidden = false;
    setup(b);
  };

  // ---------- the address (route.ts, D-066) ----------
  // Pages: the start screen (null), a mode or Preview of your plan, of an example. Another page — a new step in the history (Back returns
  // to it); the same page whose plan stopped being an example (its rooms were edited) — the step is corrected. While the address is being
  // applied (the start, Back / Forward) nothing is written: quiet.
  const PAGE: Record<ModeId, RoutePage> = {
    rooms: 'plan',
    furniture: 'furniture',
    lights: 'lights',
    devices: 'devices',
    sensors: 'sensors',
    outside: 'outside',
  };
  // PAGE's keys are the modes
  const MODE = Object.fromEntries(Object.entries(PAGE).map(([m, p]) => [p, m])) as Record<string, ModeId>;
  let quiet = 1;
  let queued = false;
  let shown: string | undefined = routeHash(r0);
  let leaving = false;
  // The AI build open over the editor (D-132): its page is in the address, a step of its own, and the editor's page under it is
  // not written (it would be a step that Back shows as nothing changing). Back closes it.
  let aiScreen: {close(): void} | null = null;
  // the AI build closed with the home taken: the editor's page takes its step instead of adding one
  let replaceNext = false;
  // how a Forward or a link to the AI build's page opens it (ai-from-ha.ts, main.ts: once its service is known)
  let openAiAt: ((page: AiPage) => void) | null = null;
  const routeNow = (): Route | null => {
    if (!galleryBox.hidden) return {ex: null, page: 'gallery'};
    if (!$('start').hidden) return null;
    return {ex: exampleOf(ed.plan)?.id || null, page: ed.look?.() ? 'preview' : PAGE[ed.mode.id] || 'plan'};
  };
  const pageOf = (h: string): string => h.replace(/^#\/example\/[\w-]+/, '#') || 'start';
  function writeRoute(push: boolean | null = null): void {
    queued = false;
    if (!router || quiet || leaving || aiScreen) return;
    const replace = replaceNext;
    replaceNext = false;
    const now = routeNow();
    const h = routeHash(now);
    if (h === shown) return;
    // shown is undefined only while an address from outside is applied, and then push is false
    router.write(now, !replace && (push ?? pageOf(h) !== pageOf(shown as string)));
    shown = h;
  }
  // ---------- the AI build's page in the address (route.ts) ----------
  f.aiOpened = (page, push, screen) => {
    aiScreen = screen;
    router?.writeAi(page, push);
  };
  f.aiAddress = page => router?.writeAi(page, false);
  f.aiLeft = () => {
    aiScreen = null;
    replaceNext = true;
    router?.writeAi(null, false);
  };
  // Opened with a step of its own: one step back, as the browser's Back (the address heard below shows the page before it).
  // Opened by its address (a reload, a link): there is no step before it here, its address goes and the caller shows the start.
  f.aiBack = () => {
    aiScreen = null;
    if (router?.atAiStep()) {
      router.back();
      return false;
    }
    router?.writeAi(null, false);
    return true;
  };
  f.onAiAddress = open => {
    openAiAt = open;
  };
  // several changes in one go (a mode button: leave Preview, switch the mode) — one step
  f.syncRoute = () => {
    if (router && !queued) {
      queued = true;
      queueMicrotask(() => writeRoute());
    }
  };
  const setPage = (p: RoutePage): void => {
    if (p === 'preview') ed.setLook(true);
    else {
      ed.setLook(false);
      ed.setMode(MODE[p]);
    }
  };
  // another example than the one whose HA data are loaded: the page reloads with it (main.ts reads the address)
  // (the address already names it; under its card from the start screen)
  const reloadWith = (x: FlowsExample, card: string): void => {
    leaving = true;
    if (card) {
      coverUp(card);
      try {
        sessionStorage.setItem(COVER, JSON.stringify({card}));
      } catch {}
    }
    try {
      localStorage.setItem(EX, x.id);
    } catch {}
    requestAnimationFrame(() => requestAnimationFrame(() => location.reload()));
  };
  // the address → the page: at the start, after Back / Forward, a typed or followed link
  async function go(r: Route | null, {canContinue = true}: {canContinue?: boolean} = {}): Promise<void> {
    // the gallery (D-113): only where there are examples (not in Home Assistant)
    if (r?.page === 'gallery') {
      ed.hold = false;
      if (!examples.length) startScreen(canContinue);
      else if (r.home) await openPublishedById(r.home);
      else showGallery();
      return;
    }
    const x = r?.ex ? examples.find(e => e.id === r.ex) : null;
    if (!r || (r.ex && !x) || (!r.ex && !canContinue)) {
      ed.hold = false;
      // the showcase has no start screen: its homes are the gallery's
      if (SHOWCASE && examples.length) showGallery();
      else startScreen(canContinue);
      return;
    }
    if (x && exampleOf(ed.plan) !== x) {
      if (x.id !== example) {
        reloadWith(x, coverCard(exampleHome(x)));
        return;
      }
      await openExample(x, SHOWCASE ? 'preview' : r.page);
      return;
    }
    // your plan's page while an example is open (Back from it): your plan comes back from the backup slot
    if (!x && isDemo(ed.plan) && hasPrev()) await swapPrev();
    if (ed.hold) {
      ed.hold = false;
      ed.update();
    } // the example in the address is the plan already open (a reload): it stays as it is
    $('start').hidden = true;
    // the start screen held the focus and made the editor under it inert: a page opened from the address (Back after
    // “New plan”) lets it go, or nothing in the editor could be pressed
    startHeld?.release();
    startHeld = null;
    // the showcase is Preview only, each home in its light (D-116)
    setPage(SHOWCASE ? 'preview' : r.page);
    if (SHOWCASE) ed.showcaseLight();
    coverDown();
  }
  // an address from outside: once its page is open, the address is written as it is now (a wrong one is cleaned, a refused mode corrected)
  router?.listen((r, ai) => {
    tellAddressChanged();
    // Forward to the AI build's page, a link to it: it opens over the editor
    if (ai) {
      if (!aiScreen) openAiAt?.(ai);
      return;
    }
    // Back from the AI build's page: it closes, and the page before it shows
    if (aiScreen) {
      const screen = aiScreen;
      aiScreen = null;
      screen.close();
    }
    if (routeHash(r) === shown && r) return;
    shown = undefined;
    quiet++;
    go(r).finally(() => {
      quiet--;
      writeRoute(false);
    });
  });
  find($('start'), '[data-a=continue]').onclick = hideStart;
  // your home's history, the builds by AI with it (versions-panel.ts): over your plan, as from the ⌂ menu
  find($('start'), '[data-a=history]').onclick = () => {
    hideStart();
    ed.showVersions?.();
  };
  // Plan image: from the start screen — a new plan and the wizard; from the panel — only replace the plan photo.
  let fresh = false;
  find($('start'), '[data-a=upload]').onclick = () => {
    fresh = true;
    noteVisit('own-plan');
    $('file-plan').click();
  };
  f.pickUnderlay = () => {
    fresh = false;
    storeyPlan = false;
    $('file-plan').click();
  };
  // the plan of a new floor of a home of several (D-145): placed over the floor under it, then its area, then its outline
  let storeyPlan = false;
  f.pickStoreyPlan = () => {
    fresh = false;
    storeyPlan = true;
    $('file-plan').click();
  };
  $('file-plan').onchange = async e => {
    const input = e.target as HTMLInputElement; // the file field this handler is on
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const src = await fitPhoto(
      await new Promise<string>(ok => {
        const r = new FileReader();
        r.onload = () => ok(r.result as string); // readAsDataURL gives the data URL as text
        r.readAsDataURL(file);
      }),
    );
    if (fresh) {
      await keepPrev();
      hideStart();
      ed.setMain('plan');
      ed.setPlan(emptyPlan(), {fit: false});
      ed.setMode('rooms');
    }
    await ed.underlay.set(src, {
      place: img => {
        const k = UPLOAD_WIDTH_M / img.width;
        ed.underlay.a = [k, 0];
        ed.underlay.b = [0, img.height * k];
      },
    });
    ed.underlay.opacity = 0.7;
    ed.underlay.visible = true;
    ed.underlay.save();
    ed.mode.refresh?.();
    if (fresh || !ed.plan.rooms.length) ed.fit();
    // a new photo is straightened along the plan lines right away (D-040); the knob above it turns it back
    if (fresh) {
      const th = tiltOf(ed.underlay.img!); // set() above has put the photo in
      if (th != null && Math.abs(th) > 0.003 && Math.abs(th) < 0.35) {
        const c = ed.underlay.center();
        ed.underlay.turn(c, th);
        ed.underlay.save();
        knob.src = ed.underlay.src;
        knob.straight = th;
        ed.fit();
        ed.draw();
      }
    }
    // a new floor's plan: in the middle of the floor under it, so the two line up as near as they can before the outline
    if (storeyPlan) centreOverFloorBelow();
    ed.amend();
    // a new plan: how many floors and the floor area, in one dialog (D-145); a new floor's plan: its area
    if (fresh) f.askArea({floors: true});
    else if (storeyPlan && !ed.plan.rooms.length) startStoreyPlan();
    else f.calibrate();
    storeyPlan = false;
  };
  // A floor's own plan is in place. Over a floor already drawn its size is not asked: its first rectangle takes the size and
  // place of that floor's outline (ed.fitFloor). With no floor drawn yet its area is asked, as the first floor's was.
  const startStoreyPlan = (): void => {
    if (floorNextBox()) afterCalibration();
    else f.askArea();
  };
  /** The box round the floor next to the one shown (under it, or over a basement), or none while that floor has no rooms. */
  const floorNextBox = (): Box | null => {
    const next = storeyNext(ed.plan, shownStorey(ed.plan).id);
    return next ? boxOf(storeyRooms(ed.plan, next.id)) : null;
  };
  // ---------- a floor of a home of several put over the floor next to it (D-145) ----------
  // The photo of a floor's plan has no size of its own, and nothing says where on it the house stands. Its first rectangle
  // says both: with the proportions of the floor next to it, the floor (its photo too) takes that floor's size and place; with
  // other proportions it is a floor of another shape: its area is asked and the owner drags it into place.
  // The plan and its photo scaled round `centre`, then moved.
  const placeFloor = (centre: Point, scale: number, move: Vector): void => {
    scalePlan(ed.plan, centre, scale);
    movePlan(ed.plan, move);
    if (ed.underlay.ready) {
      ed.underlay.turn(centre, 0, scale);
      ed.underlay.moveBy(move[0], move[1]);
      ed.underlay.save();
    }
  };
  // The photo is the sheet the floor next to it was traced from, placed as it was there: its scale is that floor's already.
  let sameSheet = false;
  // On that sheet a rectangle within this share of the floor next to it in size is that floor's outline, drawn by hand.
  const SAME_SHEET_SIZE = 0.05;
  ed.fitFloor = () => {
    const plan = ed.plan;
    const fromSheet = sameSheet;
    sameSheet = false;
    if (!ed.underlay.ready || plan.docArea || (plan.scaleBy && !fromSheet)) return false;
    const next = storeyNext(plan, shownStorey(plan).id);
    const nextBox = floorNextBox();
    const ownBox = boxOf(plan.rooms);
    if (!next || !nextBox || !ownBox) return false;
    const shaped = fitOver(ownBox, nextBox);
    // On the same sheet the size is known already: only a rectangle of that floor's size too is that floor's outline. One
    // of the same proportions but another size is this floor's own (12.12 evening: an upper floor drawn on the sheet was
    // replaced by the ground floor's outline, 606 m² for 369, or grown 9%).
    const fit = shaped && (!fromSheet || Math.abs(shaped.scale - 1) <= SAME_SHEET_SIZE) ? shaped : null;
    // a floor of another shape: its size from its area (the same sheet has it already), then dragged into place
    const ownShape = (): void => {
      if (fromSheet) f.moveFloor();
      else f.askArea({after: () => f.moveFloor()});
    };
    if (!fit) {
      if (fromSheet) plan.scaleBy = 'floor';
      setTimeout(ownShape);
      return fromSheet ? 'own' : false;
    }
    const centre: Point = [(ownBox.x0 + ownBox.x1) / 2, (ownBox.y0 + ownBox.y1) / 2];
    ed.history.captureExtra();
    placeFloor(centre, fit.scale, fit.move);
    // the rectangle drawn by hand is a little off the outline: its corners go right onto the box of the floor next to it
    if (plan.rooms.length === 1) {
      const middle: Point = [(nextBox.x0 + nextBox.x1) / 2, (nextBox.y0 + nextBox.y1) / 2];
      plan.rooms[0].polygon = plan.rooms[0].polygon.map(([x, y]) => [
        x < middle[0] ? nextBox.x0 : nextBox.x1,
        y < middle[1] ? nextBox.y0 : nextBox.y1,
      ]);
    }
    plan.scaleBy = 'floor';
    ed.fit();
    // said after the step that follows the rectangle has shown its own text; "Got it" brings that text back
    setTimeout(() =>
      ed.banner(t('Lined up with {0}.', next.name), [
        [
          t('It has another shape'),
          () => {
            ed.banner();
            ed.history.captureExtra();
            // back to where it was drawn, at the size it had there
            movePlan(ed.plan, [-fit.move[0], -fit.move[1]]);
            scalePlan(ed.plan, centre, 1 / fit.scale);
            if (ed.underlay.ready) {
              ed.underlay.moveBy(-fit.move[0], -fit.move[1]);
              ed.underlay.turn(centre, 0, 1 / fit.scale);
              ed.underlay.save();
            }
            delete ed.plan.scaleBy;
            ed.commit();
            ed.fit();
            ownShape();
          },
        ],
        [t('Got it'), () => ed.banner(), true],
      ]),
    );
    return 'lined';
  };
  // How near, on the screen, a dragged floor's edge comes to the other floor's before it docks onto it.
  const DOCK_PX = 14;
  // At most this many steps are undone to get back to before a floor's outline.
  const REDRAW_UNDO_MOST = 8;
  // The floor's outline drawn again: everything since it was drawn (an area, a fit, a move) undone step by step, on this
  // floor only, then its outline step again with the plan photo as it was before the outline.
  const redrawOutline = (): void => {
    const floor = shownStorey(ed.plan).id;
    for (let step = 0; step < REDRAW_UNDO_MOST && ed.plan.rooms.length; step++) {
      ed.undo();
      if (shownStorey(ed.plan).id !== floor) {
        ed.redo();
        break;
      }
    }
    if (ed.plan.rooms.length) return;
    ed.path.go('rect');
    ed.fit();
  };
  // "Move this floor" (the floor's menu, and by itself for a floor of another shape): a drag moves the floor shown with its
  // photo; its corners catch the corners of the floor next to it, drawn dashed. Enter or "Done" keeps it, Esc puts it back.
  f.moveFloor = () => {
    const underlay = ed.underlay;
    const photo = underlay.ready;
    if (!ed.plan.rooms.length) return;
    ed.setMain('plan');
    ed.setMode('rooms');
    ed.setTool('select');
    ed.sel = {};
    ed.mode.refresh?.();
    ed.history.captureExtra();
    // a and b: the photo's placement (a ready photo has them); false without a photo
    const start = {
      rooms: structuredClone(ed.plan.rooms),
      furniture: structuredClone(ed.plan.furniture),
      lights: structuredClone(ed.plan.lights),
      a: photo && [...underlay.a!],
      b: photo && [...underlay.b!],
    };
    const next = storeyNext(ed.plan, shownStorey(ed.plan).id);
    const nextRooms = next ? storeyRooms(ed.plan, next.id) : [];
    const targets = nextRooms.flatMap(room => room.polygon);
    const corners = start.rooms.flatMap(room => room.polygon);
    // The floors' outlines, the inside of their outer walls and their outside: the moved floor's edges dock onto the other
    // floor's, inside onto inside and outside onto outside, so their walls stand one over the other (the owner, 2026-12-11).
    const facesOf = (rooms: Plan['rooms']): Point[][] => {
      const inside = storeyOutline(rooms);
      return inside ? [inside, offset(inside, OUTER)] : [[], []];
    };
    const ownFaces = facesOf(start.rooms);
    const nextFaces = facesOf(nextRooms);
    // pairs of points that dock: every corner of a room onto every corner there, each outline face onto the same face there
    const pairs: [Point[], Point[]][] = [
      [corners, targets],
      [ownFaces[0], nextFaces[0]],
      [ownFaces[1], nextFaces[1]],
    ];
    // both floors are seen while one is moved: the view is changed only when a part of either is off the screen
    const seen = ([x, y]: CanvasPoint): boolean => {
      const canvas = ed.v.cv.getBoundingClientRect();
      return x >= 0 && y >= 0 && x <= canvas.width && y <= canvas.height;
    };
    if (![...corners, ...targets].every(point => seen(ed.v.S(point)))) ed.fit([...corners, ...targets]);
    let moved: Vector = [0, 0];
    let drag: {from: Point; moved0: Vector} | null = null;
    // the move that puts one of the floor's corners on a line with a corner of the floor next to it, each axis by itself
    const caught = (move: Vector, free: boolean): Vector => {
      ed.guides = [];
      if (free) return move;
      const tolerance = ed.v.tol(DOCK_PX);
      const along = (axis: 0 | 1): number => {
        let best = tolerance;
        let shift = 0;
        let line: number | null = null;
        for (const [own, there] of pairs) {
          for (const corner of own) {
            for (const target of there) {
              const off = target[axis] - (corner[axis] + move[axis]);
              if (Math.abs(off) < best) {
                best = Math.abs(off);
                shift = off;
                line = target[axis];
              }
            }
          }
        }
        if (line !== null) ed.guides.push(axis === 0 ? {x: line} : {y: line});
        return move[axis] + shift;
      };
      return [along(0), along(1)];
    };
    const apply = (move: Vector): void => {
      moved = move;
      ed.plan.rooms = structuredClone(start.rooms);
      ed.plan.furniture = structuredClone(start.furniture);
      ed.plan.lights = structuredClone(start.lights);
      movePlan(ed.plan, move);
      if (photo) {
        underlay.a = [...(start.a as Point)];
        underlay.b = [...(start.b as Point)];
        underlay.moveBy(move[0], move[1]);
      }
      ed.update();
    };
    const finish = (keep: boolean): void => {
      if (!keep) apply([0, 0]);
      removeEventListener('keydown', onKey);
      ed.capture = null;
      ed.guides = [];
      ed.banner();
      ed.v.cv.style.cursor = '';
      if (photo) underlay.save();
      if (keep && (moved[0] || moved[1])) {
        // a floor built by AI keeps where it stands against where its build put it (core/floor-build.ts)
        const source = ed.plan.source;
        if (source?.shift) ed.plan.source = {...source, ...placeAfter(placeOf(source), {move: moved})};
        ed.commit();
      } else ed.draw();
    };
    // A floor whose outline was just drawn (its setup is at the rooms): "Redraw" undoes the outline and what followed it (an
    // area, a fit) and goes back to drawing it (the owner, 2026-12-11: a square drawn by mistake, and no way back from here).
    const redraw: BannerButton[] =
      start.rooms.length === 1 && ed.path.cur() === 'split'
        ? [
            [
              t('Redraw'),
              () => {
                finish(false);
                redrawOutline();
              },
            ],
          ]
        : [];
    ed.banner(
      next
        ? t('Drag this floor into place. The dashed line is {0}.', next.name)
        : t('Drag this floor into place.'),
      [...redraw, [t('Done'), () => finish(true), true]],
    );
    const capture: NonNullable<Editor['capture']> = {
      dragCursor: () => 'grabbing',
      down(point) {
        drag = {from: point, moved0: moved};
      },
      move(point, e) {
        ed.v.cv.style.cursor = drag ? 'grabbing' : 'grab';
        if (!drag) return;
        const raw: Vector = [
          drag.moved0[0] + point[0] - drag.from[0],
          drag.moved0[1] + point[1] - drag.from[1],
        ];
        apply(caught(raw, e.shiftKey));
      },
      up() {
        drag = null;
        ed.guides = [];
        ed.draw();
      },
      drop() {
        if (drag) apply(drag.moved0);
        drag = null;
        ed.guides = [];
        ed.draw();
      },
      cancel: () => finish(false),
      done: () => finish(true),
    };
    ed.capture = capture;
    // Enter keeps the move; the tool ended some other way (an undo) takes the key off
    function onKey(e: KeyboardEvent): void {
      if (ed.capture !== capture) {
        removeEventListener('keydown', onKey);
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      finish(true);
    }
    addEventListener('keydown', onKey);
    ed.draw();
  };
  // A floor's plan that is on the sheet the floor next to it was traced from: that photo again, placed as it is there.
  f.useSheetOf = async storey => {
    const found = await ed.photoOf?.(storey);
    const place = found?.place as {a?: Point; b?: Point} | undefined;
    if (!found || !place?.a || !place.b) return false;
    const {a, b} = place;
    await ed.underlay.set(found.src, {
      place: () => {
        ed.underlay.a = [...a];
        ed.underlay.b = [...b];
      },
    });
    ed.underlay.opacity = 0.7;
    ed.underlay.visible = true;
    ed.underlay.save();
    ed.mode.refresh?.();
    ed.amend();
    sameSheet = true;
    ed.fit();
    afterCalibration();
    return true;
  };
  find($('start'), '[data-a=scratch]').onclick = async () => {
    noteVisit('own-plan');
    await keepPrev();
    hideStart();
    ed.setMain('plan');
    await ed.underlay.clear();
    ed.setPlan(emptyPlan(), {fit: false});
    ed.v.fit([
      [0, 0],
      [10, 7],
    ]);
    ed.setMode('rooms');
    ed.setTool('rect');
    // how many floors (D-145) and the area: without it a rectangle drawn “by eye” came out any size at all (17 m² for a
    // whole apartment)
    f.askArea({floors: true});
  };
  // The photo of a new floor's plan moved so its middle is over the middle of the floor under it (D-145).
  const centreOverFloorBelow = (): void => {
    const below = storeyNext(ed.plan, shownStorey(ed.plan).id);
    const rooms = below ? storeyRooms(ed.plan, below.id) : [];
    if (!rooms.length) return;
    const points = rooms.flatMap(room => room.polygon);
    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    const middle: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    const [cx, cy] = ed.underlay.center();
    ed.underlay.moveBy(middle[0] - cx, middle[1] - cy);
    ed.underlay.save();
    ed.fit();
  };
  // a step without a button: it ends by itself once the rectangle is drawn
  const scratchStep = (): void => {
    ed.setTool('rect');
    ed.step(drawRect(ed.plan), [], ed.aim.photo);
  };
  // ---------- examples (D-062): a click opens the home with its demo HA data ----------
  // The start screen shows one even row of them (D-111) with their 3D renders (D-113), the main choices above stay first;
  // “All examples” opens the gallery, a page of its own.
  // Each example has its own lights, sensors and devices: another one than the loaded one — the page reloads with it (main.ts) and opens it
  const exampleInfo = (x: FlowsExample): ExampleInfo => EXAMPLE[x.id] || {name: x.id, kind: 'flat'};
  // an example as a card of the start screen and the gallery: its name, render, area and rooms
  function exampleHome(x: RoomedExample): GalleryHome {
    const info = exampleInfo(x);
    // a house of several floors: the rooms of every floor (D-145)
    const facts = homeFacts(allRooms(x.plan));
    return {
      id: x.id,
      name: t(info.name),
      note: info.note ? t(info.note) : undefined,
      area: facts.area,
      rooms: facts.rooms,
      kind: GALLERY_KIND[info.kind],
      aiBuilt: false,
      render: x.render || null,
      outline: planThumb(x.plan),
    };
  }
  // what the loading cover shows while a home opens: the picture, the name and the facts (shell.html keeps it over a reload)
  function coverCard(home: GalleryHome): string {
    return `${cardPicture(home)}<b>${esc(home.name)}</b><span>${esc(factsLine(home))}</span>`;
  }
  // an example chosen: open it, or reload with its HA data under its card
  const pickExample = (x: RoomedExample): void => {
    const card = coverCard(exampleHome(x));
    coverUp(card);
    if (x.id === example) {
      openExample(x);
      return;
    }
    // another example's HA data: its address, then the page reloads with it
    const r: Route = {ex: x.id, page: 'preview'};
    router?.write(r, true);
    shown = routeHash(r);
    reloadWith(x, card);
  };
  {
    const box = find($('start'), '.examples');
    box.hidden = !examples.length;
    // no examples here (Home Assistant): the gallery online, in a new tab
    find($('start'), '.ex-online').hidden = examples.length > 0;
    const tile = (x: RoomedExample): HTMLElement => {
      const home = exampleHome(x);
      const b = el(
        `<button class="ex glass" data-ex="${esc(x.id)}"><span class="ex-pic">${cardPicture(home)}</span><b></b><span class="ex-facts"></span></button>`,
      );
      find(b, 'b').textContent = home.name;
      // the row is narrow: the area and the note, the rooms are on the gallery's cards
      find(b, '.ex-facts').textContent = factsLine({...home, rooms: 0});
      b.title = home.name; // the name is on one line, cut short where it is long
      b.onclick = () => pickExample(x);
      return b;
    };
    // the row: the chosen ones (a designer interior, apartments of different sizes, a house), filled up with the others in their
    // order where one is missing, five at most
    const featured = find(box, '.ex-featured');
    const chosen = FEATURED_EXAMPLES.map(id => examples.find(e => e.id === id)).filter(x => x !== undefined);
    const others = examples.filter(x => !chosen.includes(x));
    for (const x of [...chosen, ...others].slice(0, FEATURED_EXAMPLES.length)) featured.append(tile(x));
    find(box, '.ex-all').onclick = () => showGallery();
  }

  // ---------- the gallery (D-113): every example and the homes the server publishes, as large cards ----------
  // A page of its own over the editor, as the start screen is (#/gallery). A published home opens as an example does: a copy
  // in this browser, the gallery's file never changes. Its list is asked for once, when the gallery is first shown.
  const galleryBox = $('gallery');
  const galleryError = find(galleryBox, '.gal-error');
  let galleryHeld: HeldFocus | null = null;
  let galleryCards: GalleryView | null = null;
  let published: Promise<GalleryHome[]> | null = null;
  function showGallery(): void {
    if (!galleryCards) {
      galleryCards = galleryView(galleryBox, openFromGallery);
      galleryCards.list(examples.map(exampleHome));
    }
    publishedHomes().then(homes => galleryCards?.list(homes));
    coverDown();
    $('start').hidden = true;
    startHeld?.release();
    startHeld = null;
    galleryError.hidden = true;
    galleryBox.hidden = false;
    galleryHeld?.release();
    galleryHeld = holdFocus(galleryBox, {onEscape: () => startScreen(startCanContinue)});
    f.syncRoute();
  }
  // the server's list of homes, asked for once
  function publishedHomes(): Promise<GalleryHome[]> {
    published ??= gallery ? fetchGallery(gallery) : Promise.resolve([]);
    return published;
  }
  // A shared link to a published home (#/home/<id>): it opens as from the gallery; one the list does not have — the gallery.
  async function openPublishedById(id: string): Promise<void> {
    const homes = await publishedHomes();
    const home = homes.find(h => h.id === id);
    if (!home) {
      showGallery();
      return;
    }
    await openPublished(home);
  }
  function hideGallery(): void {
    galleryBox.hidden = true;
    galleryHeld?.release();
    galleryHeld = null;
  }
  find(galleryBox, '.gal-back').onclick = () => startScreen(startCanContinue);
  function openFromGallery(home: GalleryHome): void {
    const x = home.plan ? null : examples.find(e => e.id === home.id);
    if (x) pickExample(x);
    else openPublished(home);
  }
  // A published home: its plan fetched and checked as a file is, then opened in Preview as an example is. One that cannot
  // be had leaves the gallery up with a line saying so.
  async function openPublished(home: GalleryHome): Promise<void> {
    coverUp(coverCard(home));
    let plan: Plan;
    try {
      // a published home always has its plan's address (gallery.ts parseGalleryIndex)
      const answer = await fetch(home.plan!, {signal: AbortSignal.timeout(PUBLISHED_PLAN_TIMEOUT_MS)});
      if (!answer.ok) throw new Error(answer.statusText);
      plan = readPlan(await answer.text());
    } catch (error) {
      cover.hidden = true;
      ed.view.resume?.();
      // from a shared link the gallery is not up yet: the line is said there
      if (galleryBox.hidden) showGallery();
      galleryError.textContent =
        error instanceof NewerPlanError ? newerPlanText() : t("Couldn't open this home. Try again later.");
      galleryError.hidden = false;
      // the focus stays in the gallery (Escape, Tab)
      if (!galleryBox.contains(document.activeElement)) galleryBox.focus({preventScroll: true});
      return;
    }
    // a new project of its own in this browser, its names in the page's language as an example's are
    plan = localizePublishedPlan(plan, getLang());
    delete plan.id;
    plan.name = home.name;
    rememberPublished(plan);
    await openPlan({plan, name: home.name, underlay: null}, 'preview');
  }

  // “← Examples” by the file menu while an example or a published home is open: back to the start screen at the examples,
  // or to the gallery the published home came from
  const back = $('to-examples');
  back.onclick = () => {
    if (!exampleOf(ed.plan) && isPublished(ed.plan)) {
      showGallery();
      return;
    }
    f.showStart({canContinue: true});
    find($('start'), '.examples').scrollIntoView({block: 'center'});
  };
  f.syncExample = () => {
    back.hidden = !examples.length || !isPlaything(ed.plan);
    f.syncRoute();
  };
  // page — where it opens: Preview (the finished home first; “Plan” and the other modes are a click away) or the page in the address
  function openExample(x: FlowsExample, page: RoutePage = 'preview'): Promise<void> {
    noteVisit('example');
    const plan = structuredClone(x.plan);
    const name = t(EXAMPLE[x.id]?.name || x.id);
    // the example's own plan photo (build.ts)
    const underlay = x.underlay as ExamplePhoto | null | undefined;
    return openPlan({plan, name, underlay, example: true}, page);
  }
  // A home to look at (an example, a published home): the plan open now is kept aside, the home opens in the page given
  async function openPlan(
    home: {plan: PlanInput; name: string; underlay?: ExamplePhoto | null; example?: boolean},
    page: RoutePage,
  ): Promise<void> {
    quiet++;
    try {
      const kept = await keepPrev();
      hideStart();
      ed.banner();
      const plan = home.plan;
      const name = home.name;
      plan.name ??= name;
      ed.hold = false;
      ed.setPlan(plan, {fit: false});
      // An example opens as a finished home, in Preview: its air conditioners, curtains and sensors from the demo data are put
      // in the model the way the Devices step would. Otherwise the panel has the remote but the model has no unit, so no airflow,
      // and the curtains do not move. Its own HA data are loaded (pickExample reloads for another example's).
      // A house of several floors (D-145): each floor's devices go into that floor (the units upstairs were left out, only the
      // floor shown was looked at), and the floor shown is shown again.
      if (home.example && ed.ha?.demo) {
        const ha = ed.ha;
        const devices = ha.devices?.() || [];
        const switches = ha.switches?.() ?? [];
        const place = (floor: Plan): void => {
          autoPlace(floor, devices, entity => ha.entity(entity));
          autoBindSwitches(floor, deviceSwitches(floor, switches)); // its kettle's switch on its kettle (D-147)
        };
        if (hasStoreys(ed.plan)) {
          const shown = shownStorey(ed.plan).id;
          let next = ed.plan;
          for (const floor of storeysOf(next)) {
            next = withStoreyShown(next, floor.id);
            place(next);
          }
          ed.setPlan(withStoreyShown(next, shown), {fit: false});
        } else place(ed.plan);
      }
      ed.setMode('rooms');
      ed.setTool('select');
      const u = home.underlay;
      if (u) {
        await ed.underlay.set(u.src, {place: () => ed.underlay.match(...u.match)});
        ed.underlay.opacity = 0.5;
        ed.underlay.save();
      } else await ed.underlay.clear();
      ed.amend();
      ed.mode.refresh?.();
      ed.fit();
      setPage(page);
      // the showcase presents every home in its light (D-116)
      if (SHOWCASE) ed.showcaseLight();
      // a home is most often opened “just to look” — say right away that your own plan is safe
      // shown in “Preview” too: the home opens in it
      if (kept && !SHOWCASE)
        ed.banner(
          t('“{0}” is open. Your plan is saved.', name),
          [
            [
              t('Restore my plan'),
              () => {
                ed.banner();
                swapPrev();
              },
            ],
            [t('Got it'), () => ed.banner(), true],
          ],
          null,
          {look: true},
        );
    } finally {
      quiet--;
      f.syncRoute();
      coverDown();
    }
  }

  // ---------- previous plan: a new plan does not erase the old one (start screen, “Open from file…”) ----------
  // Before replacement the plan and photo go into the backup slot; “Restore previous plan” (the ⌂ menu, start screen) swaps them —
  // it can be swapped back too. An empty plan and an untouched example are not saved: nothing to lose, and the real plan in the slot would be overwritten.
  // In HA the slot is HA's (previous: the plan with the photos of all its floors), so any browser brings it back and the
  // dashboard shows it while the new plan has no room; a home this browser kept before that (or while HA could not keep one)
  // is still brought back from here once HA keeps none.
  const PREV = 'home-twin-editor:prev';
  const readPrev = (): PrevSlot | null => {
    try {
      // what putPrev wrote in this browser; not checked
      return JSON.parse(localStorage.getItem(PREV) || 'null') as PrevSlot | null;
    } catch {
      return null;
    }
  };
  // a plan is an example while its rooms are those of an example: playing with one (furniture, lights) is not your work, so it never
  // takes the backup slot from your own plan; the rooms redrawn — it has become yours. A home of several floors is known by the
  // rooms of every floor, whichever is shown: another floor shown (or the top one, by the "Outside" step) is still the example,
  // where before it passed for your own plan and could take your plan's place in the backup slot.
  const roomsKey = (p: RoomsOfFloors): string => {
    if (!hasStoreys(p)) return JSON.stringify(p.rooms.map(room => room.polygon));
    const shown = shownStorey(p).id;
    const floors = storeysOf(p).map(floor => {
      const rooms =
        floor.id === shown ? p.rooms : (p.storeys?.find(storey => storey.id === floor.id)?.rooms ?? []);
      return rooms.map(room => room.polygon);
    });
    return JSON.stringify(floors);
  };
  const exKeys = examples.map(x => roomsKey(x.plan));
  const exampleOf = (p: RoomsOfFloors): RoomedExample | null => examples[exKeys.indexOf(roomsKey(p))] || null;
  const isDemo = (p: RoomsOfFloors): boolean => !!exampleOf(p);
  // A home opened from the gallery that is not an example (D-113) is played with the same way while its rooms are as
  // published: its rooms' fingerprint is kept (PUBLISHED_OPENED). It is not an example otherwise: it has no address of its
  // own, and Back does not swap it for your plan.
  function fingerprint(p: RoomsOfFloors): string {
    const text = roomsKey(p);
    let hash = 0x811c9dc5; // FNV-1a, 32 bits
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(36) + '.' + text.length.toString(36);
  }
  function openedPublished(): string[] {
    try {
      // what rememberPublished wrote in this browser: a list of strings
      const list: unknown = JSON.parse(localStorage.getItem(PUBLISHED_OPENED) || '[]');
      return Array.isArray(list) ? list.filter(key => typeof key === 'string') : [];
    } catch {
      return [];
    }
  }
  function rememberPublished(p: RoomsOfFloors): void {
    const key = fingerprint(p);
    const others = openedPublished().filter(other => other !== key);
    const list = [key, ...others].slice(0, PUBLISHED_OPENED_MAX);
    try {
      localStorage.setItem(PUBLISHED_OPENED, JSON.stringify(list));
    } catch {}
  }
  function isPublished(p: RoomsOfFloors): boolean {
    return p.rooms.length > 0 && openedPublished().includes(fingerprint(p));
  }
  const isPlaything = (p: RoomsOfFloors): boolean => isDemo(p) || isPublished(p);
  const worth = (): boolean => (anyRooms(ed.plan) || ed.underlay.ready) && !isPlaything(ed.plan);
  // a ready photo is placed: a and b are there
  const photoOf = (u: Underlay): UnderlayPlace | null =>
    u.ready ? {a: [...u.a!], b: [...u.b!], opacity: u.opacity, visible: u.visible} : null;
  // into the slot goes what is current; false — nothing to save or it failed (then the slot is left alone)
  async function putPrev(plan: Plan, photo: UnderlayPlace | null, src: string | null): Promise<boolean> {
    try {
      localStorage.setItem(PREV, JSON.stringify({plan, photo}));
    } catch {
      return false;
    }
    await (photo ? idb('put', 'prev-underlay', src) : idb('del', 'prev-underlay')).catch(() => {});
    return true;
  }
  async function keepPrev(): Promise<boolean> {
    let ok = false;
    if (worth()) {
      ok =
        (!!previous && (await previous.keep())) ||
        (await putPrev(ed.plan, photoOf(ed.underlay), ed.underlay.src));
    }
    syncPrev();
    return ok;
  }
  const hasPrev = (): boolean => !!previous?.known() || !!readPrev()?.plan;
  f.keepPrev = keepPrev; // a new home from the AI build replaces the plan open now (ai-build.ts)
  function syncPrev(): void {
    const on = hasPrev();
    document.querySelectorAll<HTMLElement>('[data-a=prev]').forEach(b => (b.hidden = !on));
  }
  // the home HA keeps becomes the plan, its photos too; the plan open now takes its place
  async function swapInHa(store: PreviousStore): Promise<void> {
    const answer = await store.swap(worth());
    syncPrev();
    // HA's plan after the swap; not checked beyond its list of rooms, setPlan migrates the rest
    const plan = answer as PlanInput | null;
    if (!plan || !Array.isArray(plan.rooms)) return;
    ed.photosOf(migrate(plan));
    ed.underlay.forget();
    await ed.underlay.load();
    hideStart();
    ed.banner();
    ed.setLook?.(false);
    ed.setTool?.('select');
    ed.setPlan(plan);
    f.resume();
    ed.draw();
  }
  async function swapPrev(): Promise<void> {
    if (previous?.known()) return swapInHa(previous);
    const prev = readPrev();
    if (!prev?.plan) return;
    // the image putPrev stored with the slot's photo
    const src = (prev.photo ? await idb('get', 'prev-underlay').catch(() => null) : null) as string | null;
    const cur = {plan: ed.plan, photo: photoOf(ed.underlay), src: ed.underlay.src};
    if (worth()) await putPrev(cur.plan, cur.photo, cur.src);
    else {
      localStorage.removeItem(PREV);
      await idb('del', 'prev-underlay').catch(() => {});
    }
    // src is read only for a slot with a photo
    const photo = prev.photo as UnderlayPlace;
    if (src)
      await ed.underlay.set(src, {
        place: () =>
          Object.assign(ed.underlay, {
            a: photo.a,
            b: photo.b,
            opacity: photo.opacity,
            visible: photo.visible,
          }),
      });
    else await ed.underlay.clear();
    // your plan comes back where you worked on it, not in “Preview” (an example opens in it)
    hideStart();
    ed.banner();
    ed.setLook?.(false);
    ed.setTool?.('select');
    ed.setPlan(prev.plan);
    f.resume();
    syncPrev();
  }
  f.swapPrev = swapPrev;
  f.hasPrev = hasPrev;
  // what HA keeps is read once at the start: the buttons follow
  void previous?.refresh().then(syncPrev);
  f.isYours = p => anyRooms(p) && !isPlaything(p);
  $('start')
    .querySelectorAll<HTMLElement>('[data-a=prev]')
    .forEach(button => (button.onclick = () => swapPrev()));
  // the mode and wizard step — as this plan had last time (at startup and after “Restore previous plan”)
  f.resume = () => {
    const w = ed.wizard.get(ed.plan.id);
    ed.setMode(
      w?.lights ? 'lights' : w?.furn ? 'furniture' : w?.dev ? 'devices' : w?.sens ? 'sensors' : 'rooms',
    );
    if (w?.fin) ed.path.finale();
    else if (w?.askDev) ed.path.askDevices();
    else if (w?.ask) ed.path.ask();
  };

  // ---------- size from the area in the documents (D-038) ----------
  // Instead of measuring a wall — one number: the apartment area. From the first rectangle (it still includes walls and empty corners) the plan with
  // the photo is sized approximately; once rooms are split and named — exactly, by the sum of rooms without balconies and shafts.
  // “Don't know” — scale by a wall, as before. Once the scale is set by a wall, the area no longer touches it.
  // The area dialog: when a photo is uploaded, at the start of “Draw from scratch” and via “Back” from the first steps (to fix the area). If rooms already exist —
  // the size comes from them right away, the step stays the same. Without a photo “Don't know” means draw by eye (sizes show at the cursor). Whether a balcony counts in the documented area differs from country to country — a checkbox,
  // ticked by default (D-112), the last choice is remembered.
  const BALC = 'home-twin-editor:docBalcony';
  f.askArea = ({fromBack = false, floors = false, after} = {}) => {
    const has = ed.plan.rooms.length > 0;
    const photo = ed.underlay.ready;
    // a new home: how many floors it has is asked here too (D-145), one floor picked unless Home Assistant has more
    const asksFloors = floors && !has && !hasStoreys(ed.plan);
    const suggested = suggestedFloors(ed);
    const pick: FloorPick = {count: suggested.count, basement: suggested.basement};
    // A flat or a house (plan.dwelling), asked with the floors: a house has the "Outside" step, its roof. Until it is
    // picked it follows the floors: a house from two floors on or with a basement, else a flat, as most homes drawn are.
    let dwelling: Dwelling = suggested.count > 1 || suggested.basement ? 'house' : 'flat';
    let dwellingPicked = false;
    // a home of several floors: the area of the floor being drawn, not the whole home's
    const severalNow = (): boolean => (asksFloors ? pick.count > 1 || pick.basement : hasStoreys(ed.plan));
    // the floor drawn first is the ground one: the last but the basement in the names, which go from the top down
    const floorNow = (): string =>
      asksFloors ? pickedFloorNames(ed, pick)[pick.count - 1] : shownStorey(ed.plan).name;
    const title = (): string => (severalNow() ? t('Floor area: {0}', floorNow()) : t('Floor area'));
    // floors still to draw besides this one: their areas are asked when they are started (storeys-ui.ts startFloor)
    const othersToDraw = (): boolean =>
      asksFloors
        ? pick.count > 1 || pick.basement
        : (ed.plan.storeys ?? []).some(storey => storey.rooms.length === 0);
    const lead = (): string => {
      if (severalNow() && othersToDraw())
        return t("Only this floor. We'll ask about the other floors when we get to them.");
      return severalNow()
        ? t(
            "Only this floor, not the whole home. We'll set the scale by it; you can refine it later using a wall length.",
          )
        : t(
            "We'll estimate the scale from the documented floor area. You can refine it later using a wall length.",
          );
    };
    // Home Assistant's floor under the ground: said to be the basement, unless its name says so itself
    const basementLabel = (name: string): string =>
      name.trim().toLowerCase() === t('Basement').toLowerCase() ? name : `${t('Basement')}: ${name}`;
    // Each choice of floors: the home drawn small with that many floors (and the basement when it is ticked), the floor drawn
    // first filled: the ground floor, the one the area below is asked for.
    const tile = (count: number): string => {
      const basement = pick.basement ? 1 : 0;
      return `${floorGlyph(count + basement, count - 1, basement, 36)}<span class="storey-n">${count}</span>`;
    };
    // A basement can be ticked for a house (picked as one, or of two floors or more), and is ticked already when Home
    // Assistant has a floor under the ground; a flat of one floor is not asked about one.
    const basementOffered = (): boolean =>
      !!suggested.haBasement || pick.count > 1 || pick.basement || dwelling === 'house';
    const basementRow = `<label class="area-balc area-basement"${basementOffered() ? '' : ' hidden'}><input type="checkbox"${pick.basement ? ' checked' : ''}>${esc(suggested.haBasement ? basementLabel(suggested.haBasement) : t('Basement'))}</label>`;
    const dwellingButton = (kind: Dwelling, glyph: 'building' | 'house', label: string): string =>
      `<button type="button" data-dw="${kind}" aria-pressed="${dwelling === kind}">${icon(glyph, 18)}<span>${esc(label)}</span></button>`;
    const floorsRow = asksFloors
      ? `<div class="area-floors"><b class="area-title">${esc(t('Flat or house?'))}</b>
      <div class="area-dwelling" role="group" aria-label="${esc(t('Flat or house?'))}">${dwellingButton('flat', 'building', t('Flat|home'))}${dwellingButton('house', 'house', t('House'))}</div>
      <b class="area-title">${esc(t('How many floors?'))}</b>
      <div class="storey-count" role="group" aria-label="${esc(t('Floors'))}">${[1, 2, 3, 4]
        .map(
          count =>
            `<button type="button" data-n="${count}" aria-pressed="${count === pick.count}" aria-label="${esc(t('{0, plural, one {# floor} other {# floors}}', count))}">${tile(count)}</button>`,
        )
        .join('')}</div>${basementRow}</div>`
      : '';
    const box = el(`<div class="keys area-ask"><form class="keys-box glass area-box">
      ${floorsRow}<b class="area-title area-main">${esc(title())}</b><p class="area-lead">${esc(lead())}</p>
      <label class="area-in"><input inputmode="decimal" autocomplete="off" placeholder="62" aria-label="${esc(title())}" aria-describedby="area-error"><span>${esc(t(' m²').trim())}</span></label>
      <p id="area-error" class="field-error" role="alert" hidden>${esc(t('Enter an area from 5 to 5000 m², for example 62.5.'))}</p>
      <label class="area-balc"><input type="checkbox">${esc(t('Balcony is included in the area'))}</label>
      <div class="area-btns"><button type="button" class="soft" data-a="wall">${esc(photo ? t("Don't know — use a wall") : t("Don't know — draw by eye"))}</button><button class="primary">${esc(t('Next'))}</button></div></form></div>`);
    document.body.append(box);
    const inp = find<HTMLInputElement>(box, '.area-in input');
    const bal = find<HTMLInputElement>(box, '.area-balc:not(.area-basement) input');
    // another count of floors: the area asked is the ground floor's from two floors on, and says so at once; the tiles drawn
    // again (the basement is in every one of them), the basement offered from two floors on
    const basementBox = box.querySelector<HTMLElement>('.area-basement');
    const floorsPicked = (): void => {
      for (const button of box.querySelectorAll<HTMLButtonElement>('.storey-count [data-n]')) {
        const count = Number(button.dataset.n);
        button.setAttribute('aria-pressed', String(count === pick.count));
        button.innerHTML = tile(count);
      }
      if (basementBox) basementBox.hidden = !basementOffered();
      if (!dwellingPicked) dwelling = pick.count > 1 || pick.basement ? 'house' : 'flat';
      for (const button of box.querySelectorAll<HTMLButtonElement>('.area-dwelling [data-dw]'))
        button.setAttribute('aria-pressed', String(button.dataset.dw === dwelling));
      balconyShown();
      find(box, '.area-main').textContent = title();
      find(box, '.area-lead').textContent = lead();
      inp.setAttribute('aria-label', title());
    };
    for (const button of box.querySelectorAll<HTMLButtonElement>('.storey-count [data-n]')) {
      button.onclick = () => {
        pick.count = Number(button.dataset.n);
        floorsPicked();
        inp.focus();
      };
    }
    for (const button of box.querySelectorAll<HTMLButtonElement>('.area-dwelling [data-dw]')) {
      button.onclick = () => {
        dwelling = button.dataset.dw === 'house' ? 'house' : 'flat';
        dwellingPicked = true;
        floorsPicked();
      };
    }
    const basement = box.querySelector<HTMLInputElement>('.area-basement input');
    if (basement) {
      basement.onchange = () => {
        pick.basement = basement.checked;
        floorsPicked();
      };
    }
    const form = find<HTMLFormElement>(box, 'form');
    if (ed.plan.docArea) inp.value = num(ed.plan.docArea);
    // ticked unless the plan or the last choice says otherwise: most documented areas the users bring include the balcony
    let lastBalcony: string | null = null;
    try {
      lastBalcony = localStorage.getItem(BALC);
    } catch {
      // storage blocked: as if never chosen
    }
    bal.checked = ed.plan.docBalcony ?? lastBalcony !== '0';
    // a balcony is a flat's: a house (two floors or more, or a floor added to a home) is not asked about one (the walks of
    // 12.12: "Balcony is included", ticked, on a house's ground floor and on a basement), and its area never takes one off
    const house = (): boolean =>
      hasStoreys(ed.plan) ||
      pick.count > 1 ||
      (asksFloors ? dwelling === 'house' : dwellingOf(ed.plan) === 'house');
    const balconyLabel = find(box, '.area-balc:not(.area-basement)');
    const balconyShown = (): void => {
      balconyLabel.hidden = house();
    };
    balconyShown();
    // a dialog: the editor under it sleeps while it is open
    const held = holdFocus(box, {first: inp});
    const closeBox = (): void => {
      held.release();
      box.remove();
    };
    // the dialog goes on with the setup: the floors picked are made first, the area is then the ground floor's
    const goOn = (): void => {
      closeBox();
      if (!asksFloors) return;
      ed.plan.dwelling = dwelling;
      makeFloors(ed, pick);
    };
    setTimeout(() => {
      inp.focus();
      inp.select();
    });
    const wall = (): void => {
      goOn();
      if (!photo) {
        if (!has) scratchStep();
        return;
      }
      has ? f.calibrate() : f.calibrate({step: true});
    };
    find(box, '[data-a=wall]').onclick = wall;
    // Esc: on upload — “Don't know”, when editing or opened by the outline step's Back — just close
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (has || fromBack) {
          closeBox();
          after?.();
        } else wall();
      }
    });
    inp.oninput = () => {
      inp.removeAttribute('aria-invalid');
      find(box, '#area-error').hidden = true;
    };
    form.onsubmit = e => {
      e.preventDefault();
      const raw = inp.value.trim().replace(',', '.');
      const v = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
      if (!(v >= 5 && v <= 5000)) {
        inp.setAttribute('aria-invalid', 'true');
        find(box, '#area-error').hidden = false;
        inp.focus();
        return;
      }
      goOn();
      ed.plan.docArea = v;
      ed.plan.docBalcony = bal.checked && !house();
      if (!house()) localStorage.setItem(BALC, bal.checked ? '1' : '0');
      delete ed.plan.scaleBy;
      // rooms are not named yet — after naming, the size is refined without the balcony
      if (has) {
        // `after` goes on by itself (a floor then moved into place): nothing is told in between
        ed.fitArea?.('rooms', {tell: !after, commit: false});
        if (OUTLINE_STEPS.includes(ed.path.cur())) ed.plan.scaleBy = 'rect';
        ed.commit();
        after?.();
        return;
      }
      ed.commit();
      if (!photo) {
        scratchStep();
        return;
      }
      afterCalibration();
    };
  };
  ed.askArea = o => f.askArea(o);
  ed.showStart = () => f.showStart({canContinue: true});
  // balcony, loggia, terrace (in ten languages) — not included in the area unless “included” is checked (plan.docBalcony)
  const OUT =
    /балкон|лодж|террас|balcon|balkon|loggia|terras|balcón|terraza|terrazzo|taras|varanda|sacada|terraço|阳台|露台/i;
  // room area without its share of walls: inner walls take WALL.inner off each side of the outline
  const net = (r: Room): number => {
    const p = r.polygon;
    let per = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      per += Math.hypot(q[0] - p[i][0], q[1] - p[i][1]);
    }
    return Math.abs(area(p)) - per * WALL.inner;
  };
  // the rooms the documented area counts: no shaft, no balcony unless it is included
  const countedRooms = (p: Plan): Room[] =>
    p.rooms.filter(
      r =>
        !r.solid && (p.docBalcony || !OUT.test((r.name || '') + ' ' + (r.area ? ed.areaName(r.area) : ''))),
    );
  // After a scale from a wall: the rooms' area against the documents', when it is off by more than AREA_CHECK_SHARE (12.12:
  // a wall measured on its outer faces made every room 9% too long and nothing said so); null when it agrees or is not known.
  const areaCheck = (): string | null => {
    const p = ed.plan;
    const A = p.docArea;
    if (!A || p.rooms.length < 2) return null;
    const S = countedRooms(p).reduce((sum, r) => sum + net(r), 0);
    if (S < 1 || Math.abs(S / A - 1) <= AREA_CHECK_SHARE) return null;
    return t(
      'Rooms add up to {0} m², your documents say {1} m²: a part not drawn yet, or the wall measured on its outer faces?',
      Math.round(S),
      A,
    );
  };
  // by: 'rect' — from the first rectangle (~80% of it is living space), 'rooms' — from the rooms; returns the factor or 0
  // tell — say that sizes were adjusted (the user fixed the area themselves); refinement during the wizard is silent (the owner)
  ed.fitArea = (by, {commit = true, tell = false} = {}) => {
    const p = ed.plan;
    const A = p.docArea;
    if (!A || p.scaleBy === 'wall' || p.scaleBy === 'floor' || (p.scaleBy === 'rooms' && by === 'rect'))
      return 0;
    const rs = countedRooms(p);
    let S = rs.reduce((s, r) => s + (by === 'rect' ? Math.abs(area(r.polygon)) : net(r)), 0);
    if (by === 'rect') S *= OUTLINE_LIVING_SHARE;
    if (S < 1) return 0;
    const k = Math.sqrt(A / S);
    p.scaleBy = by;
    if (Math.abs(k - 1) < 0.005) {
      if (commit) ed.commit();
      return 1;
    }
    const xs = p.rooms.flatMap(r => r.polygon.map(q => q[0]));
    const ys = p.rooms.flatMap(r => r.polygon.map(q => q[1]));
    const c: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    ed.history.captureExtra();
    scalePlan(p, c, k);
    if (ed.underlay.ready) {
      ed.underlay.turn(c, 0, k);
      ed.underlay.save();
    }
    const [X, Y] = ed.v.S(c);
    ed.v.zoomAt(X, Y, 1 / k); // everything stays in place on screen — only the sizes change
    if (commit) ed.commit();
    if (tell && Math.abs(k - 1) > 0.02)
      ed.banner(t('Sizes fitted to {0} m² from your documents.', A), [
        [
          t('Set scale from a wall'),
          () => {
            ed.banner();
            f.calibrate();
          },
        ],
        [t('Got it'), () => ed.banner(), true],
      ]);
    return k;
  };

  // ---------- aligning the plan photo: two clicks and a length ----------
  f.calibrate = ({step} = {}) => {
    if (!ed.underlay.ready) {
      f.pickUnderlay();
      return;
    }
    // opened from a step's card (the outline's "Set scale from a wall"), its tool is back after it
    const toolBefore = ed.tool;
    const toolBack = (): void => {
      if (!step && toolBefore !== 'select') ed.setTool(toolBefore);
    };
    ed.setTool('select');
    ed.setMain('plan');
    ed.history.captureExtra();
    const pts: Point[] = [];
    let hover: Point | null = null;
    let tilt = 0;
    let rescale: {k: number; c: Point} | null = null;
    const undoTilt = (): void => {
      ed.underlay.turn(ed.underlay.center(), -tilt);
      tilt = 0;
      ed.underlay.save();
      ed.draw();
    };
    const finish = (): void => {
      ed.capture = null;
      toolBack();
      ed.plan.scaleBy = 'wall';
      ed.draw();
      const k = rescale?.k;
      if (k && ed.plan.rooms.length && Math.abs(k - 1) > 0.02) {
        const x = Math.round((k > 1 ? k : 1 / k) * 100) / 100;
        ed.banner(
          k > 1
            ? t('The photo is now {0}× larger. Rescale rooms?', x)
            : t('The photo is now {0}× smaller. Rescale rooms?', x),
          [
            [
              t('No thanks'),
              () => {
                ed.commit();
                ed.banner();
                ed.fit();
              },
            ],
            [
              t('Rescale'),
              () => {
                scalePlan(ed.plan, rescale!.c, k); // k came from rescale
                ed.commit();
                const off = areaCheck();
                if (off) ed.banner(off, [[t('Got it'), () => ed.banner(), true]]);
                else ed.banner();
                ed.fit();
              },
              true,
            ],
          ],
        );
        return;
      }
      ed.commit();
      // The photo grew or shrank round the first corner clicked: the view does the opposite there, so the part of the sheet
      // the user zoomed in on to click the wall stays on screen as it was (the walks of 13.12: the view jumped back to the
      // whole sheet at 100 %, and they zoomed in again for the outline). A scale with no rescale to say fits the plan.
      if (rescale) {
        const [cornerX, cornerY] = ed.v.S(rescale.c);
        ed.v.zoomAt(cornerX, cornerY, 1 / rescale.k);
        ed.draw();
      } else ed.fit();
      const tilted = Math.abs(tilt) > 0.002;
      if (step) afterCalibration();
      else
        ed.banner(areaCheck() ?? t('Scale set.'), [
          ...((tilted
            ? [
                [
                  t('Undo straightening'),
                  () => {
                    undoTilt();
                    ed.banner();
                  },
                ],
              ]
            : []) satisfies BannerItem[]),
          [t('Got it'), () => ed.banner(), true],
        ]);
    };
    ed.banner(
      // plans give a room's sizes between the walls' inner faces (12.12: one measured on the outer faces, 9% off)
      t('Click the two inner corners of a wall whose length you know.'), // the step number is in the path bar
      [
        ...(step ? ed.wizBtns() : []),
        [
          step ? t('Skip') : t('Cancel'),
          () => {
            ed.capture = null;
            toolBack();
            step ? afterCalibration() : ed.banner();
            ed.draw();
          },
        ],
      ],
      ed.aim.photo,
    );
    ed.capture = {
      down(p, e) {
        if (pts.length >= 2) return;
        pts.push(ed.underlay.toImage(p));
        ed.draw();
        // second click: the photo is straightened along this wall right away (apartment walls are almost always at right angles), then the length
        if (pts.length === 2) {
          tilt = ed.underlay.straighten(pts[0], pts[1]);
          ed.draw();
          ed.ask(e.offsetX, e.offsetY, t('Length, cm'), '', {
            type: 'len',
            // the photo is placed (ready above): a is there
            ok: m => {
              const k0 = Math.hypot(...ed.underlay.a!);
              ed.underlay.calibrate(pts[0], pts[1], m);
              rescale = {k: Math.hypot(...ed.underlay.a!) / k0, c: ed.underlay.toWorld(pts[0])};
              finish();
            },
            cancel: () => {
              if (Math.abs(tilt) > 1e-6) ed.underlay.turn(ed.underlay.center(), -tilt);
              tilt = 0;
              pts.length = 0;
              ed.draw();
            },
          });
        }
      },
      move(p) {
        hover = p;
        ed.draw();
      },
      // the first corner is this press's own when it is the only one (the second one asks the length at once)
      drop() {
        if (pts.length === 1) pts.length = 0;
        ed.draw();
      },
      cancel() {
        ed.capture = null;
        toolBack();
        ed.banner();
        ed.draw();
      },
      draw() {
        const w = pts.map(z => ed.underlay.toWorld(z));
        if (pts.length === 1 && hover) w.push(hover);
        if (w.length === 2) {
          ed.v.path(w, false);
          ed.v.ctx.strokeStyle = '#e63c8c';
          ed.v.ctx.lineWidth = 2;
          ed.v.ctx.stroke();
        }
        w.forEach(q => ed.v.dot(q, 5, '#e63c8c'));
      },
    };
    ed.v.cv.style.cursor = 'crosshair';
  };
  // ---------- photo rotation knob (D-040) ----------
  // On the “Outline” and “Rooms” steps (the apartment is not split yet — the photo under it can be rotated) there is a knob above the photo: drag it —
  // the photo rotates around its center, with a grid on top so walls line up with the lines; the angle is at the cursor. It snaps to
  // “straight along the plan lines” (tiltOf) and right angles from it; Shift — no snapping. After that — “Rotate plan with photo”.
  const knob: {drag: KnobDrag | null; straight: number | null; src: string | null} = {
    drag: null,
    straight: null,
    src: null,
  };
  const knobOn = (): boolean => {
    const u = ed.underlay;
    return (
      u.ready &&
      u.visible &&
      ed.mode === ed.modes.rooms &&
      !ed.capture &&
      (ed.plan.rooms.length === 0 || (ed.plan.rooms.length === 1 && OUTLINE_STEPS.includes(ed.path?.cur?.())))
    );
  };
  const knobGeo = (): {m: CanvasPoint; k: CanvasPoint; out: boolean} => {
    const u = ed.underlay;
    const cs = u.corners().map(q => ed.v.S(q));
    const c = ed.v.S(u.center());
    let bi = 0;
    let by = Infinity;
    for (let i = 0; i < 4; i++) {
      const m = (cs[i][1] + cs[(i + 1) % 4][1]) / 2;
      if (m < by) {
        by = m;
        bi = i;
      }
    }
    const a = cs[bi];
    const b = cs[(bi + 1) % 4];
    const m: CanvasPoint = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const dx = m[0] - c[0];
    const dy = m[1] - c[1];
    const L = Math.hypot(dx, dy) || 1;
    let k: CanvasPoint = [m[0] + (dx / L) * 30, m[1] + (dy / L) * 30];
    const out = k[1] < 72 || k[1] > ed.v.h - 90 || k[0] < 20 || k[0] > ed.v.w - 20; // that side is off screen — the knob sits at the edge
    if (out) k = [Math.max(20, Math.min(ed.v.w - 20, k[0])), Math.max(72, Math.min(ed.v.h - 90, k[1]))];
    return {m, k, out};
  };
  const straightOf = (): number | null => {
    const u = ed.underlay;
    if (knob.src !== u.src) {
      knob.src = u.src;
      knob.straight = tiltOf(u.img!); // the knob is pressed only on a placed photo
    }
    return knob.straight;
  };
  // The knob is a button over the plan (above the step hint frame, below the card); the grid, the dashed line to the photo and the angle are on the canvas.
  const kb = el(
    `<button class="knob" type="button" hidden title="${esc(t('Rotate photo'))}">${icon('rotate', 15)}</button>`,
  );
  $('pane-plan').append(kb);
  const kmove = (e: PointerEvent): void => {
    const d = knob.drag;
    if (!d) return;
    const r = ed.v.cv.getBoundingClientRect();
    const u = ed.underlay;
    const p = ed.v.W([e.clientX - r.left, e.clientY - r.top]);
    let a = Math.atan2(p[1] - d.c[1], p[0] - d.c[0]) - d.a0;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (!e.shiftKey && knob.straight != null) {
      const Q = Math.PI / 2;
      const abs = d.ang0 + a;
      const st = knob.straight + Math.round((abs - knob.straight) / Q) * Q;
      if (Math.abs(abs - st) < 0.0044) a = st - d.ang0;
    }
    d.t = a;
    u.a = [...d.u0];
    u.b = [...d.b0];
    u.turn(d.c, a);
    ed.draw();
  };
  kb.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    kb.setPointerCapture(e.pointerId);
    const r = ed.v.cv.getBoundingClientRect();
    const u = ed.underlay;
    const c = u.center();
    const p = ed.v.W([e.clientX - r.left, e.clientY - r.top]);
    straightOf();
    knob.drag = {
      c,
      a0: Math.atan2(p[1] - c[1], p[0] - c[0]),
      // the knob shows only for a placed photo
      u0: [...u.a!],
      b0: [...u.b!],
      ang0: u.angle(),
      t: 0,
    };
    kb.classList.add('drag');
  });
  kb.addEventListener('pointermove', kmove);
  const kup = (): void => {
    if (!knob.drag) return;
    knob.drag = null;
    kb.classList.remove('drag');
    ed.underlay.save();
    ed.draw();
  };
  kb.addEventListener('pointerup', kup);
  kb.addEventListener('pointercancel', kup);
  ed.knob = {
    draw: () => {
      const on = (knobOn() && ed.role('plan') === 'main') || !!knob.drag;
      kb.hidden = !on;
      if (!on) return;
      const {ctx} = ed.v;
      const {m, k, out} = knobGeo();
      const d = knob.drag;
      kb.style.left = k[0] + 'px';
      kb.style.top = k[1] + 'px';
      ctx.save();
      if (d) {
        ctx.strokeStyle = pal.acc;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = ((ed.v.ox % 40) + 40) % 40; x < ed.v.w; x += 40) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, ed.v.h);
        }
        for (let y = ((ed.v.oy % 40) + 40) % 40; y < ed.v.h; y += 40) {
          ctx.moveTo(0, y);
          ctx.lineTo(ed.v.w, y);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (!out) {
        ctx.strokeStyle = pal.acc;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(m[0], m[1]);
        ctx.lineTo(k[0], k[1]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (d) dimLabel(ed.v, k[0], k[1] + 30, fmtDeg(d.t));
      ctx.restore();
    },
  };

  // Step 2: rectangle. A tilted photo gets a knob above it (ed.knob). No “Undo straightening” here (D-112): the step keeps only
  // Back; the photo is turned back by the knob or by “Rotate plan with photo” in the toolbar.
  function afterCalibration(): void {
    ed.setTool('rect');
    ed.step(
      `${drawRect(ed.plan)}<small>${t('Photo at an angle? Turn it by the circle above the photo.')}</small>`,
      // the scale from a wall at hand (12.12: a tester looked for it for 3 minutes in the menus)
      ed.underlay.ready ? [[t('Set scale from a wall'), () => f.calibrate()]] : [],
      ed.aim.photo,
      {id: 'rect'},
    );
  }
  // Signed angle, “+” is counterclockwise (as in Figma).
  const fmtDeg = (rad: number): string => {
    let d = (((rad * 180) / Math.PI + 540) % 360) - 180;
    d = Math.round(d * 10) / 10;
    if (d === -180) d = 180;
    return (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(d)) + '°';
  };
  const Q = Math.PI / 2;
  const nearestAxis = (a: number): number => Math.round(a / Q) * Q;
  // frame, rotation knob and angle label
  function drawFrame(c: Point[], h: Point, label: string): void {
    const {ctx} = ed.v;
    const m: Point = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
    ctx.strokeStyle = pal.acc;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ed.v.path(c);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(...ed.v.S(m));
    ctx.lineTo(...ed.v.S(h));
    ctx.stroke();
    ed.v.dot(h, 7, '#fff', pal.acc, 2);
    const [X, Y] = ed.v.S(h);
    dimLabel(ed.v, X, Y - 20, label);
  }
  const handleOf = (c: Point[], ctr: Point): Point => {
    const m = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
    const d = Math.hypot(m[0] - ctr[0], m[1] - ctr[1]) || 1;
    const k = 30 / ed.v.sc;
    return [m[0] + ((m[0] - ctr[0]) / d) * k, m[1] + ((m[1] - ctr[1]) / d) * k];
  };
  // ---------- rotate the whole plan together with the photo (button in the bottom panel) ----------
  // Scenario: uploaded a slightly crooked plan → rotated everything so the walls lie straight → draw on top.
  // Rotation only: the plan scale is real, and the hand tool can move the view.
  f.rotatePlan = () => {
    const ul = ed.underlay;
    const photo = ul.ready;
    const plan = (): Plan => ed.plan;
    const pts = [...plan().rooms.flatMap(r => r.polygon), ...(photo ? ul.corners() : [])];
    if (!pts.length) {
      ed.toolDone('rotate');
      ed.banner(t('Nothing to rotate: no photo or rooms.'), [[t('Got it'), () => ed.banner()]]);
      return;
    }
    ed.setMain('plan');
    ed.sel = {};
    ed.mode.refresh?.();
    ed.versions.mark('before', 'rotate');
    const xs = pts.map(p => p[0]);
    const ys = pts.map(p => p[1]);
    const pivot: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    ed.history.captureExtra();
    // a and b: the photo's placement (a ready photo has them); false without a photo
    const snap = {
      rooms: structuredClone(plan().rooms),
      furniture: structuredClone(plan().furniture),
      lights: structuredClone(plan().lights),
      a: photo && [...ul.a!],
      b: photo && [...ul.b!],
    };
    const photo0 = photo ? Math.atan2((snap.a as Point)[1], (snap.a as Point)[0]) : 0;
    let th = 0;
    let op: {p0: Point; th0: number; a0: number; moved?: boolean} | null = null;
    let cursor: Point | null = null;
    const apply = (angle: number): void => {
      th = angle;
      plan().rooms = structuredClone(snap.rooms);
      plan().furniture = structuredClone(snap.furniture);
      plan().lights = structuredClone(snap.lights);
      rotatePlan(plan(), pivot, th);
      if (photo) {
        ul.a = [...(snap.a as Point)];
        ul.b = [...(snap.b as Point)];
        ul.turn(pivot, th);
      }
      ed.update();
    };
    // snaps to 90° and to the position where the photo is straight
    const snapTh = (angle: number): number => {
      for (const q of [nearestAxis(angle), ...(photo ? [nearestAxis(photo0 + angle) - photo0] : [])])
        if (Math.abs(angle - q) < 0.044) return q;
      return angle;
    };
    // the view is not touched on entry or exit: only the user moves the plan
    const finish = (keep: boolean): void => {
      if (!keep) apply(0);
      ed.capture = null;
      ed.toolDone('rotate');
      ed.banner();
      ed.v.cv.style.cursor = '';
      if (photo) ul.save();
      if (Math.abs(th) > 1e-6) {
        // a floor built by AI keeps where it stands against where its build put it (core/floor-build.ts)
        const source = ed.plan.source;
        if (keep && source?.shift)
          ed.plan.source = {...source, ...placeAfter(placeOf(source), {turn: th, pivot})};
        ed.commit();
      } else ed.draw();
    };
    ed.banner(t('Drag to rotate the plan with the photo. Click to finish, Esc to cancel.'));
    const near = (p: Point, q: Point, r: number): boolean =>
      Math.hypot(p[0] - q[0], p[1] - q[1]) * ed.v.sc < r;
    // like rotation in Blender and SketchUp: no frame; center, a line to the cursor, an arc and the angle
    let raw: number | null = null;
    let spinT: ReturnType<typeof setTimeout> | undefined;
    const spinEnd = (): void => {
      raw = null;
    };
    ed.capture = {
      kind: 'rotate-plan',
      dragCursor: () => 'grabbing',
      spin(d) {
        if (raw == null) raw = th;
        raw += d;
        apply(snapTh(raw));
        clearTimeout(spinT);
        spinT = setTimeout(spinEnd, 300);
      },
      spinEnd,
      down(p) {
        op = {p0: p, th0: th, a0: Math.atan2(p[1] - pivot[1], p[0] - pivot[0])};
      },
      move(p, e) {
        cursor = p;
        ed.v.cv.style.cursor = op?.moved ? 'grabbing' : 'grab';
        if (!op) {
          ed.draw();
          return;
        }
        if (!op.moved && !near(p, op.p0, 3)) op.moved = true;
        if (!op.moved || near(p, pivot, 24)) return;
        let angle = op.th0 + Math.atan2(p[1] - pivot[1], p[0] - pivot[0]) - op.a0;
        if (!e.shiftKey) angle = snapTh(angle);
        apply(angle);
      },
      up() {
        const o = op;
        op = null;
        if (o && !o.moved) finish(true);
        else ed.draw();
      },
      drop() {
        if (op) apply(op.th0);
        op = null;
        ed.draw();
      },
      cancel: () => finish(false),
      done: () => finish(true),
      draw() {
        const {ctx} = ed.v;
        const [X, Y] = ed.v.S(pivot);
        ctx.strokeStyle = pal.acc;
        ctx.fillStyle = pal.acc;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(X, Y, 5, 0, 7);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(X - 11, Y);
        ctx.lineTo(X - 7, Y);
        ctx.moveTo(X + 7, Y);
        ctx.lineTo(X + 11, Y);
        ctx.moveTo(X, Y - 11);
        ctx.lineTo(X, Y - 7);
        ctx.moveTo(X, Y + 7);
        ctx.lineTo(X, Y + 11);
        ctx.stroke();
        if (op?.moved && cursor) {
          const [CX, CY] = ed.v.S(cursor);
          const r = Math.min(70, Math.hypot(CX - X, CY - Y));
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(X, Y);
          ctx.lineTo(CX, CY);
          ctx.stroke();
          ctx.setLineDash([]);
          // arc from the initial direction to the current one (on screen y points down — angles have the opposite sign)
          const a1 = -op.a0;
          const a2 = -(op.a0 + th - op.th0);
          ctx.beginPath();
          ctx.arc(X, Y, r, Math.min(a1, a2), Math.max(a1, a2));
          ctx.lineWidth = 2;
          ctx.stroke();
          dimLabel(ed.v, CX + 28, CY - 18, fmtDeg(th));
        } else if (Math.abs(th) > 1e-6) dimLabel(ed.v, X, Y - 24, fmtDeg(th));
      },
    };
    ed.draw();
  };

  // ---------- plan photo frame: move, rotate, scale (button in the “Background” row) ----------
  // Photo only — when rooms are already drawn and the photo under them has shifted. Like an image in Figma:
  // drag inside — move, the knob above the top edge — rotate (snaps to 90°), corners — scale.
  f.moveUnderlay = () => {
    const ul = ed.underlay;
    if (!ul.ready) return;
    ed.setTool('select');
    ed.setMain('plan');
    let op: UnderlayOp | null = null;
    // the view is not touched: only the user moves the plan
    const done = (): void => {
      ed.capture = null;
      ul.save();
      ed.banner();
      ed.v.cv.style.cursor = '';
      ed.mode.refresh?.();
      ed.draw();
    };
    ed.banner(t('Drag to move, outside the frame to rotate, corners to resize. Click to finish.'));
    const geo = (): {c: Point[]; ctr: Point; h: Point} => {
      const c = ul.corners();
      const ctr = ul.center();
      return {c, ctr, h: handleOf(c, ctr)};
    };
    const pick = (p: Point): UnderlayPart => {
      const g = geo();
      const near = (q: Point, r: number): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) * ed.v.sc < r;
      if (near(g.h, 12)) return 'rotate';
      if (g.c.some(q => near(q, 10))) return 'scale';
      return pointIn(p, g.c) ? 'move' : 'outside';
    };
    const resizeCursor = (p: Point): string => {
      const {ctr} = geo();
      return axisCursor([p[0] - ctr[0], p[1] - ctr[1]]);
    };
    let raw: number | null = null;
    let spinT: ReturnType<typeof setTimeout> | undefined;
    ed.capture = {
      dragCursor: () => (op?.k === 'scale' ? resizeCursor(op.p0) : op?.k === 'move' ? 'move' : 'grabbing'),
      // rotate gesture / two fingers: spin the photo around its center, snapping to the straight position
      spin(d) {
        const a = ul.angle();
        if (raw == null) raw = a;
        raw += d;
        let angle = raw;
        const q = nearestAxis(angle);
        if (Math.abs(angle - q) < 0.044) angle = q;
        ul.turn(ul.center(), angle - a);
        ed.draw();
        clearTimeout(spinT);
        spinT = setTimeout(() => {
          raw = null;
          ul.save();
        }, 300);
      },
      spinEnd() {
        raw = null;
        ul.save();
      },
      down(p) {
        // a click outside the photo — done (as in Figma: clicking empty space clears the selection)
        const g = geo();
        const k = pick(p);
        // a ready photo (checked above) is placed
        op = {
          k,
          p0: p,
          a: [...ul.a!],
          b: [...ul.b!],
          ctr: g.ctr,
          ang0: Math.atan2(p[1] - g.ctr[1], p[0] - g.ctr[0]),
          r0: Math.hypot(p[0] - g.ctr[0], p[1] - g.ctr[1]),
        };
      },
      move(p, e) {
        if (!op) {
          const k = pick(p);
          ed.v.cv.style.cursor =
            k === 'rotate' || k === 'outside' ? 'grab' : k === 'scale' ? resizeCursor(p) : 'move';
          return;
        }
        if (!op.moved && Math.hypot(p[0] - op.p0[0], p[1] - op.p0[1]) * ed.v.sc < 3) return;
        op.moved = true;
        ul.a = [...op.a];
        ul.b = [...op.b];
        if (op.k === 'move') ul.moveBy(p[0] - op.p0[0], p[1] - op.p0[1]);
        else if (op.k === 'rotate' || op.k === 'outside') {
          let th = Math.atan2(p[1] - op.ctr[1], p[0] - op.ctr[0]) - op.ang0;
          if (!e.shiftKey) {
            const abs = Math.atan2(op.a[1], op.a[0]) + th;
            const q = nearestAxis(abs);
            if (Math.abs(abs - q) < 0.044) th += q - abs;
          }
          ul.turn(op.ctr, th);
        } else ul.turn(op.ctr, 0, Math.max(0.05, Math.hypot(p[0] - op.ctr[0], p[1] - op.ctr[1]) / op.r0));
        ed.draw();
      },
      // a click on the photo without dragging — also done
      // a click without dragging — on the photo or outside — done
      up() {
        if (!op) return;
        const o = op;
        op = null;
        if (!o.moved && (o.k === 'move' || o.k === 'outside')) {
          done();
          return;
        }
        ul.save();
      },
      drop() {
        if (op) {
          ul.a = [...op.a];
          ul.b = [...op.b];
        }
        op = null;
        ed.draw();
      },
      cancel: done,
      draw() {
        const g = geo();
        const {ctx} = ed.v;
        drawFrame(g.c, g.h, fmtDeg(ul.angle()));
        ctx.strokeStyle = pal.acc;
        for (const q of g.c) {
          const [X, Y] = ed.v.S(q);
          ctx.fillStyle = '#fff';
          ctx.fillRect(X - 4, Y - 4, 8, 8);
          ctx.strokeRect(X - 4, Y - 4, 8, 8);
        }
      },
    };
  };
  // ---------- the “⋯” menu ----------
  // On the left — the file menu (under the home name), on the right — settings.
  const menus = [
    [$('brand-btn'), $('file-menu')],
    [$('menu-btn'), $('menu')],
  ];
  const closeMenus = (): void => menus.forEach(([, m]) => (m.hidden = true));
  // With the keyboard: the first item gets the focus, the arrows move, Escape closes and goes back to the button (keyboard.ts).
  for (const [btn, m] of menus) {
    menuKeys(m, btn, closeMenus);
    btn.onclick = e => {
      e.stopPropagation();
      const open = m.hidden;
      closeMenus();
      m.hidden = !open;
      ($('grid') as HTMLInputElement).checked = ed.grid; // the "Grid" checkbox
      ed.syncSettings?.();
      if (open) focusMenuStart(m);
    };
  }
  addEventListener('pointerdown', e => {
    // a pointer presses an element
    if (!(e.target as Element).closest('.menu,#brand-btn,#menu-btn')) closeMenus();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMenus();
  });
  const act: Record<string, () => void> = {
    new: () => f.showStart({canContinue: true}),
    keys: () => ed.showKeys(),
    download: () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(ed.plan, null, 1)], {type: 'application/json'}));
      a.download = 'plan.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    open: () => $('file-json').click(),
    wizard: () => {
      hideStart();
      // from Preview: its steps are on the plan, and Preview hides the wizard's card — “Run setup” seemed to do nothing (the owner)
      ed.setLook(false);
      ed.path.resume();
    },
    prev: () => swapPrev(),
    floor: () => {
      hideStart();
      ed.setLook(false);
      ed.floors?.askAdd();
    },
    versions: () => ed.showVersions(),
    board: () => f.addBoard(),
    star: () => openRepo(),
  };
  document.querySelectorAll<HTMLElement>('.menu [data-a]').forEach(
    b =>
      (b.onclick = () => {
        // an item chosen with the keyboard: the focus goes back to the menu's button, and a dialog the item opens returns it there
        const opener = menus.find(([, m]) => m.contains(b))?.[0];
        if (b.contains(document.activeElement)) opener?.focus({preventScroll: true});
        closeMenus();
        act[b.dataset.a!](); // the selector asks for data-a
      }),
  );
  syncPrev();
  // The floors of a home of several (D-145): the switcher at the right of the plan, drawn again whenever the plan changes.
  const floors = storeySwitcher(ed);
  ed.floors = floors;
  const updateBefore = ed.update;
  ed.update = () => {
    updateBefore();
    floors.render();
  };
  floors.render();
  // The whole home on a dashboard (D-059, in HA only): the Home Twin dashboard with the card, in the sidebar; there already — go there.
  // The menu item says which of the two it will do. Until the dashboard exists, Preview also has the button in plain sight
  // (styles.css shows it in Preview only); once it is made, only the menu has it (the owner).
  const boardBtn = find(document, '[data-a=board]');
  const boardTop = $('board-btn');
  const syncBoard = (): void => {
    const b = ed.ha.board;
    boardBtn.hidden = !b;
    boardTop.hidden = !b || b.exists();
    // the item's label is its last child
    if (b) boardBtn.lastChild!.textContent = b.exists() ? t('Open dashboard') : t('Add to dashboard');
  };
  f.syncBoard = syncBoard;
  // The statistics hear where the visitor's own home stands in the builder (visits.ts 'builder'): not an example's or a
  // published home's, and nothing before the outline is begun.
  watchBuilder(() => {
    const begun = anyRooms(ed.plan) || !!ed.plan.onboarding?.steps?.rect;
    if (!begun || isPlaything(ed.plan)) return null;
    const board = ed.ha.board;
    return builderNote(ed.plan, board ? board.exists() : null);
  });
  $('brand-btn').addEventListener('click', syncBoard);
  boardTop.onclick = () => f.addBoard();
  syncBoard();
  f.addBoard = async () => {
    const b = ed.ha.board;
    if (!b) return;
    if (b.exists()) {
      b.open();
      return;
    }
    const name = ed.plan.name || t('My home');
    // after the message — the summary again, if it was open: now without “Add to dashboard”
    const done = (): void => {
      if (ed.stepNow()?.o?.id === 'fin') ed.path.finale();
      else ed.banner();
    };
    try {
      await b.add(name);
      syncBoard();
      // the setup's last step done, the home in 3D: the moment to ask for a GitHub star, once (star-ask.ts)
      const star = starAskOnce();
      let message = t('Your home is on the dashboard “{0}” in the sidebar.', name);
      if (star) message += ' ' + star.sentence;
      // the message is seen in Preview too: its button is there
      ed.banner(
        message,
        [
          [t('Got it'), done],
          ...(star ? [star.link] : []),
          [
            t('Open|verb'),
            () => {
              done();
              b.open();
            },
            true,
          ],
        ],
        null,
        {look: true},
      );
    } catch (e) {
      const message = typeof e === 'object' && e !== null && 'message' in e ? e.message : undefined;
      ed.banner(
        t('Could not create the dashboard: {0}', message || String(e)),
        [[t('Got it'), () => ed.banner(), true]],
        null,
        {look: true},
      );
    }
  };
  $('grid').onchange = e => {
    ed.grid = (e.target as HTMLInputElement).checked; // the "Grid" checkbox
  };
  $('file-json').onchange = async e => {
    const input = e.target as HTMLInputElement; // the file field this handler is on
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let plan: Plan;
    try {
      plan = readPlan(await file.text());
    } catch (error) {
      const text = error instanceof NewerPlanError ? newerPlanText() : t("This isn't a plan file.");
      ed.banner(text, [[t('Got it'), () => ed.banner()]]);
      return;
    }
    await f.takePlan(plan, 'file');
  };
  // A home of one floor built by the AI (ai-build.ts): whether it is a flat or a house its plan does not tell, and the build
  // does not ask, so it is asked as the home opens, as the start asks it (askArea). A house has the "Outside" step, its roof;
  // Esc keeps it a flat. Either answer is the plan's, so it is not asked again; Settings changes it.
  f.askDwelling = () => {
    const button = (kind: Dwelling, glyph: 'building' | 'house', label: string): string =>
      `<button type="button" data-dw="${kind}">${icon(glyph, 18)}<span>${esc(label)}</span></button>`;
    const box =
      el(`<div class="keys area-ask"><div class="keys-box glass area-box" role="dialog" aria-label="${esc(t('Flat or house?'))}">
      <b class="area-title">${esc(t('Flat or house?'))}</b>
      <div class="area-dwelling" role="group">${button('flat', 'building', t('Flat|home'))}${button('house', 'house', t('House'))}</div>
      </div></div>`);
    document.body.append(box);
    const picked = (kind: Dwelling): void => {
      held.release();
      box.remove();
      ed.plan.dwelling = kind;
      ed.commit();
    };
    const held = holdFocus(box, {
      first: find<HTMLButtonElement>(box, '[data-dw=flat]'),
      onEscape: () => picked('flat'),
    });
    for (const choice of box.querySelectorAll<HTMLButtonElement>('[data-dw]'))
      choice.onclick = () => picked(choice.dataset.dw === 'house' ? 'house' : 'flat');
  };
  f.takePlan = async (plan, why) => {
    ed.versions.mark('before', why);
    // Another project has no photo in its JSON. The previous plan photo must not end up under the new home.
    if (plan.id !== ed.plan.id) {
      await keepPrev();
      await ed.underlay.clear();
    }
    ed.setPlan(plan);
    hideStart();
  };
  return f;
}
