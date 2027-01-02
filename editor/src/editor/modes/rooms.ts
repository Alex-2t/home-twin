// The “Plan” mode: rooms. Selecting and dragging corners, walls and rooms; rectangle; “Split” — cutting a room with a line.
// Wall: a click opens its menu (a window, a door, removing the wall; its length under “⋯”); a separate wall's thickness — only if enabled in the settings.
import {t} from '../../i18n/i18n.ts';
import {axisCursor} from '../drag-gesture.ts';
import {
  area,
  dist2,
  segDist,
  pointIn,
  offset,
  offsetVar,
  isSlantedWall,
  mainWallDirection,
  WALL,
  RAIL,
} from '../../core/geometry.ts';
import {floorColor} from '../../core/scene.ts';
import {hasStoreys, shownStorey, storeyAreas, storeyNext, storeyRooms} from '../../core/storeys.ts';
import {
  hasWallPieces,
  hasFloorPieces,
  clearWallPieces,
  clearFloorPieces,
  hasPattern,
  mapFloorPieces,
} from '../../core/pieces.ts';
import {
  FLOOR_KINDS,
  FLOOR_QUICK,
  FLOOR_GROUPS,
  floorKind,
  floorSwatch,
  floorBase,
  isFloorKind,
  WALL_KINDS,
  WALL_QUICK,
  WALL_GROUPS,
  roomWall,
  sideWall,
  wallSwatch,
  wallBase,
  isWallKind,
  patternSpec,
  roomFloor,
} from '../../core/surfaces.ts';
import {patternBlock} from '../finish-pattern.ts';
import {askedCell, cellArea, cellSkip, inReadingOrder, SMALL_ROOM_M2, walkedCells} from '../link-cells.ts';
import type {RoomCell} from '../link-cells.ts';
import {snapToGrid, inFoot} from '../../core/layout.ts';
import {
  FOOT,
  INCH,
  fmtArea,
  fmtLen,
  fmtLenFine,
  fmtSides,
  lengthLabel,
  lengthUnit,
  units,
} from '../../core/units.ts';
import {bindLength} from '../length-field.ts';
import {innerThicks, outerThicks} from '../building-panel.ts';
import {isStairs} from '../../core/catalog.ts';
import {
  addRoom,
  removeRoom,
  insertVertex,
  removeVertex,
  joinCorners,
  linkedEdges,
  moveEdges,
  holdOpenings,
  openingPlaces,
  moveJunction,
  tidyJunction,
  setEdgeLength,
  snapshot,
  roomById,
  wallInfo,
  setWallThickness,
  setRail,
  settleRoom,
  besideOpenings,
  cutChord,
  splitPolygon,
  splitRoom,
  mergeRooms,
  wallAt,
  absorbRoom,
  sharedWall,
  zonePartBeside,
  joinZonePart,
  dropLostZones,
  zoneParts,
  moveZone,
  zoneFromEdge,
  wallDefaults,
} from '../../core/plan.ts';
import {keepOpenPairs, openPairs, putWall, removeWall, wallRuns} from '../../core/open-plan.ts';
import {setRoomArea, splitDivision} from '../../core/layout.ts';
import {replaceAfterRelink} from '../../core/devices.ts';
import {$, el, esc, find, popover, panelPop, closePop, popClosedAt} from '../ui.ts';
import type {PopoverItem} from '../ui.ts';
import {icon} from '../icons.ts';
import {pressGear} from '../press-gear.ts';
import {addStairs, asksForStairs, hasStairsTool, stairsAsk} from '../stairs-ui.ts';
import {FONT, dimLabel, labelAt, pal} from '../draw.ts';
import {openingsTool} from './openings.ts';
import {typedOutlineSize} from '../wizard-state.ts';
import {focusIndexIn, refocusAt} from '../keyboard.ts';
import type {OpeningHit, OpeningsTool} from './openings.ts';
import type {CornerJunction} from '../../core/plan.ts';
import {roomKind} from '../../core/overview.ts';
import type {
  EdgeFinish,
  EdgeRef,
  FinishPattern,
  FloorPiece,
  HaArea,
  MultiPolygon,
  OpeningAt,
  OpeningKind,
  Outline,
  Plan,
  Point,
  Room,
  RoomZone,
  Segment,
  SplitPart,
  Vector,
  WallInfo,
  WallStretch,
  WizardProgress,
  ZoneParts,
} from '../../core/types.ts';
import type {PlanView2d} from '../view2d.ts';
import type {
  Aim,
  BannerButton,
  BannerItem,
  Editor,
  PlanBox,
  RoomTool,
  RoomsMode,
  RoomsWizardPhase,
  Selection,
  StepOptions,
  WallSelection,
} from '../editor-types.ts';

/** The rooms mode as this file builds it: with the hook it calls after a room is drawn (nothing sets it today). */
interface RoomsModeHooks extends RoomsMode {
  onRoomAdded?(room: Room): void;
}

/** The selected wall (wallOf): the stretch under the click from a to b, on its room side from ea to eb. */
type SelectedWall = WallStretch & {ea: Point; eb: Point};

/** A step card as ed.step takes it: the text, its buttons and the area it points at. */
type StepCard = [text: string, buttons: BannerItem[], aim: Aim | null | undefined];

/**
 * The rooms mode's guided steps (wiz): the step on now, and what each step's card was last shown for, so the same card is not
 * shown again. Restored from the project's saved progress, whose other fields come along unread.
 */
interface RoomsWizard extends Omit<WizardProgress, 'at'> {
  /** The card shown before the first rectangle, to go back to; null: "draw a rectangle". */
  back: StepCard | null;
  /** The step on now; null: the next wizard() picks it. */
  at: RoomsWizardPhase | null;
  /** The windows and doors card: shown for "has openings|what is selected". */
  opened?: string | null;
  /** The split card: shown for "there is more than one room|no wall is put along the line". */
  splitShown?: string | null;
  /** The link rooms card: shown for these counts. */
  named?: string | null;
  /** The link rooms step: the cell asked about (a room, or z: its zone's part); null: the next one in reading order. */
  cur?: {id: string; z: boolean} | null;
}

/** A cell of the link rooms step: a room, or a part of it (z: its zone's part, else the rest), with its outline. */
/** A wall spot: edge i of a room, t along it (0–1). */
interface WallSpot {
  room: Room;
  i: number;
  t: number;
}

/** A circle on a room side that drags a zone border off it: the side's start a and its inward normal; p: the circle. */
interface ZoneHandleHit {
  kind: 'zonehandle';
  room: Room;
  i: number;
  a: Point;
  nIn: Vector;
  p: Point;
}

/** A room's zone border; p: its middle, where its circle is. */
interface ZoneLineHit {
  kind: 'zoneline';
  room: Room;
  zp: ZoneParts;
  p?: Point;
}

/** A zone circle to draw and to catch: on a side, or in the middle of a border. */
type ZoneHandle = ZoneHandleHit | (ZoneLineHit & {p: Point});

/** A room side under the pointer, t along it (0–1); body: the pointer is on the wall's fill beside it. */
interface EdgeHit {
  kind: 'edge';
  room: Room;
  i: number;
  t: number;
  body?: boolean;
}

/** What is under the pointer (hit). */
type RoomHit =
  | ZoneHandleHit
  | ZoneLineHit
  | {kind: 'thick'; W: SelectedWall}
  | {kind: 'vertex'; room: Room; i: number}
  | OpeningHit
  | EdgeHit
  | {kind: 'room'; room: Room};

/** A rectangle being drawn: by dragging, or (click) by two clicks, a corner and then the opposite one. */
interface RectDraft {
  kind: 'rect';
  a: Point;
  b: Point;
  click?: boolean;
  points?: undefined;
}

/** An outline being clicked corner by corner. */
interface PolyDraft {
  kind: 'poly';
  points: Point[];
  click?: undefined;
  a?: undefined;
  b?: undefined;
}

type RoomDraft = RectDraft | PolyDraft;

/** A zone border being dragged across its room, from start along n. */
interface ZoneLineDrag {
  kind: 'zoneline';
  room: Room;
  start: Point;
  z0: RoomZone;
  n: Vector;
  moved?: boolean;
}

/** A zone border being dragged off side i (its start a, its inward normal). */
interface ZoneHandleDrag {
  kind: 'zonehandle';
  room: Room;
  i: number;
  a: Point;
  nIn: Vector;
  start: Point;
  moved?: boolean;
}

/** A wall's thickness being dragged by its handle: from t0, the pointer p0 across the wall from its middle m0. */
interface ThickDrag {
  kind: 'thick';
  W: SelectedWall;
  orig: Map<string, Outline>;
  t0: number;
  m0: Point;
  p0: number;
  start?: undefined;
  moved?: boolean;
}

/** A corner being dragged; once it moves, the corners of the rooms meeting at it move with it (joinCorners). */
interface VertexDrag {
  kind: 'vertex';
  room: Room;
  i: number;
  junction?: CornerJunction;
  start?: undefined;
  moved?: boolean;
}

/** A wall being dragged along its normal n, with the neighbours' edges on it. */
interface EdgeDrag {
  kind: 'edge';
  room: Room;
  i: number;
  t: number;
  n: Vector;
  start: Point;
  orig: Map<string, Outline>;
  edges: EdgeRef[];
  /** The openings' places at the start, for those on other walls to stay put (holdOpenings). */
  places: Map<string, OpeningAt>;
  moved?: boolean;
}

/** A whole room being dragged, with its floor pieces and its division into two areas as they were. */
interface RoomBodyDrag {
  kind: 'room';
  room: Room;
  start: Point;
  orig: Map<string, Outline>;
  floorPieces: FloorPiece[] | undefined;
  zone: RoomZone | undefined;
  moved?: boolean;
}

/** What the rooms mode drags; moved: past the 3 px threshold. */
type RoomDrag = ZoneLineDrag | ZoneHandleDrag | ThickDrag | VertexDrag | EdgeDrag | RoomBodyDrag;

/** The split line through the pointer (cutAt): its room, the chord, the two parts and their areas, the slanted wall it follows, a part too thin. */
interface CutLine {
  room: Room;
  ch: Segment;
  parts: [SplitPart, SplitPart];
  areas: number[];
  slantedWall: Segment | null;
  narrow: boolean;
}

/** A room side's length label on the plan (canvas px), clicked to type the length. */
interface DimHit {
  X: number;
  Y: number;
  room: string;
  i: number;
}

/** A finish as the swatches show it (surfaces.ts FLOOR_KINDS, WALL_KINDS). */
interface FinishKind {
  label: string;
}

/** The floor's or the walls' finishes (FIN): the kinds by key, the frequent ones, the popup's groups, a swatch and the base colour. */
interface FinishCatalog {
  kinds: Record<string, FinishKind>;
  quick: string[];
  groups: Array<[group: string, kinds: string[]]>;
  swatch(kind: string, tint?: string | null, pattern?: FinishPattern): string;
  base(kind: string, tint?: string | null): string;
}

/**
 * A row of finish swatches (floorState, wallState, sideState): what is chosen now (auto: guessed, autoTip says how), whether the
 * AI build put pieces there, and what a pick, a custom colour, a pattern (D-089), a reset and "Same as room" do.
 */
interface FinishState {
  type: 'floor' | 'wall';
  key: string;
  title: string;
  cur: string;
  /** The custom colour; null or none: the finish's own. */
  tint: string | null | undefined;
  /** The pattern parameters set for the chosen finish (only those it uses); none set: its own look. */
  pattern: FinishPattern;
  /** Set the pattern; an empty one goes back to the finish's own. */
  setPattern(pattern: FinishPattern): void;
  auto: boolean;
  autoTip: string;
  ai: boolean;
  pick(kind: string): void;
  setTint(hex: string): void;
  reset(): void;
  same?: (() => void) | null;
}

/** The open finish popup: its row's key, whose panel it belongs to, and the row's state now. */
interface FinishPopup {
  key: string;
  owner: string;
  get: () => FinishState;
}

// the “draw a rectangle” step — one text for the “Draw from scratch” start, ⌘Z after the first rectangle and “Split” without rooms
// The outline step's words: the whole home, or the floor being drawn of a home of several (D-145).
export const drawRect = (plan: Pick<Plan, 'storeys'>): string =>
  hasStoreys(plan)
    ? `${t('Mark two opposite outer corners of this floor.')}<small>${t('Draw a rectangle that fits the whole floor.')}</small>`
    : `${t('Mark two opposite outer corners of your apartment.')}<small>${t('Draw a rectangle that fits your whole home.')}</small>`;
export function roomsMode(ed: Editor): RoomsMode {
  let tool: RoomTool = 'select';
  let drag: RoomDrag | null = null;
  let draft: RoomDraft | null = null;
  let hover: Point | null = null;
  let lastClick: {id: string; t: number} | {id?: undefined; t?: undefined} = {};
  let hoverWall: WallSelection | null = null;
  let aim: WallSelection | null = null;
  let aimKey: string | null = null;
  let thickMore = false;
  let cut: CutLine | null = null;
  let dimHits: DimHit[] = [];
  let buildPop: HTMLElement | null = null;
  // “Split” draws a border with no wall (D-151): two rooms in one open space. Off each time the tool is picked anew.
  let noWall = false;
  // One such border asked for by “Several rooms here”, in this room only (null: in any); once drawn, the step goes on. The plan
  // it was asked in: an undo, a restored version or another floor puts another in its place, and the question is over.
  let borderAsk: {room: string | null; plan: Plan} | null = null;
  // the rooms open to each other before the drag now on: a side dragged longer opens no other wall (keepOpenPairs)
  let openBefore = new Set<string>();
  // Typical thicknesses (for handle snapping, when per-wall thickness is enabled).
  const typicalThicknesses = (interior: boolean): number[] => {
    if (units() === 'ft') return interior ? innerThicks() : outerThicks();
    return interior ? [0.1, 0.12, 0.2, 0.3] : [0.25, 0.3, 0.38, 0.51, 0.64];
  };
  const each = (): boolean => ed.prefs?.wallEach;
  const len = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const cm = (x: number): number => Math.round(x * 100);
  // The selected wall: sel.wall = {room, i} — a room side; the wall info is fresh every time (after edits the sides move).
  const wallOf = (w: WallSelection | null | undefined): SelectedWall | null => {
    const r = w && roomById(plan(), w.room);
    if (!r || w.i >= r.polygon.length) return null;
    const W = wallAt(plan(), r, w.i, w.t ?? 0.5) as SelectedWall; // ea and eb are set just below
    const [lo, hi] = W.seg;
    W.ea = W.a;
    W.eb = W.b;
    W.a = [W.ea[0] + W.u[0] * lo, W.ea[1] + W.u[1] * lo];
    W.b = [W.ea[0] + W.u[0] * hi, W.ea[1] + W.u[1] * hi];
    return W;
  };
  const selWall = (): SelectedWall | null => wallOf(sel().wall);
  // The wall band from room A: from its inner face to the outer one (or to the neighbour's face).
  const span = (W: WallInfo): number => (W.interior ? W.gap + WALL.inner : W.t - WALL.inner);
  const faceMid = (W: WallInfo): Point => {
    const m = [(W.a[0] + W.b[0]) / 2, (W.a[1] + W.b[1]) / 2];
    const d = span(W);
    return [m[0] + W.n[0] * d, m[1] + W.n[1] * d];
  };
  // the thickness label is on the wall axis, slightly to the side along it, so as not to cover the handle
  const bandMid = (W: WallInfo): Point => {
    const m = [(W.a[0] + W.b[0]) / 2, (W.a[1] + W.b[1]) / 2];
    const d = (span(W) - WALL.inner) / 2;
    const k = Math.min(34 / v().sc, Math.hypot(W.b[0] - W.a[0], W.b[1] - W.a[1]) / 3);
    return [m[0] + W.n[0] * d + W.u[0] * k, m[1] + W.n[1] * d + W.u[1] * k];
  };
  const inMP = (p: Point, mp: MultiPolygon): boolean =>
    mp.some(([outer, ...holes]) => pointIn(p, outer) && !holes.some(h => pointIn(p, h)));
  const m = {id: 'rooms'} as RoomsModeHooks; // its members are set below, before app.ts calls any
  const ops: OpeningsTool = openingsTool(ed);
  m.dragCursor = () =>
    ops.dragCursor() ||
    (drag
      ? drag.kind === 'edge' || drag.kind === 'zoneline'
        ? axisCursor(drag.n)
        : drag.kind === 'zonehandle'
          ? axisCursor(drag.nIn)
          : drag.kind === 'thick'
            ? axisCursor(drag.W.n)
            : 'move'
      : null);
  m.cancelDrag = () => {
    drag = null;
    draft = null;
    cut = null;
    ops.cancelDrag();
  };
  const v = (): PlanView2d => ed.v;
  const plan = (): Plan => ed.plan;
  const sel = (): Selection => ed.sel;
  // internal: called only by ed.setTool (the single tool state machine in app.ts)
  // The “rectangle → split” wizard follows the plan, not the clicks: ⌘Z or deleting the only room
  // go back to “Draw a rectangle”, the room is back — “Split” again. Finished — via “Done”.
  // the outline step's card; over a photo with the tip on turning it, as flows.ts shows it after the area dialog
  // The plan photo's scale from a wall, at hand on the steps over it (12.12: it took a tester 3 minutes in the menus).
  const scaleButton = (): StepCard[1] =>
    ed.underlay.ready ? [[t('Set scale from a wall'), () => ed.flows.calibrate()]] : [];
  const rectStep = (): StepCard => [
    ed.underlay.ready
      ? `${drawRect(plan())}<small>${t('Photo at an angle? Turn it by the circle above the photo.')}</small>`
      : drawRect(plan()),
    scaleButton(),
    ed.aim.photo,
  ];
  const lineTurns = t('The line turns as the mouse moves, or with Tab.');
  const SPLIT_STEP = `${t('Split into rooms: a click adds a wall.')}<small>${lineTurns}</small><small>${t('Tip: a wall runs across the whole room. Split into large parts first, then each part. Delete extras later.')}</small><small>${t('Select and delete any extra area outside your home.')}</small><small>${t('You can also paint the floor and walls: select a room with the arrow.')}</small><small>${t('Windows and doors come in the next step.')}</small>`;
  const NO_WALL_STEP = `${t('Open space: a click adds a border, no wall.')}<small>${t('Kitchen and living room in one space: each keeps its own lights, sensors and Home Assistant area.')}</small><small>${lineTurns}</small>`;
  // a strip above the bottom bar, does not move; after the first split — on one line (the owner)
  const SPLIT_O = (): StepOptions => ({id: 'split', fixed: true});
  const OPEN_STEP = `${t('Now windows and doors: click a wall where they are in the photo and choose “Window” or “Door”. When all are added, click “Done”.')}<small>${t('Drag an opening along the wall or by its edges. Delete extras.')}</small>`;
  // The “Link rooms” step: the wizard itself goes in order (top to bottom, left to right), highlights a room without a link and
  // asks for its area; a click on another room selects that one instead, a small one too (link-cells.ts). Shafts and pieces
  // smaller than 1 m² are not in the walk.
  const cells = (): RoomCell[] => walkedCells(plan().rooms);
  const readingCells = inReadingOrder;
  const curCell = (): RoomCell | null => (wiz?.at === 'names' ? askedCell(plan().rooms, wiz.cur) : null);
  const curRoom = (): Room | null => curCell()?.r || null;
  // nothing done on the step — the button honestly says “Skip”, something done — “Done”
  function openStep(): void {
    const has = plan().openings.length > 0;
    const W = selWall();
    // a railing takes no window or door (its buttons are the glass and the wall back): the card does not ask for one
    const choose = W && !W.open && !W.rail && (['window', 'door'] as const).some(k => ops.can(W, k));
    const state = sel().opening ? 'edit' : choose ? 'choose' : 'wall';
    // the staircase asked about too, until the floor has one
    const key = has + '|' + state + '|' + asksForStairs(plan());
    // the step cards are shown only by wizard(), while a step is on
    if (wiz!.opened === key) return;
    wiz!.opened = key;
    const short =
      state === 'edit'
        ? t('Move the opening and drag its edges.')
        : state === 'choose'
          ? t('Choose “Window” or “Door”.')
          : t('Click a wall to add a window or door.');
    // The instruction at the bottom, the focus on the selected wall's actions, without a frame around the whole plan. A floor
    // with one over it and no staircase yet is offered its staircase here: it is structure, as the windows and doors are.
    const ask = stairsAsk(plan());
    ed.step(
      ask ? `${OPEN_STEP}<small>${esc(ask)}</small>` : OPEN_STEP,
      [
        ...(ask ? [[t('Staircase'), () => addStairs(ed)] as BannerButton] : []),
        [
          has ? t('Done') : t('For later'),
          () => (has ? openDone() : ed.path.after('open', {defer: true})),
          has,
        ],
      ],
      null,
      {id: 'open', fixed: true, compact: true, short},
    );
  }
  // “Done” without a single window — ask again (the owner): doors were placed but windows forgotten. The answer is for this time only.
  function openDone(): void {
    if (plan().openings.some(o => o.kind === 'window')) {
      ed.path.after('open');
      return;
    }
    ed.banner(t('You haven’t added any windows. Continue anyway?'), [
      [
        t('Continue'),
        () => {
          ed.banner();
          ed.path.after('open');
        },
      ],
      [t('Add windows'), () => ed.banner(), true],
    ]);
  }
  // “Rooms”: until split — “Skip” is unobtrusive (it was tempting to press “Done” just to make the card go away — the owner)
  function splitStep(): void {
    const has = plan().rooms.length > 1;
    const key = `${has}|${noWall}`;
    // shown only by wizard(), while a step is on
    if (wiz!.splitShown === key) {
      syncBorderSwitch();
      return;
    }
    wiz!.splitShown = key;
    ed.step(
      noWall ? NO_WALL_STEP : SPLIT_STEP,
      [
        borderSwitch(),
        ...scaleButton(),
        [has ? t('Done') : t('One room'), () => ed.path.after('split'), has],
      ],
      null,
      SPLIT_O(),
    );
  }
  // What a click with “Split” puts between two rooms: a wall, or none.
  function borderSwitch(): HTMLElement {
    const box = el('<div class="seg border-seg" role="group"></div>');
    const kinds: Array<[label: string, ic: string, key: string, pick: () => void]> = [
      [t('Wall'), 'wall', 'S', () => ed.setTool('split')],
      [t('No wall'), 'nowall', 'N', splitWithNoWall],
    ];
    for (const [label, ic, key, pick] of kinds) {
      const button = el(`<button title="${label} (${key})">${icon(ic, 15)}<span>${label}</span></button>`);
      button.onclick = pick;
      box.append(button);
    }
    syncBorderSwitch(box);
    return box;
  }
  // The one that is on; with the arrow in hand a click splits nothing, so neither is.
  function syncBorderSwitch(box: Element | null = $('banner').querySelector('.border-seg')): void {
    if (!box) return;
    [...box.children].forEach((button, i) => {
      const isOn = tool === 'split' && noWall === (i === 1);
      button.classList.toggle('on', isOn);
      button.setAttribute('aria-pressed', String(isOn));
    });
  }
  function splitWithNoWall(): void {
    ed.setTool('split');
    if (tool !== 'split') return; // nothing to split yet, or no splitting here (the AI build's rooms check)
    noWall = true;
    m.refresh();
    ed.draw();
  }
  // “Several rooms here” (Link rooms, a room's panel): one border with no wall in this room, then the rooms are linked on.
  function askBorder(roomId: string | null): void {
    splitWithNoWall();
    if (tool !== 'split') return;
    borderAsk = {room: roomId, plan: plan()};
    m.refresh();
    ed.draw();
  }
  function borderAdded(room: Room, added: Room): void {
    ed.setTool('select'); // ends borderAsk
    if (wiz?.at === 'names') {
      // first what is left of the room, then the part drawn off; one linked already is asked about no more
      const next = [room, added].find(each => !each.area);
      wiz.cur = next ? {id: next.id, z: false} : null;
      return;
    }
    sel().room = added.id;
    roomLink = added.id;
  }
  // The areas the step links rooms to: Home Assistant's, or the room names offered in their place (a build outside it). On a
  // home of several floors, the floor shown's (core/storeys.ts storeyAreas).
  const linkAreas = (): HaArea[] => ed.linkNames ?? storeyAreas(plan(), ed.ha.areas());
  function areasStep(): void {
    if (borderAsk) {
      if (wiz!.named === 'border') return;
      wiz!.named = 'border';
      ed.step(
        `${t('Click where one room ends and the next begins.')}<small>${t('No wall is added: only a dashed border.')}</small><small>${lineTurns}</small>`,
        [[t('Cancel'), () => ed.setTool('select')]],
        null,
        {id: 'names'},
      );
      return;
    }
    const rs = cells();
    const n = rs.filter(cellArea).length;
    const k = rs.filter(c => !cellArea(c) && cellSkip(c)).length;
    const left = rs.length - n - k;
    const used = new Set(plan().rooms.flatMap(r => [r.area, zoneParts(r) && r.zone!.area])); // zoneParts: it has a zone
    // the names left are only offered, not asked for: none listed as missing (nor on a home of several floors: they may be
    // on another floor)
    const rest =
      ed.linkNames || hasStoreys(plan())
        ? []
        : linkAreas()
            .filter(a => !used.has(a.area_id))
            .map(a => a.name);
    const cur = curCell();
    const cellsKey = readingCells(rs)
      .map(c => [cellId(c), cellArea(c) || '', cellSkip(c) ? 1 : 0, cellName(c)].join(':'))
      .join(',');
    const key = [n, k, rs.length, rest.join(), cellsKey, cur ? cellId(cur) : ''].join('/');
    // shown only by wizard(), while a step is on
    if (wiz!.named === key) return;
    wiz!.named = key;
    const tail = k
      ? t('Linked {0} of {1} · skipped {2}.', n, rs.length, k)
      : t('Linked {0} of {1}.', n, rs.length);
    const lead = ed.linkNames
      ? t('Choose what each room is: the video’s frames of it go with the name.')
      : t('Choose a room from Home Assistant so we can find its lights and sensors.');
    ed.step(
      `${lead}<small>${tail}${rest.length ? ' ' + t('Not on the plan: {0}.', esc(rest.join(', '))) : ''}</small>`,
      [
        // areas with no room of their own while every room is linked: some are often parts of one open space (no splitting in
        // the AI build's rooms check, where the circles divide a room)
        ...(!left && rest.length && !linksOnly
          ? [[t('Split a room'), () => askBorder(null)] as BannerButton]
          : []),
        [
          // every room answered, some left for later: the step goes on, it is not put off (the walks of 12.12: "Finish
          // later" was the only way on and read as stopping)
          left ? t('Finish later') : k ? t('Continue') : t('Done'),
          () => ed.path.after('names', {defer: !!(left || k)}),
          !left,
        ],
      ],
      null,
      {id: 'names', short: left && !ed.linkNames ? t('Link rooms to Home Assistant.') + ' ' + tail : tail},
    );
  }
  // A cell's key, its name as the row and the plan show it (a linked one: its area's; a zone's part not linked: “Part of room”).
  const cellId = (c: RoomCell): string => c.r.id + (c.z ? '/z' : '');
  const cellName = (c: RoomCell): string => {
    const linkedTo = cellArea(c);
    if (linkedTo) return ed.areaName(linkedTo) || c.r.name || '';
    return c.z ? t('Part of room') : c.r.name || '';
  };
  // next — the “Furniture” step (modes/furniture.ts), after it “Lights” (modes/lights.ts): lighting is often on furniture
  function toFurniture(): void {
    wiz = null;
    ed.step(null);
    ed.wizard?.set(plan().id, {furn: true});
    ed.modes.furniture?.reset?.();
    ed.setMode('furniture');
  }
  function toLights(): void {
    wiz = null;
    ed.step(null);
    ed.wizard?.set(plan().id, {lights: true});
    ed.modes.lights?.reset?.();
    ed.setMode('lights');
  } // the step from scratch — from the first room
  m.unnamed = r => wiz?.at === 'names' && !r.area && !r.solid;
  m.unnamedZone = r => wiz?.at === 'names' && !r.zone?.area;
  let wiz: RoomsWizard | null = null;
  // a new plan: the wizard is as it was left in this project (after a reload the step is in place), taken on the first draw
  let restore = false;
  m.reset = () => {
    wiz = null;
    restore = true;
  };
  const persist = (): void => ed.wizard?.set(plan().id, wiz && {open: !!wiz.open, names: !!wiz.names});
  // for the test panel: which step the wizard is on and jumping to a step ('rect' | 'split' | 'open' | 'names' | 'furniture' | 'lights' | null — no wizard)
  m.wizardPhase = () => wiz?.at || null;
  m.linkingOnly = () => linksOnly;
  m.wizardAt = at => {
    if (!at) {
      wiz = null;
      persist();
      ed.step(null);
      return;
    }
    if (at === 'lights') {
      toLights();
      return;
    }
    if (at === 'furniture') {
      toFurniture();
      return;
    }
    wiz = {back: null, at: null, open: at === 'open' || at === 'names', names: at === 'names'};
    wizard();
  };
  // The “Link rooms” step alone, for the AI build's rooms check (ai-review.ts, its rooms tool): the same panel over the room,
  // chips and circles as on the guided path. Rooms are linked and divided into zones there, and a zone's part may be joined
  // to the room beside it; no wall, corner, door or window moves (the owner, 2026-12-01: "when I change zones the wall
  // editor must be off", after a corner he took for a zone's pulled the corridor out of shape), no size is typed and nothing
  // is added or taken away. The project's own guided progress is put back after: the check is no step of its path.
  let linksOnly = false;
  let progressBefore: WizardProgress | null = null;
  m.linkStep = (on, names = null) => {
    if (on === linksOnly) return;
    if (on) {
      progressBefore = ed.wizard?.get(plan().id) ?? null;
      linksOnly = true;
      ed.linkNames = names;
      // no wall tool there (the owner, 2026-12-01: the wall editor is off while zones are changed): S split rooms
      ed.setTool('select');
      m.wizardAt('names');
      return;
    }
    linksOnly = false;
    ed.linkNames = null;
    m.wizardAt(null);
    ed.wizard?.set(plan().id, progressBefore);
    progressBefore = null;
  };
  /**
   * What a press or the pointer finds, on the link step alone: a room (no shaft), a zone's circle or border; else nothing
   * (hit gives no wall, corner, door or window there).
   */
  function linkHit(h: RoomHit | null): RoomHit | null {
    if (!linksOnly || !h) return h;
    const linkable = h.kind === 'room' ? !h.room.solid : h.kind === 'zonehandle' || h.kind === 'zoneline';
    return linkable ? h : null;
  }
  /** The cursor over a wall that is dragged across itself: ↔ or ↕, or slanted as the wall runs. */
  function edgeCursor(h: EdgeHit): string {
    const a = h.room.polygon[h.i];
    const b = h.room.polygon[(h.i + 1) % h.room.polygon.length];
    return axisCursor([a[1] - b[1], b[0] - a[0]]);
  }
  /** A wall being dragged from the press at p: its side of the room, with the neighbours' sides on it (linkedEdges). */
  function edgeDrag(h: EdgeHit, p: Point): EdgeDrag {
    const pp = h.room.polygon;
    const a = pp[h.i];
    const b = pp[(h.i + 1) % pp.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return {
      kind: 'edge',
      room: h.room,
      i: h.i,
      t: h.t,
      n: [-(b[1] - a[1]) / l, (b[0] - a[0]) / l],
      start: p,
      orig: snapshot(plan()),
      // an outer wall with the next rooms' parts of it on the same line
      edges: [[h.room, h.i], ...linkedEdges(plan(), h.room, h.i, {facade: true})],
      places: openingPlaces(plan()),
    };
  }
  function wizard(): void {
    if (restore && ed.mode === m) {
      restore = false;
      const s = ed.wizard?.get(plan().id);
      if (s && !s.lights && !s.furn && !s.sens && !s.fin && !s.view && !wiz)
        // a saved progress has `at` only in the lights step, which is not restored here; the lines below set at anyway
        wiz = {back: null, at: null, ...s} as RoomsWizard;
    }
    if (!wiz || ed.mode !== m) return;
    const at = !plan().rooms.length ? 'rect' : wiz.names ? 'names' : wiz.open ? 'open' : 'split';
    if (wiz.at === at) {
      if (at === 'names') areasStep();
      if (at === 'open') openStep();
      if (at === 'split') splitStep();
      return;
    }
    wiz.at = at;
    persist();
    if (at === 'rect') {
      wiz.open = wiz.names = false;
      ed.step(...(wiz.back || rectStep()));
      ed.setTool('rect');
    } else if (at === 'open') {
      wiz.opened = null;
      openStep();
      ed.setTool('select');
    } else if (at === 'names') {
      wiz.named = null;
      wiz.cur = null;
      sel().room = null;
      if (linkSameNames()) queueMicrotask(() => ed.commit());
      areasStep();
      ed.setTool('select');
    } else {
      sel().room = null;
      wiz.splitShown = null;
      splitStep();
      ed.setTool('split');
      // the whole apartment is outlined — zoom in right away, to the full height: splitting is more precise (the owner)
      if (plan().rooms.length === 1) ed.fit(plan().rooms[0].polygon, {card: true, pad: 16});
    }
  }
  m.setTool = t => {
    tool = t;
    noWall = false;
    borderAsk = null;
    draft = null;
    cut = null;
    ed.guides = []; // the line a cut was lined up with goes with it
    xRoom = null;
    xAway = false;
    xCut = null;
    stopHover();
    closeHint();
    // Creation was chosen explicitly: the previous selection must not swallow the first click on the plan.
    if (['rect', 'poly', 'split'].includes(t)) {
      sel().room = null;
      sel().wall = null;
      sel().opening = null;
      sel().vertex = null;
      ed.view.select(null);
      hoverWall = null;
      ops.hover(null);
    }
    if (t === 'split') {
      cutDir = null;
      cutLock = false;
      cutRoom = null;
      mv = [0, 0];
      lastP = null;
    }
    m.refresh();
    ed.draw();
    v().cv.style.cursor = t === 'select' ? '' : 'crosshair';
  };
  m.tool = () => tool;

  // Circles for two areas: for the room highlighted on the step without a division — in the middle of each side longer than 60 cm,
  // right on its line (the circle catches the click before the wall; by the rest of the line the wall is dragged as usual); for a divided
  // room — in the middle of the border (the “Link rooms” step or the selected room).
  function zoneHandles(): ZoneHandle[] {
    const out: ZoneHandle[] = [];
    if (tool !== 'select' || ed.mode !== m) return out;
    const cc = curCell();
    // drawn only in the AI build's rooms check: elsewhere a room is divided by a border with no wall (askBorder)
    if (linksOnly && cc && !sel().room && !zoneParts(cc.r)) {
      const P = cc.r.polygon;
      const s = area(P) > 0 ? 1 : -1;
      P.forEach((a, i) => {
        const b = P[(i + 1) % P.length];
        const L = len(a, b);
        if (L < 0.6) return;
        const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        const nIn: Vector = [-u[1] * s, u[0] * s];
        out.push({kind: 'zonehandle', room: cc.r, i, a, nIn, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]});
      });
    }
    for (const r of plan().rooms) {
      const zp = zoneParts(r);
      if (zp && (wiz?.at === 'names' || sel().room === r.id))
        out.push({
          kind: 'zoneline',
          room: r,
          zp,
          p: [(zp.ch[0][0] + zp.ch[1][0]) / 2, (zp.ch[0][1] + zp.ch[1][1]) / 2],
        });
    }
    return out;
  }
  // ---------- hit testing and snapping ----------
  // The “Windows & doors” step (D-044): where the opening will land — the wall under the pointer, otherwise the nearest wall of the room under the pointer
  // (outside the apartment — up to 36 px). The band of the future opening “runs” along it, a click selects the wall at that same point.
  const aimOn = (): boolean => wiz?.at === 'open' && tool === 'select' && !drag && !sel().opening;
  function openAim(p: Point, h: RoomHit | null): WallSpot | null {
    if (h?.kind === 'edge') return {room: h.room, i: h.i, t: h.t};
    if (h && h.kind !== 'room') return null;
    const lim = h ? Infinity : 36 / v().sc;
    let best: (WallSpot & {d: number}) | null = null;
    for (const r of h ? [h.room] : plan().rooms) {
      if (r.solid) continue;
      const P = r.polygon;
      for (const {edge, from, a, b} of wallRuns(plan(), r)) {
        const [d, share] = segDist(p, a, b);
        const t = (from + share * len(a, b)) / len(P[edge], P[(edge + 1) % P.length]);
        if (d < lim && (!best || d < best.d)) best = {d, room: r, i: edge, t};
      }
    }
    return best;
  }
  // while the band is visible, a ring spreads from it — once every 1.4 s, like on pulsing buttons
  let ghostTick = false;
  function pulseGhost(): void {
    if (ghostTick) return;
    ghostTick = true;
    const tick = (): void => {
      if (ed.mode !== m || !aimOn() || !(aim || sel().wall)) {
        ghostTick = false;
        return;
      }
      ed.draw();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function hit(p: Point): RoomHit | null {
    {
      // a zone's circle is caught a little way off it (about 14 px): a press beside it took the wall and moved it, with the
      // shaft on that wall's line (the owner, 2026-12-01: "I wanted the zone, not the wall")
      const tol = v().tol();
      const zh = zoneHandles().find(h => dist2(p, h.p) < (tol * 1.8) ** 2);
      if (zh) return zh;
    }
    const tol = v().tol();
    // the link step edits no wall, corner, door or window (the owner, 2026-12-01: "when I change zones the wall editor must
    // be off"): a corner in the middle of a side was taken for a zone's and pulled the room out of shape. A zone's border
    // moves, a room is asked about, and a press anywhere else moves the plan.
    if (linksOnly) {
      for (const r of plan().rooms) {
        const zp = zoneParts(r);
        if (zp && segDist(p, zp.ch[0], zp.ch[1])[0] < tol * 0.8) return {kind: 'zoneline', room: r, zp};
      }
      for (const r of plan().rooms) if (pointIn(p, r.polygon)) return {kind: 'room', room: r};
      return null;
    }
    const order = [...plan().rooms].sort((a, b) => +(b.id === sel().room) - +(a.id === sel().room));
    const W = selWall();
    if (each() && W && !W.open && dist2(p, faceMid(W)) < (tol * 1.3) ** 2) return {kind: 'thick', W};
    for (const r of order)
      for (let i = 0; i < r.polygon.length; i++)
        if (dist2(p, r.polygon[i]) < tol * tol) return {kind: 'vertex', room: r, i};
    const oh = ops.hit(p, tool);
    if (oh) return oh; // windows and doors lie on walls — they come before walls
    for (const r of order)
      for (let i = 0; i < r.polygon.length; i++) {
        const [d, t] = segDist(p, r.polygon[i], r.polygon[(i + 1) % r.polygon.length]);
        if (d < tol * 0.8) return {kind: 'edge', room: r, i, t};
      }
    // the wall body (dark fill on the plan) — the room side nearest to the point
    if (ed.walls2d && inMP(p, ed.walls2d)) {
      let best = null;
      for (const r of plan().rooms)
        for (let i = 0; i < r.polygon.length; i++) {
          const [d, t] = segDist(p, r.polygon[i], r.polygon[(i + 1) % r.polygon.length]);
          if (!best || d < best.d) best = {d, room: r, i, t};
        }
      if (best && best.d < 0.8) return {kind: 'edge', room: best.room, i: best.i, t: best.t, body: true};
    }
    for (const r of order) {
      const zp = zoneParts(r);
      if (zp && segDist(p, zp.ch[0], zp.ch[1])[0] < tol * 0.8) return {kind: 'zoneline', room: r, zp};
    }
    for (const r of order) if (pointIn(p, r.polygon)) return {kind: 'room', room: r};
    return null;
  }
  /** The rooms of the floor next to the one shown (under it, or over a basement): what it is lined up with. */
  function floorNextRooms(): Room[] {
    if (!hasStoreys(plan())) return [];
    const next = storeyNext(plan(), shownStorey(plan()).id);
    return next ? storeyRooms(plan(), next.id) : [];
  }
  // The floor next to this one is caught from further away than the floor's own corners: its walls are where these go.
  const FLOOR_NEXT_PX = 14;
  /** The corners of the floor next to this one, for the floor's corners, sides and rooms to dock onto. */
  const floorNextCorners = (): Point[] => floorNextRooms().flatMap(room => room.polygon);
  /**
   * The nearest line, along `axis`, among the floor next to this one's corners to any of these positions (each moved by the
   * drag): the shift that puts it there, and the line; none further than FLOOR_NEXT_PX on the screen.
   */
  function dockToFloorNext(positions: number[], axis: 0 | 1): {shift: number; line: number} | null {
    let best: {shift: number; line: number} | null = null;
    const tolerance = v().tol(FLOOR_NEXT_PX);
    for (const corner of floorNextCorners())
      for (const position of positions) {
        const shift = corner[axis] - position;
        if (Math.abs(shift) < tolerance && (!best || Math.abs(shift) < Math.abs(best.shift)))
          best = {shift, line: corner[axis]};
      }
    return best;
  }
  // To x and y of other corners (alignment, right angles), otherwise to the grid.
  function snapPoint(p: Point, skip?: ((r: Room, i: number) => boolean) | null, free?: boolean): Point {
    ed.guides = [];
    if (free) return p;
    const tol = v().tol();
    let [x, y] = p;
    let bx = tol;
    let by = tol;
    // set by consider, inside the loops' callbacks
    let gx = null as Point | null;
    let gy = null as Point | null;
    const consider = (q: Point): void => {
      if (Math.abs(q[0] - p[0]) < bx) {
        bx = Math.abs(q[0] - p[0]);
        gx = q;
      }
      if (Math.abs(q[1] - p[1]) < by) {
        by = Math.abs(q[1] - p[1]);
        gy = q;
      }
    };
    for (const r of plan().rooms)
      r.polygon.forEach((q, i) => {
        if (!skip?.(r, i)) consider(q);
      });
    draft?.points?.forEach(consider);
    // a home of several floors (D-145): the corners of the floor next to this one too, so its walls stand over that one's; caught
    // from further away (FLOOR_NEXT_PX)
    if (!gx) {
      const dock = dockToFloorNext([p[0]], 0);
      if (dock) gx = [dock.line, p[1]];
    }
    if (!gy) {
      const dock = dockToFloorNext([p[1]], 1);
      if (dock) gy = [p[0], dock.line];
    }
    if (gx) {
      x = gx[0];
      ed.guides.push({x});
    } else if (ed.grid) x = snapToGrid(x);
    if (gy) {
      y = gy[1];
      ed.guides.push({y});
    } else if (ed.grid) y = snapToGrid(y);
    return [+x.toFixed(4), +y.toFixed(4)];
  }

  // ---------- “Split”: a line through the pointer; direction follows the mouse movement, at a wall — parallel to it, Tab — rotate ----------
  // Moving up and down — the line is horizontal and follows the pointer, left and right — vertical (like dragging a ruler).
  // Right at a wall (closer than NEAR pixels, in a narrow room a fifth of its depth) — parallel to it: this is a strong hint “the wall is here”. Tab rotates and holds the direction
  // until the pointer comes to a wall or leaves the room. The position snaps to the corners of other rooms and to the grid; Shift — no snapping.
  const NEAR = 25;
  let cutDir: Vector | null = null;
  let cutLock = false;
  let cutRoom: string | null = null;
  let mv: Vector = [0, 0];
  let lastP: Point | null = null;
  // A step longer than this (pixels) is the pointer coming back from elsewhere, not a movement: the point it last had here
  // could be from before a click on a panel or a trip outside the room, and the jump from it used to turn the line, so the
  // same move gave a horizontal wall in one home and a vertical one in another.
  const JUMP_PX = 150;
  function trackMove(p: Point): void {
    if (!lastP) {
      lastP = p;
      return;
    }
    const sc = v().sc;
    const d = [(p[0] - lastP[0]) * sc, (p[1] - lastP[1]) * sc];
    lastP = p;
    if (Math.hypot(d[0], d[1]) > JUMP_PX) {
      mv = [0, 0];
      return;
    }
    mv = [mv[0] * 0.75 + d[0], mv[1] * 0.75 + d[1]];
  }
  function cutAt(p: Point, free: boolean): CutLine | null {
    const r = [...plan().rooms]
      .sort((a, b) => +(b.id === sel().room) - +(a.id === sel().room))
      .filter(r => !borderAsk?.room || r.id === borderAsk.room)
      .find(r => pointIn(p, r.polygon));
    if (!r) {
      cutRoom = null;
      cutLock = false;
      lastP = null; // outside the rooms: the movement starts again on the way back in
      return null;
    }
    if (r.id !== cutRoom) {
      cutRoom = r.id;
      cutLock = false;
      cutDir = null;
      mv = [0, 0];
    }
    // the nearest room side; set inside the callback, and a room always has a side longer than 1e-6
    let best = null as {d: number; a: Point; b: Point} | null;
    r.polygon.forEach((a, i) => {
      const b = r.polygon[(i + 1) % r.polygon.length];
      if (len(a, b) < 1e-6) return;
      const [d] = segDist(p, a, b);
      if (!best || d < best.d) best = {d, a, b};
    });
    const nearest = best!;
    const u: Vector = [
      (nearest.b[0] - nearest.a[0]) / len(nearest.a, nearest.b),
      (nearest.b[1] - nearest.a[1]) / len(nearest.a, nearest.b),
    ];
    const nn: Vector = [-u[1], u[0]];
    // In a narrow room NEAR from both long walls would cover the whole room and the line could never turn across it,
    // so the band at a wall is at most a fifth of the room's depth across that wall.
    const depthOffWall = ((): number => {
      const offsets = r.polygon.map(q => q[0] * nn[0] + q[1] * nn[1]);
      return Math.max(...offsets) - Math.min(...offsets);
    })();
    const nearPx = Math.min(NEAR, (depthOffWall * v().sc) / 5);
    const atWall = nearest.d * v().sc < nearPx;
    // Right at a wall the line follows that wall, even a short slanted one. Away from it the line runs along or across the
    // room's main walls: a bay's slanted side being the nearest one used to tilt the line across the whole living room.
    const reference: Vector = atWall ? u : mainWallDirection(r.polygon);
    const referenceNormal: Vector = [-reference[1], reference[0]];
    const along = (q: Vector): number => Math.abs(q[0] * reference[0] + q[1] * reference[1]);
    const across = (q: Vector): number => Math.abs(q[0] * referenceNormal[0] + q[1] * referenceNormal[1]);
    if (atWall) {
      cutDir = u;
      cutLock = false;
      mv = [0, 0];
    } // at a wall — parallel to it
    else if (!cutLock) {
      const m = Math.hypot(...mv);
      // movement along the reference wall → the line across it; across → the line along it (following the pointer)
      if (m > 6) {
        if (along(mv) > 1.8 * across(mv)) cutDir = referenceNormal;
        else if (across(mv) > 1.8 * along(mv)) cutDir = reference;
      }
      if (!cutDir) cutDir = reference;
    }
    // hold the direction out of the two possible here (along the reference walls or across); set above, or locked by Tab
    const held = cutDir!;
    const dir = along(held) >= across(held) ? reference : referenceNormal;
    cutDir = dir;
    const n = [-dir[1], dir[0]];
    let c: Point = [...p];
    ed.guides = [];
    if (!free) {
      const tol = v().tol();
      const pr = (q: Point): number => (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1];
      let off = null;
      for (const o of plan().rooms)
        for (const q of o.polygon) {
          const d = pr(q);
          if (Math.abs(d) < tol && (off == null || Math.abs(d) < Math.abs(off))) off = d;
        }
      if (off != null) {
        c = [p[0] + n[0] * off, p[1] + n[1] * off];
        if (Math.abs(n[0]) > 0.999) ed.guides.push({x: c[0]});
        else if (Math.abs(n[1]) > 0.999) ed.guides.push({y: c[1]});
      } else if (ed.grid && (Math.abs(n[0]) > 0.999 || Math.abs(n[1]) > 0.999)) {
        const k = Math.abs(n[0]) > 0.999 ? 0 : 1;
        c[k] = snapToGrid(c[k]);
      }
    }
    const beside = besideOpenings(plan(), r, c, dir);
    if (beside !== c) {
      c = beside;
      ed.guides = []; // no longer lined up with the corner it was
    }
    const ch = cutChord(r, c, dir);
    if (!ch || len(ch[0], ch[1]) < 0.1 - 1e-6) return null;
    const parts = splitPolygon(r.polygon, null, ch[0], ch[1]);
    if (!parts) return null;
    const areas = parts.map(x => Math.abs(area(x.pts)));
    const widths = parts.map(x => {
      const pr = x.pts.map(q => q[0] * n[0] + q[1] * n[1]);
      return Math.max(...pr) - Math.min(...pr);
    });
    const narrow = Math.min(...widths) < 0.1 - 1e-6;
    // At a slanted wall the line turns with it, and the wall is highlighted to show why. Along the room's main walls the
    // line needs no explaining: there the highlight looked like something selected (the owner, 2026-12-23).
    const slantedWall: Segment | null = atWall && isSlantedWall(u, r.polygon) ? [nearest.a, nearest.b] : null;
    return {room: r, ch, parts, areas, slantedWall, narrow};
  }
  m.flipCut = () => {
    if (!cutDir) return;
    cutDir = [-cutDir[1], cutDir[0]];
    cutLock = true;
    if (hover) {
      cut = cutAt(hover, false);
      ed.draw();
    }
  };
  // In “Split” the room panel (name, area, “⋯”, trash) is at the room under the pointer, the same as for the selected one.
  // The panel moves to another room with a delay: on the way to the panel the pointer may touch a neighbouring one.
  let xRoom: string | null = null;
  let xTimer: ReturnType<typeof setTimeout> | 0 = 0;
  let xPend: string | null | undefined;
  // Escape put the panel away while cutting: it stays away until the tool is picked again (the walks of 12.12: after every cut
  // the panel came up where the next cut went, and Escape switched the tool instead of closing it).
  let xAway = false;
  // The piece under the pointer right after a cut gets no panel until the pointer goes into another room (the same walks).
  let xCut: string | null = null;
  let roomMore: string | null = null;
  let hintRoom: string | null = null;
  // in “Split” the panel is at the room under the pointer, but not while only the whole apartment is outlined: nothing to set up yet (the owner)
  const ctxRoom = (): string | null | undefined =>
    hintRoom ||
    sel().room ||
    (tool === 'split' && !borderAsk && plan().rooms.length > 1 && !xAway && xRoom !== xCut ? xRoom : null) ||
    (tool === 'select' && !sel().wall && !sel().opening ? curRoom()?.id : null);
  // on the “Link rooms” step rooms are clicked — the room under the pointer is tinted the same way (except the already selected one)
  let nameHover: string | null = null;
  m.tintRoom = () => {
    if (wiz?.at === 'names' && tool === 'select') {
      return nameHover !== sel().room && nameHover !== curRoom()?.id ? nameHover : null;
    }
    return tool === 'split' && !hintRoom && !sel().room && !selWall() && !sel().opening ? xRoom : null;
  };
  // A split or a new room produced a piece smaller than 1 m² — looks like a shaft or a column. Everything stops: the piece pulses,
  // above it a panel with “⋯” open and a “Yes / No” question — this shows where it is. A click elsewhere or Esc closes the question.
  // Asked the first 3 times (once is not enough to remember); whoever turned on the switch under “⋯” themselves already knows, not asked again.
  // the count is per project: in a new project the question is asked the first 3 times again
  const SMALL = SMALL_ROOM_M2;
  const HINT_TIMES = 3;
  const HINT = (): string => 'solidAsk:' + plan().id;
  const tiny = (r: Room): boolean =>
    !!r && !r.solid && Math.abs(area(r.polygon)) < SMALL && plan().rooms.length > 1;
  function offerSolid(ids: Set<string>): void {
    if (hintRoom || ed.hints.count(HINT()) >= HINT_TIMES) return;
    const r = plan().rooms.find(q => ids.has(q.id) && tiny(q));
    if (!r) return;
    hintRoom = r.id;
    ed.hints.bump(HINT());
    cut = null;
    ed.guides = [];
    stopHover();
    const tick = (): void => {
      if (!hintRoom || ed.mode !== m) return;
      ed.draw();
      if (!ed.reducedMotion?.()) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  // Esc: first close the question or a rectangle started with two clicks, the tool stays
  m.closeHint = () => {
    if (draft?.click) {
      draft = null;
      ed.draw();
      return true;
    }
    if (closeHint()) return true;
    return putPanelAway();
  };
  // Escape while cutting: the room's panel goes away and the tool stays
  function putPanelAway(): boolean {
    if (tool !== 'split' || xAway || ctxEl.hidden || sel().room || selWall() || sel().opening) return false;
    xAway = true;
    stopHover();
    if (ctxEl.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    ctxPanel();
    ed.draw();
    return true;
  }
  function closeHint(): boolean {
    if (!hintRoom) return false;
    hintRoom = null;
    ctxPanel();
    ed.draw();
    return true;
  }
  // Showing — after 150 ms, moving to another room — after 200 ms (the owner: faster), hiding (the pointer outside rooms or
  // left the plan) — after 350 ms.
  // While the pointer is over the panel or a name is being typed in it, it does not disappear.
  const ctxEl = $('ctx');
  const planCv = $('plan');
  const stopHover = (): void => {
    clearTimeout(xTimer);
    xPend = undefined;
  };
  function hoverRoom(id: string | null): void {
    if (id === xRoom || hintRoom) {
      stopHover();
      return;
    }
    if (id === xPend) return;
    if (!id && ctxEl.contains(document.activeElement)) return;
    stopHover();
    xPend = id;
    xTimer = setTimeout(
      () => {
        xPend = undefined;
        xRoom = id;
        if (id !== xCut) xCut = null;
        if (!sel().room && !selWall()) {
          ctxPanel();
          ed.draw();
        }
      },
      !xRoom || ctxEl.hidden ? 150 : id ? 200 : 350,
    );
  }
  ctxEl.addEventListener('mouseenter', stopHover);
  ctxEl.addEventListener('mouseleave', e => {
    if (tool === 'split' && e.relatedTarget !== planCv) hoverRoom(null);
  });
  planCv.addEventListener('mouseleave', e => {
    lastP = null; // off the plan: the movement starts again when the pointer is back
    if (tool === 'split' && !ctxEl.contains(e.relatedTarget as Node | null)) hoverRoom(null);
    if (nameHover) {
      nameHover = null;
      ed.draw();
    }
    if (aim) {
      aim = null;
      aimKey = null;
      ed.draw();
    }
  });
  // ---------- mouse ----------
  m.down = (e, p) => {
    const free = e.shiftKey;
    // the “shaft?” question is open — a click elsewhere only closes it
    if (closeHint()) return true;
    // a click on a dimension of the selected room — type the side length
    if (tool === 'select' && !linksOnly) {
      const d = dimHits.find(h => Math.abs(h.X - e.offsetX) < 18 && Math.abs(h.Y - e.offsetY) < 10);
      if (d) {
        const r = roomById(plan(), d.room);
        if (r) {
          const a = r.polygon[d.i];
          const b = r.polygon[(d.i + 1) % r.polygon.length];
          ed.ask(d.X, d.Y, lengthLabel(t('Length, cm'), t('Length')), len(a, b), {
            type: 'len',
            ok: m => {
              resizeSide(r, d.i, m);
              ed.commit();
            },
          });
          return true;
        }
      }
    }
    if (tool === 'split') {
      if (!plan().rooms.length) {
        ed.setTool('split');
        return true;
      } // no rooms — a rectangle first
      // a border asked for in a room: a press is only that, no wall or corner is taken
      const h = borderAsk ? null : hit(p);
      if (!h || h.kind === 'room') {
        // a wall menu is open or a room is selected — the first click elsewhere only closes it, does not place a wall
        if (sel().wall || sel().room || sel().opening) {
          m.deselect();
          cut = null;
          ed.draw();
          return true;
        }
        const c = cutAt(p, free);
        if (!c) return true; // outside rooms or right at a wall — the click simply places nothing, without hints
        if (c.narrow) return true; // the line right at a wall is already red — the click simply places nothing
        const before = new Set(plan().rooms.map(r => r.id));
        const division = zoneParts(c.room);
        const res = splitRoom(plan(), c.room, ...c.ch, {open: noWall});
        if (res && division) splitDivision(plan(), res, division, id => ed.areaName(id) || '');
        cut = null;
        ed.guides = [];
        if (res && borderAsk) {
          borderAdded(...res);
          ed.commit();
        } else if (res) {
          sel().room = null;
          sel().wall = null;
          xRoom = plan().rooms.find(r => pointIn(p, r.polygon))?.id ?? xRoom;
          xCut = xRoom;
          // no shaft and no column is a part of an open space
          if (!noWall)
            offerSolid(
              new Set(
                plan()
                  .rooms.filter(q => q.id === c.room.id || !before.has(q.id))
                  .map(q => q.id),
              ),
            );
          ed.commit();
        }
        return true;
      }
    }
    // rectangle — drag or two clicks: a corner, then the opposite one
    if (tool === 'rect') {
      const q = snapPoint(p, null, free);
      if (draft?.click) {
        draft.b = q;
        finishRect();
      } else draft = {kind: 'rect', a: q, b: q};
      return true;
    }
    if (tool === 'poly') {
      const q = snapPoint(p, null, free);
      // in "Outline" the draft is an outline
      if (!draft) draft = {kind: 'poly', points: [q]};
      else if (draft.points!.length >= 3 && dist2(q, draft.points![0]) < v().tol() ** 2) finishPoly();
      else draft.points!.push(q);
      ed.draw();
      return true;
    }
    // on the link step alone only a room or a zone's circle or border is pressed; elsewhere the plan moves (linkHit)
    const h = linkHit(hit(p));
    // The staircase is set in Plan too, where its tool is: a press on its steps (not on a wall or an opening over them)
    // opens it as the tool does (the walks of 12.12: a click on the steps selected the hall, the staircase only in Furniture).
    if (tool === 'select' && !linksOnly && (!h || h.kind === 'room')) {
      const stairs = plan().furniture.find(item => isStairs(item) && inFoot(item, p));
      if (stairs) {
        addStairs(ed);
        return true;
      }
    }
    {
      const a = aimOn() && (!h || h.kind === 'room') ? openAim(p, h) : null;
      if (a) {
        Object.assign(sel(), {
          opening: null,
          vertex: null,
          room: a.room.id,
          wall: {room: a.room.id, i: a.i, t: a.t},
        });
        ed.view.select(sel().room);
        thickMore = false;
        m.refresh();
        ed.draw();
        return true;
      }
    }
    if (!h) return false;
    if (h.kind === 'opening') {
      ops.down(h, p, true);
      return true;
    }
    if (h.kind === 'zoneline') {
      drag = {kind: 'zoneline', room: h.room, start: p, z0: {...h.room.zone!}, n: h.zp.n}; // a border: the room has a zone
      ed.drag = drag;
      return true;
    }
    if (h.kind === 'zonehandle') {
      drag = {kind: 'zonehandle', room: h.room, i: h.i, a: h.a, nIn: h.nIn, start: p};
      ed.drag = drag;
      return true;
    }
    sel().opening = null;
    if (h.kind === 'thick') {
      const W = h.W;
      const m0: Point = [(W.a[0] + W.b[0]) / 2, (W.a[1] + W.b[1]) / 2];
      drag = {
        kind: 'thick',
        W,
        orig: snapshot(plan()),
        t0: W.t,
        m0,
        p0: (p[0] - m0[0]) * W.n[0] + (p[1] - m0[1]) * W.n[1],
      };
      ed.drag = drag;
      return true;
    }
    if (h.kind !== 'edge') sel().wall = null;
    if (tool === 'split') {
      if (h.kind === 'vertex') drag = {kind: 'vertex', room: h.room, i: h.i};
      else if (h.kind === 'edge') drag = edgeDrag(h, p);
      if (drag) {
        ed.drag = drag;
        return true;
      }
      return false;
    }
    if (wiz?.at === 'names' && tool === 'select' && h.kind === 'room') {
      const zp = zoneParts(h.room);
      wiz.cur = {id: h.room.id, z: !!(zp && pointIn(p, zp.zone))};
      sel().room = null;
      sel().vertex = null;
      m.refresh();
      ed.draw();
      return true;
    }
    const changed = sel().room !== h.room.id;
    sel().room = h.room.id;
    sel().vertex = h.kind === 'vertex' ? h.i : null;
    ed.view.select(sel().room);
    if (changed) m.refresh();
    if (h.kind === 'vertex') drag = {kind: 'vertex', room: h.room, i: h.i};
    else if (h.kind === 'edge') drag = edgeDrag(h, p);
    else
      drag = {
        kind: 'room',
        room: h.room,
        start: p,
        orig: snapshot(plan()),
        floorPieces: h.room.fp && structuredClone(h.room.fp),
        zone: h.room.zone && structuredClone(h.room.zone),
      };
    ed.drag = drag;
    ed.draw();
    return true;
  };
  m.move = (e, p) => {
    hover = p;
    const free = e.shiftKey;
    if (ops.move(p, free)) return;
    if (draft?.kind === 'rect' && (e.buttons || draft.click)) {
      draft.b = snapPoint(p, null, free);
      ed.draw();
      return;
    }
    if (draft?.kind === 'poly') {
      ed.draw();
      return;
    }
    if (!drag && tool === 'split') {
      const h = borderAsk ? null : hit(p);
      hoverRoom(plan().rooms.find(r => pointIn(p, r.polygon))?.id ?? null);
      // right at a wall — it can be dragged (cursor ↔ / ↕), no split line
      if (h && h.kind !== 'room') {
        cut = null;
        ed.guides = [];
        if (h.kind === 'edge') v().cv.style.cursor = edgeCursor(h);
        else v().cv.style.cursor = h.kind === 'opening' ? ops.cursor(h) : 'move';
        ops.hover(h.kind === 'opening' ? h.o.id : null);
        hoverWall = h.kind === 'edge' ? {room: h.room.id, i: h.i, t: h.t} : null;
        ed.draw();
        return;
      }
      hoverWall = null;
      ops.hover(null);
      if (hintRoom) {
        cut = null;
        v().cv.style.cursor = '';
        return;
      }
      v().cv.style.cursor = 'crosshair';
      trackMove(p);
      cut = cutAt(p, free);
      ed.draw();
      return;
    }
    if (!drag) {
      if (tool === 'select') {
        // on the link step alone the sizes show no cursor of theirs: no size is typed there (linkHit)
        const h = linkHit(hit(p));
        const hw = h?.kind === 'edge' ? {room: h.room.id, i: h.i, t: +h.t.toFixed(3)} : null;
        const onSize = dimHits.some(d => Math.abs(d.X - e.offsetX) < 18 && Math.abs(d.Y - e.offsetY) < 10);
        if (onSize && !linksOnly) {
          v().cv.style.cursor = 'text';
          return;
        }
        const naming = wiz?.at === 'names';
        const nh = naming && h?.kind === 'room' ? h.room.id : null;
        if (nh !== nameHover) {
          nameHover = nh;
          ed.draw();
        }
        v().cv.style.cursor = !h
          ? 'grab'
          : h.kind === 'zonehandle'
            ? axisCursor(h.nIn)
            : h.kind === 'zoneline'
              ? axisCursor(h.zp.n)
              : h.kind === 'vertex'
                ? 'move'
                : h.kind === 'room'
                  ? naming
                    ? 'pointer'
                    : 'move'
                  : h.kind === 'opening'
                    ? ops.cursor(h)
                    : h.kind === 'thick'
                      ? axisCursor(h.W.n)
                      : 'pointer';
        const am = aimOn() ? openAim(p, h) : null;
        const ak = am && am.room.id + ':' + am.i + ':' + am.t.toFixed(3);
        if (am) v().cv.style.cursor = 'pointer';
        if (ak !== aimKey) {
          aim = am && {room: am.room.id, i: am.i, t: am.t};
          aimKey = ak;
          ed.draw();
        }
        const oc = ops.hover(h?.kind === 'opening' ? h.o.id : null);
        if (JSON.stringify(hw) !== JSON.stringify(hoverWall) || oc) {
          hoverWall = hw;
          ed.draw();
        }
      } else v().cv.style.cursor = 'crosshair';
      return;
    }
    if (!drag.moved && drag.start && len(p, drag.start) * v().sc < 3) return;
    if (!drag.moved) openBefore = openPairs(plan());
    drag.moved = true;
    cut = null;
    // the circle on a side: the border is where the pointer is (distance from the side), 5 cm step; closer than 30 cm — no division
    if (drag.kind === 'zonehandle') {
      let t = (p[0] - drag.a[0]) * drag.nIn[0] + (p[1] - drag.a[1]) * drag.nIn[1];
      if (!free) t = snapToGrid(t);
      zoneFromEdge(drag.room, drag.i, t);
      ed.draw();
      return;
    }
    if (drag.kind === 'zoneline') {
      let t = (p[0] - drag.start[0]) * drag.n[0] + (p[1] - drag.start[1]) * drag.n[1];
      if (!free) t = snapToGrid(t);
      moveZone(drag.room, drag.z0, t);
      ed.draw();
      return;
    }
    if (drag.kind === 'thick') {
      // the thickness is dragged by the handle; snaps to typical ones, otherwise by 1 cm (a quarter of an inch)
      const W = drag.W;
      const pr = (p[0] - drag.m0[0]) * W.n[0] + (p[1] - drag.m0[1]) * W.n[1];
      let t = drag.t0 + (pr - drag.p0) * (W.interior ? 2 : 1);
      if (!free) {
        const step = units() === 'ft' ? INCH / 4 : 0.01;
        const near = typicalThicknesses(W.interior).find(x => Math.abs(x - t) < 0.015);
        t = near ?? Math.round(t / step) * step;
      }
      setWallThickness(plan(), W, t, drag.orig);
      ed.update();
      return;
    }
    // the callbacks below run at once, while the drag is the kind checked here
    if (drag.kind === 'vertex') {
      // the junction is found on the first move: a click on a corner changes nothing
      drag.junction ??= joinCorners(plan(), drag.room, drag.i);
      const corners = drag.junction.corners;
      // none of the junction's corners is a place to snap to: they move along
      const moving = (r: Room, i: number): boolean =>
        corners.some(c => c.room === r && c.point === r.polygon[i]);
      moveJunction(drag.junction, snapPoint(p, moving, free));
    } else if (drag.kind === 'edge') {
      const n = drag.n;
      const a0 = drag.orig.get(drag.room.id)![drag.i]; // the snapshot has every room
      let d = (p[0] - drag.start[0]) * n[0] + (p[1] - drag.start[1]) * n[1];
      ed.guides = [];
      if (!free) {
        // the wall lands at the corners of other rooms or on the grid
        const axis: number = Math.abs(n[0]) > 0.999 ? 0 : Math.abs(n[1]) > 0.999 ? 1 : -1; // -1: neither
        const tol = v().tol();
        if (axis >= 0) {
          const pos = a0[axis] + d * n[axis];
          let best = null as Point | null; // set inside the callback
          for (const r of plan().rooms)
            r.polygon.forEach((q, i) => {
              if (
                (drag as EdgeDrag).edges.some(
                  ([er, j]) => er === r && (i === j || i === (j + 1) % r.polygon.length),
                )
              )
                return;
              if (
                Math.abs(q[axis] - pos) < tol &&
                (!best || Math.abs(q[axis] - pos) < Math.abs(best[axis] - pos))
              )
                best = q;
            });
          // none on this floor: the floor next to this one's walls (D-145), caught from further away
          const dock = best ? null : dockToFloorNext([pos], axis as 0 | 1);
          const line = best ? best[axis] : dock?.line;
          const target = line ?? (ed.grid ? snapToGrid(pos) : pos);
          d = (target - a0[axis]) / n[axis];
          if (line !== undefined) ed.guides.push(axis ? {y: line} : {x: line});
        } else if (ed.grid) d = snapToGrid(d);
      }
      moveEdges(drag.edges, drag.orig, n, d);
      holdOpenings(plan(), drag.orig, drag.places, drag.edges);
    } else {
      let dx = p[0] - drag.start[0];
      let dy = p[1] - drag.start[1];
      ed.guides = [];
      if (!free && ed.grid) {
        dx = snapToGrid(dx);
        dy = snapToGrid(dy);
      }
      // a room moved on a floor over another (D-145): its corners dock onto that floor's walls, each axis by itself
      if (!free) {
        const from = drag.orig.get(drag.room.id)!; // the snapshot has every room
        const dockX = dockToFloorNext(
          from.map(q => q[0] + dx),
          0,
        );
        const dockY = dockToFloorNext(
          from.map(q => q[1] + dy),
          1,
        );
        if (dockX) {
          dx += dockX.shift;
          ed.guides.push({x: dockX.line});
        }
        if (dockY) {
          dy += dockY.shift;
          ed.guides.push({y: dockY.line});
        }
      }
      const shift = (q: Point): Point => [+(q[0] + dx).toFixed(4), +(q[1] + dy).toFixed(4)];
      drag.room.polygon = drag.orig.get(drag.room.id)!.map(shift); // the snapshot has every room
      if (drag.floorPieces) {
        drag.room.fp = structuredClone(drag.floorPieces);
        mapFloorPieces(drag.room, shift);
      }
      // the division goes with the room: left where it was, it would fall outside and be dropped at the drag's end
      if (drag.zone) drag.room.zone = {...drag.zone, a: shift(drag.zone.a), b: shift(drag.zone.b)};
    }
    ed.update();
  };
  m.up = (e, p) => {
    if (ops.up()) return;
    if (draft?.kind === 'rect' && !draft.click) {
      if (bigRect()) finishRect();
      else {
        draft.click = true;
        ed.draw();
      }
    }
    if (drag) {
      const d = drag;
      const moved = d.moved;
      drag = null;
      ed.drag = null;
      // a strip was cut off — next we ask about the remaining area, then about the strip
      if (d.kind === 'zonehandle' && wiz?.at === 'names') wiz.cur = {id: d.room.id, z: false};
      // the border dragged back onto its side: the room is one area again, asked about whole
      if (d.kind === 'zoneline' && !d.room.zone && wiz?.at === 'names') wiz.cur = {id: d.room.id, z: false};
      if (!moved && tool === 'split' && d.kind !== 'edge') {
        ed.draw();
        return;
      }
      if (!moved && d.kind === 'edge') {
        sel().wall = {room: d.room.id, i: d.i, t: d.t ?? 0.5};
        thickMore = false;
        m.refresh();
        ed.draw();
        return;
      } // a click on a wall selects it
      if (d.kind === 'vertex' && d.junction) tidyJunction(plan(), d.junction);
      // a wall or a corner moved past a room's division: the division goes, with its part's link
      if (moved && d.kind !== 'zoneline' && d.kind !== 'zonehandle') {
        dropLostZones(plan());
        keepOpenPairs(plan(), openBefore);
      }
      if (moved) ed.commit();
      else ed.draw();
    }
  };
  m.dblclick = (e, p) => {
    if (tool !== 'select' || linksOnly) return;
    const h = hit(p);
    if (!h) return;
    if (h.kind === 'edge') {
      const pp = h.room.polygon;
      const a = pp[h.i];
      const b = pp[(h.i + 1) % pp.length];
      ed.ask(
        e.offsetX,
        e.offsetY,
        lengthLabel(t('Length, cm'), t('Length')),
        Math.hypot(b[0] - a[0], b[1] - a[1]),
        {
          type: 'len',
          ok: m => {
            resizeSide(h.room, h.i, m);
            ed.commit();
          },
        },
      );
    } else if (h.kind === 'room')
      ed.ask(e.offsetX, e.offsetY, t('Name'), h.room.name, {
        ok: val => {
          h.room.name = val;
          ed.commit();
        },
      });
  };
  m.deselect = () => {
    closeHint();
    sel().room = null;
    sel().vertex = null;
    sel().wall = null;
    sel().opening = null;
    ed.view.select(null);
    m.refresh();
  };
  // The arrows (nudge.ts) slide the selected window or door along its wall; rooms and walls are not nudged.
  m.nudge = step => ops.nudge(step);
  // Tab in "Split" rotates the line only on the plan itself: app.ts handles it there, and elsewhere Tab moves the focus.
  m.key = e => {
    if (e.key === 'Escape') {
      draft = null;
      // a selected room's panel goes away too (the walks of 12.12: it stayed over the plan)
      if (sel().opening || sel().wall || sel().room) m.deselect();
      ed.draw();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ops.del()) return;
    if (e.key === 'Enter' && draft?.kind === 'poly') {
      finishPoly();
      return;
    }
    // Enter with “Outline” / “Room” and nothing drawn yet: the rectangle by its typed size (the keyboard's way)
    if (e.key === 'Enter' && tool === 'rect' && !draft) {
      m.typeOutline();
      return;
    }
    if (e.key === 'Escape' && sel().wall) {
      sel().wall = null;
      m.refresh();
      ed.draw();
      return;
    }
    const r = roomById(plan(), sel().room); // no room selected: none found
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel().wall) {
      const W = selWall();
      if (W && W.interior) removeInnerWall(W);
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && r) {
      const corner = sel().vertex;
      if (corner == null) {
        deleteRoom(r);
        return;
      }
      // a corner selected is the corner deleted, never the room: a room of three corners keeps them, and says why
      if (!removeVertex(plan(), r, corner)) {
        ed.banner(t('A room needs at least three corners.'), [[t('Got it'), () => ed.banner()]]);
        return;
      }
      sel().vertex = null;
      ed.commit();
      return;
    }
    const isNoWallKey = ['n', 'т'].includes(e.key.toLowerCase()); // allow-cyrillic: the same key on the Russian keyboard layout
    if (!e.metaKey && !e.ctrlKey && isNoWallKey) {
      splitWithNoWall();
      return;
    }
    const keys: Record<string, RoomTool> = {
      v: 'select',
      м: 'select',
      r: 'rect',
      к: 'rect',
      s: 'split',
      ы: 'split',
      p: 'poly',
      з: 'poly',
    };
    if (!e.metaKey && !e.ctrlKey && keys[e.key.toLowerCase()]) ed.setTool(keys[e.key.toLowerCase()]); // allow-cyrillic: the same shortcuts on the Russian keyboard layout
  };
  function newRoom(polygon: Outline): void {
    const first = !plan().rooms.length;
    const r = addRoom(plan(), polygon);
    const adj = settleRoom(plan(), r);
    sel().room = r.id;
    // the first rectangle is usually the whole apartment: offer to split it into rooms right away
    if (first && !wiz) {
      const st = ed.stepNow();
      wiz = {back: st && [st.text, st.buttons, st.aim], at: 'rect'};
    }
    // a floor over another takes that floor's size and place (D-145); else the area from the documents gives an approximate
    // size right away (D-038)
    const floorFit = first ? ed.fitFloor?.() : false;
    if (first && !floorFit) ed.fitArea?.('rect', {commit: false});
    // Over a plan photo the first rectangle is clicked on the floor's outer corners: its outer walls go inside it, their
    // outer face on the photo's (12.12 evening, four manual walks: every wall stood a wall's thickness outside the photo's).
    // Lined up with the floor next to it, it has that floor's outline already.
    if (first && floorFit !== 'lined' && ed.underlay.ready)
      r.polygon = offset(r.polygon, -(wallDefaults(plan()).outer - WALL.inner));
    // aligned to a neighbour — say by how much, and let the step be restored if it was intended
    const al = adj.filter(x => x.kind === 'align');
    if (al.length) {
      const shift = Math.max(...al.map(x => Math.abs(x.d)));
      ed.banner(t('Aligned to the adjacent room: shifted {0}.', fmtLen(shift)), [
        [
          t('Undo'),
          () => {
            const p = r.polygon;
            const s = area(p) > 0 ? 1 : -1;
            for (const x of al) {
              const a = p[x.i];
              const b = p[(x.i + 1) % p.length];
              const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
              moveEdges(
                [[r, x.i]],
                snapshot(plan()),
                [((b[1] - a[1]) / l) * s, (-(b[0] - a[0]) / l) * s],
                -x.d,
              );
            }
            ed.commit();
            ed.banner();
          },
        ],
        [t('Got it'), () => ed.banner(), true],
      ]);
    }
    sel().vertex = null;
    offerSolid(new Set([r.id]));
    ed.commit();
    ed.view.select(r.id);
    m.onRoomAdded?.(r);
  }
  // both only while a rectangle is drawn
  // A home's (or a floor's) outline is its first rectangle: one under OUTLINE_MIN_PX a side on the screen is a slip of the
  // mouse (the owner, 2026-12-11: a 2 m² "whole floor"), so the drag reads as the first of two clicks. A room inside needs 30 cm.
  const OUTLINE_MIN_PX = 40;
  const bigRect = (): boolean => {
    const rect = draft as RectDraft;
    const wide = Math.abs(rect.a[0] - rect.b[0]);
    const deep = Math.abs(rect.a[1] - rect.b[1]);
    const least = plan().rooms.length ? 0.3 : Math.max(0.3, OUTLINE_MIN_PX / v().sc);
    return wide > least && deep > least;
  };
  function finishRect(): void {
    if (!bigRect()) return;
    const {a, b} = draft as RectDraft;
    draft = null;
    newRoom([
      [a[0], a[1]],
      [b[0], a[1]],
      [b[0], b[1]],
      [a[0], b[1]],
    ]);
  }
  // The outline from the keyboard (D-096): instead of two clicks, the width and then the depth are typed (in the editor's units, as a
  // wall's length). The sizes offered fit the documented area; the rectangle stands at the middle of the plan photo, or of
  // the plan in view, and is then sized by the area like a drawn one (newRoom → fitArea). With rooms already there it is a room.
  m.typeOutline = () => {
    const first = !plan().rooms.length;
    const X = v().w / 2;
    const Y = v().h / 2;
    // round sizes of the editor's units are offered: whole 10 cm, or half a foot
    const step = units() === 'ft' ? FOOT / 2 : undefined;
    const offered = typedOutlineSize(plan().docArea, {first, step});
    ed.ask(X, Y, lengthLabel(t('Width, cm'), t('Width')), offered.width, {
      type: 'len',
      ok: width => {
        const depthOffered = typedOutlineSize(plan().docArea, {first, width, step}).depth;
        ed.ask(X, Y, lengthLabel(t('Depth, cm'), t('Depth')), depthOffered, {
          type: 'len',
          ok: depth => {
            const photo = ed.underlay.ready && ed.underlay.visible;
            const middle = photo ? ed.underlay.center() : v().W([X, Y]);
            const centre = snapPoint(middle, null, false);
            const a: Point = [centre[0] - width / 2, centre[1] - depth / 2];
            const b: Point = [centre[0] + width / 2, centre[1] + depth / 2];
            newRoom([
              [a[0], a[1]],
              [b[0], a[1]],
              [b[0], b[1]],
              [a[0], b[1]],
            ]);
            ed.focusStep();
          },
        });
      },
    });
  };
  function finishPoly(): void {
    const pts = (draft as PolyDraft).points; // only while an outline is drawn
    draft = null;
    if (pts.length >= 3) newRoom(pts);
    else ed.draw();
  }

  // Delete a room. One surrounded by others (an extra strip after a failed split) — not a hole with walls, but area for the neighbour.
  function deleteRoom(r: Room): void {
    ed.versions.mark('before', 'removeRoom');
    const name = r.name;
    const to = absorbRoom(plan(), r);
    if (to) {
      sel().room = null;
      sel().wall = null;
      ed.commit();
      ed.banner(t('“{0}” merged into “{1}”. ⌘Z to undo.', esc(name), esc(to.name)), [
        [t('Got it'), () => ed.banner()],
      ]);
      return;
    }
    removeRoom(plan(), r.id);
    if (sel().room === r.id) sel().room = null;
    sel().wall = null;
    ed.commit();
  }
  /** A side's length typed in: rooms open to each other stay so, and no other wall opens. */
  function resizeSide(room: Room, i: number, metres: number): void {
    const start = room.polygon[i];
    const end = room.polygon[(i + 1) % room.polygon.length];
    if (Math.abs(metres - len(start, end)) < 1e-6) return; // confirmed as it was
    const pairs = openPairs(plan());
    setEdgeLength(plan(), room, i, metres);
    keepOpenPairs(plan(), pairs);
  }
  /** The wall under the click taken away with the rooms staying two, or put back; it stays selected, to change one's mind. */
  function setWall(w: SelectedWall, present: boolean): void {
    const middle: Point = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if (present) putWall(plan(), w);
    else removeWall(plan(), w);
    // its side of the room may have got corners where the opening ends, or moved to the wall's axis
    let best = {d: Infinity, i: w.i, t: w.t};
    w.room.polygon.forEach((a, i) => {
      const [d, t] = segDist(middle, a, w.room.polygon[(i + 1) % w.room.polygon.length]);
      if (d < best.d) best = {d, i, t};
    });
    sel().wall = {room: w.room.id, i: best.i, t: best.t};
    ed.commit();
  }
  // Remove the wall between rooms — merge them into one
  function removeInnerWall(w: WallInfo): void {
    ed.versions.mark('before', 'merge');
    const r = mergeRooms(plan(), w);
    // in “Split” the merged room is not selected: the panel follows the pointer, like for the others
    if (r) {
      sel().wall = null;
      if (tool === 'split') {
        sel().room = null;
        xRoom = r.id;
      } else sel().room = r.id;
      ed.commit();
      return;
    }
    ed.banner(t('This wall borders several rooms — remove it section by section.'), [
      [t('Got it'), () => ed.banner()],
    ]);
  }

  // ---------- drawing the selection and the draft ----------
  function band(W: WallInfo): void {
    const {ctx} = v();
    const d = span(W);
    const e = WALL.inner;
    const a = W.a;
    const b = W.b;
    v().path([
      [a[0] - W.n[0] * e, a[1] - W.n[1] * e],
      [b[0] - W.n[0] * e, b[1] - W.n[1] * e],
      [b[0] + W.n[0] * d, b[1] + W.n[1] * d],
      [a[0] + W.n[0] * d, a[1] + W.n[1] * d],
    ]);
    ctx.fill();
    ctx.stroke();
  }
  m.draw = () => {
    const {ctx} = v();
    const W = selWall();
    const r = W ? null : roomById(plan(), sel().room); // no room selected: none found
    const hp =
      (hintRoom && roomById(plan(), hintRoom)?.polygon) ||
      (borderAsk?.room && roomById(plan(), borderAsk.room)?.polygon) ||
      (tool === 'select' && !sel().room ? curCell()?.poly : null);
    if (hp) {
      const k =
        wiz?.at === 'names' || ed.reducedMotion?.() ? 0.35 : 0.5 + 0.5 * Math.sin(performance.now() / 220);
      ctx.save();
      ctx.globalAlpha = 0.12 + 0.22 * k;
      ctx.fillStyle = pal.acc;
      v().path(hp, true);
      ctx.fill();
      ctx.globalAlpha = 0.55 + 0.45 * k;
      ctx.strokeStyle = pal.acc;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    for (const h of zoneHandles()) v().dot(h.p, 6, '#fff', pal.acc, 2);
    const H =
      sel().opening || (aimOn() && (aim || W))
        ? null
        : !W || (hoverWall && (hoverWall.room !== sel().wall?.room || hoverWall.i !== sel().wall?.i))
          ? wallOf(hoverWall)
          : null;
    const wlabel = (w: SelectedWall): string =>
      w.open ? t('No wall') : each() ? fmtLenFine(w.t) : fmtLen(len(w.a, w.b));
    if (H && !drag && (tool === 'select' || tool === 'split')) {
      ctx.fillStyle = pal.acc2;
      ctx.strokeStyle = 'transparent';
      band(H);
      const [X, Y] = v().S(bandMid(H));
      dimLabel(v(), X, Y, wlabel(H));
    }
    if (W) {
      ctx.fillStyle = pal.acc2;
      ctx.strokeStyle = pal.acc;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      band(W);
      ctx.setLineDash([]);
      const [X, Y] = v().S(bandMid(W));
      dimLabel(v(), X, Y, wlabel(W));
      if (each() && !W.open) v().dot(faceMid(W), 6, '#fff', pal.acc, 2);
    }
    if (aimOn()) {
      const A = W ? sel().wall : aim;
      const GW = A && (W || wallOf(A));
      if (GW && !GW.open) {
        const still = ed.reducedMotion?.();
        ops.ghost(GW, A.t ?? 0.5, still ? null : (performance.now() % 1400) / 1400);
        if (!still) pulseGhost();
      }
    }
    ops.draw();
    if (tool === 'split' && cut?.slantedWall) {
      const [wa, wb] = cut.slantedWall;
      ctx.strokeStyle = pal.acc;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(...v().S(wa));
      ctx.lineTo(...v().S(wb));
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineCap = 'butt';
    }
    if (tool === 'split' && cut) {
      const [a, b] = cut.ch;
      ctx.strokeStyle = cut.narrow ? pal.bad : pal.acc;
      // a wall to come shows as thick as it will be; a border with no wall is only its dashes
      if (!noWall) {
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = Math.max(5, wallDefaults(plan()).inner * v().sc);
        ctx.beginPath();
        ctx.moveTo(...v().S(a));
        ctx.lineTo(...v().S(b));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(...v().S(a));
      ctx.lineTo(...v().S(b));
      ctx.stroke();
      ctx.setLineDash([]);
      // the area of a part is not over the room label: the one that fell on the label goes below it
      const R = roomById(plan(), cutRoom); // none: no room found
      const [LX, LY] = R ? v().S(labelAt(plan(), R.polygon)) : [NaN, NaN];
      for (const [k, x] of cut.parts.entries()) {
        const c = x.pts.reduce<Point>(
          (s, q) => [s[0] + q[0] / x.pts.length, s[1] + q[1] / x.pts.length],
          [0, 0],
        );
        let [X, Y] = v().S(c);
        if (Math.abs(X - LX) < 70 && Math.abs(Y - LY) < 26) Y = LY + 36;
        dimLabel(v(), X, Y, fmtArea(cut.areas[k]));
      }
    }
    dimHits = [];
    if (r) {
      const s = area(r.polygon) > 0 ? 1 : -1;
      r.polygon.forEach((a, i) => {
        const b = r.polygon[(i + 1) % r.polygon.length];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l * v().sc < 36 || drag) return;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const n = [(-(b[1] - a[1]) / l) * s, ((b[0] - a[0]) / l) * s];
        const [MX, MY] = v().S([mid[0] + (n[0] * 14) / v().sc, mid[1] + (n[1] * 14) / v().sc]);
        ctx.save();
        ctx.translate(MX, MY);
        let ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (ang > Math.PI / 2) ang -= Math.PI;
        if (ang < -Math.PI / 2) ang += Math.PI;
        ctx.rotate(ang);
        ctx.fillStyle = pal.acc;
        ctx.font = `600 11px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(units() === 'ft' ? fmtLen(l) : String(cm(l)), 0, 4);
        ctx.restore();
        dimHits.push({X: MX, Y: MY, room: r.id, i});
      });
      r.polygon.forEach((q, i) =>
        v().dot(q, i === sel().vertex ? 6 : 4.5, i === sel().vertex ? pal.acc : '#fff', pal.acc, 1.8),
      );
    }
    if (draft) {
      ctx.strokeStyle = pal.acc;
      ctx.lineWidth = 2;
      ctx.fillStyle = pal.acc2;
      const pts: Point[] =
        draft.kind === 'rect'
          ? [draft.a, [draft.b[0], draft.a[1]], draft.b, [draft.a[0], draft.b[1]]]
          : ([...draft.points, hover && snapPoint(hover)].filter(Boolean) as Point[]); // without the pointer when it is off the plan
      v().path(pts, draft.kind === 'rect');
      ctx.fill();
      ctx.stroke();
      if (draft.kind === 'rect') {
        const [X, Y] = v().S(draft.b);
        const width = Math.abs(draft.b[0] - draft.a[0]);
        const depth = Math.abs(draft.b[1] - draft.a[1]);
        dimLabel(
          v(),
          X + 44,
          Y - 14,
          units() === 'ft' ? fmtSides(width, depth) : t('{0} × {1} cm', cm(width), cm(depth)),
        );
      }
    }
  };

  // ---------- top row, left panel, panel above the selection ----------
  m.refresh = () => {
    if (ed.mode !== m) return;
    if (borderAsk && borderAsk.plan !== plan()) {
      ed.setTool('select');
      return;
    }
    buildPop?.remove();
    buildPop = null;
    const tools = $('tools');
    tools.innerHTML = '';
    tools.append(ed.selectButton());
    // The main action is labeled; a separate room is in the menu, without two similar squares on the panel.
    const hasRooms = !!plan().rooms.length;
    const splitId = noWall ? 'nowall' : 'split';
    const buildId = hasRooms && ed.tool !== 'rect' ? splitId : 'rect';
    type BuildChoice = [
      tool: RoomTool | 'nowall',
      icon: string,
      label: string,
      key: string,
      description: string,
    ];
    const choices: BuildChoice[] = [
      ['split', 'wall', t('Wall'), 'S', t('Split into rooms · Tab rotates the line')],
      ['nowall', 'nowall', t('No wall'), 'N', t('Rooms in one open space: kitchen and living room')],
      ['rect', 'rectangle', hasRooms ? t('Room') : t('Outline'), 'R', t('Draw a rectangle')],
    ];
    const [id, ic, label, key, description] = choices.find(c => c[0] === buildId)!; // buildId is one of them
    // “No wall” is the split tool too, with no wall put along the line
    const toolOf = (choice: RoomTool | 'nowall'): RoomTool => (choice === 'nowall' ? 'split' : choice);
    const active = ed.tool === toolOf(id);
    const group = el('<div class="build-tool"></div>');
    const primary = el(
      `<button class="build-main ${active ? 'on' : ''}" data-tool="${toolOf(id)}" title="${description} (${key})" aria-label="${label} (${key})" aria-pressed="${active}">${icon(ic)}<span>${label}</span></button>`,
    );
    primary.onclick = () => ed.toggleTool(toolOf(id));
    group.append(primary);
    tools.append(group);
    // a home of several floors: its staircase, part of the structure as the walls are (stairs-ui.ts)
    if (hasRooms && hasStoreys(plan()) && hasStairsTool(plan())) {
      const stairs = el(
        `<button class="build-main stairs-tool" title="${esc(t('The staircase between this floor and the next'))}">${icon('stairs')}<span>${esc(t('Staircase'))}</span></button>`,
      );
      stairs.onclick = () => addStairs(ed);
      tools.append(stairs);
    }
    if (hasRooms) {
      const menu = el(
        `<button class="build-menu" title="${t('More')}" aria-label="${t('More')}" aria-controls="build-options">${icon('up', 12)}</button>`,
      );
      group.append(menu);
      menu.onclick = () => {
        if (buildPop?.isConnected) {
          closePop();
          buildPop = null;
          return;
        }
        const content = el('<div id="build-options" class="build-options"></div>');
        for (const [value, ic, label, key, description] of choices) {
          const option = el(
            `<button aria-pressed="${active && value === id}">${icon(ic)}<span><b>${label}</b><small>${description}</small></span><kbd>${key}</kbd></button>`,
          );
          option.onclick = () => {
            closePop();
            if (value === 'nowall') splitWithNoWall();
            else ed.setTool(value);
            ed.v.cv.focus({preventScroll: true});
          };
          content.append(option);
        }
        buildPop = panelPop(menu, content, 'build-pop');
        content.onkeydown = e => {
          const options = [...content.querySelectorAll('button')];
          const i = options.indexOf(document.activeElement as HTMLButtonElement); // -1: the focus is elsewhere
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closePop();
            menu.focus({preventScroll: true});
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            options[(i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length].focus();
          }
        };
        content.querySelector('button')!.focus({preventScroll: true}); // the options above
      };
    }
    const side = $('side-body');
    side.innerHTML = '';
    const rooms = plan().rooms.filter(room => ed.buildings.room(room.id));
    const total = rooms.filter(r => !r.solid).reduce((t, r) => t + Math.abs(area(r.polygon)), 0);
    ed.sideHead(t('Rooms'), rooms.length ? `${rooms.length} · ${fmtArea(total)}` : '');
    // The list: a dot in the floor color (as in 3D), name, area, how many lamps, what is wrong. On hover — rename and delete.
    const list = el(`<div class="sec-body list"></div>`);
    side.appendChild(list);
    if (!rooms.length)
      list.appendChild(
        el(
          `<p class="empty">${hasStoreys(plan()) ? t('Draw a rectangle around the whole floor.') : t('Draw a rectangle around your whole home.')}</p>`,
        ),
      );
    for (const r of rooms) {
      const issues = [...ed.errors.filter(e => e.room === r.id).map(e => e.text)];
      const todo = plan().lights.filter(
        l => !l.placed && !l.skip && (l.area === r.id || l.area === r.area),
      ).length;
      if (todo) issues.push(t('unplaced lights: {0}', todo));
      const clash = plan().furniture.filter(
        f => ed.conflicts.has(f.id) && pointIn([f.x, f.y], r.polygon),
      ).length;
      if (clash) issues.push(t('overlapping furniture: {0}', clash));
      const lamps = plan().lights.filter(l => l.placed && l.room === r.id).length;
      const row =
        el(`<div class="row room-row ${r.id === sel().room ? 'sel' : ''}" title="${t('Double-click to zoom in')}">
        <i class="dot" style="background:${floorColor(r)}"></i><span class="name">${esc(r.name ?? '')}</span>
        <small class="ar">${r.solid ? t('solid') : fmtArea(area(r.polygon))}</small>
        <span class="meta">${lamps ? `<span class="lamps" title="${t('Lights in room: {0}', lamps)}">${icon('bulb', 13)}${lamps}</span>` : ''}${issues.length ? `<span class="wr" title="${esc(issues.join('; '))}">${icon('alert', 14)}</span>` : ''}</span>
        <span class="acts"><button class="ib" data-a="rename" title="${t('Rename')}">${icon('pencil', 14)}</button><button class="ib" data-a="del" title="${t('Delete')}">${icon('x', 14)}</button></span></div>`);
      // the first click redraws the list, so the double click is caught by timing, not by the dblclick event
      row.onclick = e => {
        if ((e.target as Element).closest('button,input')) return;
        const t = performance.now();
        if (lastClick.id === r.id && t - lastClick.t < 400) {
          lastClick = {};
          ed.fit(r.polygon);
          return;
        }
        lastClick = {id: r.id, t};
        ed.select('room', r.id);
      };
      row.onmouseenter = () => {
        ed.hover = r.id;
        ed.draw();
      };
      row.onmouseleave = () => {
        ed.hover = null;
        ed.draw();
      };
      // the row's own buttons and name, in the markup above
      row.querySelector<HTMLElement>('[data-a=del]')!.onclick = e => {
        e.stopPropagation();
        deleteRoom(r);
      };
      row.querySelector<HTMLElement>('[data-a=rename]')!.onclick = e => {
        e.stopPropagation();
        const nm = row.querySelector('.name')!;
        const inp = el<HTMLInputElement>(`<input class="rename" value="${esc(r.name ?? '')}">`);
        nm.replaceWith(inp);
        inp.focus();
        inp.select();
        row.classList.add('editing');
        const done = (ok: boolean): void => {
          if (ok && inp.value.trim() && inp.value.trim() !== r.name) {
            r.name = inp.value.trim();
            ed.commit();
          } else m.refresh();
        };
        inp.onkeydown = ev => {
          ev.stopPropagation();
          if (ev.key === 'Enter') inp.blur();
          if (ev.key === 'Escape') {
            inp.onblur = null;
            done(false);
          }
        };
        inp.onblur = () => done(true);
      };
      list.appendChild(row);
    }
    const add = el(
      `<button class="add-row" title="${t('Draw a rectangle')}">${icon('plus', 15)}<span>${t('Room')}</span><kbd>R</kbd></button>`,
    );
    add.onclick = () => ed.setTool('rect');
    list.appendChild(add);
    // The plan photo (underlay) is one row: a thumbnail, opacity (drag on the number), show / hide, rare actions — under “⋯”.
    const ul = ed.underlay;
    const ub = el(`<div class="ul-row"></div>`);
    side.appendChild(ub);
    if (!ul.ready) {
      const b = el(
        `<button class="add-row" title="${t('A plan photo to trace rooms over')}">${icon('image', 15)}<span>${t('Plan photo as background')}</span></button>`,
      );
      b.onclick = () => ed.flows.pickUnderlay(); // boot.ts sets the flows before any mode runs
      ub.appendChild(b);
    } else {
      ub.append(
        el(`<img class="ul-thumb" src="${ul.thumb()}" alt="">`),
        el(`<span class="ul-name">${t('Background')}</span>`),
      );
      const pct = (): string => Math.round(ul.opacity * 100) + '%';
      const sc = el(
        `<button class="scrub ${ul.visible ? '' : 'off'}" title="${t('Opacity: drag or scroll')}">${pct()}</button>`,
      );
      const setOp = (o: number): void => {
        ul.opacity = Math.max(0.05, Math.min(1, o));
        ul.visible = true;
        sc.textContent = pct();
        sc.classList.remove('off');
        eye.innerHTML = icon('eye', 15);
        ed.draw();
      };
      sc.onpointerdown = e => {
        e.preventDefault();
        sc.setPointerCapture(e.pointerId);
        const x0 = e.clientX;
        const o0 = ul.opacity;
        sc.onpointermove = ev => setOp(o0 + (ev.clientX - x0) / 160);
        sc.onpointerup = () => {
          sc.onpointermove = sc.onpointerup = null;
          ul.save();
        };
      };
      sc.onwheel = e => {
        e.preventDefault();
        setOp(ul.opacity - Math.sign(e.deltaY) * 0.05);
        ul.save();
      };
      const eye = el(
        `<button class="ib" title="${t('Show or hide')}">${icon(ul.visible ? 'eye' : 'eyeoff', 15)}</button>`,
      );
      eye.onclick = () => {
        ul.visible = !ul.visible;
        ul.save();
        eye.innerHTML = icon(ul.visible ? 'eye' : 'eyeoff', 15);
        sc.classList.toggle('off', !ul.visible);
        ed.draw();
      };
      const rot = el(
        `<button class="ib" title="${t('Rotate and move photo')}">${icon('rotate', 15)}</button>`,
      );
      rot.onclick = () => ed.flows.moveUnderlay();
      const more = el(`<button class="ib" title="${t('More')}">${icon('more', 15)}</button>`);
      more.onclick = () =>
        popover(more, [
          ['ruler', t('Set scale from a wall'), () => ed.flows.calibrate()],
          ['upload', t('Replace…'), () => ed.flows.pickUnderlay()],
          ['trash', t('Remove'), () => ul.clear(), 'bad'],
        ]);
      ub.append(sc, eye, rot, more);
    }
    ctxPanel();
    wizard();
  };
  // “Remove wall”: what is left of the two rooms is asked, as the wall alone does not tell (D-151).
  function askRemoval(button: HTMLElement): void {
    const content = el('<div class="build-options"></div>');
    const choices: Array<[ic: string, label: string, description: string, pick: (w: SelectedWall) => void]> =
      [
        [
          'nowall',
          t('Two rooms'),
          t('One open space, each with its own lights and sensors'),
          w => setWall(w, false),
        ],
        ['rectangle', t('One room'), t('Merges the two rooms'), removeInnerWall],
      ];
    for (const [ic, label, description, pick] of choices) {
      const option = el(
        `<button>${icon(ic)}<span><b>${label}</b><small>${description}</small></span></button>`,
      );
      option.onclick = () => {
        closePop();
        const w = selWall();
        if (w) pick(w);
      };
      content.append(option);
    }
    panelPop(button, content, 'build-pop');
  }
  function ctxPanel(): void {
    if (ed.mode !== m) return;
    const ol = ops.ctx(wiz?.at === 'open');
    if (ol) {
      ed.showCtx(ol);
      syncFin(null);
      return;
    }
    // the selected wall menu: “+” (a window or a door), remove the wall between rooms; under “⋯” the length, a railing and the
    // thickness (only if enabled in the settings)
    const W = selWall();
    if (W) {
      // just “Wall” (or Railing, No wall): where it stands is seen on the plan and in its buttons; each finish row below says
      // which side it paints (the owner)
      let title = t('Wall');
      if (W.open) title = t('No wall');
      else if (W.rail) title = t('Railing');
      const line = el(
        `<div class="line"><b title="${W.open ? t('Two rooms in one open space') : ''}">${title}</b></div>`,
      );
      const lines = [line];
      const whole = Math.abs(len(W.a, W.b) - len(W.ea, W.eb)) < 0.01;
      const L = whole
        ? el(
            `<button class="soft ctx-ic" title="${t('Enter length')}">${icon('pencil', 13)}<span>${fmtLen(len(W.a, W.b))}</span></button>`,
          )
        : el(`<small title="${t('Segment length')}">${fmtLen(len(W.a, W.b))}</small>`);
      const askLength = (): void => {
        const [X, Y] = v().S([(W.a[0] + W.b[0]) / 2, (W.a[1] + W.b[1]) / 2]);
        ed.ask(X, Y, lengthLabel(t('Length, cm'), t('Length')), len(W.a, W.b), {
          type: 'len',
          ok: m => {
            const w = selWall();
            if (w) {
              resizeSide(w.room, w.i, m);
              ed.commit();
            }
          },
        });
      };
      L.onclick = askLength;
      const tog = el(
        W.open
          ? `<button class="soft ctx-ic">${icon('wall', 14)}<span>${t('Add a wall')}</span></button>`
          : `<button class="soft bad" aria-haspopup="menu">${t('Remove wall')}</button>`,
      );
      tog.onclick = () => {
        const w = selWall();
        if (!w) return;
        if (w.open) setWall(w, true);
        else askRemoval(tog);
      };
      // a border with no wall: the two rooms can become one
      const mg = el(`<button class="soft" title="${t('Merges the two rooms')}">${t('Merge rooms')}</button>`);
      mg.onclick = () => {
        const w = selWall();
        if (w) removeInnerWall(w);
      };
      // an outer wall has no “Remove wall”: no wall is possible only between rooms (D-021); it can be a railing (D-071) — an open balcony, a terrace
      const rail = el(
        `<button class="soft" title="${W.rail ? t('Put the wall back') : t('Open balcony or terrace: a railing instead of the wall')}">${W.rail ? t('Restore wall') : t('Railing')}</button>`,
      );
      rail.onclick = () => {
        const w = selWall();
        if (!w) return;
        setRail(plan(), w, w.rail ? 0 : RAIL);
        ed.commit();
      };
      // a railing is a parapet, or glass on a kerb — for all the room's railings at once (D-075)
      const glass = el(
        `<label class="tg" title="${t('Glass panes on a low kerb instead of a parapet')}"><span>${t('Glass|railing')}</span><input type="checkbox" ${W.room.railGlass ? 'checked' : ''}><i></i></label>`,
      );
      glass.querySelector('input')!.onchange = e => {
        const w = selWall();
        if (!w) return;
        if ((e.target as HTMLInputElement).checked) w.room.railGlass = true;
        else delete w.room.railGlass;
        ed.commit();
      };
      // place a window or a door at the click point; no room (a corner, a neighbouring opening) — the button is disabled
      const put = (k: OpeningKind): HTMLElement => {
        const b = el<HTMLButtonElement>(
          `<button class="soft ctx-ic">${icon('plus', 13)}<span>${k === 'door' ? t('Door') : t('Window')}</span></button>`,
        );
        // what it does, as the plain name does not say it adds one (the owner)
        b.title =
          k === 'door'
            ? t('Add a door where you clicked the wall')
            : t('Add a window where you clicked the wall');
        if (!ops.can(W, k)) {
          b.disabled = true;
          b.title = t("Doesn't fit here");
        } else if (wiz?.at === 'open') b.classList.add('opening-action');
        b.onclick = () => ops.add(selWall()!, k); // the button is on the selected wall's panel
        return b;
      };
      // a garage's outside wall: a garage door too (D-148), as wide as a one-car door where it fits
      const garageDoor = el<HTMLButtonElement>(
        `<button class="soft ctx-ic" title="${t('Add a garage door where you clicked the wall')}">${icon('plus', 13)}<span>${t('Garage door')}</span></button>`,
      );
      garageDoor.onclick = () => ops.addGarage(selWall()!); // the button is on the selected wall's panel
      const garageDoors = ops.canGarage(W) ? [garageDoor] : [];
      const guided = wiz?.at === 'open';
      // A window and a door are named buttons, as the guided step has them: a bare “+” was not found on an iPad,
      // which shows no tooltip (a report of 2026-12-15: “Locating the main entrance”). Only the kinds that fit are
      // shown; nothing fits: a greyed “+” that still opens, saying why.
      const fits = (['window', 'door'] as const).filter(k => ops.can(W, k));
      const add = el<HTMLButtonElement>(
        `<button class="ib" title="${t('Add a window or door')}" aria-haspopup="menu">${icon('plus', 15)}</button>`,
      );
      // a greyed button said nothing (the walks of 12.12: a 20 cm wall)
      add.classList.add('muted');
      add.onclick = () =>
        popover(
          add,
          [['info', t('No room for a window or door: the wall is too short or taken.'), () => {}, 'note']],
          'start',
        );
      const adds = fits.length ? [...fits.map(put), ...garageDoors] : [add];
      // “⋯”: what is rarely needed — the length, a railing instead of the wall, the thickness (when set to vary per wall)
      const rare: PopoverItem[] = [];
      if (whole)
        rare.push(['pencil', t('Length: {0}', fmtLen(len(W.a, W.b))), askLength, '', t('Enter length')]);
      if (!W.interior && !W.rail)
        rare.push([
          'wall',
          t('Railing instead of the wall'),
          () => rail.click(),
          '',
          t('Open balcony or terrace: a railing instead of the wall'),
        ]);
      if (each())
        rare.push([
          'sliders',
          t("This wall's thickness"),
          () => {
            thickMore = !thickMore;
            m.refresh();
          },
        ]);
      const more = el<HTMLButtonElement>(
        `<button class="ib ${thickMore && each() ? 'on' : ''}" title="${t('More')}" aria-haspopup="menu">${icon('more', 15)}</button>`,
      );
      more.onclick = () => popover(more, rare, 'start');
      const moreIfAny = rare.length ? [more] : [];
      line.append(
        ...(W.open
          ? [tog, ...(W.interior ? [mg] : [])]
          : W.rail
            ? // a railing takes no window or door, in the guided step too: it can be made a wall again
              [glass, rail, ...moreIfAny]
            : guided
              ? // the step is windows and doors, but a wall between rooms can still be removed right here: a wall drawn by
                // mistake, or one remembered late, is fixed without going back a step
                [put('window'), put('door'), ...garageDoors, ...(W.interior ? [tog] : [])]
              : W.interior
                ? [...adds, tog, ...moreIfAny]
                : [...adds, ...moreIfAny]),
      );
      const extra = guided
        ? el(`<details class="ctx-extra"><summary>${t('Finishes and dimensions')}</summary></details>`)
        : null;
      if (extra) {
        const measurements = el('<div class="line"></div>');
        measurements.append(L);
        extra.append(measurements);
        lines.push(extra);
      }
      if (each() && !W.open) {
        if (thickMore) {
          const ml = el(
            `<div class="line more"><label>${t('Thickness')}<input type="number" step="1" min="${W.interior ? 10 : 8}" max="${W.interior ? 54 : 100}"></label><small>${lengthUnit()}</small></div>`,
          );
          bindLength(ml.querySelector('input')!, {
            metres: W.t,
            set(thickness) {
              const w = selWall();
              if (!w) return;
              setWallThickness(plan(), w, thickness);
              ed.commit();
            },
          });
          lines.push(ml);
        }
      }
      // the side finish: for an outer wall — from inside, for a wall between rooms — each side has its own (an accent wall); a railing has none
      if (!W.open && !W.rail) {
        const owner = 'wallsel:' + W.room.id + ':' + W.i;
        const others = [...new Set((W.B || []).map(([rb]) => rb))].filter(rb => !rb.solid);
        const finishes: HTMLElement[] = [];
        const states: FinishState[] = [];
        // every row names its side, also an outer wall's single one: its outer face is the facade, not set here
        if (!W.room.solid) {
          const get = () => sideState(W.room, [W.i], t('Finish on the “{0}” side', W.room.name));
          states.push(get());
          finishes.push(...finRow(get, owner));
        }
        for (const rb of others) {
          const js = W.B.filter(([x]) => x === rb).map(([, j]) => j);
          const get = () => sideState(rb, js, t('Finish on the “{0}” side', rb.name));
          states.push(get());
          finishes.push(...finRow(get, owner));
        }
        finishes.push(...aiPiecesLine(states));
        if (extra) extra.append(...finishes);
        else lines.push(...finishes);
        ed.showCtx(lines);
        syncFin(owner);
        return;
      }
      ed.showCtx(lines);
      syncFin(null);
      return;
    }
    // the panel above the selected room (in “Split” — above the room under the pointer)
    if (hintRoom && !roomById(plan(), hintRoom)) hintRoom = null;
    const r = roomById(plan(), ctxRoom()); // none: no room found
    if (!r) {
      ed.showCtx(null);
      syncFin(null);
      return;
    }
    if (roomMore !== r.id) roomMore = null;
    const q = hintRoom === r.id;
    const open = q || roomMore === r.id;
    // on the step — the “Which room is this?” question and the HA areas; otherwise — the regular panel, a linked room has its name from HA
    const cc = curCell();
    const asking = wiz?.at === 'names' && cc?.r.id === r.id && !sel().room;
    if (asking) {
      ed.showCtx(areaLines(r, true, cc.z));
      syncFin('room:' + r.id);
      return;
    }
    const line = el(`<div class="line"></div>`);
    // a room from an older file may have no name: the field is empty then
    const ownName = r.name ?? '';
    const name = r.area
      ? el(`<b class="title" title="${t('Name from Home Assistant')}">${esc(ownName)}</b>`)
      : el(`<input class="title" value="${esc(ownName)}" title="${t('Name')}">`);
    if (!r.area) {
      // without an area the name is an input
      name.onchange = () => {
        const v = (name as HTMLInputElement).value.trim();
        if (v) r.name = v;
        else (name as HTMLInputElement).value = ownName;
        ed.commit();
      };
      name.onkeydown = e => {
        if (e.key === 'Enter') name.blur();
        e.stopPropagation();
      };
    }
    const link = el(
      `<button class="ib ${roomLink === r.id ? 'on' : ''}" title="${r.area ? t('Home Assistant area') : t('Link to Home Assistant')}">${icon('house', 15)}</button>`,
    );
    link.onclick = () => {
      roomLink = roomLink === r.id ? null : r.id;
      ctxPanel();
    };
    const del = el(
      `<button class="ib bad" title="${t('Delete room (Delete)')}">${icon('trash', 15)}</button>`,
    );
    del.onclick = () => deleteRoom(r);
    // rare things — under “⋯” (D-014): solid (shaft, column, duct box) — no floor, full wall height
    const more = el(
      `<button class="ib ${open ? 'on' : ''} ${q ? 'pulse' : ''}" title="${t('More')}">${icon('more', 15)}</button>`,
    );
    more.onclick = () => {
      const was = open;
      if (q) hintRoom = null;
      roomMore = was ? null : r.id;
      ctxPanel();
      ed.draw();
    };
    line.append(
      name,
      el(`<small>${r.solid ? t('solid') : fmtArea(area(r.polygon))}</small>`),
      ...(r.solid ? [] : [link]),
      more,
      ...(r.solid ? [] : [pressGear(ed, {room: r.id, device: null})]),
      del,
    );
    const lines = [line];
    if (!r.solid)
      lines.push(
        ...floorLines(r),
        ...finRow(() => wallState(r), 'room:' + r.id),
        ...aiPiecesLine([floorState(r), wallState(r)]),
      );
    if (roomLink !== r.id) roomLink = null;
    if (!q && !r.solid && roomLink === r.id) lines.push(...areaLines(r, false, false).slice(1));
    // the question: “Yes” — make it solid, “No” — keep it a room; after the answer “⋯” stays open with the switch
    const keep = () => {
      if (tool === 'split') xRoom = r.id;
      else sel().room = r.id;
      roomMore = r.id;
    };
    if (q) {
      const ml = el(
        `<div class="line more q"><span class="qt">${t('Shaft or column?')}</span><button class="soft" data-a="no">${t('No')}</button><button class="soft pri pulse" data-a="yes">${t('Yes')}</button></div>`,
      );
      // both buttons are in the markup above
      ml.querySelector<HTMLElement>('[data-a=no]')!.onclick = () => {
        keep();
        closeHint();
      };
      ml.querySelector<HTMLElement>('[data-a=yes]')!.onclick = () => {
        keep();
        hintRoom = null;
        r.solid = true;
        ed.commit();
      };
      lines.push(ml);
    } else if (open) {
      const ml = el(
        `<div class="line more"><label class="tg"><span>${t('Shaft or column')}</span><input type="checkbox" ${r.solid ? 'checked' : ''}><i></i></label></div>`,
      );
      ml.querySelector('input')!.onchange = e => {
        keep();
        ed.hints.done(HINT(), HINT_TIMES);
        if ((e.target as HTMLInputElement).checked) r.solid = true;
        else delete r.solid;
        ed.commit();
      };
      lines.push(ml);
    }
    ed.showCtx(lines);
    syncFin('room:' + r.id);
    // the hint's tail — under “⋯”
    const ml = lines.find(x => x.classList.contains('more'));
    if (ml) ml.style.setProperty('--cx', more.offsetLeft + more.offsetWidth / 2 - ml.offsetLeft + 'px');
  }
  // HA areas as chips: free ones first, then the ones taken by other rooms — disabled (one area —
  // one room). No manual input: the name comes from HA. At the bottom — “not listed” with a link to HA.
  // ask — the wizard question: the “Which room is this?” title and “Skip”; otherwise — at the selected room, with “Unlink”.
  let roomLink: string | null = null;
  /**
   * The room with this area that shares a wall with r, or null. Only for a room that is no kind of room by its name (“Room 3”, a
   * part drawn off another): a named bedroom beside the living room was offered “Living Room”, and a click would join them.
   */
  function roomWithAreaBeside(r: Room, areaId: string): Room | null {
    if (roomKind(r.name) !== 'room') return null;
    const other = plan().rooms.find(o => o !== r && o.area === areaId && !zoneParts(o));
    return other && sharedWall(plan(), r, other) ? other : null;
  }
  /**
   * The room with this area across a wall of r's second part (its zone's, not linked yet), or null: the plan drew a hall's
   * nook into the bathroom, the owner divided the bathroom there, and that part is the hall's.
   */
  function roomWithAreaBesidePart(r: Room, areaId: string): Room | null {
    if (!zoneParts(r) || r.zone!.area) return null;
    const other = plan().rooms.find(o => o !== r && o.area === areaId && !zoneParts(o));
    return other && zonePartBeside(plan(), r, other) ? other : null;
  }
  /** Joins r into the room beside it (the wall between goes), the joined room keeping that room's area. */
  function joinRooms(r: Room, other: Room): boolean {
    const W = sharedWall(plan(), r, other);
    if (!W) return false;
    ed.versions.mark('before', 'merge');
    const joined = mergeRooms(plan(), W);
    if (!joined) return false;
    if (other.area) setRoomArea(plan(), joined, other.area, ed.areaName(other.area) || other.name || '');
    delete joined.noArea;
    // in “Link rooms” the step goes on to the next room; elsewhere the joined room is the one selected
    if (!wiz) sel().room = joined.id;
    else sel().room = null;
    return true;
  }
  /** Joins r's second part (its zone's) into the room beside it with that area: a wall where the division was (joinZonePart). */
  function joinPart(r: Room, other: Room): boolean {
    ed.versions.mark('before', 'merge');
    const joined = joinZonePart(plan(), r, other);
    if (!joined) return false;
    if (!wiz) sel().room = joined.id;
    else sel().room = null;
    return true;
  }
  /** The cell (a room, or z: its zone's part) linked to this area, or null. */
  function cellWithArea(areaId: string): {r: Room; z: boolean} | null {
    for (const o of plan().rooms) {
      if (o.area === areaId) return {r: o, z: false};
      // zoneParts: the room has a zone
      if (zoneParts(o) && o.zone!.area === areaId) return {r: o, z: true};
    }
    return null;
  }
  /**
   * A room named just like an area no room has yet is linked to it as the step begins, the owner going on from there (the
   * walks of 12.12: seven rooms named as their areas, and the step said "Linked 0 of 12"). Whether any was linked.
   */
  function linkSameNames(): boolean {
    const sameName = (text: string | null | undefined): string => (text ?? '').trim().toLowerCase();
    let linked = false;
    for (const room of plan().rooms) {
      if (room.area || room.noArea || room.solid || !sameName(room.name)) continue;
      const area = linkAreas().find(
        candidate => sameName(candidate.name) === sameName(room.name) && !cellWithArea(candidate.area_id),
      );
      if (!area) continue;
      linkCell(room, false, area.area_id);
      linked = true;
    }
    return linked;
  }
  /** Links a cell (a room or its zone's part z) to an area, or unlinks it (null); it is no longer left for later. */
  function linkCell(r: Room, z: boolean, areaId: string | null): void {
    if (z) {
      // z: the cell is the zone's part, so the room has a zone
      if (areaId) r.zone!.area = areaId;
      else delete r.zone!.area;
      delete r.zone!.noArea;
      return;
    }
    // unlinked, a room keeps the area's name as its own; a room name moved to another room is no longer this one's
    const unlinkedName = ed.linkNames ? t('Room') : (r.name ?? '');
    setRoomArea(plan(), r, areaId, areaId ? ed.areaName(areaId) : unlinkedName);
    delete r.noArea;
  }
  // a row of chips for a cell (a room or its part z). An area another cell has is taken from it (the owner: the AI mixing up two
  // rooms was painful to fix, the chip was disabled): the two swap their areas, or the other is left without one.
  function chipsRow(r: Room, z: boolean): HTMLElement {
    const owner = new Map<string, string | undefined>();
    const mine = z ? r.zone?.area : r.area;
    for (const o of plan().rooms) {
      if (o.area && !(o === r && !z)) owner.set(o.area, o.name);
      // zoneParts: the room has a zone
      if (zoneParts(o) && o.zone!.area && !(o === r && z)) owner.set(o.zone!.area, ed.areaName(o.zone!.area));
    }
    // in the areas' own order, a taken one marked where it is: they kept moving after each pick (the walks of 12.12)
    const list = linkAreas();
    const row = el(`<div class="line names"></div>`);
    for (const a of list) {
      const used = owner.has(a.area_id) && a.area_id !== mine;
      // the area is taken by a room right beside this one (a hall drawn as two parts), or right beside this part of a room
      // (a hall's nook drawn into the bathroom): the chip joins them instead
      const joinWith = used && !z && !zoneParts(r) ? roomWithAreaBeside(r, a.area_id) : null;
      const partTo = used && z ? roomWithAreaBesidePart(r, a.area_id) : null;
      const title =
        joinWith || partTo
          ? t('Already used by “{0}”. Click to join the two into one room.', esc(owner.get(a.area_id)))
          : used
            ? mine
              ? t('Used by “{0}”. Click to swap the two.', esc(owner.get(a.area_id)))
              : t('Used by “{0}”. Click to move it here.', esc(owner.get(a.area_id)))
            : ed.linkNames
              ? ''
              : t('Home Assistant area');
      const b = el(
        `<button class="chip ${mine === a.area_id ? 'on' : ''} ${joinWith || partTo ? 'join' : ''} ${used && !joinWith && !partTo ? 'taken' : ''}" title="${title}">${esc(a.name)}</button>`,
      );
      if (joinWith || partTo) {
        b.onclick = () => {
          const joined = joinWith ? joinRooms(r, joinWith) : partTo ? joinPart(r, partTo) : false;
          if (!joined) return;
          if (wiz) wiz.cur = null;
          if (!wiz) roomLink = null;
          ed.commit();
        };
        row.append(b);
        continue;
      }
      b.onclick = () => {
        // the cell that has this area gets this one's (or none): first, so one area is never on two cells
        const other = used ? cellWithArea(a.area_id) : null;
        if (other) linkCell(other.r, other.z, mine || null);
        linkCell(r, z, a.area_id);
        // areas moved between rooms by hand (a linked room given another, or this area taken from another room): the devices
        // in those rooms that belong to another area go to their own area's room (replaceAfterRelink); a first link moves none
        const relinked = (!!mine && mine !== a.area_id) || !!other;
        if (relinked && !z && !other?.z) {
          const rooms = other ? [r, other.r] : [r];
          replaceAfterRelink(plan(), rooms, ed.ha.devices?.() || [], entity => ed.ha.entity(entity));
        }
        if (wiz) wiz.cur = null;
        if (!wiz) roomLink = null;
        ed.commit();
        // taken from a room that had no other to swap: said, or that room is left without one unseen (the walks of 13.12:
        // a second balcony linked to "Balcony" unlinked the first without a word)
        if (other && !mine)
          ed.banner(t('“{0}” moved here: the other room has no area now.', esc(a.name)), [
            [
              t('Undo'),
              () => {
                ed.undo();
                ed.banner();
              },
            ],
            [t('Got it'), () => ed.banner(), true],
          ]);
      };
      row.append(b);
    }
    return row;
  }
  // HA areas as chips. ask — the wizard question about a cell (a room or its part z): “Skip”, “Two areas here”;
  // otherwise — at the selected room (the button with the house): both parts if the room is divided, and “Unlink”.
  // No manual input: the name comes from HA. At the bottom — “not listed” with a link to HA.
  function areaLines(r: Room, ask: boolean, z: boolean): HTMLElement[] {
    const zp = zoneParts(r);
    const poly = zp ? (z ? zp.zone : zp.main) : r.polygon;
    const head = el(
      `<div class="line"><b>${zp ? t('Which part of the room is this?') : ed.linkNames ? t('Which room is this?') : t('Which room is this in Home Assistant?')}</b><small>${r.name ? esc(r.name) + ' · ' : ''}${fmtArea(area(poly))}</small></div>`,
    );
    const rows = ask
      ? [chipsRow(r, z)]
      : [
          chipsRow(r, false),
          ...(zp
            ? [el(`<div class="line sub"><small>${t('Second part')}</small></div>`), chipsRow(r, true)]
            : []),
        ];
    // the names offered in place of the areas (a build outside Home Assistant): nothing to add in Home Assistant
    const hint = ed.linkNames
      ? ''
      : ask
        ? t('Not listed? Add it in Home Assistant or skip — you can do it later.')
        : t('Not listed? Add it in Home Assistant.');
    const foot = el(`<div class="line foot"><span class="hint">${hint}</span></div>`);
    if (ed.ha.areasUrl && !ed.linkNames)
      foot.append(
        el(
          `<a class="soft btn" href="${esc(ed.ha.areasUrl)}" target="_blank" rel="noopener" title="${t('Open areas in Home Assistant')}">${t('Open HA')} ↗</a>`,
        ),
      );
    const askedArea = z ? r.zone?.area : r.area;
    if (ask && askedArea) {
      // a linked cell opened from the step's row: it can be unlinked there
      const un = el(`<button class="soft">${t('Unlink')}</button>`);
      un.onclick = () => {
        linkCell(r, z, null);
        wiz!.cur = {id: r.id, z};
        ed.commit();
      };
      foot.append(un);
    } else if (ask) {
      const sk = el(`<button class="soft">${t('This room later')}</button>`);
      sk.onclick = () => {
        // the question is asked only during the step, about a zone's part only when the room has a zone
        if (z) r.zone!.noArea = true;
        else r.noArea = true;
        wiz!.cur = null;
        ed.commit();
      };
      foot.append(sk);
    } else if (r.area) {
      const un = el(`<button class="soft">${t('Unlink')}</button>`);
      const area = r.area;
      un.onclick = () => {
        // a linked room's name is its area's; one from an older file may have none yet: it keeps the area's name. A room
        // name taken off (a build outside Home Assistant) leaves the room of no name.
        setRoomArea(plan(), r, null, ed.linkNames ? t('Room') : (r.name ?? ed.areaName(area)));
        roomLink = null;
        ed.commit();
      };
      foot.append(un);
    }
    // kitchen-living room: the circle on a side of the highlighted area is dragged (zoneHandles); already divided — “Remove split”,
    // in sight beside the other buttons (a strip cut off by mistake was hard to take back while it sat in the folded part)
    const tools = el(`<div class="line foot2"></div>`);
    if (zp) {
      const un = el(
        `<button class="soft" title="${t('One area for the whole room again')}">${t('Remove split')}</button>`,
      );
      un.onclick = () => {
        delete r.zone;
        if (wiz) wiz.cur = {id: r.id, z: false};
        ed.commit();
      };
      foot.append(un);
    } else if (ask && linksOnly)
      tools.append(el(`<small>${t('Two areas here? Drag the circle on a side.')}</small>`));
    const several = el(`<div class="line foot"></div>`);
    if (!zp && !linksOnly) {
      const button = el(
        `<button class="soft ctx-ic" title="${t('Kitchen and living room in one open space? Draw a border between them.')}">${icon('nowall', 15)}<span>${t('Several rooms here')}</span></button>`,
      );
      button.onclick = () => askBorder(r.id);
      several.append(button);
    }
    const extraTitle = linksOnly ? t('Floor and room divisions') : t('Floor');
    const extra = el(`<details class="ctx-extra"><summary>${extraTitle}</summary></details>`);
    if (ask && !z) extra.append(...floorLines(r));
    if (tools.childNodes.length) extra.append(tools);
    return [
      head,
      ...rows,
      ...(several.childNodes.length ? [several] : []),
      foot,
      ...(extra.childNodes.length > 1 ? [extra] : []),
    ];
  }
  // Finishes — the floor and walls of the room, a separate wall side — as one row of swatches: the selected one outlined; not chosen —
  // guessed (the hint says how). The row has the frequent ones; the palette button opens a popup with all options and a custom color.
  // The floor — also on the “Link rooms” step: fix it while naming the room, without a separate step (the owner).
  const FIN: Record<FinishState['type'], FinishCatalog> = {
    floor: {
      kinds: FLOOR_KINDS,
      quick: FLOOR_QUICK,
      groups: FLOOR_GROUPS,
      swatch: floorSwatch,
      base: floorBase,
    },
    wall: {
      kinds: WALL_KINDS,
      quick: WALL_QUICK,
      groups: WALL_GROUPS,
      swatch: wallSwatch,
      base: wallBase,
    },
  };
  const setWf = (r: Room, i: number, v: EdgeFinish | null): void => {
    r.wf ||= r.polygon.map(() => null);
    while (r.wf.length < r.polygon.length) r.wf.push(null);
    r.wf[i] = v;
    if (r.wf.every(x => !x)) delete r.wf;
  };
  // A pick by hand covers the whole floor or wall: the pieces of finish the AI build put there (pieces.ts, D-084) go; ai — there are some.
  const floorState = (r: Room): FinishState => {
    const done = () => {
      clearFloorPieces(r);
      ed.commit();
    };
    const {k: cur, tint, ...pattern} = roomFloor(r);
    return {
      type: 'floor',
      key: 'floor:' + r.id,
      title: t('Floor'),
      cur,
      tint: tint || null,
      pattern,
      auto: !isFloorKind(r.floor),
      autoTip: t('from room name'),
      ai: hasFloorPieces(r),
      pick: k => {
        r.floor = k;
        delete r.floorTint;
        delete r.floorPattern;
        done();
      },
      setPattern: next => {
        r.floor = cur;
        if (hasPattern(next)) r.floorPattern = next;
        else delete r.floorPattern;
        done();
      },
      setTint: h => {
        r.floor = floorKind(r);
        r.floorTint = h;
        done();
      },
      reset: () => {
        delete r.floorTint;
        done();
      },
    };
  };
  // the room's walls: the sides without a finish of their own
  const roomSides = (r: Room): number[] => r.polygon.map((_, i) => i).filter(i => !sideWall(r, i).own);
  const wallState = (r: Room): FinishState => {
    const {k: cur, tint, ...pattern} = roomWall(r);
    const done = () => {
      clearWallPieces(r, roomSides(r));
      ed.commit();
    };
    return {
      type: 'wall',
      key: 'wall:' + r.id,
      title: t('Walls'),
      cur,
      tint: tint || null,
      pattern,
      auto: !isWallKind(r.wall),
      autoTip: t('from room name'),
      ai: hasWallPieces(r, roomSides(r)),
      pick: k => {
        r.wall = k;
        delete r.wallTint;
        delete r.wallPattern;
        done();
      },
      setPattern: next => {
        r.wall = cur;
        if (hasPattern(next)) r.wallPattern = next;
        else delete r.wallPattern;
        done();
      },
      setTint: h => {
        r.wall = cur;
        r.wallTint = h;
        done();
      },
      reset: () => {
        delete r.wallTint;
        done();
      },
    };
  };
  // a wall side: for room r — sides js (a wall shared with a neighbour may consist of several pieces); “same as room” — remove its own
  const sideState = (r: Room, js: number[], title: string): FinishState => {
    const {k: cur, tint, own, ...pattern} = sideWall(r, js[0]);
    // each edge its own copy: the edges of one wall are edited together but stored apart
    const set = (v: EdgeFinish | null): void => {
      for (const j of js) setWf(r, j, v && structuredClone(v));
      clearWallPieces(r, js);
      ed.commit();
    };
    return {
      type: 'wall',
      key: 'side:' + r.id + ':' + js.join(','),
      title,
      cur,
      tint,
      pattern,
      auto: !own,
      autoTip: t('same as the other walls'),
      ai: hasWallPieces(r, js),
      pick: k => set({k}),
      setTint: h => set({k: cur, tint: h, ...pattern}),
      setPattern: next => set({k: cur, ...(tint ? {tint} : {}), ...next}),
      reset: () => set(own ? {k: cur, ...pattern} : null),
      same: own ? () => set(null) : null,
    };
  };
  let finPop: FinishPopup | null = null; // the open popup: {key, owner — whose panel, get — fresh state}
  const finBtn = (F: FinishCatalog, st: FinishState, k: string): HTMLElement => {
    const K = F.kinds[k];
    const on = k === st.cur;
    const b = el(
      `<button class="floor ${on ? 'on' : ''}" title="${esc(K.label)}${on && st.auto ? ' — ' + st.autoTip : ''}" style="background-image:url(${F.swatch(k, on ? st.tint : null, on ? st.pattern : undefined)})"></button>`,
    );
    b.onclick = () => {
      if (on && !st.tint && !hasPattern(st.pattern) && !st.auto) return;
      st.pick(k);
    };
    return b;
  };
  function finRow(get: () => FinishState, owner: string): HTMLElement[] {
    const st = get();
    const F = FIN[st.type];
    const side = st.key.startsWith('side:');
    const row = el(`<div class="line floors">${side ? '' : `<small>${esc(st.title)}</small>`}</div>`);
    for (const k of F.quick) row.append(finBtn(F, st, k));
    if (!F.quick.includes(st.cur)) row.append(finBtn(F, st, st.cur)); // chosen in the popup — also in the row
    if (st.same) {
      const b = el(
        `<button class="soft same" title="${t('Same finish as the whole room')}">${t('Same as the other walls')}</button>`,
      );
      b.onclick = st.same;
      row.append(b);
    }
    const more = el(
      `<button class="ib floor-more ${finPop?.key === st.key ? 'on' : ''}" title="${t('All options and custom color')}">${icon('palette', 15)}</button>`,
    );
    more.onclick = () => {
      if (finPop?.key === st.key || performance.now() - popClosedAt < 250) {
        closePop();
        finPop = null;
        return;
      }
      openFin(get, owner, more);
    };
    row.append(more);
    return side ? [el(`<div class="line sub"><small>${esc(st.title)}</small></div>`), row] : [row];
  } // for a wall side — a label on the line above
  // one line under a panel's finishes when a pick there would replace pieces the AI build put (pieces.ts, D-084)
  const aiPiecesLine = (states: FinishState[]): HTMLElement[] =>
    states.some(st => st.ai)
      ? [
          el(
            `<div class="line sub ai-pieces"><small>${t('Parts are finished by the AI build: a pick here replaces all of it')}</small></div>`,
          ),
        ]
      : [];
  function finBox(st: FinishState): HTMLElement {
    const F = FIN[st.type];
    const box = el(`<div class="fpop"></div>`);
    for (const [g, keys] of F.groups) {
      box.append(el(`<div class="grp">${esc(g)}</div>`));
      const sw = el(`<div class="fgrid"></div>`);
      for (const k of keys) sw.append(finBtn(F, st, k));
      box.append(sw);
    }
    const own = el(
      `<label class="own" title="${t('Custom color for the selected option')}"><input type="color" value="${F.base(st.cur, st.tint)}"><span>${t('Custom color')}</span></label>`,
    );
    const inp = own.querySelector('input')!; // in the markup above
    inp.onchange = () => st.setTint(inp.value);
    if (st.tint) {
      const rs = el(`<button class="soft" title="${t('Restore original color')}">${t('Reset')}</button>`);
      rs.onclick = e => {
        e.preventDefault();
        st.reset();
      };
      own.append(rs);
    }
    box.append(own);
    // the chosen finish's pattern: sizes, joints, the second colour (D-089); none for a finish without one
    const pattern = patternBlock(st.type, patternSpec(st.type, st.cur), st.pattern, st.setPattern);
    if (pattern) box.append(pattern);
    return box;
  }
  function openFin(get: () => FinishState, owner: string, anchor: HTMLElement): void {
    const st = get();
    const p = panelPop(anchor, finBox(st), 'fp');
    finPop = {key: st.key, owner, get};
    const watch = new MutationObserver(() => {
      if (!document.body.contains(p)) {
        if (finPop?.key === st.key) finPop = null;
        watch.disconnect();
      }
    });
    watch.observe(document.body, {childList: true});
  }
  // after an edit — the popup with the new choice; a panel about something else (another room or wall) — the popup closes
  function syncFin(owner: string | null): void {
    if (!finPop) return;
    const m = document.querySelector<HTMLElement>('.menu.pop.panel.fp');
    if (!m || finPop.owner !== owner) {
      closePop();
      finPop = null;
      return;
    }
    const st = finPop.get();
    finPop.key = st.key;
    // a pick from the keyboard re-renders the popup under the focus: it stays on the same swatch
    const focusAt = focusIndexIn(m);
    m.replaceChildren(finBox(st));
    refocusAt(m, focusAt);
  }
  const floorLines = (r: Room): HTMLElement[] => finRow(() => floorState(r), 'room:' + r.id);
  m.anchor = () => {
    const oa = ops.anchor();
    if (oa) return oa;
    const W = selWall();
    if (W) {
      const d = span(W);
      const q = [
        W.a,
        W.b,
        [W.a[0] + W.n[0] * d, W.a[1] + W.n[1] * d],
        [W.b[0] + W.n[0] * d, W.b[1] + W.n[1] * d],
      ];
      const xs = q.map(p => p[0]);
      const ys = q.map(p => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    const r = roomById(plan(), ctxRoom()); // none: no room found
    if (!r) return null;
    const cc = curCell();
    const poly = cc && cc.r === r && !sel().room ? cc.poly : r.polygon;
    // The frame includes the walls: the panel gap is measured from their outer face.
    const shell = offsetVar(
      r.polygon,
      r.polygon.map((_, i) => {
        const w = wallInfo(plan(), r, i);
        return w.open ? 0 : Math.max(0, span(w));
      }),
    );
    const points = poly === r.polygon ? shell : poly;
    const xs = points.map(q => q[0]);
    const ys = points.map(q => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  m.ctxKey = () => ctxRoom() || '';
  m.status = () => '';
  return m;
}
