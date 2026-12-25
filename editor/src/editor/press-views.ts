// The popup of a room's gear, “View on a press” (D-162): what the 3D does when the room or one of its devices is pressed. The home
// is turned as it is to be seen, then saved; which way it turns there and how fast; “Try it” plays the press. The popup stands
// beside the panel, small: the 3D it is about stays in sight. What a view is and where it is kept: core/press-view.ts.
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
import {shownStorey, storeyRooms} from '../core/storeys.ts';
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
  /** A press with nothing set up moves the 3D (a room, a robot vacuum); any other device leaves it as it is. */
  moves: boolean;
}

/** What a gear opens the popup for: a room with its devices, or one device alone. */
export interface PressScope {
  /** What can be chosen in the popup, the thing it opens on first. */
  things: PressThing[];
  /** The room whose cards the popup leads to; null: none. */
  cards: string | null;
}

/** What the panel (look.ts) does for the popup. */
export interface PressStage {
  /** The popup's element, in the panel. */
  box(): HTMLElement;
  /** The floor the 3D shows by itself; null: the whole home, or the home from outside. */
  floorShown(): string | null;
  /** Shows a floor, “Customize panel” still open on it if it was, then goes on. */
  toFloor(floor: string, then: () => void): void;
  /** The camera goes where a press with nothing set up is seen: a room at the angle picked for it, a device from its room's view. */
  flyUsual(place: PressPlace): void;
  /** The camera goes as a view kept on this room says. */
  fly(press: PressView, room: Room): void;
  /** The camera goes back to the screen the panel shows. */
  flyBack(): void;
  /** “Customize panel” of a room. */
  openCards(room: string): void;
  /** The focus goes back to the gear that opened the popup. */
  focusGear(): void;
  /** The popup has come, changed its size or gone: the panel puts it by its gear, or hides it. */
  placed(): void;
}

export interface PressViews {
  /** Opens the popup. */
  open(scope: PressScope): void;
  isOpen(): boolean;
  /** Whether a room, or a device whose view it keeps, has a view of its own: its gear shows it. */
  isSet(room: string): boolean;
  /** A button of the popup (data-action="press-…"). */
  act(action: string, button: HTMLElement): void;
  /** Closes it, nothing saved. */
  close(): void;
  /** The panel went elsewhere: the popup is gone, the camera is left alone. */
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
}

/**
 * Why another view cannot be set up here and now: the account is being asked about, the package is for sale, this is the
 * dashboard, or there is no connection to our server.
 */
type PressRefusal = 'asking' | 'package' | 'dashboard' | 'offline';

/** The popup: a view being set up, or why another cannot be. */
type PressPage = {scope: PressScope} & ({draft: PressDraft} | {thing: PressThing; refusal: PressRefusal});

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
    return savedIn(room).find(saved => saved.device === null);
  }
  /** What a room keeps: its own view and its devices'. */
  function savedIn(room: string | null): SavedPress[] {
    const own = roomNamed(room);
    const floor = own.floor ?? shownStorey(ed.plan).id;
    return savedPresses(ed.plan).filter(saved => saved.room === own.room && saved.floor === floor);
  }

  // ---------- opening ----------

  /** Whether a thing may be set up with nothing asked: the first one, the one saved, or a home that has more already. */
  function isFree(thing: PressThing): boolean {
    const {floor, room} = roomNamed(thing.room);
    const place: PressPlace = {room: room ?? '', device: thing.device};
    return mayCustomize(ed.plan, place, floor ?? undefined);
  }

  /** The popup on one of its things: its view, or why it cannot be set up. */
  function choose(scope: PressScope, thing: PressThing): void {
    if (isFree(thing)) return openPage(scope, thing);
    const {pressPackage} = ed;
    if (!pressPackage) return refuse(scope, thing, ed.openEditor ? 'dashboard' : 'offline');
    refuse(scope, thing, 'asking');
    const asked = page;
    void pressPackage.has().then(has => {
      // closed, or on another thing meanwhile: the answer is for nothing
      if (page !== asked) return;
      if (has) openPage(scope, thing);
      else refuse(scope, thing, 'package');
    });
  }
  function refuse(scope: PressScope, thing: PressThing, refusal: PressRefusal): void {
    const draft = draftNow();
    if (draft) stopTrying(draft);
    page = {scope, thing, refusal};
    draw();
  }

  /** The package's window, over the popup; with a package the view is set up at once. */
  async function askForPackage(): Promise<void> {
    if (!page || 'draft' in page || !ed.pressPackage) return;
    const asked = page;
    const opened = await ed.pressPackage.open(nameOfFree());
    if (opened && page === asked) openPage(asked.scope, asked.thing);
  }

  /** What the home's free view is of, as the panel names it (the device's own name in Home Assistant, else its id). */
  function nameOfFree(): string {
    const [free] = savedPresses(ed.plan);
    const room = storeyRooms(ed.plan, free.floor).find(each => each.id === free.room);
    if (free.device === null) return room?.name || t('Room');
    const {device} = free;
    const thing = page?.scope.things.find(each => each.device === device);
    return thing?.name ?? ed.ha.entities().find(each => each.entity === device)?.name ?? device;
  }

  // ---------- a view being set up ----------

  function openPage(scope: PressScope, thing: PressThing): void {
    const saved = savedFor(thing);
    const press = saved?.press;
    const named = roomNamed(thing.room);
    // a view is set up on its floor, seen by itself
    const floor = saved?.floor ?? named.floor ?? shownStorey(ed.plan).id;
    if (stage.floorShown() !== floor) return stage.toFloor(floor, () => openPage(scope, thing));
    const room = roomById(saved?.room ?? named.room);
    const before = draftNow();
    if (before) stopTrying(before);
    page = {
      scope,
      draft: {
        thing: {...thing, room: room?.id ?? null},
        show: showOf(press),
        view: press?.view && room ? viewOnPlan(press.view, room) : null,
        turn: press?.turn,
        pace: press?.pace,
        trying: false,
      },
    };
    draw();
    goToView();
  }

  /** The camera goes to what the popup shows. */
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
    draw();
    goToView();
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

  function save(): void {
    const draft = draftNow();
    const room = draft && roomFor(draft);
    if (!draft || !room) return;
    const {device} = draft.thing;
    const press = pressNow(draft, room);
    // a device's view is kept once: the room that kept it before gives it up
    if (device !== null) for (const each of ed.plan.rooms) setPress(each, device, null);
    setPress(room, device, press);
    // in the editor it is a step ⌘Z takes back, as the home view is
    if (ed.commit) ed.commit();
    else ed.history.save(ed.plan);
    close();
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

  // The home turned by hand while the popup is open is one's own view.
  ed.view.onHandled(() => {
    const draft = draftNow();
    if (!draft) return;
    stopTrying(draft);
    if (draft.show === 'own') return;
    draft.show = 'own';
    draw();
  });

  // ---------- its markup ----------

  function choices<Value extends string | undefined>(
    action: string,
    label: string,
    values: Value[],
    chosen: Value,
    name: (value: Value) => string,
  ): string {
    const buttons = values.map(
      value =>
        `<button data-action="${action}" data-id="${value ?? ''}" aria-pressed="${value === chosen}">${esc(name(value))}</button>`,
    );
    return `<div class="press-choices" role="group" aria-label="${esc(label)}">${buttons.join('')}</div>`;
  }

  /** A choice in one line: its name and a menu. */
  function menu(kind: string, label: string, options: {id: string; name: string}[], chosen: string): string {
    const list = options.map(
      ({id, name}) => `<option value="${esc(id)}"${id === chosen ? ' selected' : ''}>${esc(name)}</option>`,
    );
    return `<label class="press-menu"><span>${esc(label)}</span><select data-press="${kind}">${list.join('')}</select></label>`;
  }

  /** What is pressed: the room itself or one of its devices; with nothing to choose from, nothing. */
  function thingMenu(open: PressPage): string {
    const {scope} = open;
    if (scope.things.length < 2) return '';
    const shown = 'draft' in open ? open.draft.thing : open.thing;
    const chosen = scope.things.findIndex(thing => thing.device === shown.device);
    // a dot: it has a view of its own
    const options = scope.things.map((thing, index) => {
      const name = thing.device === null ? t('The whole room') : thing.name;
      return {id: String(index), name: savedFor(thing) ? `${name} •` : name};
    });
    return menu('thing', t('You press'), options, String(chosen));
  }

  function refusalHtml(refusal: PressRefusal): string {
    if (refusal === 'asking') return `<p class="press-lead" role="status">${esc(t('One moment…'))}</p>`;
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
    return `<p class="press-lead"><b>${esc(t('Your free view is on “{0}”', nameOfFree()))}</b>${esc(more)}</p>${button ? `<div class="press-buttons">${button}</div>` : ''}`;
  }

  function draftHtml(draft: PressDraft): string {
    const {show: shown, turn, pace, thing} = draft;
    const way =
      shown === 'own'
        ? `<div class="press-way">${menu(
            'turn',
            t('Turns to it'),
            TURNS.map(value => ({id: value ?? '', name: turnName(value)})),
            turn ?? '',
          )}${menu(
            'pace',
            t('Speed'),
            PACES.map(value => ({id: value ?? '', name: paceName(value)})),
            pace ?? '',
          )}</div>`
        : '';
    // said while the free one is still to be used, not once it is
    const isFirst = shown === 'own' && !savedPresses(ed.plan).length;
    const first = isFirst ? ` ${t('The first one is free, more come with a package.')}` : '';
    const hint = showHint(shown, thing) + first;
    const buttons = showsOf(thing).map(
      value =>
        `<button data-action="press-show" data-id="${value}" aria-pressed="${value === shown}">${esc(showName(value, thing))}</button>`,
    );
    return `<div class="press-choices" role="group" aria-label="${esc(t('View on a press'))}">${buttons.join('')}</div>
      <p class="press-hint" role="status">${esc(hint)}</p>${way}
      <div class="press-buttons"><button class="all-off primary" data-action="press-save">${esc(t('Save'))}</button><button class="all-off" data-action="press-try"${isMoving(draft) ? '' : ' disabled'}>${esc(t('Try it'))}</button></div>`;
  }

  /** Draws the popup, the focus on the same control. */
  function draw(): void {
    const box = stage.box();
    const active = (box.getRootNode() as ShadowRoot | Document).activeElement as HTMLElement | null;
    const {action, id, press} = (box.contains(active) && active?.dataset) || {};
    if (page) box.innerHTML = popupHtml(page);
    // shown first: what is hidden takes no focus
    stage.placed();
    if (!page) return;
    const same = press
      ? box.querySelector<HTMLElement>(`[data-press="${press}"]`)
      : action
        ? box.querySelector<HTMLElement>(`[data-action="${action}"]${id ? `[data-id="${id}"]` : ''}`)
        : null;
    const first = box.querySelector<HTMLElement>('[aria-pressed="true"]') ?? box.querySelector('button');
    (same ?? first)?.focus({preventScroll: true});
  }
  function popupHtml(open: PressPage): string {
    const {scope} = open;
    const [about] = scope.things;
    const close = esc(t('Close'));
    const cards =
      scope.cards === null
        ? ''
        : `<button class="press-cards" data-action="press-cards">${icon('sliders')}<span>${esc(t('Cards of the room'))}</span>${icon('arrow')}</button>`;
    return `<header><span><strong>${esc(about.name)}</strong><small>${esc(t('View on a press'))}</small></span><button class="edit-x" data-action="press-cancel" title="${close}" aria-label="${close}">${icon('close')}</button></header>
      ${thingMenu(open)}${'draft' in open ? draftHtml(open.draft) : refusalHtml(open.refusal)}${cards}`;
  }

  // The menus: what is pressed, which way the home turns, how fast.
  stage.box().addEventListener('change', e => {
    const select = e.target as HTMLSelectElement; // the popup has no other field
    const draft = draftNow();
    const {value} = select;
    if (!page) return;
    if (select.dataset.press === 'thing') choose(page.scope, page.scope.things[Number(value)]);
    else if (draft && select.dataset.press === 'turn')
      draft.turn = TURNS.find(turn => (turn ?? '') === value);
    else if (draft && select.dataset.press === 'pace')
      draft.pace = PACES.find(pace => (pace ?? '') === value);
  });

  function act(action: string, button: HTMLElement): void {
    if (action === 'press-cancel') close();
    else if (action === 'press-editor') ed.openEditor?.();
    else if (action === 'press-package') void askForPackage();
    else if (action === 'press-save') save();
    else if (action === 'press-try') tryIt();
    else if (action === 'press-show')
      pick(button.dataset.id as PressShow); // the buttons are made of SHOWS
    else if (action === 'press-cards' && page?.scope.cards) stage.openCards(page.scope.cards);
  }

  return {
    open: scope => choose(scope, scope.things[0]),
    isOpen: () => page !== null,
    isSet: room => savedIn(room).length > 0,
    act,
    close,
    drop,
  };
}
