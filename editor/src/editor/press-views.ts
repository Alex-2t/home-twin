// “View on a press” in “Customize panel” (D-162): the rooms and the devices of the screen being changed, each with what the 3D does
// when it is pressed, and the page where one's own view is set up: the home is turned as it is to be seen, then saved; which way
// it turns there and how fast; “Try it” plays the press. What a view is and where it is kept: core/press-view.ts.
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

/** A room or a device in the list. */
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

/** What the panel (look.ts) does for the page. */
export interface PressStage {
  section(): HTMLElement;
  /** The list's own element (“Customize panel”). */
  list(): HTMLElement;
  /** The floor the 3D shows by itself; null: the whole home, or the home from outside. */
  floorShown(): string | null;
  /** Shows a floor with “Customize panel” still open on it, then goes on. */
  toFloor(floor: string, then: () => void): void;
  /** The camera goes where a press with nothing set up is seen: a room at the angle picked for it, a device from its room's view. */
  flyUsual(place: PressPlace): void;
  /** The camera goes as a view kept on this room says. */
  fly(press: PressView, room: Room): void;
  /** The camera goes back to the screen being changed. */
  flyBack(): void;
  /** The page has come or gone: the panel shows it or its list. */
  redraw(): void;
}

export interface PressViews {
  /** The list, for “Customize panel”; hint: where the rest is, under it. */
  listHtml(things: PressThing[], hint?: string): string;
  /** A thing of the list was chosen: its page, or the offer of a package. */
  choose(thing: PressThing): Promise<void>;
  /** What the page is of; null: it is not open. */
  title(): string | null;
  /** A button of the list or the page (data-action="press-…"). */
  act(action: string, button: HTMLElement): void;
  /** Back to the list, nothing saved. */
  close(): void;
  /** The panel went elsewhere: the page is gone, the camera is left alone. */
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

/** The page: a view being set up, or why another cannot be set up here. */
type PressPage = {draft: PressDraft} | {thing: PressThing; free: string; reason: 'dashboard' | 'offline'};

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
const isSameThing = (one: PressThing | null, other: PressThing): boolean =>
  one !== null && one.device === other.device && (one.device !== null || one.room === other.room);
/** A room as the panel names it, `floor|room` in the whole home: its floor (null: the one shown) and its own id. */
function roomNamed(id: string | null): {floor: string | null; room: string | null} {
  if (!id?.includes('|')) return {floor: null, room: id};
  const [floor, room] = id.split('|');
  return {floor, room};
}

export function pressViews(ed: LookEditor, stage: PressStage): PressViews {
  let page: PressPage | null = null;
  let listOpen = false;
  /** The thing whose package is being asked about. */
  let asking: PressThing | null = null;
  let tryTimer = 0;
  /** The things last listed: a button names one by its place. */
  let listed: PressThing[] = [];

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

  // ---------- the list ----------

  function listHtml(things: PressThing[], hint = ''): string {
    listed = things;
    const rows = things.map((thing, index) => {
      const saved = savedFor(thing);
      const state = isSameThing(asking, thing) ? t('One moment…') : showName(showOf(saved?.press), thing);
      const glow = thing.room ? ` data-highlight="${esc(thing.room)}"` : '';
      return `<button class="press-row${saved ? ' set' : ''}" data-action="press-choose" data-id="${index}"${glow}${asking ? ' disabled' : ''}>${icon(thing.icon)}<span>${esc(thing.name)}</span><small>${esc(state)}</small>${icon('arrow')}</button>`;
    });
    const count = savedPresses(ed.plan).length;
    const summary = count
      ? t('{0, plural, one {# view of your own} other {# views of your own}}', count)
      : t('What the 3D shows when you press a room or a device');
    const note =
      count < 2
        ? `<p class="layout-hint">${esc(t('The first one is free, more come with a package.'))}</p>`
        : '';
    return `<details class="press-list"${listOpen ? ' open' : ''}><summary data-action="press-list"><span class="mini-chip">${icon('cube')}</span><span class="layout-text"><strong>${esc(t('View on a press'))}</strong><small>${esc(summary)}</small></span>${icon('arrow')}</summary>
      ${note}<div class="press-rows">${rows.join('')}</div>${hint ? `<p class="layout-hint press-more">${esc(hint)}</p>` : ''}</details>`;
  }

  async function choose(thing: PressThing): Promise<void> {
    if (asking) return;
    listOpen = true;
    const {floor, room} = roomNamed(thing.room);
    const place: PressPlace = {room: room ?? '', device: thing.device};
    if (mayCustomize(ed.plan, place, floor ?? undefined)) return openPage(thing);
    const free = nameOfFree();
    if (!ed.pressPackage) {
      page = {thing, free, reason: ed.openEditor ? 'dashboard' : 'offline'};
      draw();
      stage.redraw();
      return;
    }
    asking = thing;
    stage.redraw();
    const opened = await ed.pressPackage.open(free);
    // the panel went elsewhere meanwhile (drop): the answer is for nothing
    const wanted = asking === thing;
    asking = null;
    if (opened && wanted) openPage(thing);
    else stage.redraw();
  }

  /** What the home's free view is of, as the list names it (the device's own name in Home Assistant, else its id). */
  function nameOfFree(): string {
    const [free] = savedPresses(ed.plan);
    const room = storeyRooms(ed.plan, free.floor).find(each => each.id === free.room);
    if (free.device === null) return room?.name || t('Room');
    const {device} = free;
    const thing = listed.find(each => each.device === device);
    return thing?.name ?? ed.ha.entities().find(each => each.entity === device)?.name ?? device;
  }

  // ---------- the page ----------

  function openPage(thing: PressThing): void {
    const saved = savedFor(thing);
    const press = saved?.press;
    const named = roomNamed(thing.room);
    // a view is set up on its floor, seen by itself
    const floor = saved?.floor ?? named.floor ?? shownStorey(ed.plan).id;
    if (stage.floorShown() !== floor) return stage.toFloor(floor, () => openPage(thing));
    const room = roomById(saved?.room ?? named.room);
    page = {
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
    stage.redraw();
    stage.section().querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({preventScroll: true});
    goToView();
  }

  /** The camera goes to what the page shows. */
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
    const thing = 'draft' in page ? page.draft.thing : page.thing;
    drop();
    stage.redraw();
    stage.flyBack();
    // back on the list where it was
    const index = listed.findIndex(each => isSameThing(each, thing));
    const row = stage.list().querySelector<HTMLElement>(`[data-action="press-choose"][data-id="${index}"]`);
    row?.scrollIntoView({block: 'center'});
    row?.focus({preventScroll: true});
  }

  function drop(): void {
    const draft = draftNow();
    if (draft) stopTrying(draft);
    page = null;
    asking = null;
  }

  // The home turned by hand while the page is open is one's own view.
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

  function draw(): void {
    const section = stage.section();
    if (!page) return section.replaceChildren();
    if (!('draft' in page)) {
      const {free, reason} = page;
      const more =
        reason === 'dashboard'
          ? t('More come with a package. Set them up in the editor, in Preview.')
          : t('More come with a package. There is no connection to our server now.');
      const open = `<button class="all-off primary" data-action="press-editor">${esc(t('Open the editor'))}</button>`;
      section.innerHTML = `<p class="press-lead"><b>${esc(t('Your free view is on “{0}”', free))}</b>${esc(more)}</p>
        <div class="scene-editor-actions">${reason === 'dashboard' ? open : ''}<button class="all-off" data-action="press-cancel">${esc(t('Back'))}</button></div>`;
      return;
    }
    const {show, turn, pace, thing} = page.draft;
    const way =
      show === 'own'
        ? `<div class="section-label">${esc(t('Turns to it'))}</div>${choices('press-turn', t('Turns to it'), TURNS, turn, turnName)}
        <div class="section-label">${esc(t('Speed'))}</div>${choices('press-pace', t('Speed'), PACES, pace, paceName)}`
        : '';
    section.innerHTML = `${choices('press-show', t('View on a press'), showsOf(thing), show, each => showName(each, thing))}
      <p class="layout-hint" role="status">${esc(showHint(show, thing))}</p>${way}
      <div class="scene-editor-actions"><button class="all-off primary" data-action="press-save">${esc(t('Save'))}</button><button class="all-off" data-action="press-try"${isMoving(page.draft) ? '' : ' disabled'}>${esc(t('Try it'))}</button><button class="all-off" data-action="press-cancel">${esc(t('Cancel'))}</button></div>`;
  }

  /** Draws the page again with the focus on the same choice. */
  function drawKeeping(button: HTMLElement): void {
    const {action, id} = button.dataset;
    draw();
    stage
      .section()
      .querySelector<HTMLElement>(`[data-action="${action}"][data-id="${id}"]`)
      ?.focus({preventScroll: true});
  }

  function act(action: string, button: HTMLElement): void {
    const draft = draftNow();
    const {id = ''} = button.dataset;
    if (action === 'press-choose') void choose(listed[Number(id)]);
    // the browser opens and shuts the list by itself after this click
    else if (action === 'press-list') listOpen = !(button.parentElement as HTMLDetailsElement).open;
    else if (action === 'press-cancel') close();
    else if (action === 'press-editor') ed.openEditor?.();
    else if (action === 'press-save') save();
    else if (action === 'press-try') tryIt();
    else if (!draft) return;
    else if (action === 'press-show') {
      pick(id as PressShow); // the buttons are made of SHOWS
      drawKeeping(button);
    } else if (action === 'press-turn') {
      draft.turn = TURNS.find(turn => (turn ?? '') === id);
      drawKeeping(button);
    } else if (action === 'press-pace') {
      draft.pace = PACES.find(pace => (pace ?? '') === id);
      drawKeeping(button);
    }
  }

  return {
    listHtml,
    choose,
    title: () => (page ? ('draft' in page ? page.draft.thing.name : page.thing.name) : null),
    act,
    close,
    drop,
  };
}
