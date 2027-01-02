import {num, t} from '../i18n/i18n.ts';
import {
  FOOT,
  fmtLen,
  fmtPlotArea,
  lengthHint,
  lengthLimits,
  lengthUnit,
  shownLength,
  units,
} from '../core/units.ts';
import type {ShownValue} from '../core/units.ts';
import {el, esc, find, say, selectOnFocus} from './ui.ts';
import {icon} from './icons.ts';
import {historyKey, typingIn} from './keyboard.ts';
import {yardSession} from './yard-session.ts';
import {UNITS_CHANGED} from './unit-settings.ts';
import {yardPreview, yardTool} from './yard-preview.ts';
import {vehicleName, vehicleSelectors} from './vehicle-links.ts';
import {gardenDrawing, gateDrawing, yardChoices, yardPicture} from './yard-choices.ts';
import {listDrag} from './list-drag.ts';
import type {ListPointer} from './list-drag.ts';
import {modelDrag} from './model-drag.ts';
import type {ModelPoint} from './model-drag.ts';
import {planPinch} from './plan-pinch.ts';
import type {PinchStep} from './plan-pinch.ts';
import {bounds, draggedBox, rectangular, resizeYard, sizedBox, straightenYard} from '../core/yard-size.ts';
import type {PlotBox} from '../core/yard-size.ts';
import {
  draggedSideBox,
  exchanged,
  gapsAround,
  houseFits,
  movedOutline,
  movedSide,
  movedYard,
  newPatch,
  patchAt,
  slid,
  onPlotGrid,
  snappedWay,
} from '../core/yard-move.ts';
import {clamp} from '../core/facade-spec.ts';
import {area, pointIn, segDist} from '../core/geometry.ts';
import {allRooms} from '../core/storeys.ts';
import type {GardenGroup, PlantKind} from '../core/yard.ts';
import {plantIds} from '../core/accessories.ts';
import {CAR_COLORS} from '../core/catalog.ts';
import {CUSTOM_KEY, customKey} from '../core/custom-models.ts';
import {isLive} from '../core/live-places.ts';
import {modelSignal} from './custom-models.ts';
import {signalNames} from './signal-picker.ts';
import type {ModelPlace} from './custom-model-dialog.ts';
import {
  alongSide,
  draggedGate,
  fences,
  fenceHeight,
  stonePosts,
  setFenceHeight,
  setStonePosts,
  gates,
  gateSignal,
  gateTravel,
  gardenGroups,
  insideLot,
  insideOutline,
  nearestSide,
  OWN_MODEL,
  plantModel,
  yardModels,
  newGate,
  joinSides,
  sideLength,
  splitSide,
  surfaces,
  validYard,
  yardIssue,
  yardLevel,
  thingFits,
  nearestPlace,
  FENCE_HEIGHT_METRES,
  GATE_OPEN_PERCENT,
  GATE_WIDTH_METRES,
  MOST_FENCE_METRES,
  THING_SCALE,
  THING_TURN_DEGREES,
} from '../core/yard.ts';
import type {Limits} from '../core/yard.ts';
import type {Yard, YardPlant, Point, Plan, Vector} from '../core/types.ts';
import type {Editor} from './editor-types.ts';

const colours: Record<string, string> = {
  grass: '#73965e',
  paving: '#b2b2a8',
  gravel: '#968b79',
  bark: '#805c41',
  deck: '#bd875b',
  concrete: '#abb2bb',
  sand: '#dcc696',
};
const paint = (key: string): string => (Object.hasOwn(colours, key) ? colours[key] : colours.grass);
const round = (n: number): number => Math.round(n * 100) / 100;
/** How far the pointer goes, CSS pixels, before a press on the plan is a drag. */
const PLAN_DRAG_SLOP = 4;
/** How small and how large the plan gets: by its buttons, which keep it in the middle, and by two fingers, which also move it. */
const LEAST_ZOOM = 0.2;
const BUTTONS_ZOOM = 1.25;
const FINGERS_ZOOM = 5;
/** How far past its rooms the house reaches, metres: its walls and its roof's eaves. */
const HOUSE_REACH_METRES = 1.5;
function initial(plan: Plan): Yard {
  const corners = allRooms(plan).flatMap(room => room.polygon);
  const {
    left: x,
    bottom: y,
    right: u,
    top: v,
  } = bounds(
    corners.length
      ? corners
      : [
          [0, 0],
          [8, 6],
        ],
  );
  const boundary: Point[] = [
    [x - 5, y - 7],
    [u + 5, y - 7],
    [u + 5, v + 5],
    [x - 5, v + 5],
  ];
  return {
    boundary,
    surface: 'grass',
    height: 1.5,
    stonePosts: false,
    fences: boundary.map(() => 'slats'),
    beds: [],
    plants: [],
    gates: [],
  };
}
function button(label: string, click: () => void, active = false): HTMLButtonElement {
  const node = el<HTMLButtonElement>('<button type="button"></button>');
  node.textContent = label;
  node.onclick = click;
  if (active) node.classList.add('chosen');
  return node;
}

export function yardButton(ed: Editor): HTMLElement {
  const yard = ed.plan.yard;
  const label = yard ? t('Edit plot') : t('Create plot');
  const launch = button(label, () => editYard(ed));
  launch.id = 'yard-launch';
  if (yard) launch.append(el('<span>' + esc(fmtPlotArea(area(yard.boundary))) + '</span>'));
  return launch;
}

type Mode = 'plot' | 'fence' | 'gate' | 'bed' | 'plant';
type Pick = 'house' | 'corner' | 'side' | 'gate' | 'bed' | 'vertex' | 'plant';
interface Handle {
  kind: Pick;
  index: number;
}
/** The tab a thing is chosen and set up in; it is dragged on every tab. */
const TAB_OF: Record<Pick, Mode> = {
  house: 'plot',
  corner: 'plot',
  side: 'plot',
  gate: 'gate',
  bed: 'bed',
  vertex: 'bed',
  plant: 'plant',
};
interface ScreenPoint {
  clientX: number;
  clientY: number;
}
/** A thing pressed in the 3D: where on the screen, and how high on the thing. */
interface PressedThing {
  handle: Handle;
  press: ScreenPoint;
  height: number;
}
/** How a thing goes: its own place now, and the plot with it taken that way; null: it cannot stand there. */
interface Movement {
  start: Point;
  to(way: Vector): Yard | null;
}
interface Drag {
  handle: Handle;
  before: Yard;
  press: ScreenPoint;
  /** The point of the ground under the pointer, on the plan or in the 3D. */
  ground(pointer: ScreenPoint): Point;
  movement: Movement;
  /** How far the thing has been taken, metres. */
  way: Vector;
  /** The plan's own pointer; none: the drag is in the 3D. */
  pointer?: number;
  /** Gone too far to be a click. */
  moving: boolean;
  /** What a click does on a thing of another tab. */
  click?(): void;
}
/** How a number of the panel is shown and read. */
interface MeasureField {
  /** The word after the field. */
  unit: string;
  show(value: number | null): ShownValue;
  /** What to say when the text means no number. */
  hint?(): string;
}
interface NumberOptions {
  /** The unit of a plain number; none: a length, metres. */
  unit?: string;
  /** How many of the unit shown are one of the plan's. */
  factor?: number;
  /** The length may be none at all. */
  zero?: boolean;
  limits?: Limits;
  after?(): void;
}
function editYard(ed: Editor): void {
  const plan = ed.plan;
  let yard = structuredClone(plan.yard ?? initial(plan));
  const session = yardSession(ed, yard);
  const rooms = allRooms(plan);
  const dialog = el<HTMLDialogElement>(
    `<dialog id="yard-editor" aria-labelledby="yard-title">
      <header>
        <div class="yard-area">${icon('trees', 20)}<strong id="yard-title" tabindex="-1" autofocus></strong></div>
        <nav></nav>
        <div class="yard-layout"></div>
      </header>
      <aside></aside>
      <main>
        <div class="yard-plan">
          <svg xmlns="http://www.w3.org/2000/svg" aria-label="${esc(t('Plan'))}"></svg>
          <div class="yard-tools"></div>
        </div>
        <div class="yard-divider" role="separator" aria-orientation="vertical" tabindex="0"></div>
        <div class="yard-model">
          <span class="yard-live"><i class="live-dot"></i>${esc(t('3D · live'))}</span>
          <div class="yard-tools"></div>
        </div>
        <output role="status"></output>
      </main>
      <footer></footer>
    </dialog>`,
  );
  const board = find<SVGSVGElement>(dialog, '.yard-plan > svg');
  const heading = find(dialog, 'strong');
  const tabs = find(dialog, 'nav');
  const controls = find(dialog, 'aside');
  const actions = find(dialog, 'footer');
  const warning = find(dialog, 'output');
  const history: Yard[] = [];
  const future: Yard[] = [];
  let mode: Mode = 'plot';
  let editingOutline = false;
  let allSides = true;
  const corners = rooms.flatMap(room => room.polygon);
  const house = corners.length ? bounds(corners) : undefined;
  const houseRooms = rooms.map(room => room.polygon);
  const tooSmall = t('The plot must fit the house.');
  let edge = 0;
  let corner = -1;
  let selected = -1;
  let drawing: Point[] | null = null;
  let adding = false;
  let group: GardenGroup = 'leisure';
  let species = 'pool';
  // The user's own thing in the plot last chosen: "Add" puts another like it, whatever its model in the catalog is by now.
  let ownChosen: PlantKind | null = null;
  let material = 'paving';
  let zoom = 1;
  /** How far two fingers have moved the plan's picture from its middle, metres; y is down, as in the picture. */
  let shift: Point = [0, 0];
  const pinch = planPinch();
  /** What a finger's tap does, told once it is lifted: until then a second finger may make a pinch of it. */
  let tap: {pointer: number; act(): void} | null = null;
  let drag: Drag | null = null;
  /** The side a fence tile is over. */
  let landing = -1;
  const undo = yardTool('undo', t('Undo'), () => restore(history, future));
  const redo = yardTool('redo', t('Redo'), () => restore(future, history));
  const apply = button(t('Apply'), () => save(yard), true);
  const cancel = button(t('Cancel'), discard);
  const status = el('<span class="yard-save" role="status" hidden></span>');
  actions.append(undo, redo, status, cancel, apply);
  function scale(value: number, most = Math.max(BUTTONS_ZOOM, zoom)): void {
    zoom = Math.min(most, Math.max(LEAST_ZOOM, value));
    draw();
  }
  find(dialog, '.yard-plan .yard-tools').append(
    yardTool('minus', t('Zoom out'), () => scale(zoom / 1.3)),
    yardTool('fit', t('Reset'), () => scale(1)),
    yardTool('plus', t('Zoom in'), () => scale(zoom * 1.3)),
  );
  const tools: Record<Mode, string> = {
    plot: t('Plot'),
    fence: t('Fence'),
    gate: t('Gates'),
    bed: t('Ground cover'),
    plant: t('Garden'),
  };
  function current(): boolean {
    if (session.current()) return true;
    status.hidden = true;
    warning.textContent = t('The plan has changed. Close the plot and reopen it before editing.');
    return false;
  }
  function autosave(): void {
    if (!current()) return;
    session.save(yard);
    status.hidden = false;
    ed.syncSave();
  }
  function discard(): void {
    session.cancel();
    dialog.close();
  }
  function problem(value: Yard): string {
    const issue = yardIssue(value);
    if (!issue) return '';
    switch (issue.kind) {
      case 'boundary':
        return t('Check the plot corners. Sides must not cross.');
      case 'perimeter':
        return t('The fence can be at most {0} long.', fmtLen(MOST_FENCE_METRES, 'm'));
      case 'gate':
        return t(
          'Gate {0} needs more space on side {1}.',
          issue.index + 1,
          value.gates[issue.index].edge + 1,
        );
      case 'bed':
        return t('Keep ground patch {0} inside the plot without crossing its own edges.', issue.index + 1);
      case 'plant': {
        const plant = value.plants[issue.index];
        return t('Move {0} inside the plot.', plant.name || plantModel(plant)?.name || plant.model);
      }
      case 'settings':
        return t('Check the boundary, gate clearances and planting positions.');
    }
  }
  function save(value?: Yard): void {
    if (!current()) return;
    const issue = value && problem(value);
    if (issue) {
      warning.textContent = issue;
      return;
    }
    dialog.close();
    session.apply(value);
  }
  function restore(source: Yard[], other: Yard[]): void {
    const next = source.pop();
    if (!next) return;
    other.push(yard);
    yard = next;
    preview.update();
    reset(mode, mode === 'fence');
    autosave();
  }
  function reset(next: Mode, keepSide = false): void {
    const gateIndex = mode === 'gate' ? Math.max(0, selected) : 0;
    mode = next;
    selected = mode === 'gate' ? Math.min(gateIndex, yard.gates.length - 1) : -1;
    corner = -1;
    editingOutline = false;
    if (!keepSide || edge >= yard.boundary.length) {
      edge = 0;
      allSides = yard.fences.every(
        (style, i) =>
          style === yard.fences[0] &&
          fenceHeight(yard, i) === fenceHeight(yard, 0) &&
          stonePosts(yard, i) === stonePosts(yard, 0),
      );
    }
    adding = false;
    controls.scrollTop = 0;
    drawing = null;
    warning.textContent = '';
    render();
  }
  function finish(before: Yard, redrawPanel = true, refusal?: string): boolean {
    preview.update();
    const issue = problem(yard);
    if (issue) return refuse(before, refusal ?? issue);
    if (!keepsHouse(before, yard)) return refuse(before, tooSmall);
    warning.textContent = '';
    if (JSON.stringify(before) !== JSON.stringify(yard)) {
      history.push(before);
      if (history.length > 60) history.shift();
      future.length = 0;
      autosave();
    }
    if (redrawPanel) render();
    else {
      syncActions();
      draw();
    }
    return true;
  }
  /** The plot stays as it was, and the words say why. */
  function refuse(before: Yard, why: string): false {
    yard = before;
    warning.textContent = why;
    render();
    return false;
  }
  function change(edit: () => void): boolean {
    const before = structuredClone(yard);
    edit();
    return finish(before);
  }
  function label(text: string, field: HTMLElement): void {
    const row = el('<label></label>');
    row.append(text, field);
    controls.append(row);
  }
  function select(
    title: string,
    choices: Record<string, string>,
    current: string,
    update: (v: string) => void,
  ): void {
    const node = document.createElement('select');
    for (const [key, name] of Object.entries(choices)) node.add(new Option(name, key));
    if (!Object.hasOwn(choices, current)) node.add(new Option(current, current));
    node.value = current;
    node.onchange = () => update(node.value);
    const field = el(`<span class="yard-select">${icon('down', 18)}</span>`);
    field.prepend(node);
    label(title, field);
  }
  function section(title: string): void {
    controls.append(el(`<strong class="yard-section">${esc(title)}</strong>`));
  }
  function action(title: string, symbol: string, click: () => void, primary = false): HTMLButtonElement {
    const node = button(title, click, primary);
    node.insertAdjacentHTML('afterbegin', icon(symbol, 16));
    if (symbol === 'trash') node.className = 'danger';
    controls.append(node);
    return node;
  }
  /**
   * A row with a number to type. show(): the value as the field has it, and what its text means (core/units.ts); what it cannot
   * mean puts the field back, and hint() says what can be typed.
   */
  function measure(
    title: string,
    value: number | null,
    update: (next: number) => void,
    {unit, show, hint}: MeasureField,
  ): HTMLLabelElement {
    const row = el<HTMLLabelElement>(
      `<label class="yard-measure"><span>${esc(title)}</span><span class="yard-value"><input type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(title)}"><span>${esc(unit)}</span></span></label>`,
    );
    const input = find<HTMLInputElement>(row, 'input');
    if (hint && units() === 'ft') {
      // feet and inches are typed with letters or marks, and take more room
      input.inputMode = 'text';
      find(row, '.yard-value').classList.add('feet');
    }
    let shown = show(value);
    if (value === null) input.placeholder = '—';
    input.value = shown.text;
    selectOnFocus(input);
    input.onkeydown = event => {
      if (event.key === 'Enter') input.blur();
    };
    input.onchange = () => {
      if (input.value.trim() === shown.text) return;
      const next = shown.read(input.value);
      if (next === null) {
        input.value = shown.text;
        if (hint) say(input, hint());
        return;
      }
      shown = show(next);
      input.value = shown.text;
      update(next);
    };
    return row;
  }
  /** A length of the plot, metres: shown and typed in the editor's units. */
  const lengthField = (zero = false): MeasureField => ({
    unit: lengthUnit('m'),
    show: metres => shownLength(metres, {metric: 'm', zero}),
    hint: lengthHint,
  });
  /** A plain number: percents, degrees. `factor` is what the value is multiplied by to be shown. */
  function plainField(unit: string, factor: number): MeasureField {
    const show = (value: number | null): ShownValue => ({
      text: value === null ? '' : num(value * factor, undefined, {grouping: false}),
      read(typed) {
        const text = typed.trim().replace(',', '.');
        return /^-?(?:\d+\.?\d*|\.\d+)$/.test(text) ? round(Number(text)) / factor : null;
      },
    });
    return {unit, show};
  }
  const limitsText = (title: string, limits: Limits): string =>
    t('{0}: from {1} to {2}.', title, ...lengthLimits(limits, 'm'));
  /** A number of the panel: a length, or with `unit` a plain one; after(): what else of the panel depends on it. */
  function number(
    title: string,
    value: number | null,
    update: (next: number) => void,
    {unit, factor = 1, zero, limits, after}: NumberOptions,
  ): void {
    const change = (next: number): void => {
      const before = structuredClone(yard);
      if (limits && !(next >= limits[0] && next <= limits[1])) {
        const [least, most] = limits;
        const words = unit
          ? t('{0}: from {1} to {2}.', title, num(least * factor), num(most * factor))
          : limitsText(title, limits);
        refuse(before, words);
        return;
      }
      update(next);
      const done = finish(before, false);
      if (done) after?.();
    };
    controls.append(measure(title, value, change, unit ? plainField(unit, factor) : lengthField(zero)));
  }
  function check(title: string, checked: boolean, update: (v: boolean) => void): HTMLInputElement {
    const input = el<HTMLInputElement>('<input type="checkbox" role="switch">');
    input.checked = checked;
    input.onchange = () => change(() => update(input.checked));
    label(title, input);
    return input;
  }
  function link(item: {entity?: string}, valid: (id: string) => boolean): void {
    const choices: Record<string, string> = {'': t('None')};
    for (const entity of ed.ha.entities())
      if (valid(entity.entity)) choices[entity.entity] = entity.name + ' · ' + entity.entity;
    linkTo(item, choices);
  }
  /** What the user's own thing shows (live-places.ts): only what it has a place for. */
  function linkSignal(plant: YardPlant): void {
    const {entity} = plant;
    const known = signalNames(ed.ha, plant.parts);
    const choices = {'': t('None'), ...(entity ? {[entity]: entity} : {}), ...known};
    linkTo(plant, choices, t('Sensor or switch (optional)'));
  }
  function linkTo(
    item: {entity?: string},
    choices: Record<string, string>,
    label: string = 'Home Assistant',
  ): void {
    select(label, choices, item.entity ?? '', id =>
      change(() => {
        if (id) item.entity = id;
        else delete item.entity;
      }),
    );
  }
  function hint(text: string, aboutPlan = true): void {
    const node = el('<small></small>');
    node.textContent = text;
    if (aboutPlan) {
      node.className = 'yard-plan-hint';
      controls.append(
        el(
          `<small class="yard-model-hint">${esc(t('Drag to rotate the house, hold it to move it. Scroll or pinch to zoom.'))}</small>`,
        ),
      );
    }
    controls.append(node);
  }
  function drawControls(points: Point[], complete: () => void): void {
    const done = button(t('Done'), complete, true);
    done.disabled = points.length < 3;
    controls.append(
      done,
      button(t('Back'), () => {
        points.pop();
        render();
      }),
      button(t('Cancel'), () => reset(mode)),
    );
  }
  function plotPanel(): void {
    if (drawing) {
      const next = drawing;
      hint(t('Tap the corners of the plot, then press Done.'));
      drawControls(next, () => {
        if (
          change(() => {
            const style = yard.fences[edge];
            setFenceHeight(yard, null, fenceHeight(yard, edge));
            setStonePosts(yard, null, stonePosts(yard, edge));
            yard.boundary = next;
            yard.fences = next.map(() => style);
            edge = 0;
            corner = -1;
          })
        )
          reset(mode);
      });
      return;
    }
    if (editingOutline) {
      section(t('Edit outline'));
      hint(t('Drag a corner or select a side to add one.'));
      if (corner >= 0 && yard.boundary.length > 3) {
        action(t('Remove corner'), 'minus', () =>
          change(() => {
            joinSides(yard, corner);
            corner = -1;
            edge = 0;
          }),
        );
      } else {
        action(t('Add corner'), 'plus', () => {
          if (change(() => splitSide(yard, edge, sideLength(yard, edge) / 2))) {
            corner = edge + 1;
            edge = corner;
            render();
          }
        });
      }
      if (!yard.gates.length)
        action(t('Redraw'), 'pencil', () => {
          preview.showPlan();
          drawing = [];
          render();
        });
      action(t('Done'), 'check', () => reset('plot'), true);
      return;
    }
    if (house) hint(t('Drag the house, a side or a corner.'));
    section(t('Plot size'));
    const pair = el('<div class="yard-size"></div>');
    function resize(axis: 'width' | 'length', value: number): void {
      const box = bounds(yard.boundary);
      const width = axis === 'width' ? value : box.right - box.left;
      const length = axis === 'length' ? value : box.top - box.bottom;
      const next = resizeYard(yard, sizedBox(box, width, length), house);
      if (!next) {
        warning.textContent = tooSmall;
        render();
        return;
      }
      const before = yard;
      const other = axis === 'width' ? length : width;
      const title = axis === 'width' ? t('Width') : t('Length');
      const most = Math.max(0, MOST_FENCE_METRES / 2 - other);
      const own = house ? (axis === 'width' ? house.right - house.left : house.top - house.bottom) : 1;
      yard = next;
      finish(
        before,
        false,
        value > most ? limitsText(title, [units() === 'ft' ? own : Math.ceil(own), most]) : undefined,
      );
    }
    const box = bounds(yard.boundary);
    pair.append(
      measure(t('Width'), box.right - box.left, n => resize('width', n), lengthField()),
      measure(t('Length'), box.top - box.bottom, n => resize('length', n), lengthField()),
    );
    controls.append(pair);
    action(t('Edit outline'), 'pencil', () => {
      preview.showPlan();
      editingOutline = true;
      render();
    });
    if (yard.boundary.length === 4 && !rectangular(yard.boundary)) {
      action(t('Make rectangular'), 'square', () => change(() => (yard = straightenYard(yard))));
    }
    section(t('Main surface'));
    controls.append(
      yardChoices(ed, 'surface', yard.surface, key => change(() => (yard.surface = key)), {drag: tileDrag}),
    );
    if (plan.yard) {
      const remove = action(t('Delete plot'), 'trash', () => {
        controls.replaceChildren();
        hint(t('Delete the plot and everything placed on it?'), false);
        action(t('Delete plot'), 'trash', () => save());
        controls.append(button(t('Cancel'), render));
      });
      remove.classList.add('yard-remove');
    }
  }
  function fencesPanel(): void {
    section(t('Fence'));
    const sides: Record<string, string> = {all: t('All sides')};
    yard.boundary.forEach(
      (_, i) => (sides['side' + i] = t('Side {0}', i + 1) + ' · ' + fmtLen(sideLength(yard, i), 'm')),
    );
    select(t('Apply to'), sides, allSides ? 'all' : 'side' + edge, key => {
      allSides = key === 'all';
      if (!allSides) edge = Number(key.slice(4));
      render();
    });
    const mixed = allSides && yard.fences.some(style => style !== yard.fences[edge]);
    controls.append(
      yardChoices(
        ed,
        'fence',
        mixed ? '' : yard.fences[edge],
        key =>
          change(() => {
            if (allSides) yard.fences.fill(key);
            else yard.fences[edge] = key;
          }),
        {drag: tileDrag},
      ),
    );
    if (yard.fences.some(style => style !== 'none')) {
      const side = allSides ? null : edge;
      section(side === null ? t('All sides') : t('Side {0}', side + 1));
      const height = fenceHeight(yard, edge);
      const mixedHeight = allSides && yard.sideHeights?.some(value => value !== height);
      number(t('Height'), mixedHeight ? null : height, n => setFenceHeight(yard, side, n), {
        limits: FENCE_HEIGHT_METRES,
      });
      const stone = stonePosts(yard, edge);
      const mixedPosts = allSides && !!yard.sideStonePosts?.some(value => value !== stone);
      const posts = check(t('Stone posts'), !mixedPosts && stone, b => setStonePosts(yard, side, b));
      if (mixedPosts) {
        posts.removeAttribute('role');
        posts.indeterminate = true;
      }
    }
    hint(t('Drag a fence onto a side, or tap a side to change just it.'));
  }
  function selectGate(index: number): void {
    selected = index;
    adding = false;
    controls.scrollTop = 0;
    warning.textContent = '';
    render();
  }
  function showNewGate(): void {
    selectGate(yard.gates.length - 1);
    preview.playGate(selected);
  }
  function gatePanel(): void {
    const gate = adding ? undefined : yard.gates[selected];
    if (gate) {
      const options = yard.gates.map((item, i) => [
        String(i),
        i + 1 + ' · ' + t(gates[item.kind] ?? 'Gates'),
      ]);
      select(t('Gates'), Object.fromEntries(options), String(selected), id => selectGate(Number(id)));
      action(t('Add gate'), 'plus', () => {
        adding = true;
        controls.scrollTop = 0;
        warning.textContent = '';
        render();
      });
    } else {
      section(t('Add gate'));
      hint(t('Choose a type to place a gate on a free stretch of fence.'), false);
    }
    controls.append(
      yardChoices(
        ed,
        'gate',
        gate?.kind ?? '',
        key => {
          if (gate) {
            if (change(() => (gate.kind = key))) preview.playGate(selected);
            return;
          }
          const next = newGate(yard, key);
          if (!next) {
            warning.textContent = t('There is no space for another gate.');
            return;
          }
          if (change(() => yard.gates.push(next))) showNewGate();
        },
        {drag: tileDrag},
      ),
    );
    if (!gate) {
      if (adding) action(t('Back'), 'undo', () => selectGate(selected));
      return;
    }
    hint(t('Drag the gate to any side or tap the fence to move it.'));
    // which way it has room to go depends on where it stands and how wide it is
    const showTravel = (): void => {
      const {direction, canTurn} = gateTravel(yard, gate);
      turned.checked = direction < 0;
      turned.disabled = !canTurn;
      turned.closest('label')!.title = canTurn ? '' : t('The gate has room on one side only.');
    };
    number(t('Width'), gate.width, v => (gate.width = v), {limits: GATE_WIDTH_METRES, after: showTravel});
    number(t('Position'), gate.at, v => (gate.at = v), {zero: true, after: showTravel});
    const turned = check(t('Reverse direction'), false, v => (gate.reverse = v));
    showTravel();
    if (!gate.entity)
      number(t('Open'), gate.open ?? 0, v => (gate.open = v), {unit: '%', limits: GATE_OPEN_PERCENT});
    link(gate, gateSignal);
    action(t('Delete'), 'trash', () =>
      change(() => {
        yard.gates.splice(selected, 1);
        selected = Math.min(selected, yard.gates.length - 1);
      }),
    );
  }
  function bedsPanel(): void {
    const bed = yard.beds[selected];
    if (bed) section(t('Ground cover') + ' · ' + fmtPlotArea(area(bed.polygon)));
    if (drawing) hint(t('Draw a patch by tapping its corners, then press Done.'));
    if (drawing) {
      const polygon = drawing;
      drawControls(polygon, () => {
        if (change(() => yard.beds.push({surface: material, polygon}))) {
          drawing = null;
          selected = yard.beds.length - 1;
          render();
        }
      });
    } else {
      hint(t('Drag a surface onto the plot, or draw a patch.'));
      action(
        t('Draw patch'),
        'pencil',
        () => {
          preview.showPlan();
          drawing = [];
          selected = -1;
          render();
        },
        true,
      );
      if (bed)
        action(t('Delete'), 'trash', () =>
          change(() => {
            yard.beds.splice(selected, 1);
            selected = -1;
          }),
        );
    }
    const choose = (key: string): void => {
      material = key;
      if (bed) change(() => (bed.surface = key));
      else render();
    };
    // while a patch is drawn a press on the plan is its next corner, so nothing is dragged there
    const dragging = drawing ? {} : {drag: tileDrag};
    controls.append(yardChoices(ed, 'surface', bed?.surface ?? material, choose, dragging));
  }
  function plantsPanel(): void {
    const plant = yard.plants[selected];
    const model = plantModel(plant ?? thingOf(species));
    if (!model && !plant) adding = false; // the user's own model that was in hand is deleted
    if (plant) {
      action(t('Back'), 'undo', () => {
        selected = -1;
        render();
      });
      section(model?.name ?? plant.model);
      // sized or turned by the fence, it moves away from it as far as it needs
      const fitted = (edit: () => void): void => {
        const stoodInside = thingFits(plant, yard.boundary);
        edit();
        if (stoodInside) plant.point = nearestPlace(plant, yard.boundary);
      };
      number(t('Scale'), plant.scale, v => fitted(() => (plant.scale = v)), {
        unit: '%',
        factor: 100,
        limits: THING_SCALE,
      });
      number(t('Rotation'), plant.rotation, v => fitted(() => (plant.rotation = v)), {
        unit: '°',
        limits: THING_TURN_DEGREES,
      });
      if (model && group !== 'planting')
        action(t('Rotate') + ' 90°', 'rotate', () =>
          change(() => fitted(() => (plant.rotation = (plant.rotation + 90) % 360))),
        );
      if (plant.model === 'car') {
        const car = yardModels.get('car')!;
        const variants = car.vars!;
        select(
          t('Type|furniture variant'),
          Object.fromEntries(variants.map(([id, title]) => [id, title])),
          variants.find(([id]) => id === plant.v)?.[0] ?? variants[0][0],
          v => change(() => fitted(() => (plant.v = v))),
        );
        select(
          t('Color'),
          Object.fromEntries(car.colors!.map(key => [key, CAR_COLORS[key][0]])),
          model?.color ?? car.color!,
          color => change(() => (plant.color = color)),
        );
        section(t('Electric car'));
        label(t('Item name'), vehicleName(plant, change));
        vehicleSelectors(plant, ed.ha, select, change);
      }
      if (plant.model === 'fountain') link(plant, id => id.startsWith('switch.'));
      if (plant.model === OWN_MODEL && isLive(plant.parts)) linkSignal(plant);
      action(
        t('Add'),
        'plus',
        () => {
          selected = -1;
          adding = true;
          preview.showPlan();
          render();
        },
        true,
      );
      action(t('Delete'), 'trash', () =>
        change(() => {
          yard.plants.splice(selected, 1);
          selected = -1;
        }),
      );
      return;
    }
    const groups: Record<GardenGroup, string> = {
      leisure: t('Leisure'),
      planting: t('Planting'),
      kitchen: t('Kitchen'),
      structures: t('Structures'),
    };
    const picker = el('<div class="yard-groups"></div>');
    for (const key of Object.keys(groups) as GardenGroup[]) {
      const tab = button(
        groups[key],
        () => {
          group = key;
          adding = false;
          controls.scrollTop = 0;
          render();
        },
        group === key,
      );
      tab.dataset.group = key;
      tab.setAttribute('aria-pressed', String(group === key));
      picker.append(tab);
    }
    controls.append(picker);
    if (adding) {
      action(
        t('Done') + ' · ' + (model?.name ?? species),
        'check',
        () => {
          adding = false;
          render();
        },
        true,
      );
    }
    hint(
      group === 'planting'
        ? t('Drag a plant onto the plot. Or choose one and tap to place copies.')
        : t('Drag a model onto the plot. Or choose one, then tap its place.'),
      false,
    );
    const takeInHand = (key: string): void => {
      species = key;
      adding = true;
      preview.showPlan();
      controls.scrollTop = 0;
      render();
    };
    // a model of the user's own asked for here is of this group, and "Place it" takes it in hand as a click on its tile does
    const own: ModelPlace = {
      place: 'garden',
      group,
      use(model) {
        selected = -1;
        takeInHand(customKey(model));
      },
    };
    controls.append(yardChoices(ed, group, adding ? species : '', takeInHand, {drag: tileDrag, own}));
  }
  let unit = 1;
  const points = (polygon: Point[]): string => polygon.map(([x, y]) => x + ',' + -y).join(' ');
  /** The corner of the plan's picture and its size, metres, as it was before a drag. */
  let frame = {x: 0, y: 0, w: 1, h: 1};
  const showFrame = (x: number, y: number): void =>
    board.setAttribute('viewBox', [x, y, frame.w, frame.h].join(' '));
  /** Whether this very thing is being dragged. */
  const inHand = (kind: Pick, index: number): boolean =>
    !!drag?.moving && drag.handle.kind === kind && drag.handle.index === index;
  function draw(): void {
    const ring = yard.boundary;
    board.dataset.mode = mode;
    board.classList.toggle('dragging', !!drag?.moving);
    board.classList.toggle('placing', !!drawing || (mode === 'plant' && adding));
    if (!drag) {
      const {left: x, bottom: y, right: u, top: v} = bounds([...ring, ...corners]);
      const whole = [(u - x + 2) * 1.28, (v - y + 2) * 1.28];
      const [w, h] = whole.map(metres => metres / zoom);
      // the picture moves within the whole plan: at its whole size and smaller it is in the middle
      const [mostX, mostY] = whole.map(metres => Math.max(0, (metres - metres / zoom) / 2));
      shift = [clamp(shift[0], -mostX, mostX), clamp(shift[1], -mostY, mostY)];
      frame = {x: (x + u - w) / 2 + shift[0], y: (-v - y - h) / 2 + shift[1], w, h};
      showFrame(frame.x, frame.y);
      unit = Math.max(w / Math.max(1, board.clientWidth), h / Math.max(1, board.clientHeight));
    } else if (inHand('house', 0)) {
      // in the plan's metres it is the plot that moves: the picture goes with it, so the plot stands still and the house moves
      showFrame(frame.x - drag.way[0], frame.y + drag.way[1]);
    }
    const active = '#f5ba51';
    const dot = (p: Point, kind: Pick, i: number, current: boolean): string =>
      `<circle data-${kind}="${i}" cx="${p[0]}" cy="${-p[1]}" r="${unit * 8}" stroke="#29344a" stroke-width="${unit * 2}" fill="${current ? active : '#fafafa'}"/>`;
    const square = units() === 'ft' ? 5 * FOOT : 1;
    let svg = `<defs><pattern id="yard-grid" patternUnits="userSpaceOnUse" width="${square}" height="${square}"><path d="M0 ${square}V0H${square}" stroke="#fff" opacity=".23" stroke-width="${unit * 1.4}" fill="none"/></pattern></defs><polygon points="${points(ring)}" fill="${paint(yard.surface)}"/>`;
    yard.beds.forEach((bed, i) => {
      const chosen = (mode === 'bed' && i === selected) || inHand('bed', i);
      svg += `<polygon data-bed="${i}" points="${points(bed.polygon)}" fill="${paint(bed.surface)}" stroke="${chosen ? active : '#fff7'}" stroke-width="${unit * 2}"/>`;
    });
    svg += `<polygon points="${points(ring)}" fill="url(#yard-grid)" pointer-events="none"/>`;
    const houseHeld = inHand('house', 0);
    const rooms2d = houseRooms.map(room => `<polygon points="${points(room)}"/>`).join('');
    svg += `<g data-house="0" fill="#dae1e7" stroke="${houseHeld ? active : '#39465a'}" stroke-width=".13">${rooms2d}</g>`;
    // Keep a car selectable under a shelter, including one placed after the car.
    const plants = yard.plants.map((plant, i) => ({plant, i}));
    plants.sort((a, b) => Number(a.plant.model === 'car') - Number(b.plant.model === 'car'));
    plants.forEach(({plant, i}) => {
      const chosen = (mode === 'plant' && i === selected) || inHand('plant', i);
      const stroke = chosen ? active : '#ffffff85';
      svg += gardenDrawing(plant, i, unit, stroke);
    });
    const metresText = `text-anchor="middle" font-size="${unit * 13}" stroke="#263142" stroke-width="${unit * 3}" paint-order="stroke" fill="white"`;
    const simpleBox = mode === 'plot' && !editingOutline && rectangular(ring) ? bounds(ring) : null;
    ring.forEach((p, i) => {
      const length = sideLength(yard, i);
      const q = ring[(i + 1) % ring.length];
      if (!length) return;
      const mid = alongSide(yard, i, length / 2);
      const a = Math.atan2(p[1] - q[1], q[0] - p[0]);
      const flip = Math.cos(a) < -0.00001;
      const angle = ((flip ? a + Math.PI : a) * 180) / Math.PI;
      const outside = (flip ? -1 : 1) * Math.sign(area(ring));
      const chosenFence = landing < 0 ? allSides || i === edge : i === landing;
      const highlight = mode === 'fence' ? chosenFence : editingOutline && i === edge;
      const receivingGate = drag?.handle.kind === 'gate' && yard.gates[drag.handle.index].edge === i;
      const stroke = highlight || receivingGate || inHand('side', i) ? active : '#303a4b';
      const path = `M${p[0]},${-p[1]}L${q[0]},${-q[1]}`;
      const upright = Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0]) ? 'class="upright"' : '';
      svg += `<path d="${path}" stroke="${stroke}" stroke-width="${unit * 5}" ${yard.fences[i] === 'none' ? 'stroke-dasharray="' + unit * 6 + '"' : ''}/><path data-edge="${i}" ${upright} d="${path}" stroke="transparent" stroke-width="${unit * 22}"/>`;
      const duplicate = simpleBox && (mid[1] === simpleBox.bottom || mid[0] === simpleBox.right);
      if (mode !== 'gate' && length > 50 * unit && !duplicate)
        svg += `<text data-edge="${i}" ${upright} transform="translate(${mid[0]} ${-mid[1]}) rotate(${angle})" y="${unit * (outside > 0 ? 21 : -11)}" ${metresText}>${esc(fmtLen(length, 'm'))}</text>`;
    });
    if (houseHeld && house) {
      for (const {from, to, metres} of gapsAround(house, ring)) {
        const x = (from[0] + to[0]) / 2;
        const y = (from[1] + to[1]) / 2;
        svg += `<path d="M${from[0]},${-from[1]}L${to[0]},${-to[1]}" stroke="${active}" stroke-width="${unit * 2}" stroke-dasharray="${unit * 5}" pointer-events="none"/>`;
        svg += `<text x="${x}" y="${-y + unit * 4}" ${metresText}>${esc(fmtLen(metres, 'm'))}</text>`;
      }
    }
    yard.gates.forEach((gate, i) => {
      if (!sideLength(yard, gate.edge)) return;
      const ends = [-1, 1].map(sign => alongSide(yard, gate.edge, gate.at + (sign * gate.width) / 2));
      if (mode === 'gate') {
        const colour = !adding && selected === i ? active : '#8de5ff';
        const shown = {...gate, reverse: gateTravel(yard, gate).direction < 0};
        svg += gateDrawing(shown, i, ends[0], ends[1], unit, Math.sign(area(ring)), colour);
      } else
        svg += `<polyline data-gate="${i}" points="${points(ends)}" stroke="${inHand('gate', i) ? active : '#8de5ff'}" stroke-width="${unit * 12}"/>`;
    });
    if (mode === 'plot' && !drawing) ring.forEach((p, i) => (svg += dot(p, 'corner', i, i === corner)));
    if (mode === 'bed' || drawing) {
      const polygon = drawing ?? yard.beds[selected]?.polygon;
      if (drawing)
        svg += `<polyline points="${points(drawing)}" stroke="${active}" stroke-width="${unit * 2}" fill="${paint(material)}" fill-opacity=".7"/>`;
      polygon?.forEach((p, i) => (svg += dot(p, 'vertex', i, true)));
    }
    board.innerHTML = svg;
    heading.textContent = fmtPlotArea(area(ring));
    if (drag && ['corner', 'side'].includes(drag.handle.kind) && !editingOutline) {
      const box = bounds(ring);
      const inputs = controls.querySelectorAll<HTMLInputElement>('.yard-size input');
      if (inputs.length === 2) {
        inputs[0].value = shownLength(box.right - box.left, {metric: 'm'}).text;
        inputs[1].value = shownLength(box.top - box.bottom, {metric: 'm'}).text;
      }
    }
  }
  function syncActions(): void {
    undo.disabled = !!drawing || !history.length;
    redo.disabled = !!drawing || !future.length;
    apply.disabled = !!drawing;
  }
  function render(): void {
    syncActions();
    tabs.replaceChildren();
    const symbols = {plot: 'ruler', fence: 'grid', gate: 'doorOpen', bed: 'layers', plant: 'trees'};
    for (const key of Object.keys(tools) as Mode[]) {
      const tab = button(
        tools[key],
        () => {
          preview.showPlan();
          reset(key);
        },
        key === mode,
      );

      tab.insertAdjacentHTML('afterbegin', icon(symbols[key]));
      tab.setAttribute('aria-pressed', String(key === mode));
      tab.disabled = !!drawing;
      tab.dataset.tool = key;
      tabs.append(tab);
    }
    controls.replaceChildren();
    if (mode === 'plot') plotPanel();
    if (mode === 'fence') fencesPanel();
    if (mode === 'gate') gatePanel();
    if (mode === 'bed') bedsPanel();
    if (mode === 'plant') plantsPanel();
    draw();
  }
  function onPlan({clientX, clientY}: ScreenPoint): Point {
    const point = new DOMPoint(clientX, clientY).matrixTransform(board.getScreenCTM()!.inverse());
    return [point.x, -point.y];
  }
  const cursor = (event: ScreenPoint): Point => onPlotGrid(onPlan(event));
  const in3d = ({clientX, clientY}: ScreenPoint): Point => ed.view.pointAt(clientX, clientY, yardLevel(plan));
  const groundIn3d = (pointer: ScreenPoint): Point => onPlotGrid(in3d(pointer));
  /** The place on the ground under the pointer, on the plan or in the 3D; null: over neither. */
  function groundUnder(pointer: ListPointer): Point | null {
    const under = document.elementFromPoint(pointer.clientX, pointer.clientY);
    if (under && board.contains(under)) return cursor(pointer);
    return under === ed.view.renderer.domElement ? groundIn3d(pointer) : null;
  }
  function at(p: Point, i: number): number {
    return round(
      segDist(p, yard.boundary[i], yard.boundary[(i + 1) % yard.boundary.length])[1] * sideLength(yard, i),
    );
  }
  /** What a tile puts on the plot: a catalog model, or a copy of the user's own one. */
  function thingOf(key: string): PlantKind {
    if (key === OWN_MODEL && ownChosen) return structuredClone(ownChosen);
    if (!key.startsWith(CUSTOM_KEY)) return {model: key};
    const custom = ed.customModels?.find(key.slice(CUSTOM_KEY.length));
    if (!custom?.parts) return {model: key};
    const entity = modelSignal(ed, custom.id);
    return {
      model: OWN_MODEL,
      parts: structuredClone(custom.parts),
      name: custom.name,
      ...(entity ? {entity} : {}),
    };
  }
  /** The thing stands whole inside the fence: put too near to it, as near as it can be. */
  const placed = (plant: YardPlant): YardPlant => ({...plant, point: nearestPlace(plant, yard.boundary)});
  function newPlant(key: string, point: Point): YardPlant {
    const id = crypto.getRandomValues(new Uint32Array(3)).join('-');
    const varied = plantIds.has(key);
    return {
      ...thingOf(key),
      id,
      point,
      rotation: varied ? Math.floor(Math.random() * 360) : 0,
      scale: varied ? round(0.93 + Math.random() * 0.14) : 1,
    };
  }
  /** A tap with a model chosen puts it there. */
  function plantAt(p: Point): void {
    selected = -1;
    if (!insideLot(p, yard.boundary)) {
      warning.textContent = t('Place the item inside the plot boundary.');
      return;
    }
    const plant = newPlant(species, p);
    if (change(() => yard.plants.push(placed(plant)))) showNewPlant();
  }
  /** Plants are put one after another; anything else is selected, to be turned and sized. */
  function showNewPlant(): void {
    if (group === 'planting') return;
    choosePlant(yard.plants.length - 1);
    adding = false;
  }
  function choosePlant(index: number): void {
    selected = index;
    controls.scrollTop = 0;
    const {model, parts, name, entity} = yard.plants[index];
    species = model;
    if (model === OWN_MODEL) ownChosen = {model, parts, name, ...(entity ? {entity} : {})};
    const groups = Object.keys(gardenGroups) as GardenGroup[];
    group = groups.find(key => gardenGroups[key].includes(species)) ?? group;
  }
  /** The thing of the plan under the pointer; undefined: bare ground, or the grid past the plot. */
  function handleOf(data: DOMStringMap): Handle | undefined {
    const {corner, vertex, plant, gate, house, bed, edge} = data;
    if (corner !== undefined) return {kind: 'corner', index: Number(corner)};
    if (vertex !== undefined) return {kind: 'vertex', index: Number(vertex)};
    if (plant !== undefined) return {kind: 'plant', index: Number(plant)};
    if (gate !== undefined) return {kind: 'gate', index: Number(gate)};
    if (house !== undefined) return {kind: 'house', index: 0};
    if (bed !== undefined) return {kind: 'bed', index: Number(bed)};
    // on the other tabs a tap on the fence chooses it, or puts the gate there
    return edge !== undefined && mode === 'plot' ? {kind: 'side', index: Number(edge)} : undefined;
  }
  /** A thing of this tab is chosen as it is pressed. */
  function chooseHandle({kind, index}: Handle): void {
    if (kind === 'corner') corner = edge = index;
    if (kind === 'side') {
      corner = -1;
      edge = index;
    }
    if (kind === 'house') corner = -1;
    if (kind === 'gate') selectGate(index);
    if (kind === 'plant') choosePlant(index);
    if (kind === 'bed') {
      controls.scrollTop = 0;
      selected = index;
    }
  }
  /** What of the plan is under the pointer, the topmost first. */
  function thingsUnder({clientX, clientY}: ScreenPoint): DOMStringMap[] {
    const drawn = '[data-edge],[data-corner],[data-plant],[data-gate],[data-bed],[data-vertex],[data-house]';
    return document
      .elementsFromPoint(clientX, clientY)
      .map(element => (board.contains(element) ? element.closest<SVGElement>(drawn) : null))
      .filter(thing => thing !== null)
      .map(thing => thing.dataset);
  }
  /** A click on the ground, on the fence or on a thing of another tab: it is for what this tab has there, under that thing. */
  function clickPlan(things: DOMStringMap[], p: Point): void {
    const own = things.map(handleOf).find(handle => handle && TAB_OF[handle.kind] === mode);
    if (own) {
      chooseHandle(own);
      render();
      return;
    }
    const side = Number(things.find(({edge}) => edge !== undefined)?.edge ?? -1);
    if (mode === 'fence') {
      allSides = side < 0;
      if (!allSides) edge = side;
    }
    if (mode === 'plot') corner = -1;
    const gate = yard.gates[selected];
    if (mode === 'gate' && side >= 0 && gate && !adding) {
      change(() => {
        gate.edge = side;
        gate.at = at(p, side);
      });
      return;
    }
    if (mode === 'plant' || mode === 'bed') selected = -1;
    render();
  }
  /** A finger came down on the plan; true: it is one of the pinch's, and what the first one began is dropped. */
  function fingerDown({pointerId, clientX, clientY, isPrimary}: PointerEvent): boolean {
    if (pinch.down(pointerId, clientX, clientY, isPrimary)) {
      tap = null;
      undoDrag();
    }
    if (!pinch.owns(pointerId)) return false;
    pinch.fingers().forEach(finger => board.setPointerCapture(finger));
    return true;
  }
  /** Two fingers: what was between them stays between them. */
  function zoomByFingers({x, y, k, dx, dy}: PinchStep): void {
    const [heldX, heldY] = onPlan({clientX: x - dx, clientY: y - dy});
    scale(zoom * k, FINGERS_ZOOM);
    const [nowX, nowY] = onPlan({clientX: x, clientY: y});
    shift = [shift[0] + heldX - nowX, shift[1] + nowY - heldY];
    draw();
  }
  /** What a click on the plan does: a mouse's at once, a finger's when it is lifted. */
  function press(event: PointerEvent, act: () => void): void {
    if (event.pointerType !== 'touch') {
      act();
      return;
    }
    tap = {pointer: event.pointerId, act};
    board.setPointerCapture(event.pointerId);
  }
  board.onpointerdown = event => {
    if (event.pointerType === 'touch' && fingerDown(event)) return;
    if (drag || event.button !== 0) return;
    const p = cursor(event);
    if (drawing) {
      press(event, () => {
        drawing?.push(p);
        render();
      });
      return;
    }
    if (mode === 'plant' && adding) {
      press(event, () => {
        plantAt(p);
        render();
      });
      return;
    }
    const things = thingsUnder(event);
    const handle = things.length ? handleOf(things[0]) : undefined;
    if (!handle) {
      press(event, () => clickPlan(things, p));
      return;
    }
    const isOfThisTab = TAB_OF[handle.kind] === mode;
    if (isOfThisTab) chooseHandle(handle);
    board.setPointerCapture(event.pointerId);
    drag = newDrag(handle, event, onPlan);
    drag.pointer = event.pointerId;
    if (!isOfThisTab) drag.click = () => clickPlan(things, p);
    render();
  };
  board.onpointermove = event => {
    const step = pinch.move(event.pointerId, event.clientX, event.clientY);
    if (step) zoomByFingers(step);
    if (!drag || event.pointerId !== drag.pointer) return;
    const {press} = drag;
    const gone = Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY);
    if (!drag.moving && gone < PLAN_DRAG_SLOP) return;
    drag.moving = true;
    dragTo(event, cursor(event));
  };
  function newDrag(handle: Handle, press: ScreenPoint, ground: Drag['ground']): Drag {
    const before = structuredClone(yard);
    // the event is read again as the pointer goes, and its own coordinates are gone by then
    const {clientX, clientY} = press;
    warning.textContent = '';
    return {
      handle,
      before,
      press: {clientX, clientY},
      ground,
      movement: movementOf(handle, before),
      way: [0, 0],
      moving: false,
    };
  }
  const valid = (next: Yard | null): Yard | null => (next && validYard(next) ? next : null);
  /** The plot with its outline taken to a new size; the ground and the garden go along, the house stays. */
  const resized = (before: Yard, box: PlotBox): Yard | null => valid(resizeYard(before, box, house));
  /** The house stays on its plot; one that is partly off it already keeps nothing back, or it could never be put right. */
  const keepsHouse = (before: Yard, next: Yard): boolean =>
    houseFits(houseRooms, next) || !houseFits(houseRooms, before);
  const aroundHouse = (before: Yard, next: Yard | null): Yard | null =>
    next && keepsHouse(before, next) ? next : null;
  function movementOf({kind, index}: Handle, before: Yard): Movement {
    const ring = before.boundary;
    const box = bounds(ring);
    const keepsRectangle = !editingOutline && rectangular(ring);
    if (kind === 'house' && house) {
      return {
        start: [house.left - box.left, house.bottom - box.bottom],
        to: ([dx, dy]) => aroundHouse(before, movedYard(before, [-dx, -dy])),
      };
    }
    if (kind === 'side') {
      const ends: [Point, Point] = [ring[index], ring[(index + 1) % ring.length]];
      return {
        start: ends[0],
        to: way =>
          keepsRectangle
            ? resized(before, draggedSideBox(box, ends, way))
            : aroundHouse(before, valid(movedSide(before, index, way))),
      };
    }
    if (kind === 'corner') {
      const start = ring[index];
      return {
        start,
        to(way) {
          const [corner] = movedOutline([start], way);
          if (keepsRectangle) return resized(before, draggedBox(box, start, corner));
          return aroundHouse(before, valid({...before, boundary: exchanged(ring, index, corner)}));
        },
      };
    }
    if (kind === 'plant') {
      const plant = before.plants[index];
      // one that is partly over the fence already goes anywhere on the plot
      const isFree = !thingFits(plant, ring);
      return {
        start: plant.point,
        to(way) {
          const moved = {...plant, point: movedOutline([plant.point], way)[0]};
          const fits = isFree ? insideLot(moved.point, ring) : thingFits(moved, ring);
          return fits ? {...before, plants: exchanged(before.plants, index, moved)} : null;
        },
      };
    }
    const bedIndex = kind === 'vertex' ? selected : index;
    const bed = before.beds[bedIndex];
    const withOutline = (polygon: Point[]): Yard => ({
      ...before,
      beds: exchanged(before.beds, bedIndex, {...bed, polygon}),
    });
    if (kind === 'vertex') {
      const start = bed.polygon[index];
      return {
        start,
        to: way => valid(withOutline(exchanged(bed.polygon, index, movedOutline([start], way)[0]))),
      };
    }
    if (kind === 'bed') {
      return {
        start: bed.polygon[0],
        to(way) {
          const polygon = movedOutline(bed.polygon, way);
          return insideOutline(polygon, ring) ? withOutline(polygon) : null;
        },
      };
    }
    return {start: [0, 0], to: () => null}; // a gate goes along the fence (dragGate)
  }
  /** p: the ground under the pointer, for a gate: it goes to the side the pointer is at. */
  function dragTo(pointer: ScreenPoint, p: Point): void {
    if (!drag) return;
    const {handle, before, press, movement, ground} = drag;
    if (handle.kind === 'gate') dragGate(handle.index, p);
    else {
      const [x, y] = ground(pointer);
      const [fromX, fromY] = ground(press);
      const wanted = snappedWay(movement.start, [x - fromX, y - fromY]);
      drag.way = slid(drag.way, wanted, way => !!movement.to(way));
      // its own copy: what the drag did not touch is shared with the plot as it was, and that one is kept for Undo
      yard = structuredClone(movement.to(drag.way) ?? before);
    }
    draw();
    preview.update();
  }
  function dragGate(index: number, p: Point): void {
    if (!drag) return;
    const next = draggedGate(yard, index, p);
    const gate = yard.gates[index];
    const position = next ?? drag.before.gates[index];
    gate.edge = position.edge;
    gate.at = position.at;
    warning.textContent = next ? '' : t('No room for this gate on this side.');
    if (mode !== 'gate') return;
    const field = controls.querySelectorAll<HTMLInputElement>('.yard-measure input')[1];
    if (field) field.value = shownLength(gate.at, {metric: 'm'}).text;
  }
  board.onpointerup = event => {
    pinch.up(event.pointerId);
    if (event.pointerId === drag?.pointer) endDrag();
    if (event.pointerId !== tap?.pointer) return;
    const {act} = tap;
    tap = null;
    act();
  };
  board.onpointercancel = event => {
    pinch.up(event.pointerId);
    tap = null;
  };
  function endDrag(): void {
    if (!drag) return;
    const {handle, before, moving, click} = drag;
    drag = null;
    if (!moving) {
      if (click) click();
      else render();
      return;
    }
    // a gate that found no room is back where it was, and the words say why
    if (handle.kind === 'gate' && warning.textContent) {
      preview.update();
      render();
      return;
    }
    finish(before);
  }
  /** The thing goes back to where it was; true: one was being moved. */
  function undoDrag(): boolean {
    if (!drag) return false;
    yard = drag.before;
    preview.update();
    drag = null;
    render();
    return true;
  }
  board.onlostpointercapture = undoDrag;

  // ---------- a tile dragged onto the plot, on the plan or in the 3D ----------
  const closed = new AbortController();
  /** The plot as it was, and as it is with the tile's thing at a point; null: it cannot be there. */
  let carried: {before: Yard; at(p: Point): Yard | null} | null = null;
  /** The surface of what is under the pointer: of a patch, or of the whole plot; in Ground cover the bare ground gets a patch. */
  function withSurface(before: Yard, surface: string, p: Point): Yard | null {
    if (!insideLot(p, before.boundary)) return null;
    const isUnderHouse = mode === 'bed' && houseRooms.some(room => pointIn(p, room));
    if (isUnderHouse) return null;
    const index = patchAt(before, p);
    if (index >= 0) return {...before, beds: exchanged(before.beds, index, {...before.beds[index], surface})};
    if (mode === 'plot') return {...before, surface};
    const patch = newPatch(before, surface, p);
    return patch && {...before, beds: [...before.beds, patch]};
  }
  /** What a tile does at a point of the plot. */
  function tileAction(before: Yard, key: string): (p: Point) => Yard | null {
    if (mode === 'plot' || mode === 'bed') return p => withSurface(before, key, p);
    if (mode === 'fence') {
      return p => {
        landing = nearestSide(before.boundary, p).edge;
        return {...before, fences: exchanged(before.fences, landing, key)};
      };
    }
    if (mode === 'gate') {
      return p => {
        const next = structuredClone(before);
        const gate = newGate(next, key);
        if (!gate) return null;
        next.gates.push(gate);
        const place = draggedGate(next, next.gates.length - 1, p);
        if (!place) return null;
        Object.assign(gate, place);
        return next;
      };
    }
    const plant = newPlant(key, [0, 0]); // its id and its turn stay the same as it goes
    return point =>
      insideLot(point, before.boundary)
        ? {...before, plants: [...before.plants, placed({...plant, point})]}
        : null;
  }
  /** What a tile has put on the plot is chosen, to be set up. */
  function showLanded(key: string, p: Point): void {
    if (mode === 'gate') showNewGate();
    if (mode === 'plant') showNewPlant();
    if (mode === 'bed') {
      material = key;
      selected = patchAt(yard, p);
    }
    if (mode === 'fence') {
      allSides = false;
      edge = landing;
    }
  }
  /** A surface or a fence in hand is its tile's own sample. */
  const sample = (key: string): string =>
    `<span data-choice="${esc(key)}"><i class="yard-sample"></i></span>`;
  function tileName(key: string): string {
    if (mode === 'gate') return t(gates[key]);
    if (mode === 'fence') return t(fences[key]);
    if (mode === 'plant') return plantModel(thingOf(key))?.name ?? '';
    return t(surfaces[key]);
  }
  const tileDrag = listDrag<string>(
    {
      start(key) {
        carried = {before: yard, at: tileAction(yard, key)};
        warning.textContent = '';
      },
      move(_key, pointer) {
        if (!carried) return false;
        landing = -1;
        const p = groundUnder(pointer);
        const next = p && valid(carried.at(p));
        yard = next ? structuredClone(next) : carried.before;
        draw();
        preview.update();
        return !!next;
      },
      drop(key, pointer) {
        if (!carried) return;
        const {before} = carried;
        const p = groundUnder(pointer);
        carried = null;
        if (yard !== before && p) {
          finish(before);
          showLanded(key, p);
        } else if (p && mode === 'gate') warning.textContent = t('No room for this gate on this side.');
        else if (p && mode === 'plant')
          warning.textContent = insideLot(p, before.boundary)
            ? t('Check the boundary, gate clearances and planting positions.')
            : t('Place the item inside the plot boundary.');
        landing = -1;
        render();
      },
      cancel() {
        if (carried) yard = carried.before;
        carried = null;
        landing = -1;
        draw();
        preview.update();
      },
      chip(key) {
        const custom = key.startsWith(CUSTOM_KEY) ? key.slice(CUSTOM_KEY.length) : null;
        const label = `<span>${esc(tileName(key))}</span>`;
        if (mode === 'gate') return icon('doorOpen', 16) + label;
        if (mode !== 'plant') return sample(key) + label;
        const picture = custom ? ed.customModels?.picture(custom) : yardPicture(ed, key);
        return (picture ? `<img src="${picture}" alt="">` : icon('trees', 16)) + label;
      },
    },
    window,
    {dialog, signal: closed.signal},
  );

  // ---------- the plot's things in the 3D: taken and moved as on the plan ----------
  function handleIn3d({clientX, clientY}: ModelPoint): {handle: Handle; height: number} | null {
    const hit = ed.view.pick(clientX, clientY);
    if (!hit) return null;
    const {p, height, item} = hit;
    if (item?.startsWith('gate:'))
      return {handle: {kind: 'gate', index: Number(item.slice('gate:'.length))}, height};
    const plant = yard.plants.findIndex(({id}) => item === 'yard:' + id);
    if (plant >= 0) return {handle: {kind: 'plant', index: plant}, height};
    if (item === 'plot') {
      // the ground turns the view, but on its own tab a patch of it is a thing; the fence stands higher than the ground
      const isGround = height < yardLevel(plan) + 0.01;
      const index = mode === 'bed' && isGround ? patchAt(yard, p) : -1;
      return index >= 0 ? {handle: {kind: 'bed', index}, height} : null;
    }
    const isHouse =
      house &&
      p[0] > house.left - HOUSE_REACH_METRES &&
      p[0] < house.right + HOUSE_REACH_METRES &&
      p[1] > house.bottom - HOUSE_REACH_METRES &&
      p[1] < house.top + HOUSE_REACH_METRES;
    return isHouse ? {handle: {kind: 'house', index: 0}, height} : null;
  }
  function thingAt(pointer: ModelPoint): PressedThing | null {
    if (mode === 'plant' && adding) return null;
    const {clientX, clientY} = pointer;
    const found = handleIn3d(pointer);
    return found && {...found, press: {clientX, clientY}};
  }
  const isOfThisTab = ({handle}: PressedThing): boolean => TAB_OF[handle.kind] === mode;
  const thingDrag = modelDrag<PressedThing>(
    ed.view,
    {
      isOn: () => !drawing,
      at: thingAt,
      isHeld: ({handle}) => handle.kind === 'house',
      click(thing, pointer) {
        if (mode === 'plant' && adding) plantAt(groundIn3d(pointer));
        else if (thing && isOfThisTab(thing)) chooseHandle(thing.handle);
        else if (mode === 'plant' || mode === 'bed') selected = -1;
        else return;
        render();
      },
      start(thing) {
        if (isOfThisTab(thing)) chooseHandle(thing.handle);
        drag = newDrag(thing.handle, thing.press, in3d);
        drag.moving = true;
        render();
      },
      // a gate is looked for at the height it was taken by, so it stays under the pointer
      move({height}, pointer) {
        const p = ed.view.pointAt(pointer.clientX, pointer.clientY, height);
        dragTo(pointer, onPlotGrid(p));
      },
      drop: endDrag,
      cancel: undoDrag,
    },
    {signal: closed.signal},
  );
  /** The way back is a step at a time: what is drawn or chosen to be placed first. True: the plot stays open. */
  function stepBack(): boolean {
    if (drawing) {
      reset(mode);
      return true;
    }
    if (adding) {
      adding = false;
      render();
      return true;
    }
    if (!history.length) return false;
    warning.textContent = t('Apply keeps your changes, Cancel drops them.');
    return true;
  }
  // Replacing the controls can leave focus on the body. Catch the keys there too, even with no undo
  // steps left. A field keeps its own typing history and a dialog above the plot keeps its keys.
  const plotKey = (event: KeyboardEvent): void => {
    const action = historyKey(event);
    if (!action && event.key !== 'Escape') return;
    if ([...document.querySelectorAll('dialog[open]')].at(-1) !== dialog) return;
    if (action && typingIn(dialog)) return;
    const dropped = tileDrag.cancel() || thingDrag.cancel() || undoDrag();
    if (!dropped && !action && !stepBack()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (action && !dropped) (action === 'redo' ? redo : undo).click();
  };
  addEventListener('keydown', plotKey, {capture: true, signal: closed.signal});
  // the same for a phone's Back
  dialog.oncancel = event => {
    if (event.target === dialog && stepBack()) event.preventDefault();
  };
  dialog.onkeydown = event => event.stopPropagation();
  // A model of the user's own is ready, renamed or gone: its group's tiles, unless one is in hand just now.
  const stopModels = ed.customModels?.onChange(() => {
    if (mode === 'plant' && selected < 0 && !drag && !carried) render();
  });
  // A field keeps the units it was opened in until its change handler has read the user's text.
  const refreshUnits = (): void => {
    if (typingIn(controls)) {
      document.activeElement?.addEventListener('blur', render, {once: true, signal: closed.signal});
    } else render();
  };
  addEventListener(UNITS_CHANGED, refreshUnits, {signal: closed.signal});
  const resize = new ResizeObserver(draw);
  dialog.onclose = () => {
    stopModels?.();
    resize.disconnect();
    closed.abort();
    preview.close();
    dialog.remove();
  };
  document.body.append(dialog);
  const preview = yardPreview(ed, dialog, () => yard);
  dialog.showModal();
  resize.observe(board);
  render();
}
