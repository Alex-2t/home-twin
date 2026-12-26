// The window of a gear (D-162): what the 3D does when a room or a device is pressed on the dashboard. A gear stands on each card of
// “Customize panel” with something to press, on each device of its “Add to panel”, and in the bar of a room or a device picked in a
// step of the editor (press-gear.ts): one window, one setting. The home stands in the window, live: it is turned as it is to be
// seen, then saved. Also which way it turns there and how fast; “Try it” plays the press. There is no choice between an automatic view and one's own: whatever is changed makes it one's own, “Reset”
// gives the automatic one back (the owner, 2026-12-25). What a view is and where it is kept: core/press-view.ts.
//   Over the rooms stands the home itself (the floor, in a home of several): its home view, the one “Save view” of the editor saves
// too. It is no press: free as it always was, with no way of the turn and nothing to try.
//   The home in the window is the one 3D there is, moved into it by the panel (look.ts, view-loan.ts); on the page a picture of the
// home stands still meanwhile.
//   The first three are free. The editor checks for a package at the limit (press-package.ts). The dashboard never
// talks to our server, so it sends one to the editor for that check (mayCustomize).
import {t} from '../i18n/i18n.ts';
import {
  FREE_PRESS_VIEWS,
  mayCustomize,
  samePress,
  savedPresses,
  setPress,
  viewFromRoom,
  viewOnPlan,
} from '../core/press-view.ts';
import {shownStorey, storeyAsPlan} from '../core/storeys.ts';
import {icon} from '../look/icons.ts';
import {roomAt} from './ai-pins.ts';
import {esc} from './ui.ts';
import type {PressPlace, SavedPress} from '../core/press-view.ts';
import type {HomeView, PressView, Room} from '../core/types.ts';
import type {LookEditor} from './editor-types.ts';

/** A room or a device a press of which is set up. */
export interface PressThing {
  /** The room, or the room that keeps the device's view, `floor|room` on a floor not shown; null: the one it will be seen in. */
  room: string | null;
  /** A device by its Home Assistant entity (a lamp with none: its id); null: the room itself. */
  device: string | null;
  name: string;
  icon: string;
  /** A press with nothing set up moves the 3D (a room, a robot vacuum); any other device leaves it as it is. */
  moves: boolean;
  /** The floor's id where the thing is a floor seen whole: its home view (Plan.view) is set up, not a press. */
  whole?: string;
}

/** Things under one heading: a room's devices, a floor's rooms; name '': no heading. */
export interface PressGroup {
  name: string;
  things: PressThing[];
}

/** What is pressed, as the plan knows it: a room of the floor shown by its id, a device by its entity (a lamp with none: its id). */
export interface PressTarget {
  /** null: the room is not known, the device's entity tells it. */
  room: string | null;
  device: string | null;
}

/** What a gear opens the window for: a card and what is pressed on it, a room and its devices. */
export interface PressScope {
  title: string;
  icon: string;
  groups: PressGroup[];
  /** What it opens on. */
  first: PressThing;
}

/** What the panel (look.ts) does for the window. */
export interface PressStage {
  /** The window's element, in the panel. */
  box(): HTMLElement;
  /** The floor the 3D shows by itself; null: the whole home, or the home from outside. */
  floorShown(): string | null;
  /** Shows a floor under the window, then goes on, unless the window was given up meanwhile. */
  toFloor(floor: string, then: () => void): void;
  /** A room or a device that has a view saved, on whichever card it is. */
  thingOf(saved: SavedPress): PressThing;
  /** The camera goes where a press with nothing set up is seen: a room at the angle picked for it, a device from its room's view. */
  flyUsual(place: PressPlace): void;
  /** The camera goes as a view kept on this room says. */
  fly(press: PressView, room: Room): void;
  /** The room set up is outlined on its floor; null: none (a device). */
  outline(room: string | null): void;
  /** The page shows the home as it was before the window; the focus goes back to the gear that opened it. */
  leave(): void;
  /** The window has come or gone: the panel moves the 3D into it, or back to the page. */
  placed(): void;
}

export interface PressViews {
  /** Opens the window. */
  open(scope: PressScope): void;
  isOpen(): boolean;
  /** Whether a room or a device has a view of its own: its card's gear shows it. */
  isSet(thing: PressThing): boolean;
  /** A button of the window (data-action="press-…"). */
  act(action: string, button: HTMLElement): void;
  /** Closes it; what was not saved is gone. */
  close(): void;
  /** The panel went elsewhere: the window is gone, the camera is left alone. */
  drop(): void;
}

interface PressDraft {
  thing: PressThing;
  /** One's own view, not what a press does by itself. */
  isOwn: boolean;
  /** One's own view as it was saved or last tried, on the plan. */
  view: HomeView | null;
  turn: PressView['turn'];
  pace: PressView['pace'];
  /** “Try it” is being played: the camera is not where the view is. */
  trying: boolean;
  /** Something was changed since it was opened or saved. */
  changed: boolean;
  /** It was saved in this window. */
  saved: boolean;
}

/**
 * Why another view cannot be set up here and now: the account is being asked about, the package is for sale, this is the
 * dashboard, or there is no connection to our server.
 */
type PressRefusal = 'asking' | 'package' | 'dashboard' | 'offline';

/** The window: its things, the one chosen, and its view being set up, or why it cannot be. */
type PressPage = {scope: PressScope; index: number} & ({draft: PressDraft} | {refusal: PressRefusal});

/** A setting of a press has its tab at the window's top: the next one is a line here and its body in draw(). */
interface PressTab {
  id: string;
  name: () => string;
  icon: string;
}
/** The place in the window the panel moves the 3D into (view-loan.ts). */
export const HOME_SLOT = 'home';

const TABS: PressTab[] = [{id: 'view', name: () => t('View in 3D'), icon: 'cube'}];

// “Try it”: the home stands for a moment before the press, as it does when one presses.
const BEFORE_TRY_MS = 450;

const TURNS: Array<PressView['turn']> = [undefined, 'left', 'right'];
const PACES: Array<PressView['pace']> = ['slow', undefined, 'fast', 'cut'];

function hintOf({isOwn, thing}: PressDraft): string {
  if (isOwn) return t('Turn the home as you want to see it, then save.');
  return thing.moves
    ? t('The 3D picks the angle itself. Turn the home to set your own.')
    : t('A press leaves the 3D as it is. Turn the home to set your own view.');
}
const thingsOf = ({groups}: PressScope): PressThing[] => groups.flatMap(({things}) => things);
const turnName = (turn: PressView['turn']): string =>
  turn === 'left' ? t('Left|turn') : turn === 'right' ? t('Right|turn') : t('Shortest|turn');
function paceName(pace: PressView['pace']): string {
  if (pace === 'slow') return t('Slow|turn');
  if (pace === 'fast') return t('Fast|turn');
  return pace === 'cut' ? t('At once|turn') : t('Usual|turn');
}

/** A room as the panel names it, `floor|room` in the whole home: its floor (null: the one shown) and its own id. */
function roomNamed(id: string | null): {floor: string | null; room: string | null} {
  if (!id?.includes('|')) return {floor: null, room: id};
  const [floor, room] = id.split('|');
  return {floor, room};
}

export function pressViews(ed: LookEditor, stage: PressStage): PressViews {
  let page: PressPage | null = null;
  let tryTimer = 0;

  const draftNow = (): PressDraft | null => (page && 'draft' in page ? page.draft : null);
  const roomById = (id: string | null): Room | undefined => ed.plan.rooms.find(room => room.id === id);

  function matches(thing: PressThing, saved: SavedPress): boolean {
    const {floor, room} = roomNamed(thing.room);
    return samePress(saved, {room: room ?? '', device: thing.device}, floor ?? shownStorey(ed.plan).id);
  }
  /** What is saved for a thing, whichever floor its room is on. */
  const savedFor = (thing: PressThing): SavedPress | undefined =>
    savedPresses(ed.plan).find(saved => matches(thing, saved));
  const isSet = (thing: PressThing): boolean =>
    thing.whole === undefined ? savedFor(thing) !== undefined : !!storeyAsPlan(ed.plan, thing.whole).view;

  // ---------- opening ----------

  /** The home view never counts towards the limit for rooms and devices. */
  function isFree(thing: PressThing): boolean {
    if (thing.whole !== undefined) return true;
    const {floor, room} = roomNamed(thing.room);
    const place: PressPlace = {room: room ?? '', device: thing.device};
    return mayCustomize(ed.plan, place, floor ?? undefined);
  }

  /** The window on one of its things: its view, or why it cannot be set up. */
  function choose(scope: PressScope, index: number): void {
    const thing = thingsOf(scope)[index];
    if (isFree(thing)) return openPage(scope, index);
    const {pressPackage} = ed;
    if (!pressPackage) return refuse(scope, index, ed.openEditor ? 'dashboard' : 'offline');
    refuse(scope, index, 'asking');
    const asked = page;
    void pressPackage.has().then(has => {
      // closed, or on another thing meanwhile: the answer is for nothing
      if (page !== asked) return;
      if (has) openPage(scope, index);
      else refuse(scope, index, 'package');
    });
  }
  function refuse(scope: PressScope, index: number, refusal: PressRefusal): void {
    const draft = draftNow();
    if (draft) stopTrying(draft);
    page = {scope, index, refusal};
    draw();
  }

  /** The package's window, over this one; with a package the view is set up at once. */
  async function askForPackage(): Promise<void> {
    if (!page || 'draft' in page || !ed.pressPackage) return;
    const asked = page;
    const opened = await ed.pressPackage.open();
    if (opened && page === asked) openPage(asked.scope, asked.index);
  }

  /** Open the chosen view for editing or reset, even if it belongs to another card. */
  function openFree(index: number): void {
    const free = savedPresses(ed.plan)[index];
    if (!page || !free) return;
    const {scope} = page;
    const at = thingsOf(scope).findIndex(thing => matches(thing, free));
    if (at >= 0) return choose(scope, at);
    // it is of another card
    const wider = {...scope, groups: [...scope.groups, {name: '', things: [stage.thingOf(free)]}]};
    choose(wider, thingsOf(wider).length - 1);
  }

  // ---------- a view being set up ----------

  function openPage(scope: PressScope, index: number): void {
    const thing = thingsOf(scope)[index];
    const saved = savedFor(thing);
    const press = saved?.press;
    const named = roomNamed(thing.room);
    // a view is set up on its floor, seen by itself
    const floor = thing.whole ?? saved?.floor ?? named.floor ?? shownStorey(ed.plan).id;
    if (stage.floorShown() !== floor) {
      const asked = page;
      return stage.toFloor(floor, () => {
        // closed, or on another thing meanwhile
        if (page === asked) openPage(scope, index);
      });
    }
    const room = roomById(saved?.room ?? named.room);
    const ofPress = press && room ? viewOnPlan(press.view, room) : null;
    const view = thing.whole === undefined ? ofPress : (ed.plan.view ?? null);
    const before = draftNow();
    if (before) stopTrying(before);
    page = {
      scope,
      index,
      draft: {
        thing: {...thing, room: room?.id ?? null},
        isOwn: view !== null,
        view,
        turn: press?.turn,
        pace: press?.pace,
        trying: false,
        changed: false,
        saved: false,
      },
    };
    draw();
    stage.outline(thing.device === null && room ? room.id : null);
    goToView();
  }

  /** The camera goes to what the window shows. */
  function goToView(): void {
    const draft = draftNow();
    if (!draft) return;
    if (draft.view) ed.view.flyTo(draft.view, {});
    else if (draft.thing.whole === undefined) stage.flyUsual(placeOf(draft));
    else ed.view.home();
  }
  const placeOf = ({thing}: PressDraft): PressPlace => ({room: thing.room ?? '', device: thing.device});

  /** One's own view as it stands now: where the camera is, or is flying to. */
  const viewNow = (draft: PressDraft): HomeView =>
    (draft.trying && draft.view) || ed.view.flightTo() || ed.view.getView();

  /** Something was changed by hand: it is one's own view now, and there is something to save. */
  function changed(draft: PressDraft): void {
    draft.isOwn = true;
    draft.changed = true;
    draft.saved = false;
    draw();
  }

  /** What a press does by itself again, at once: the view saved for it is gone. */
  function reset(): void {
    const draft = draftNow();
    if (!draft) return;
    stopTrying(draft);
    const isSaved = isSet(draft.thing);
    Object.assign(draft, {
      isOwn: false,
      view: null,
      turn: undefined,
      pace: undefined,
      changed: false,
      saved: false,
    });
    if (isSaved) keep(draft);
    draw();
    goToView();
  }

  function stopTrying(draft: PressDraft): void {
    clearTimeout(tryTimer);
    draft.trying = false;
  }

  /** The press as it is set up now, kept on its room. */
  function pressNow(draft: PressDraft, room: Room): PressView | null {
    if (!draft.isOwn) return null;
    return {
      view: viewFromRoom(viewNow(draft), room),
      ...(draft.turn ? {turn: draft.turn} : {}),
      ...(draft.pace ? {pace: draft.pace} : {}),
    };
  }

  /** The room a view is kept on: the thing's own; a device of no room, the room in the middle of its view, else the first. */
  function roomFor(draft: PressDraft): Room | undefined {
    const own = roomById(draft.thing.room);
    if (own) return own;
    const [x, , z] = viewNow(draft).t;
    return roomAt(ed.plan, [x, -z]) ?? ed.plan.rooms.find(room => !room.solid);
  }

  /** Whether a press as it is set up now moves the 3D: there is something to try. */
  const isMoving = ({isOwn, thing}: PressDraft): boolean =>
    thing.whole === undefined && (isOwn || thing.moves);

  /** Plays the press: from where it is usually made, as it is set up now. */
  function tryIt(): void {
    const draft = draftNow();
    const room = draft && roomFor(draft);
    if (!draft || !room || !isMoving(draft)) return;
    const press = pressNow(draft, room);
    if (draft.isOwn) draft.view = viewNow(draft);
    draft.trying = true;
    clearTimeout(tryTimer);
    if (draft.thing.moves || !draft.thing.room) ed.view.home();
    else stage.flyUsual(placeOf(draft));
    const stand = (then: () => void): void => {
      tryTimer = window.setTimeout(() => {
        if (draftNow() !== draft || !draft.trying) return;
        if (ed.view.flightTo()) stand(then);
        else then();
      }, BEFORE_TRY_MS);
    };
    stand(() => {
      if (press) stage.fly(press, room);
      else stage.flyUsual(placeOf(draft));
      stand(() => stopTrying(draft));
    });
  }

  /** Keeps the view. The window stays: the next room or device is one press away. */
  function save(): void {
    const draft = draftNow();
    if (!draft) return;
    draft.view = viewNow(draft);
    keep(draft);
    draft.changed = false;
    draft.saved = true;
    draw();
  }

  /** Writes the view as it is set up now into the plan; not one's own: takes it out. */
  function keep(draft: PressDraft): void {
    const {whole, device} = draft.thing;
    const room = roomFor(draft);
    if (whole !== undefined) keepHomeView(draft.isOwn ? viewNow(draft) : null);
    else if (room) {
      const press = pressNow(draft, room);
      // a device's view is kept once: the room that kept it before gives it up
      if (device !== null) for (const each of ed.plan.rooms) setPress(each, device, null);
      setPress(room, device, press);
    }
    // in the editor it is a step ⌘Z takes back, as the home view is
    if (ed.commit) ed.commit();
    else ed.history.save(ed.plan);
  }
  function keepHomeView(view: HomeView | null): void {
    if (view) ed.plan.view = view;
    else delete ed.plan.view;
    ed.view.setHome(view);
  }

  function close(): void {
    if (!page) return;
    drop();
    stage.leave();
  }

  function drop(): void {
    const draft = draftNow();
    if (draft) stopTrying(draft);
    page = null;
  }

  // The home turned by hand while the window is open.
  ed.view.onHandled(() => {
    const draft = draftNow();
    if (!draft) return;
    stopTrying(draft);
    if (!draft.changed) changed(draft);
  });

  // ---------- its markup ----------

  function menu(kind: string, label: string, options: {id: string; name: string}[], chosen: string): string {
    const list = options.map(
      ({id, name}) => `<option value="${esc(id)}"${id === chosen ? ' selected' : ''}>${esc(name)}</option>`,
    );
    return `<label class="press-menu"><span>${esc(label)}</span><select data-press="${kind}">${list.join('')}</select></label>`;
  }

  function tabsHtml(): string {
    const tabs = TABS.map(
      ({id, name, icon: itsIcon}, index) =>
        `<button role="tab" data-action="press-tab" data-id="${id}" aria-selected="${index === 0}">${icon(itsIcon)}<span>${esc(name())}</span></button>`,
    );
    return `<div class="press-tabs" role="tablist">${tabs.join('')}</div>`;
  }

  /** What is pressed: the card's rooms or devices; a dot on those with a view of their own. */
  function thingsHtml({scope, index}: PressPage): string {
    const things = thingsOf(scope);
    const row = (thing: PressThing): string => {
      const at = things.indexOf(thing);
      const own = isSet(thing) ? `<i class="press-dot" title="${esc(t('My own view'))}"></i>` : '';
      return `<button data-action="press-choose" data-id="${at}" aria-pressed="${at === index}">${icon(thing.icon)}<span>${esc(thing.name)}</span>${own}</button>`;
    };
    const groups = scope.groups.map(
      ({name, things: grouped}) =>
        `${name ? `<div class="press-group">${esc(name)}</div>` : ''}${grouped.map(row).join('')}`,
    );
    return `<nav class="press-things" aria-label="${esc(t('You press'))}">${groups.join('')}</nav>`;
  }

  function refusalHtml(refusal: PressRefusal): string {
    if (refusal === 'asking') return `<p class="press-hint" role="status">${esc(t('One moment…'))}</p>`;
    const more =
      refusal === 'dashboard'
        ? t('More come with a package. Set them up in the editor, in Preview.')
        : refusal === 'offline'
          ? t('More come with a package. There is no connection to our server now.')
          : t('More come with a package.');
    const button =
      refusal === 'package'
        ? `<button class="all-off primary" data-action="press-package">${esc(t('Get a package'))}</button>`
        : refusal === 'dashboard'
          ? `<button class="all-off primary" data-action="press-editor">${esc(t('Open the editor'))}</button>`
          : '';
    // the promise stands where the package can be had, not where there is no connection
    const promise =
      refusal === 'offline'
        ? ''
        : `<p class="press-promise">${esc(t('Buy it once, and all pro features are free for you for good.'))}</p>`;
    const title = t('All {0} free views are in use', FREE_PRESS_VIEWS);
    const views = savedPresses(ed.plan).map((saved, index) => {
      const thing = stage.thingOf(saved);
      return `<button class="all-off" data-action="press-free" data-id="${index}">${icon(thing.icon)}<span>${esc(thing.name)}</span></button>`;
    });
    const offer = button ? `<div class="press-buttons">${button}</div>` : '';
    return `<div class="press-lead"><b>${esc(title)}</b><div class="press-buttons press-free">${views.join('')}</div><p>${esc(more)}</p>${promise}${offer}</div>`;
  }

  /** Over the home: what to do with it, until it is done. */
  function hintHtml(draft: PressDraft): string {
    if (draft.changed || draft.saved) return '';
    const free =
      !draft.isOwn && draft.thing.whole === undefined && savedPresses(ed.plan).length < FREE_PRESS_VIEWS;
    const hint = free
      ? ` ${t('The first {0} views are free. More come with a package.', FREE_PRESS_VIEWS)}`
      : '';
    return `<p class="press-hint" role="status">${esc(hintOf(draft) + hint)}</p>`;
  }

  /**
   * The controls under the home: always all of them, so that the home above keeps its place. draft null: none can be used. The
   * home itself has only a view: no press goes there, so there is no way of the turn and nothing to try.
   */
  function controlsHtml(draft: PressDraft | null): string {
    const turns = TURNS.map(value => ({id: value ?? '', name: turnName(value)}));
    const paces = PACES.map(value => ({id: value ?? '', name: paceName(value)}));
    const isSaved = !!draft?.saved && !draft.changed;
    const button = (action: string, content: string, isOn: boolean, look = ''): string =>
      `<button class="all-off${look}" data-action="${action}"${isOn ? '' : ' disabled'}>${content}</button>`;
    const isWhole = draft?.thing.whole !== undefined;
    const buttons = [
      button('press-reset', icon('reset') + esc(t('Reset')), !!draft?.isOwn, ' plain'),
      isWhole ? '' : button('press-try', esc(t('Try it')), !!draft && isMoving(draft)),
      button(
        'press-save',
        isSaved ? icon('check') + esc(t('Saved')) : esc(t('Save')),
        !!draft?.changed,
        ' primary',
      ),
    ];
    return `<footer${draft ? '' : ' inert'}><div class="press-way"${isWhole ? ' data-none inert' : ''}>${menu('turn', t('Turns to it'), turns, draft?.turn ?? '')}${menu('pace', t('Speed'), paces, draft?.pace ?? '')}</div>
      <div class="press-buttons">${buttons.join('')}</div></footer>`;
  }

  function windowHtml(open: PressPage): string {
    const {scope} = open;
    const draft = 'draft' in open ? open.draft : null;
    const close = esc(t('Close'));
    const over = 'draft' in open ? hintHtml(open.draft) : refusalHtml(open.refusal);
    return `<header><span class="mini-chip">${icon(scope.icon)}</span><strong>${esc(scope.title)}</strong>${tabsHtml()}<button class="edit-x" data-action="press-cancel" title="${close}" aria-label="${close}">${icon('close')}</button></header>
      ${thingsHtml(open)}<div class="press-home"><slot name="${HOME_SLOT}"></slot>${over}</div>${controlsHtml(draft)}`;
  }

  /** Draws the window, the focus on the same control and the list where it was. */
  function draw(): void {
    const box = stage.box();
    const active = (box.getRootNode() as ShadowRoot | Document).activeElement as HTMLElement | null;
    const {action, id, press} = (box.contains(active) && active?.dataset) || {};
    const scrolled = box.querySelector('.press-things');
    const [left, top] = [scrolled?.scrollLeft ?? 0, scrolled?.scrollTop ?? 0];
    if (page) box.innerHTML = windowHtml(page);
    // shown first: what is hidden takes no focus
    stage.placed();
    if (!page) return;
    box.querySelector('.press-things')?.scrollTo(left, top);
    const chosen = box.querySelector<HTMLElement>('.press-things [aria-pressed="true"]');
    chosen?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    const same = press
      ? box.querySelector<HTMLElement>(`[data-press="${press}"]`)
      : action && action !== 'press-choose'
        ? box.querySelector<HTMLElement>(`[data-action="${action}"]${id ? `[data-id="${id}"]` : ''}:enabled`)
        : null;
    (same ?? chosen)?.focus({preventScroll: true});
  }

  // The menus: which way the home turns, how fast.
  stage.box().addEventListener('change', e => {
    const select = e.target as HTMLSelectElement; // the window has no other field
    const draft = draftNow();
    const {value} = select;
    if (!draft) return;
    // while the press is being tried the camera is away from where it goes
    if (draft.trying && !draft.isOwn) {
      stopTrying(draft);
      goToView();
    }
    if (select.dataset.press === 'turn') draft.turn = TURNS.find(turn => (turn ?? '') === value);
    else draft.pace = PACES.find(pace => (pace ?? '') === value);
    changed(draft);
  });

  function act(action: string, button: HTMLElement): void {
    const {id = ''} = button.dataset;
    if (action === 'press-cancel') close();
    // a press outside the window closes it, but never throws away a view just turned
    else if (action === 'press-outside' && !draftNow()?.changed) close();
    else if (action === 'press-free') openFree(Number(id));
    else if (action === 'press-choose' && page) choose(page.scope, Number(id));
    else if (action === 'press-editor') ed.openEditor?.();
    else if (action === 'press-package') void askForPackage();
    else if (action === 'press-save') save();
    else if (action === 'press-try') tryIt();
    else if (action === 'press-reset') reset();
  }

  return {
    open: scope => choose(scope, Math.max(0, thingsOf(scope).indexOf(scope.first))),
    isOpen: () => page !== null,
    isSet,
    act,
    close,
    drop,
  };
}
