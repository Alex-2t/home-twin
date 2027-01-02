// Environment: dashboard presentation and the optional roof of the shared model.
// The 3D previews the selected environment. A form picked puts a roof over the home at
// once, following its walls (core/roof.ts: the top floor and every part no floor covers, an outdoor room with walls all round
// covered, one with a railing or a garden left open); the plan shows it as a roof plan (its eaves, ridges and hips, valleys
// dashed, the ends' kinds marked) and the panel sets its slope, whether it is broken (steep below, gentle above: a gambrel or
// a mansard), its eaves, its covering and the covering's colour (a flat roof: its deck). A wing's end pressed on the plan
// offers its four kinds as pictures beside it (a gable, a hip, a half-hip, a Dutch gable); on a shed roof the wall pressed
// is the one it slopes down to. "Rotate 90°" turns a gable roof's ridge across the house (as Live Home 3D's roof orientation
// does), and any other wall the roof can stand a gable on takes one by a press (core/roof-turn.ts). An outdoor room pressed,
// on the plan or on the house in the 3D, offers its roofs as pictures: none (a patio's frame left bare as a pergola), the
// house's, or one of its own on posts, a slope away from the house or a flat one (core/roof-canopy.ts), its slope and the way
// it falls set beside them. The solar panels on the roof have a section and a module of their own (solar-editor.ts). As the market's planners that do roofs best (Live Home 3D's roof assistant, Homestyler's "Auto Add
// Roof", Home Designer's per-wall gables and Dutch gables, SketchUp's Instant Roof).

import {buildingName} from '../building-picker.ts';
import {FOOT, fmtLen, units} from '../../core/units.ts';
import {buildingWalls, roofInheritance} from '../building-panel.ts';
import {setBuildingRoof} from '../../core/building-edits.ts';
import {buildingAt, siteRoof, type Building} from '../../core/buildings.ts';
import {yardButton} from '../yard-editor.ts';
import {facadePanel} from '../facade-panel.ts';
import {N, t} from '../../i18n/i18n.ts';
import {
  bareRoof,
  roofKey,
  coveredUsually,
  outdoorPartAt,
  outdoorParts,
  roofShapes,
  roofTurns,
  type OutdoorPart,
  type RoofTurns,
} from '../../core/roof.ts';
import {canopyPitch, canopyTurned} from '../../core/roof-canopy.ts';
import {
  atEnd,
  middleOf,
  roofSettings,
  usualOverhang,
  usualPitch,
  type RoofEdge,
  type RoofPoint,
  type RoofShape,
} from '../../core/roof-shape.ts';
import {
  loadSkeleton,
  needsSkeleton,
  onSkeletonsCome,
  retrySkeleton,
  skeletonFailed,
  skeletonFor,
  skeletonNow,
  skeletonsPending,
} from '../../core/roof-skeleton.ts';
import {
  COVERING_ORDER,
  COVERINGS,
  coveringOf,
  DECK_ORDER,
  DECKS,
  deckOf,
  roofColour,
} from '../../core/roof-coverings.ts';
import {coveringSample, deckSample} from '../../core/roof3d.ts';
import {hexNum, isHex, snapColor} from '../../core/color.ts';
import {shownStorey, storeysOf} from '../../core/storeys.ts';
import {pointIn} from '../../core/geometry.ts';
import {outdoorKind} from '../../core/overview.ts';
import {modelTaps} from '../../look/model-tap.ts';
import {$, closePop, el, esc, panelPop, find, settingTip} from '../ui.ts';
import {createRoofInvites} from '../roof-invites.ts';
import {createSolarEditor} from '../solar-editor.ts';
import {icon} from '../icons.ts';
import {FONT, pal} from '../draw.ts';
import type {
  OwnRoof,
  Point,
  RoofCovering,
  RoofDeck,
  RoofEndKind,
  RoofForm,
  RoofPlan,
} from '../../core/types.ts';
import type {LaidBlock} from '../../core/solar-panels.ts';
import type {Editor, OutsideMode} from '../editor-types.ts';

/** How near (screen pixels) a press must be to a wall of the roof to be that wall's. */
const EDGE_REACH = 14;

/** Between an outdoor room in the 3D and the popup with its roofs, pixels: the roof chosen is seen beside it. */
const POPUP_GAP = 24;
/** The popup's width, pixels (styles.css: the pictures' and its padding). */
const POPUP_WIDTH = 240;

const FORMS: Array<[form: RoofForm, label: string, picture: string]> = [
  ['gable', N('Gable roof'), '<path d="M4 15 L16 5 L28 15"/><path d="M7 13 V22 H25 V13"/>'],
  ['hip', N('Hip roof'), '<path d="M3 13 L10 6 H22 L29 13 Z"/><path d="M6 13 V22 H26 V13"/>'],
  ['shed', N('Shed roof'), '<path d="M4 13 L28 6"/><path d="M6 12.5 V22 H26 V7"/>'],
  ['flat', N('Flat roof'), '<path d="M4 9 H28"/><path d="M5 9 V22 H27 V9"/><path d="M5 11 H27"/>'],
];

/** A broken roof's picture: its end, steep below and gentle above. */
const BROKEN_PICTURE = '<path d="M4 15 L8 8 L16 4 L24 8 L28 15"/><path d="M7 13 V22 H25 V13"/>';

/** The home's long side in an end's picture, going back to the right from the end in front. */
const END_SIDE = '<path d="M4 24 H16 L28 19 V10"/>';

/** The upright part of an end, shaded so it reads as a wall, not a slope. */
function endWall(path: string): string {
  return `<path d="${path}" fill="currentColor" fill-opacity=".3" stroke="none"/>`;
}

/** A wing end's kinds, each with its picture: the home seen from that end, a little from the side. */
const END_KINDS: Array<[kind: RoofEndKind, label: string, picture: string]> = [
  [
    'gable',
    N('Gable end'),
    endWall('M4 24 H16 V15 L10 6 L4 15 Z') +
      END_SIDE +
      '<path d="M4 24 V15 L10 6 L16 15 V24"/><path d="M10 6 L22 1 L28 10 L16 15"/>',
  ],
  [
    'hip',
    N('Hip end'),
    endWall('M4 24 H16 V15 H4 Z') +
      END_SIDE +
      '<path d="M4 24 V15 H16 V24"/><path d="M4 15 L14.2 4.3 L16 15"/><path d="M14.2 4.3 L22 1 L28 10 L16 15"/>',
  ],
  [
    'halfHip',
    N('Half-hip'),
    endWall('M4 24 H16 V15 L12.4 9.6 H7.6 L4 15 Z') +
      END_SIDE +
      '<path d="M4 24 V15 L7.6 9.6 H12.4 L16 15 V24"/><path d="M7.6 9.6 L11.7 5.3 L12.4 9.6"/><path d="M11.7 5.3 L22 1 L28 10 L16 15"/>',
  ],
  [
    'dutch',
    N('Dutch gable'),
    endWall('M4 24 H16 V15 H4 Z') +
      endWall('M9.6 9.1 L12.3 5 L15 9.1 Z') +
      END_SIDE +
      '<path d="M4 24 V15 H16 V24"/><path d="M4 15 L9.6 9.1 H15 L16 15"/><path d="M9.6 9.1 L12.3 5 L15 9.1"/><path d="M12.3 5 L22 1 L28 10 L16 15"/>',
  ],
];

/** What an outdoor room may have over it: nothing, the house's roof, or a roof of its own of this form. */
type RoomRoof = 'none' | 'house' | OwnRoof['form'];

/** The house from the side in an outdoor room's pictures, the room on its right. */
const HOUSE_SIDE = '<path d="M2 12 L10 4 L18 12"/><path d="M4 10.5 V23 H16 V10.5"/>';

const ROOM_ROOFS: Array<[kind: RoomRoof, label: string, picture: string]> = [
  ['none', N('No roof'), HOUSE_SIDE + '<path d="M16 17 H28 V23 H16"/><path d="M20 17 V23 M24 17 V23"/>'],
  [
    'house',
    N('The house’s roof'),
    '<path d="M2 12 L10 4 L30 14.5"/><path d="M4 10.5 V23 H28 V13.5"/><path d="M16 7.5 V23"/>',
  ],
  ['shed', N('Shed roof'), HOUSE_SIDE + '<path d="M16 11 L30 16"/><path d="M27.5 15.5 V23 H16"/>'],
  ['flat', N('Flat roof'), HOUSE_SIDE + '<path d="M16 12.5 H30"/><path d="M27.5 12.5 V23 H16"/>'],
];

/** The slopes offered for an outdoor room's own roof, degrees. */
const ROOM_PITCHES = [5, 10, 15, 20, 30];

/** Nothing to turn: a flat or a shed roof, or not worked out yet. */
const NO_TURNS: RoofTurns = {across: null, isAcross: false, walls: []};

const PITCHES = [15, 25, 35, 45];

/** Where the roof plan's light comes from: the top left (plan, unit). */
const LIGHT: Point = [-Math.SQRT1_2, Math.SQRT1_2];

/** The colour the roof plan shows the roof in: its covering's, or a flat roof's deck's. */
function planColour(plan: RoofPlan): string {
  if (plan.form === 'flat') return DECKS[deckOf(plan)].colour;
  return roofColour(plan);
}

/** A covering's or a deck's look in small: its greyscale picture tinted with the colour. */
function sampleStyle(picture: string, colour: string): string {
  return `background-color:${colour};background-image:url(${picture});background-size:48px 48px;background-blend-mode:multiply`;
}

function rgbOf(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}
const OVERHANGS = [0, 0.3, 0.5, 0.8];
const OVERHANGS_FT = [0, 1, 1.5, 2].map(feet => +(feet * FOOT).toFixed(4));

function apart(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The middle of an outline's bounding box (plan metres). */
function boxMiddle(polygon: Point[]): Point {
  const xs = polygon.map(([x]) => x);
  const ys = polygon.map(([, y]) => y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** The distance from p to the segment a..b (screen pixels in, pixels out). */
function toSegment(p: Point, a: Point, b: Point): number {
  const ab: Point = [b[0] - a[0], b[1] - a[1]];
  const span = ab[0] * ab[0] + ab[1] * ab[1] || 1;
  const along = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / span));
  return Math.hypot(p[0] - a[0] - ab[0] * along, p[1] - a[1] - ab[1] * along);
}

/** The floor the roof stands on: the top one. */
function topFloor(ed: Editor): string | null {
  const floors = storeysOf(ed.plan);
  if (floors.length < 2) return null;
  return floors.reduce((top, floor) => (floor.level > top.level ? floor : top)).id;
}

export function outsideMode(ed: Editor): OutsideMode {
  const m = {id: 'outside'} as OutsideMode; // its members are set below, before app.ts calls any
  let shapes: RoofShape[] = [];
  let shapesKey = '';
  let hovered: RoofEdge | null = null;
  let hoveredPart: string | null = null;
  /** What can be turned (roofTurns), and the shapes' key it was worked out for; an older key: it is being worked out. */
  let turns = NO_TURNS;
  let turnsKey = '';
  let turnsAskedFor = '';
  /** What the panel's button shows of it: once that is out of date, the panel is drawn again (workOutTurns). */
  let turnShown = '';
  /** The panel says the roof could not load (m.refresh): once the file has come, the panel is drawn again (m.draw). */
  let saidFailed = false;
  // The roof controls are rebuilt after a change. Keep their disclosure and its open state.
  const roofSection = el<HTMLDetailsElement>(
    `<details class="env-section" id="roof-section" name="home-twin-finishes"></details>`,
  );

  const wallsSection = el<HTMLDetailsElement>(
    '<details class="env-section building-section" name="home-twin-finishes"></details>',
  );
  function site(): Building[] {
    return ed.buildings.all;
  }
  function selected(): Building | undefined {
    return ed.buildings.multiple ? ed.buildings.active : site()[0];
  }
  function roof(): RoofPlan | null {
    const current = selected();
    if (current) return current.roof;
    return ed.buildings.multiple ? null : (ed.plan.roof ?? null);
  }
  m.buildingChanged = () => {
    closePop();
    lighting.section.open = false;
    if (selected() && !wallsSection.open) roofSection.open = true;
    if (!ed.sideOpen()) ed.toggleSide();
    tip.hidden = true;
    turns = NO_TURNS;
    turnsKey = '';
    turnsAskedFor = '';
  };
  function otherBuilding(point: Point): Building | undefined {
    const all = site();
    if (all.length < 2) return;
    const building = buildingAt(all, point);
    if (building && (building.key !== selected()?.key || !ed.sideOpen())) return building;
  }
  function activeShapes(): RoofShape[] {
    const key = selected()?.key;
    return currentShapes().filter(shape => !shape.building || shape.building.key === key);
  }

  const drawAgain = (): void => ed.update();

  /**
   * The roof's shapes for the plan as it is (worked out again only when it changed). While a new outline's skeleton is worked
   * out in the background (core/roof-skeleton.ts), the shapes drawn stay as they were, and are worked out again once it comes.
   */
  function currentShapes(): RoofShape[] {
    const plan = siteRoof(ed.plan);
    const skeletonOf = skeletonFor(plan);
    if (!plan || !skeletonOf) return [];
    const key = roofKey(ed.plan, plan) + (selected()?.key ?? '');
    if (key === shapesKey) return shapes;
    const worked = roofShapes(ed.plan, plan, skeletonOf, site());
    if (skeletonsPending()) {
      onSkeletonsCome(drawAgain);
      return shapes;
    }
    shapesKey = key;
    shapes = worked;
    return shapes;
  }

  /** The solar panels on it (solar-editor.ts). */
  const solar = createSolarEditor({
    ed,
    shapes: currentShapes,
    addTo: activeShapes,
    isIn3d: () => is3dOurs(),
  });
  m.chosenSolar = () => solar.chosen();

  /** The turns for the shapes drawn; none while they are being worked out. */
  const turnsNow = (): RoofTurns => (turnsKey === shapesKey ? turns : NO_TURNS);

  /** Whether the panel has the button that turns the ridge, and whether it is pressed, in short. */
  const turnState = (): string => `${!!turnsNow().across} ${turnsNow().isAcross}`;

  /**
   * Works out what can be turned, after the roof itself is drawn: each choice is a roof built and looked at, so its outlines
   * wait for the roof's own ones, in the plan and in the 3D.
   */
  function workOutTurns(): void {
    const plan = roof();
    const skeletonOf = skeletonFor(plan);
    if (ed.mode !== m || !plan || !skeletonOf || turnsKey === shapesKey) {
      // left meanwhile: asked for again when the step is opened next
      turnsAskedFor = '';
      return;
    }
    if (skeletonsPending()) {
      onSkeletonsCome(workOutTurns);
      return;
    }
    const worked = needsSkeleton(plan)
      ? roofTurns(ed.plan, bareRoof(plan), skeletonOf, selected())
      : NO_TURNS;
    if (skeletonsPending()) {
      onSkeletonsCome(workOutTurns);
      return;
    }
    turns = worked;
    turnsKey = shapesKey;
    if (turnShown !== turnState()) m.refresh();
    ed.draw();
  }

  /** Changes the roof and keeps it as a step of the history. */
  function change(patch: Partial<RoofPlan>): void {
    const plan = roof();
    if (!plan) return;
    setBuildingRoof(ed.plan, selected(), {...plan, ...patch});
    ed.commit();
    m.refresh();
  }

  /**
   * A covering picked: its colour stays when the new covering comes in it too (graphite metal tiles to a graphite box
   * profile), otherwise the roof takes the covering's usual colour.
   */
  function pickCovering(covering: RoofCovering): void {
    const plan = roof();
    if (!plan || coveringOf(plan) === covering) return;
    const colours = COVERINGS[covering].colours;
    const kept = plan.color && colours.some(([, hex]) => hex === plan.color) ? plan.color : undefined;
    const usual = colours[0][1];
    change({covering: covering === 'tiles' ? undefined : covering, color: kept === usual ? undefined : kept});
  }

  /** A colour picked for the covering: one of its own swatches, or any colour (one practically a swatch is that swatch). */
  function pickColour(colour: string): void {
    const plan = roof();
    if (!plan) return;
    const colours = COVERINGS[coveringOf(plan)].colours;
    const snapped = snapColor(
      colour,
      colours.map(([, hex]): [string, number] => [hex, hexNum(hex)]),
    );
    if (snapped === roofColour(plan)) return;
    change({color: snapped === colours[0][1] ? undefined : snapped});
  }

  /** A flat roof's deck picked. */
  function pickDeck(deck: RoofDeck): void {
    const plan = roof();
    if (!plan || deckOf(plan) === deck) return;
    change({deck: deck === 'bitumen' ? undefined : deck});
  }

  /** A form picked in the panel: the roof takes it at its usual slope and eaves, or the home gets a roof of that form. */
  function pickForm(form: RoofForm): void {
    const plan = roof();
    if (plan?.form === form) return;
    if (!plan) {
      ed.versions.mark('before', 'roof');
      setBuildingRoof(ed.plan, selected(), {form});
      ed.commit();
      m.refresh();
    } else {
      // a ridge turned across is a gable roof's: kept, its two fronts stayed gables and a hip roof came out none
      const gables = form === 'hip' && turnsNow().isAcross ? undefined : plan.gables;
      change({form, pitch: undefined, overhang: undefined, gables});
    }
    fetchSkeleton();
  }

  /**
   * The skeleton's module, fetched the first time: the plan and the 3D are drawn again once it is there. Where it cannot come
   * (offline, an old build's file gone after an update) the panel says so, where a gable or a hip roof never came and nothing
   * was said.
   */
  function fetchSkeleton(byHand = false): void {
    const panelAgain = (): void => {
      if (ed.mode.id === 'outside') m.refresh();
    };
    if (skeletonNow()) {
      // it came meanwhile, asked for again by the 3D (app.ts syncRoof): Try again takes the panel's old message away
      if (byHand) panelAgain();
      return;
    }
    const load = byHand ? retrySkeleton : loadSkeleton;
    load().then(() => {
      ed.update();
      panelAgain();
    }, panelAgain);
  }

  /** The kind a wing's end is now, as the roof's shape has it. */
  function endKindOf(edge: RoofEdge): RoofEndKind {
    if (edge.role === 'gable' || edge.role === 'halfHip' || edge.role === 'dutch') return edge.role;
    return 'hip';
  }

  /** The marks of the wings' ends but this one's. */
  function endsAwayFrom(plan: RoofPlan, edge: RoofEdge): NonNullable<RoofPlan['ends']> {
    return (plan.ends ?? []).filter(end => !atEnd(end.at, edge));
  }

  /**
   * A wing's end given a kind; its mark is kept only where it differs from the kind it has by itself: the form's, or a gable
   * where the ridge was turned to it. Such an end made a slope is turned to no more.
   */
  function setEnd(edge: RoofEdge, kind: RoofEndKind): void {
    const plan = roof();
    if (!plan) return;
    const middle = middleOf(edge);
    const others = endsAwayFrom(plan, edge);
    const usual = edge.turned ? 'gable' : plan.form;
    const ends = kind === usual ? others : [...others, {at: middle, kind}];
    let gables = plan.gables ?? [];
    if (edge.turned && kind === 'hip') {
      const nearest = Math.min(...gables.map(mark => apart(mark, middle)));
      gables = gables.filter(mark => apart(mark, middle) > nearest);
    }
    change({ends: ends.length ? ends : undefined, gables: gables.length ? gables : undefined});
  }

  /** A wall no ridge runs into, pressed: the roof with it made a gable (core/roof-turn.ts), or null where it cannot be. */
  function gableOf(edge: RoofEdge): RoofPlan | null {
    return turnsNow().walls.find(wall => wall.edge === edge)?.roof ?? null;
  }

  /** A wing's end pressed: its kinds as pictures beside the pointer (a broken roof's end is upright or sloping only). */
  function chooseEnd(edge: RoofEdge, x: number, y: number): void {
    const plan = roof();
    if (!plan) return;
    const now = endKindOf(edge);
    const gabled = gableOf(edge);
    // a wall the ridge does not run to yet, and a broken roof's end, are upright or sloping only
    const kinds = END_KINDS.filter(
      ([kind]) => (!plan.broken && !gabled) || kind === 'gable' || kind === 'hip',
    );
    const box = el(`<div class="roof-forms roof-ends"></div>`);
    for (const [kind, label, picture] of kinds) {
      const chosen = kind === now;
      const button = el(
        `<button class="${chosen ? 'on' : ''}" aria-pressed="${chosen}"><svg viewBox="0 0 32 26" width="38" height="31" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${picture}</svg><span>${esc(t(label))}</span></button>`,
      );
      button.onclick = () => {
        closePop();
        if (kind === now) return;
        if (gabled) change(gabled);
        else setEnd(edge, kind);
      };
      box.append(button);
    }
    popAt(box, x, y);
  }

  /** The wall under the pointer that a press would change; null: none there. */
  function edgeAt(point: Point): RoofEdge | null {
    const plan = roof();
    if (!plan || plan.form === 'flat') return null;
    const screen = ed.v.S(point);
    let best: RoofEdge | null = null;
    let nearest = EDGE_REACH;
    const edges = activeShapes().flatMap(shape =>
      shape.edges.filter(edge => plan.form === 'shed' || edge.canGable),
    );
    for (const edge of [...edges, ...turnsNow().walls.map(choice => choice.edge)]) {
      const away = toSegment(screen, ed.v.S(edge.a), ed.v.S(edge.b));
      if (away < nearest) {
        nearest = away;
        best = edge;
      }
    }
    return best;
  }

  /** The outdoor room under the pointer whose roof a press would choose; null: none there. */
  function partAt(point: Point): OutdoorPart | null {
    const plan = roof();
    if (!plan) return null;
    return outdoorParts(ed.plan, plan, selected()).find(part => pointIn(point, part.room.polygon)) ?? null;
  }

  /** What an outdoor room has over it now. */
  function roomRoofOf(part: OutdoorPart): RoomRoof {
    if (part.own) return part.own.form;
    return part.covered ? 'house' : 'none';
  }

  /**
   * An outdoor room given a roof, or none. The house's roof over it, or its being open, is kept only where it differs from its
   * kind's.
   */
  function setRoomRoof(part: OutdoorPart, wanted: 'none' | 'house' | OwnRoof): void {
    const plan = roof();
    if (!plan) return;
    const rooms = {...plan.rooms};
    const own = {...plan.own};
    delete rooms[part.key];
    delete own[part.key];
    if (typeof wanted === 'object') own[part.key] = wanted;
    else if ((wanted === 'house') !== coveredUsually(part.room)) rooms[part.key] = wanted === 'house';
    change({
      rooms: Object.keys(rooms).length ? rooms : undefined,
      own: Object.keys(own).length ? own : undefined,
    });
  }

  /** The outdoor room as it is now, after a change of its roof. */
  function partAgain(key: string): OutdoorPart | null {
    const plan = roof();
    return (plan && outdoorParts(ed.plan, plan, selected()).find(part => part.key === key)) ?? null;
  }

  /**
   * Whether an outdoor room with no roof is offered one in words ("+ Roof" on it). A garden is not, nor a room whose roof was
   * taken off by hand (a patio's frame kept as a pergola): both take a press all the same.
   */
  function isOffered({room, key, own, covered}: OutdoorPart): boolean {
    if (own || covered || outdoorKind(room.name) === 'garden') return false;
    return roof()?.rooms?.[key] !== false;
  }

  /** The outdoor rooms by name in the panel, each with its roof now: a press opens the same choice as on the room itself. */
  function roomRows(parts: OutdoorPart[]): HTMLElement[] {
    const rows = parts.map(part => {
      const now = roomRoofOf(part);
      const [, label, picture] = ROOM_ROOFS.find(([kind]) => kind === now)!; // it has every kind
      const name = part.room.name || t('Room');
      const row = el(
        `<button class="roof-room-row"><svg viewBox="0 0 32 26" width="28" height="23" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${picture}</svg><span><b>${esc(name)}</b><small>${esc(t(label))}</small></span>${icon('right', 14)}</button>`,
      );
      row.onclick = () => {
        const {right, top} = row.getBoundingClientRect();
        chooseRoomRoof(part, right + POPUP_GAP, top);
      };
      // which room it is: lit on the plan while the mouse is over its row
      row.onpointerenter = () => light(part.key);
      row.onpointerleave = () => light(null);
      return row;
    });
    const title = el(`<span class="roof-label">${esc(t('Terraces and balconies'))}</span>`);
    return [title, ...rows];
  }

  /** The outdoor room lit on the plan; null: none. */
  function light(key: string | null): void {
    if (key === hoveredPart) return;
    hoveredPart = key;
    ed.draw();
  }

  /** An outdoor room pressed: its roofs as pictures beside the pointer; a slope of its own is set there too. */
  function chooseRoomRoof(pressed: OutdoorPart, x: number, y: number): void {
    const box = el(`<div class="roof-room"></div>`);
    const fill = (part: OutdoorPart): void => {
      const now = roomRoofOf(part);
      const forms = el(`<div class="roof-forms roof-ends"></div>`);
      for (const [kind, label, picture] of ROOM_ROOFS) {
        const chosen = kind === now;
        const button = el(
          `<button class="${chosen ? 'on' : ''}" aria-pressed="${chosen}"><svg viewBox="0 0 32 26" width="38" height="31" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${picture}</svg><span>${esc(t(label))}</span></button>`,
        );
        button.onclick = () => {
          if (kind === now) return;
          set(kind === 'none' || kind === 'house' ? kind : {form: kind});
        };
        forms.append(button);
      }
      box.replaceChildren(forms);
      if (part.own?.form === 'shed') box.append(...slopeOf(part, part.own));
    };
    const set = (wanted: 'none' | 'house' | OwnRoof): void => {
      const before = partAgain(pressed.key);
      if (!before) return;
      setRoomRoof(before, wanted);
      const after = partAgain(pressed.key);
      if (after) fill(after);
    };
    /** The slope of a roof of its own: how steep, and turned by a quarter. */
    const slopeOf = (part: OutdoorPart, own: OwnRoof): HTMLElement[] => {
      const pitch = canopyPitch(part.place, own);
      const steps = el(`<div class="seg roof-seg"></div>`);
      for (const step of ROOM_PITCHES) {
        const button = el(`<button class="${step === pitch ? 'on' : ''}">${step}°</button>`);
        button.onclick = () => set({...own, pitch: step});
        steps.append(button);
      }
      const turn = el(
        `<button class="roof-turn">${icon('rotate', 18)}<span>${esc(t('Rotate 90°'))}</span></button>`,
      );
      turn.onclick = () => set({...own, low: canopyTurned(part.place, own)});
      return [
        el(`<div class="roof-row"><span class="roof-label">${esc(t('Slope'))}</span><b>${pitch}°</b></div>`),
        steps,
        turn,
      ];
    };
    fill(pressed);
    popAt(box, x, y);
  }

  /** A popup hung from a point of the screen: a mark there for it to hang from, gone once it is placed. */
  function popAt(content: HTMLElement, x: number, y: number): void {
    const anchor = el(`<span class="roof-end-anchor" style="left:${x}px;top:${y}px"></span>`);
    document.body.append(anchor);
    panelPop(anchor, content, 'roof-end-pop');
    anchor.remove();
  }

  m.down = (event, point) => {
    const building = otherBuilding(point);
    if (building) {
      ed.setBuilding(building.key);
      return true;
    }
    if (solar.down(event, point)) return true;
    const edge = edgeAt(point);
    if (edge) {
      const plan = roof()!; // edgeAt finds an edge only on a roof
      if (plan.form === 'shed') change({low: middleOf(edge)});
      else chooseEnd(edge, event.clientX, event.clientY);
      return true;
    }
    const part = partAt(point);
    if (!part) return false;
    chooseRoomRoof(part, event.clientX, event.clientY);
    return true;
  };
  m.move = (_event, point) => {
    if (ed.drag) return solar.move(point);
    const isOnPanels = solar.isAt(point);
    const edge = isOnPanels ? null : edgeAt(point);
    const part = isOnPanels || edge ? null : partAt(point);
    const partKey = part?.key ?? null;
    ed.v.cv.style.cursor = isOnPanels ? 'grab' : edge || part || otherBuilding(point) ? 'pointer' : '';
    if (edge === hovered && partKey === hoveredPart) return;
    hovered = edge;
    hoveredPart = partKey;
    ed.draw();
  };

  // ---------- an outdoor room pressed on the home itself, in the 3D ----------
  // The step opens on the home from outside, the plan small in the corner: a balcony is pressed where it is seen.
  /** What a press on the 3D would be on: a block of solar panels or an outdoor room; neither where it is not our view. */
  function underIn3d(x: number, y: number): {block: LaidBlock | null; part: OutdoorPart | null} {
    const nothing = {block: null, part: null};
    // the lamps of the walls are being placed: a press is theirs
    if (lighting.section.open) return nothing;
    const plan = roof();
    if (!plan || !is3dOurs()) return nothing;
    const parts = outdoorParts(ed.plan, plan, selected());
    if (!parts.length && !plan.solar?.blocks.length) return nothing;
    const hit = ed.view.pick(x, y);
    if (!hit) return nothing;
    const block = solar.blockUnder(hit);
    return {block, part: block ? null : outdoorPartAt(parts, hit.p, hit.height)};
  }
  const is3dOurs = (): boolean => ed.mode === m && !ed.look() && !ed.yardPreview && ed.view.outsideViewOn();
  const isOn3d = (event: PointerEvent): boolean =>
    is3dOurs() && event.composedPath()[0] === ed.view.renderer?.domElement;

  /** Where the popup goes for an outdoor room pressed in the 3D: to its right, else its left, else under it. */
  function besideIn3d({place}: OutdoorPart): [x: number, y: number] {
    const canvas = ed.view.renderer.domElement.getBoundingClientRect();
    const spots = place.room.polygon.flatMap(corner => [
      ed.view.project(corner, place.floor),
      ed.view.project(corner, place.top),
    ]);
    const left = canvas.left + Math.min(...spots.map(([x]) => x));
    const right = canvas.left + Math.max(...spots.map(([x]) => x));
    const top = canvas.top + Math.min(...spots.map(([, y]) => y));
    const bottom = canvas.top + Math.max(...spots.map(([, y]) => y));
    if (right + POPUP_GAP + POPUP_WIDTH < innerWidth) return [right + POPUP_GAP, top];
    if (left - POPUP_GAP - POPUP_WIDTH > 0) return [left - POPUP_GAP - POPUP_WIDTH, top];
    return [left, bottom];
  }

  /** The shapes the buttons over the outdoor rooms were last looked at for. */
  let invitedFor = '';
  const lighting = facadePanel(ed);
  const invites = createRoofInvites({
    view: () => ed.view,
    isShown: () => !lighting.section.open && !!roof() && is3dOurs() && ed.role('3d') !== 'win',
    parts: () => outdoorParts(ed.plan, roof() ?? {form: 'flat'}, selected()),
    isOffered,
    choose: part => chooseRoomRoof(part, ...besideIn3d(part)),
  });

  m.lightingOpen = () => lighting.section.open;
  const taps = modelTaps((x, y) => {
    if (lighting.tap(x, y)) return;
    if (!lighting.section.open && site().length > 1) {
      const hit = ed.view.pick(x, y);
      const building = hit && (otherBuilding(hit.p) ?? otherBuilding(hit.inside));
      if (building) {
        ed.setBuilding(building.key);
        return;
      }
    }
    const {block, part} = underIn3d(x, y);
    solar.tap3d(block);
    if (part) chooseRoomRoof(part, ...besideIn3d(part));
    if (!part && !block) return;
    // the tip goes, also where the mouse's last move still waits for its frame
    mouse = null;
    hoverIn3d();
  });
  addEventListener(
    'pointerdown',
    event => {
      if (!isOn3d(event)) return;
      // the block chosen is dragged: the view under it is not turned
      if (solar.down3d(event)) event.stopPropagation();
      else taps.down(event, false);
    },
    true,
  );
  addEventListener('pointerup', event => taps.up(event), true);
  addEventListener('pointercancel', event => taps.cancel(event), true);

  // the mouse over it: the hand and what a press does, as on the plan, where the room is lit too
  const tip = el(`<div class="roof-tip glass" hidden></div>`);
  let mouse: PointerEvent | null = null;
  let mouseFrame = 0;
  /** The 3D's cursor is ours: over something a press would be on. */
  let hasCursor = false;
  /** The mouse at a new place, looked at once a frame: finding what is under it reads the whole model. */
  function hoverIn3d(): void {
    mouseFrame = 0;
    const {block, part} = mouse ? underIn3d(mouse.clientX, mouse.clientY) : {block: null, part: null};
    const hit =
      mouse &&
      !part &&
      !block &&
      !lighting.section.open &&
      site().length > 1 &&
      ed.view.pick(mouse.clientX, mouse.clientY);
    const building = hit && (otherBuilding(hit.p) ?? otherBuilding(hit.inside));
    const canvas = ed.view.renderer?.domElement;
    if (canvas && block) canvas.style.cursor = block.index === solar.chosen() ? 'move' : 'pointer';
    else if (canvas && (part || building)) canvas.style.cursor = 'pointer';
    else if (canvas && hasCursor) canvas.style.cursor = 'grab'; // the view's own (scene.ts)
    hasCursor = !!block || !!part || !!building;
    tip.hidden = !part && !building;
    if (mouse && (part || building)) {
      if (!tip.isConnected) document.body.append(tip);
      tip.textContent = building ? buildingName(building) : t('Choose its roof');
      tip.style.left = `${mouse.clientX}px`;
      tip.style.top = `${mouse.clientY}px`;
    }
    light(part?.key ?? null);
  }
  addEventListener('pointermove', event => {
    const isLooking =
      event.pointerType === 'mouse' &&
      !event.buttons &&
      isOn3d(event) &&
      !document.querySelector('.roof-end-pop'); // its roofs are being chosen: the roof is seen, not the tip
    // off the 3D, or turning it: nothing is under the mouse, once
    if (!isLooking && !hasCursor) return;
    mouse = isLooking ? event : null;
    mouseFrame ||= requestAnimationFrame(hoverIn3d);
  });

  m.up = () => solar.up();
  m.deselect = () => void solar.letGo();
  m.closeHint = () => solar.cancel3d() || solar.letGo();
  m.key = event => solar.key(event);
  m.nudge = step => solar.nudge(step);
  m.anchor = () => null;
  m.reset = () => {
    lighting.reset();
    hovered = null;
    hoveredPart = null;
    solar.forget();
  };
  m.dragCursor = () => 'grabbing'; // only the solar panels are dragged here
  m.cancelDrag = () => solar.dropped();
  m.leave = () => {
    lighting.reset();
    solar.forget();
    hovered = null;
    hoveredPart = null;
    tip.hidden = true;
    invites.stop();
    ed.v.cv.style.cursor = '';
    // Selecting the top storey during enter can already refresh the exterior.
    // A floor must always open cut away, even if that refresh showed the roof.
    ed.view.setOutsideView(false);
    ed.island?.set(false);
  };
  m.enter = () => {
    // the roof stands on the top floor: the plan shows that one, and the 3D the whole home from outside
    const top = topFloor(ed);
    if (top && top !== shownStorey(ed.plan).id) ed.showStorey(top);
    if (ed.buildings.active) m.buildingChanged();
    ed.syncEnvironment();
    fetchSkeleton();
    invites.start();
  };

  // ---------- the roof plan over the plan ----------
  m.draw = () => {
    // The file the panel said could not load has come: the 3D asks for it again a while later (app.ts syncRoof) and draws
    // the plan once it is there. The panel is drawn again after this drawing, not within it.
    if (saidFailed && !skeletonFailed()) {
      saidFailed = false;
      queueMicrotask(m.refresh);
    }
    const g = ed.v.ctx;
    const plan = roof();
    if (!siteRoof(ed.plan)) return;
    const v = ed.v;
    const line = (a: Point, b: Point): void => {
      const [ax, ay] = v.S(a);
      const [bx, by] = v.S(b);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
    };
    /** A ring added to the path being drawn: a courtyard's with the house's round it (v.path begins a path of its own). */
    const addRing = (ring: Array<Point | RoofPoint>): void => {
      ring.forEach(([x, y], index) => {
        const [screenX, screenY] = v.S([x, y]);
        if (index) g.lineTo(screenX, screenY);
        else g.moveTo(screenX, screenY);
      });
      g.closePath();
    };
    g.save();
    const shapesDrawn = currentShapes();
    if (invitedFor !== shapesKey) {
      invitedFor = shapesKey;
      invites.changed();
    }
    // what can be turned is worked out once this drawing, and the 3D's of the same change, are done
    if (turnsKey !== shapesKey && turnsAskedFor !== shapesKey) {
      turnsAskedFor = shapesKey;
      setTimeout(workOutTurns);
    }
    // the ends' names, over the solar panels
    const ends: Array<[label: string, x: number, y: number]> = [];
    const active = selected();
    const first = shapesDrawn.find(shape => !shape.building || shape.building.key === active?.key);
    for (const shape of shapesDrawn) {
      const focused = !active || !shape.building || shape.building.key === active.key;
      g.globalAlpha = focused ? 1 : 0.48;
      // the roof seen from above, as a roof plan: each slope in the covering's colour, lit from the top left (the slopes
      // facing it lighter), so its shape reads at a glance; the walls under it show faintly through
      // (a dark covering lifted towards grey, or a slate or metal roof would vanish on the dark plan)
      const look = shape.canopy?.look ?? shape.building?.look ?? plan;
      if (!look) continue;
      const colour = planColour(look);
      const [red, green, blue] = rgbOf(colour).map(value => value * 0.7 + 150 * 0.3);
      for (const plane of shape.planes) {
        const down = [-plane.up[0], -plane.up[1]];
        const facing = plane.slope ? down[0] * LIGHT[0] + down[1] * LIGHT[1] : 0.3;
        const light = 0.78 + 0.32 * facing;
        g.fillStyle = `rgba(${Math.round(red * light)},${Math.round(green * light)},${Math.round(blue * light)},0.82)`;
        g.beginPath();
        for (const ring of [plane.points, ...plane.holes]) addRing(ring);
        g.fill('evenodd');
      }
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 1.5;
      g.setLineDash([]);
      g.beginPath();
      for (const ring of shape.outline) addRing(ring);
      g.stroke();
      // ridges and hips solid, valleys dashed
      g.lineWidth = 1.5;
      for (const [a, b] of shape.ridges) line([a[0], a[1]], [b[0], b[1]]);
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.setLineDash([5, 4]);
      for (const [a, b] of shape.valleys) line([a[0], a[1]], [b[0], b[1]]);
      g.setLineDash([]);
      if (shape.canopy) downArrow(shape);
      // the walls a press changes: an end that is not a plain hip (or a shed's low wall) bold, the others a thin dash; the one
      // under the pointer lit
      g.globalAlpha = 1;
      if (!focused || !plan) continue;
      const turnable = shape === first ? turnsNow().walls.map(choice => choice.edge) : [];
      for (const edge of [...shape.edges, ...turnable]) {
        const marked =
          edge.role === 'gable' || edge.role === 'halfHip' || edge.role === 'dutch' || edge.role === 'low';
        const pressable = plan.form === 'shed' || edge.canGable || turnable.includes(edge);
        if (!marked && !pressable) continue;
        const lit = hovered === edge;
        g.strokeStyle = lit ? pal.acc2 || pal.acc : pal.acc;
        g.lineWidth = marked ? 6 : lit ? 5 : 2.5;
        g.globalAlpha = marked || lit ? 1 : 0.55;
        g.setLineDash(marked || lit ? [] : [4, 4]);
        g.lineCap = 'round';
        line(edge.a, edge.b);
        g.globalAlpha = 1;
        g.setLineDash([]);
        if (marked || lit) {
          const [x, y] = v.S(middleOf(edge));
          const named = END_KINDS.find(([kind]) => kind === edge.role)?.[1];
          const label =
            edge.role === 'low'
              ? t('Low side')
              : lit && plan.form !== 'shed'
                ? t('Choose the end')
                : t(named ?? 'Hip end');
          ends.push([label, x, y - 13.5]);
        }
      }
    }
    solar.draw();
    for (const [label, x, y] of ends) chip(label, x, y, pal.acc);
    // the outdoor rooms: one left open outlined and named so, the one under the pointer lit with what a press does
    for (const part of plan ? outdoorParts(ed.plan, plan, selected()) : []) {
      const lit = hoveredPart === part.key;
      const isRoofed = part.covered || !!part.own;
      if (isRoofed && !lit) continue;
      g.strokeStyle = lit ? pal.acc : 'rgba(255,255,255,0.55)';
      g.lineWidth = lit ? 2.5 : 1.5;
      g.setLineDash(isRoofed ? [] : [6, 5]);
      g.beginPath();
      v.path(part.room.polygon, true);
      g.stroke();
      g.setLineDash([]);
      const [x, y] = v.S(boxMiddle(part.room.polygon));
      const offered = isOffered(part);
      const label = lit ? t('Choose its roof') : offered ? `+ ${t('Roof')}` : t('No roof');
      chip(label, x, y, lit || offered ? pal.acc : 'rgba(20,22,26,0.82)');
    }
    g.restore();

    /** An arrow the way an outdoor room's own roof falls, in its middle. */
    function downArrow(shape: RoofShape): void {
      const [{up, slope}] = shape.planes;
      if (!slope) return;
      const [x, y] = v.S(boxMiddle(shape.outline[0]));
      // the screen's y runs down, the plan's up
      const way: Point = [-up[0], up[1]];
      const tip: Point = [x + way[0] * 14, y + way[1] * 14];
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x - way[0] * 14, y - way[1] * 14);
      g.lineTo(...tip);
      for (const side of [1, -1]) {
        g.moveTo(...tip);
        g.lineTo(tip[0] - way[0] * 7 - way[1] * 5 * side, tip[1] - way[1] * 7 + way[0] * 5 * side);
      }
      g.stroke();
    }

    /** A label in a rounded chip, its middle at x, y (screen pixels). */
    function chip(label: string, x: number, y: number, colour: string): void {
      g.font = `600 11px ${FONT}`;
      const width = g.measureText(label).width + 14;
      g.fillStyle = colour;
      g.beginPath();
      g.roundRect(x - width / 2, y - 8.5, width, 17, 8);
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, x, y);
    }
  };

  /** The roof's name in the panel's title: its form's, a broken one's (gambrel, mansard), a hip on a square's (pyramid). */
  function roofName(plan: RoofPlan): string | undefined {
    if (plan.broken && plan.form === 'gable') return N('Gambrel roof');
    if (plan.broken && plan.form === 'hip') return N('Mansard roof');
    if (plan.form === 'hip' && pyramid()) return N('Pyramid roof');
    return FORMS.find(([form]) => form === plan.form)?.[1];
  }

  /** Every part of the roof stands on a square: a hip roof there comes to a point. */
  function pyramid(): boolean {
    const all = activeShapes().filter(shape => !shape.canopy);
    if (!all.length) return false;
    return all.every(shape => {
      const ring = shape.outline[0];
      if (shape.outline.length !== 1 || ring.length !== 4) return false;
      const sides = ring.map((point, i) => {
        const next = ring[(i + 1) % 4];
        return Math.hypot(next[0] - point[0], next[1] - point[1]);
      });
      const diagonals = [
        Math.hypot(ring[2][0] - ring[0][0], ring[2][1] - ring[0][1]),
        Math.hypot(ring[3][0] - ring[1][0], ring[3][1] - ring[1][1]),
      ];
      return (
        Math.max(...sides) / Math.min(...sides) < 1.05 &&
        Math.max(...diagonals) / Math.min(...diagonals) < 1.02
      );
    });
  }

  // ---------- the side panel ----------
  m.refresh = () => {
    if (ed.mode !== m) return;
    const side = $('side-body');
    // made again under the same press (a colour picked, a group of panels chosen): the panel stays where it was scrolled to
    const scroll = side.contains(roofSection) || side.contains(lighting.section) ? side.scrollTop : 0;
    fillSide(side);
    side.scrollTop = scroll;
  };
  function fillSide(side: HTMLElement): void {
    invites.changed();
    light(null); // the rows are made again: the one under the mouse is left without a word
    const plan = roof();
    $('tools').innerHTML = '';
    side.innerHTML = '';
    ed.sideHead(t('Environment'));
    const building = selected();
    const multiple = ed.buildings.multiple;
    if (!ed.buildings.active) {
      if (ed.environment) {
        side.append(ed.environment.panel);
        ed.environment.sync();
      }
      side.append(yardButton(ed), lighting.section);
      lighting.refresh();
    }
    ed.syncEnvironment();
    // The whole plot has no single roof to edit. Selecting one on either canvas opens its settings.
    if (multiple && !building) return;
    const box = el(`<div class="roof-panel"></div>`);
    const formLabel = plan ? roofName(plan) : undefined;
    roofSection.replaceChildren(
      el(
        `<summary>${icon('down', 15)}<b>${esc(t('Roof'))}</b>${formLabel ? `<span>${esc(t(formLabel))}</span>` : ''}</summary>`,
      ),
      box,
    );
    settingTip(
      find(roofSection, 'summary'),
      t('The roof is shared by all dashboards. Select a floor to see inside.'),
    );
    if (building) {
      side.append(buildingWalls(ed, building, wallsSection, multiple));
      if (!building.main) box.append(roofInheritance(ed, building));
    }
    side.append(roofSection);
    box.append(el(`<small class="roof-shared">${esc(t('The roof is shared by all dashboards.'))}</small>`));
    // the form, each with its picture; with no roof yet, picking one puts it on
    const forms = el(`<div class="roof-forms"></div>`);
    for (const [form, label, picture] of FORMS) {
      const chosen = form === plan?.form;
      const button = el(
        `<button class="${chosen ? 'on' : ''}" aria-pressed="${chosen}"><svg viewBox="0 0 32 26" width="32" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${picture}</svg><span>${esc(t(label))}</span></button>`,
      );
      button.onclick = () => pickForm(form);
      forms.append(button);
    }
    box.append(forms);
    // a gable or a hip roof is not built while the skeleton's module cannot load (fetchSkeleton): said, with a way to try again
    saidFailed = !!plan && needsSkeleton(plan) && skeletonFailed();
    if (saidFailed) {
      const failed = el(
        `<p class="roof-hint roof-failed">${esc(t('Could not load the roof: check the connection and try again'))}</p>`,
      );
      const again = el(`<button class="soft roof-retry">${esc(t('Try again'))}</button>`);
      again.onclick = () => fetchSkeleton(true);
      box.append(failed, again);
    }
    if (plan && (plan.form === 'gable' || plan.form === 'hip')) {
      const broken = !!plan.broken;
      const toggle = el(
        `<button class="roof-broken ${broken ? 'on' : ''}" aria-pressed="${broken}" title="${esc(t('Steep below, gentle above: room for an attic.'))}"><svg viewBox="0 0 32 26" width="30" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${BROKEN_PICTURE}</svg><span>${esc(t('Mansard (attic)'))}</span></button>`,
      );
      toggle.onclick = () =>
        change({broken: broken ? undefined : true, pitch: undefined, overhang: undefined});
      box.append(toggle);
    }
    // the ridge turned across the house, where it can be
    turnShown = turnState();
    if (plan?.form === 'gable' && turnsNow().across) {
      const turn = el(
        `<button class="roof-turn ${turns.isAcross ? 'on' : ''}" aria-pressed="${turns.isAcross}">${icon('rotate', 18)}<span>${esc(t('Rotate 90°'))}</span></button>`,
      );
      turn.onclick = () => {
        const {across} = turnsNow();
        if (across) change(across);
      };
      box.append(turn);
    }
    if (!plan) {
      box.append(el(`<p class="roof-hint">${esc(t('Pick a form: the roof follows the walls.'))}</p>`));
      return;
    }
    const outdoor = outdoorParts(ed.plan, plan, selected());
    if (outdoor.length) {
      const rooms = el(`<div class="roof-rooms"></div>`);
      rooms.append(...roomRows(outdoor));
      box.append(rooms);
    }
    const settings = roofSettings(plan);
    if (plan.form !== 'flat') {
      // the slope: the usual steps, and finer with the slider
      const slope = el(
        `<div class="roof-row"><span class="roof-label">${esc(t('Slope'))}</span><b>${Math.round(settings.pitch)}°</b></div>`,
      );
      box.append(slope);
      const steps = el(`<div class="seg roof-seg"></div>`);
      for (const pitch of PITCHES) {
        const button = el(
          `<button class="${Math.round(settings.pitch) === pitch ? 'on' : ''}">${pitch}°</button>`,
        );
        button.onclick = () => change({pitch: pitch === usualPitch(plan) ? undefined : pitch});
        steps.append(button);
      }
      box.append(steps);
      const slider = el(
        `<input class="roof-slider" type="range" min="5" max="60" step="1" value="${Math.round(settings.pitch)}" aria-label="${esc(t('Slope'))}">`,
      ) as HTMLInputElement;
      slider.oninput = () => {
        slope.querySelector('b')!.textContent = `${slider.value}°`; // the row above holds it
      };
      slider.onchange = () => change({pitch: Number(slider.value)});
      box.append(slider);
      // the eaves, their reach shown as the slope's is: a shed's or a broken roof's usual reach is none of the steps
      const reach = settings.overhang ? fmtLen(settings.overhang) : t('None');
      box.append(
        el(
          `<div class="roof-row"><span class="roof-label">${esc(t('Eaves'))}</span><b>${esc(reach)}</b></div>`,
        ),
      );
      const eaves = el(`<div class="seg roof-seg"></div>`);
      for (const overhang of units() === 'ft' ? OVERHANGS_FT : OVERHANGS) {
        const label = overhang ? fmtLen(overhang) : t('None');
        const button = el(
          `<button class="${Math.abs(settings.overhang - overhang) < 0.01 ? 'on' : ''}">${esc(label)}</button>`,
        );
        button.onclick = () => change({overhang: overhang === usualOverhang(plan) ? undefined : overhang});
        eaves.append(button);
      }
      box.append(eaves);
    }
    if (plan.form === 'flat') {
      // a flat roof's deck
      box.append(el(`<div class="roof-row"><span class="roof-label">${esc(t('Covering'))}</span></div>`));
      const decks = el(`<div class="roof-coverings"></div>`);
      const deck = deckOf(plan);
      for (const kind of DECK_ORDER) {
        const look = DECKS[kind];
        const chosen = kind === deck;
        const button = el(
          `<button class="${chosen ? 'on' : ''}" aria-pressed="${chosen}"><i style="${sampleStyle(deckSample(kind), look.colour)}"></i><span>${esc(t(look.label))}</span></button>`,
        );
        button.onclick = () => pickDeck(kind);
        decks.append(button);
      }
      box.append(decks);
    } else {
      // the covering, each in small in the roof's colour (the one chosen) or its usual one
      box.append(el(`<div class="roof-row"><span class="roof-label">${esc(t('Covering'))}</span></div>`));
      const coverings = el(`<div class="roof-coverings"></div>`);
      const covering = coveringOf(plan);
      for (const kind of COVERING_ORDER) {
        const look = COVERINGS[kind];
        const chosen = kind === covering;
        const colour = chosen ? roofColour(plan) : look.colours[0][1];
        const button = el(
          `<button class="${chosen ? 'on' : ''}" aria-pressed="${chosen}"><i style="${sampleStyle(coveringSample(kind), colour)}"></i><span>${esc(t(look.label))}</span></button>`,
        );
        button.onclick = () => pickCovering(kind);
        coverings.append(button);
      }
      box.append(coverings);
      // its colour: the colours it is sold in, and any other
      const colourNow = roofColour(plan);
      const colours = COVERINGS[covering].colours;
      const swatchName = colours.find(([, hex]) => hex === colourNow)?.[0];
      box.append(
        el(
          `<div class="roof-row"><span class="roof-label">${esc(t('Color'))}</span><span class="roof-colour-name">${esc(swatchName ? t(swatchName) : t('Custom color'))}</span></div>`,
        ),
      );
      const swatches = el(`<div class="roof-colours"></div>`);
      for (const [name, hex] of colours) {
        const chosen = hex === colourNow;
        const button = el(
          `<button class="sw ${chosen ? 'on' : ''}" title="${esc(t(name))}" aria-label="${esc(t(name))}" aria-pressed="${chosen}" style="background:${hex}"></button>`,
        );
        button.onclick = () => pickColour(hex);
        swatches.append(button);
      }
      const own = !swatchName;
      const picker = el(
        `<label class="sw own ${own ? 'on' : ''}" title="${esc(t('Custom color'))}"${own ? ` style="background:${colourNow}"` : ''}><input type="color" value="${isHex(colourNow) ? colourNow.toLowerCase() : '#808080'}"></label>`,
      );
      // the input is in the markup above
      picker.querySelector('input')!.onchange = event => pickColour((event.target as HTMLInputElement).value);
      swatches.append(picker);
      box.append(swatches);
    }
    // what a press on the plan does, in one line
    const hint =
      plan.form === 'shed'
        ? t('Click the wall the roof slopes down to.')
        : plan.form === 'flat'
          ? ''
          : t('Click a wall on the plan to choose its shape: a gable or a slope.');
    if (hint) box.append(el(`<p class="roof-hint">${esc(hint)}</p>`));
    box.append(...solar.section());
    const remove = el(`<button class="roof-remove">${esc(t('Remove the roof'))}</button>`);
    remove.onclick = () => {
      ed.versions.mark('before', 'roof');
      setBuildingRoof(ed.plan, selected(), null);
      ed.commit();
      m.refresh();
    };
    box.append(remove);
  }
  return m;
}
