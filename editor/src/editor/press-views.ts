// The window of a card's gear in “Customize panel” (D-162): what the 3D does when a room or a device of the card is pressed. The home
// stands in the window, live: it is turned as it is to be seen, then saved. Also which way it turns there and how fast; “Try it”
// plays the press. What a view is and where it is kept: core/press-view.ts.
//   The home in the window is the one 3D there is, seen through it: a second one would take the graphics memory of a whole home
// again. The panel (look.ts) dims what is round the window and fits the model into it.
//   The first one is free. Another asks for the package (ed.pressPackage, the editor's: press-package.ts). The dashboard never
// talks to our server, so there it sends one to the editor; a home that has two already goes on anywhere (mayCustomize).
import {t} from '../i18n/i18n.ts';
import {
  devicePress,
  mayCustomize,
  savedPresses,
  setPress,
  viewFromRoom,
  viewOnPlan,
} from '../core/press-view.ts';
import {shownStorey} from '../core/storeys.ts';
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
}

/** Things under one heading: a room's devices, a floor's rooms; name '': no heading. */
export interface PressGroup {
  name: string;
  things: PressThing[];
}

/** What a gear opens the window for: a card and what is pressed on it. */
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
  /** Shows a floor, “Customize panel” still open on it, then goes on. */
  toFloor(floor: string, then: () => void): void;
  /** A room or a device that has a view saved, on whichever card it is. */
  thingOf(saved: SavedPress): PressThing;
  /** The camera goes where a press with nothing set up is seen: a room at the angle picked for it, a device from its room's view. */
  flyUsual(place: PressPlace): void;
  /** The camera goes as a view kept on this room says. */
  fly(press: PressView, room: Room): void;
  /** The room set up is outlined on its floor; null: none (a device). */
  outline(room: string | null): void;
  /** The camera goes back to the screen the panel shows. */
  flyBack(): void;
  /** The focus goes back to the gear that opened the window. */
  focusGear(): void;
  /** The window has come or gone: the panel fits the 3D into it, or back beside the panel. */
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

/** What a press shows: an angle picked for it, one's own, or the 3D left as it is. */
type PressShow = 'auto' | 'own' | 'stay';

interface PressDraft {
  thing: PressThing;
  show: PressShow;
  /** One's own view, on the plan; null: not turned yet. */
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
const TABS: PressTab[] = [{id: 'view', name: () => t('View in 3D'), icon: 'cube'}];

// “Try it”: the home stands for a moment before the press, as it does when one presses.
const BEFORE_TRY_MS = 450;

const SHOWS: PressShow[] = ['auto', 'own', 'stay'];
const TURNS: Array<PressView['turn']> = [undefined, 'left', 'right'];
const PACES: Array<PressView['pace']> = ['slow', undefined, 'fast', 'cut'];

/** The choices for a thing: one a press never moved the 3D for has no automatic angle. */
const showsOf = ({moves}: PressThing): PressShow[] => (moves ? SHOWS : ['auto', 'own']);
function showName(show: PressShow, {moves}: PressThing): string {
  if (show === 'own') return t('My own view');
  return show === 'auto' && moves ? t('Automatic|view') : t('Stays still');
}
function showHint(show: PressShow, {moves}: PressThing): string {
  if (show === 'own') return t('Turn the home as you want to see it, then save.');
  return show === 'auto' && moves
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

const showOf = (press: PressView | undefined): PressShow => (!press ? 'auto' : press.view ? 'own' : 'stay');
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

  /** What is saved for a thing, whichever floor its room is on. */
  function savedFor({room, device}: PressThing): SavedPress | undefined {
    if (device !== null) return devicePress(ed.plan, device);
    const own = roomNamed(room);
    const floor = own.floor ?? shownStorey(ed.plan).id;
    return savedPresses(ed.plan).find(
      saved => saved.device === null && saved.room === own.room && saved.floor === floor,
    );
  }
  const isSet = (thing: PressThing): boolean => savedFor(thing) !== undefined;

  // ---------- opening ----------

  /** Whether a thing may be set up with nothing asked: the first one, the one saved, or a home that has more already. */
  function isFree(thing: PressThing): boolean {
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
    const opened = await ed.pressPackage.open(nameOfFree());
    if (opened && page === asked) openPage(asked.scope, asked.index);
  }

  /** The window goes to what the free view is of: to change it, or to give it up for another. */
  function openFree(): void {
    const [free] = savedPresses(ed.plan);
    if (!page || !free) return;
    const {scope} = page;
    const at = thingsOf(scope).findIndex(isSet);
    if (at >= 0) return choose(scope, at);
    // it is of another card
    const wider = {...scope, groups: [...scope.groups, {name: '', things: [stage.thingOf(free)]}]};
    choose(wider, thingsOf(wider).length - 1);
  }

  /** What the home's free view is of, as the panel names it. */
  function nameOfFree(): string {
    return stage.thingOf(savedPresses(ed.plan)[0]).name;
  }

  // ---------- a view being set up ----------

  function openPage(scope: PressScope, index: number): void {
    const thing = thingsOf(scope)[index];
    const saved = savedFor(thing);
    const press = saved?.press;
    const named = roomNamed(thing.room);
    // a view is set up on its floor, seen by itself
    const floor = saved?.floor ?? named.floor ?? shownStorey(ed.plan).id;
    if (stage.floorShown() !== floor) {
      const asked = page;
      return stage.toFloor(floor, () => {
        // closed, or on another thing meanwhile
        if (page === asked) openPage(scope, index);
      });
    }
    const room = roomById(saved?.room ?? named.room);
    const before = draftNow();
    if (before) stopTrying(before);
    page = {
      scope,
      index,
      draft: {
        thing: {...thing, room: room?.id ?? null},
        show: showOf(press),
        view: press?.view && room ? viewOnPlan(press.view, room) : null,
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
    if (!draft || draft.show === 'stay') return;
    if (draft.show === 'own') {
      if (draft.view) ed.view.flyTo(draft.view, {});
      return;
    }
    stage.flyUsual(placeOf(draft));
  }
  const placeOf = ({thing}: PressDraft): PressPlace => ({room: thing.room ?? '', device: thing.device});

  /** One's own view as it stands now: where the camera is, or is flying to. */
  const viewNow = (draft: PressDraft): HomeView =>
    (draft.trying && draft.view) || ed.view.flightTo() || ed.view.getView();

  function pick(show: PressShow): void {
    const draft = draftNow();
    if (!draft || draft.show === show) return;
    if (draft.show === 'own') draft.view = viewNow(draft);
    stopTrying(draft);
    draft.show = show;
    changed(draft);
    goToView();
  }

  /** There is something to save. */
  function changed(draft: PressDraft): void {
    draft.changed = true;
    draft.saved = false;
    draw();
  }

  function stopTrying(draft: PressDraft): void {
    clearTimeout(tryTimer);
    draft.trying = false;
  }

  /** The press as it is set up now, kept on its room. */
  function pressNow(draft: PressDraft, room: Room): PressView | null {
    if (draft.show === 'auto') return null;
    if (draft.show === 'stay') return {view: null};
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
  const isMoving = ({show, thing}: PressDraft): boolean => show === 'own' || (show === 'auto' && thing.moves);

  /** Plays the press: from where it is usually made, as it is set up now. */
  function tryIt(): void {
    const draft = draftNow();
    const room = draft && roomFor(draft);
    if (!draft || !room || !isMoving(draft)) return;
    const press = pressNow(draft, room);
    draft.view = draft.show === 'own' ? viewNow(draft) : draft.view;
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
    const room = draft && roomFor(draft);
    if (!draft || !room) return;
    const {device} = draft.thing;
    const press = pressNow(draft, room);
    if (draft.show === 'own') draft.view = viewNow(draft);
    // a device's view is kept once: the room that kept it before gives it up
    if (device !== null) for (const each of ed.plan.rooms) setPress(each, device, null);
    setPress(room, device, press);
    draft.changed = false;
    draft.saved = true;
    // in the editor it is a step ⌘Z takes back, as the home view is
    if (ed.commit) ed.commit();
    else ed.history.save(ed.plan);
    draw();
  }

  function close(): void {
    if (!page) return;
    drop();
    stage.placed();
    stage.focusGear();
    stage.flyBack();
  }

  function drop(): void {
    const draft = draftNow();
    if (draft) stopTrying(draft);
    page = null;
  }

  // The home turned by hand while the window is open is one's own view.
  ed.view.onHandled(() => {
    const draft = draftNow();
    if (!draft) return;
    stopTrying(draft);
    if (draft.show === 'own' && draft.changed) return;
    draft.show = 'own';
    changed(draft);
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
      const own = savedFor(thing) ? `<i class="press-dot" title="${esc(t('My own view'))}"></i>` : '';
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
    const change = `<button class="all-off" data-action="press-free">${esc(t('Change it'))}</button>`;
    return `<div class="press-lead"><b>${esc(t('Your free view is on “{0}”', nameOfFree()))}</b><p>${esc(more)}</p><div class="press-buttons">${change}${button}</div></div>`;
  }

  /** Over the home: what to do with it, until it is done. */
  function hintHtml({show, thing, changed: isChanged, saved: isSaved}: PressDraft): string {
    if (show === 'own' && (isChanged || isSaved)) return '';
    const isFirst = !savedPresses(ed.plan).length;
    const first = isFirst ? ` ${t('The first one is free, more come with a package.')}` : '';
    return `<p class="press-hint" role="status">${esc(showHint(show, thing) + first)}</p>`;
  }

  /** The controls under the home: always all of them, so that the home above keeps its place. draft null: none can be used. */
  function controlsHtml(draft: PressDraft | null, thing: PressThing): string {
    const shown = draft?.show ?? 'auto';
    const buttons = showsOf(thing).map(
      value =>
        `<button data-action="press-show" data-id="${value}" aria-pressed="${value === shown}">${esc(showName(value, thing))}</button>`,
    );
    const turns = TURNS.map(value => ({id: value ?? '', name: turnName(value)}));
    const paces = PACES.map(value => ({id: value ?? '', name: paceName(value)}));
    const mayTry = draft && isMoving(draft);
    const isSaved = !!draft?.saved && !draft.changed;
    const save = isSaved ? `${icon('check')}${esc(t('Saved'))}` : esc(t('Save'));
    return `<footer${draft ? '' : ' inert'}><div class="press-choices" role="group" aria-label="${esc(t('View on a press'))}">${buttons.join('')}</div>
      <div class="press-way"${shown === 'own' ? '' : ' inert'}>${menu('turn', t('Turns to it'), turns, draft?.turn ?? '')}${menu('pace', t('Speed'), paces, draft?.pace ?? '')}</div>
      <div class="press-buttons"><button class="all-off" data-action="press-try"${mayTry ? '' : ' disabled'}>${esc(t('Try it'))}</button><button class="all-off primary" data-action="press-save"${draft?.changed ? '' : ' disabled'}>${save}</button></div></footer>`;
  }

  function windowHtml(open: PressPage): string {
    const {scope} = open;
    const draft = 'draft' in open ? open.draft : null;
    const close = esc(t('Close'));
    const over = 'draft' in open ? hintHtml(open.draft) : refusalHtml(open.refusal);
    return `<header><span class="mini-chip">${icon(scope.icon)}</span><strong>${esc(scope.title)}</strong>${tabsHtml()}<button class="edit-x" data-action="press-cancel" title="${close}" aria-label="${close}">${icon('close')}</button></header>
      ${thingsHtml(open)}<div class="press-home">${over}</div>${controlsHtml(draft, thingsOf(scope)[open.index])}`;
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
        ? box.querySelector<HTMLElement>(`[data-action="${action}"]${id ? `[data-id="${id}"]` : ''}`)
        : null;
    (same ?? chosen)?.focus({preventScroll: true});
  }

  // The menus: which way the home turns, how fast.
  stage.box().addEventListener('change', e => {
    const select = e.target as HTMLSelectElement; // the window has no other field
    const draft = draftNow();
    const {value} = select;
    if (!draft) return;
    if (select.dataset.press === 'turn') draft.turn = TURNS.find(turn => (turn ?? '') === value);
    else draft.pace = PACES.find(pace => (pace ?? '') === value);
    changed(draft);
  });

  function act(action: string, button: HTMLElement): void {
    const {id = ''} = button.dataset;
    if (action === 'press-cancel') close();
    // a press outside the window closes it, but never throws away a view just turned
    else if (action === 'press-outside' && !draftNow()?.changed) close();
    else if (action === 'press-free') openFree();
    else if (action === 'press-choose' && page) choose(page.scope, Number(id));
    else if (action === 'press-editor') ed.openEditor?.();
    else if (action === 'press-package') void askForPackage();
    else if (action === 'press-save') save();
    else if (action === 'press-try') tryIt();
    else if (action === 'press-show') pick(id as PressShow); // the buttons are made of SHOWS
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
